import type { PageMode, TreeNode } from '@notes/core';
import { convertirEnListe, ouvrirNouvelleTache } from '@notes/document';
import { definirTableauDeBaseCache } from '@notes/ui';
import { TextSelection } from '@tiptap/pm/state';
import type { Editor } from '@tiptap/react';
import { useEffect, useState } from 'react';
import { api } from '../../lib/ipc';

/** Les modes d'une page : liste de tâches et base de données. */
export function usePageModes(noeud: TreeNode, editeur: Editor | null, surMode: (mode: PageMode | null) => Promise<string | null>) {
  const modeListe = noeud.mode === 'todo';
  const [erreurDeMode, definirErreurDeMode] = useState<string | null>(null);
  // Activer le mode écrit `mode: todo`, puis convertit la page en tâches dans l'éditeur : une étape d'annulation,
  // enregistrée comme une frappe. Le quitter ne touche pas au contenu, les tâches restent des cases normales.
  const basculerModeListe = async (): Promise<void> => {
    const activer = !modeListe;
    const erreur = await surMode(activer ? 'todo' : null);
    definirErreurDeMode(erreur);
    if (erreur === null && activer && editeur !== null && !editeur.isDestroyed) {
      // La page devient une liste, et une tâche vide attend avant « Terminé » : on peut écrire tout de suite.
      const tr = editeur.state.tr;
      convertirEnListe(tr);
      const curseur = ouvrirNouvelleTache(tr);
      editeur.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, curseur)).scrollIntoView());
      editeur.view.focus();
    }
  };
  // Base de données (docs/spec/base-de-donnees.md) : seul l'en-tête change ; la vue de la base écrit ensuite son tableau dans la page.
  const modeBase = noeud.mode === 'base';
  // En passant en base, une question : une page par ligne, ou des lignes sans page (le tableau de la page).
  const [choixDuModeDeBase, definirChoixDuModeDeBase] = useState(false);
  const [parametresDeBase, definirParametresDeBase] = useState(false);
  const basculerBase = async (): Promise<void> => {
    if (modeBase) {
      definirErreurDeMode(await surMode(null));
    } else {
      definirChoixDuModeDeBase(true);
    }
  };
  const passerEnBase = async (lignes: 'pages' | 'tableau'): Promise<void> => {
    definirChoixDuModeDeBase(false);
    // Le mode des lignes s'écrit avant : la vue de la base s'ouvre directement dans le bon mode (passer en base garde une configuration présente).
    const lue = await api.lireBase({ chemin: noeud.chemin });
    if (lue.ok && lignes === 'pages' && lue.config.lignes !== 'tableau') {
      definirErreurDeMode(await surMode('base'));
      return;
    }
    const ecrite = lue.ok ? await api.changerConfigDeBase({ chemin: noeud.chemin, config: lignes === 'tableau' ? { ...lue.config, lignes: 'tableau', repliees: [] } : { ...lue.config, lignes: 'pages' } }) : lue;
    definirErreurDeMode(ecrite.ok ? await surMode('base') : ecrite.erreur.message);
  };
  useEffect(() => {
    if (editeur !== null && !editeur.isDestroyed) {
      definirTableauDeBaseCache(editeur.view, modeBase);
    }
  }, [editeur, modeBase]);

  return { modeListe, modeBase, erreurDeMode, basculerModeListe, basculerBase, passerEnBase, choixDuModeDeBase, definirChoixDuModeDeBase, parametresDeBase, definirParametresDeBase };
}

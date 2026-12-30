import { dossierParent, trouverNoeud } from '@notes/core';
import type { TreeNode } from '@notes/core';
import { useEffect } from 'react';
import type { useVault } from '../../state/useVault';

interface Shortcuts {
  ouvrirLaRecherche: () => void;
  creer: (parent: TreeNode | null, index?: number) => Promise<void>;
  vault: ReturnType<typeof useVault>;
  /** La page dont Ctrl+N crée une sœur, ou null. */
  pageDeReference: TreeNode | null;
}

/** Les raccourcis clavier de toute l'application. */
export function useAppShortcuts({ ouvrirLaRecherche, creer, vault, pageDeReference }: Shortcuts): void {
  // Ctrl+Maj+F : la barre de recherche du poste, sur les pages de Notes (son Ctrl+K marche aussi, pris par elle).
  useEffect(() => {
    const surTouche = (evenement: KeyboardEvent) => {
      if (evenement.ctrlKey && evenement.shiftKey && !evenement.altKey && evenement.code === 'KeyF') {
        evenement.preventDefault();
        ouvrirLaRecherche();
      }
    };
    window.addEventListener('keydown', surTouche);
    return () => window.removeEventListener('keydown', surTouche);
  }, [ouvrirLaRecherche]);

  // Ctrl+N : page sœur de la page ouverte, juste après elle, ou page à la racine si aucune n'est ouverte.
  // Ctrl+Maj+N : toujours à la racine.
  useEffect(() => {
    const creerSoeur = (page: TreeNode) => {
      const parent = trouverNoeud(vault.arbre, dossierParent(page.chemin));
      // L'index se compte parmi les pages importées du parent, comme dans le core.
      const soeurs = (parent?.enfants ?? vault.arbre).filter((noeud) => noeud.importe);
      void creer(parent, soeurs.findIndex((noeud) => noeud.chemin === page.chemin) + 1);
    };
    const surTouche = (evenement: KeyboardEvent) => {
      if (evenement.ctrlKey && !evenement.altKey && evenement.key.toLowerCase() === 'n') {
        evenement.preventDefault();
        if (vault.etat?.dossier == null) {
          return;
        }
        if (evenement.shiftKey || pageDeReference === null) {
          void creer(null);
        } else {
          creerSoeur(pageDeReference);
        }
      }
    };
    window.addEventListener('keydown', surTouche);
    return () => window.removeEventListener('keydown', surTouche);
  }, [creer, vault.etat, vault.arbre, pageDeReference]);
}

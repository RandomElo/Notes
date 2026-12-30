import { dossierParent, titreParDefaut, trouverNoeud } from '@notes/core';
import type { TreeNode } from '@notes/core';
import { useCallback, useRef, useState } from 'react';
import type { useVault } from '../../state/useVault';
import { cleDeNoeud } from '../sidebar/tree-model';
import { fermer, ouvrir } from '../tabs/tabs-model';
import type { TabsState } from '../tabs/tabs-model';

interface PageCreation {
  vault: ReturnType<typeof useVault>;
  selection: string | null;
  selectionner: (cle: string, nouvelOnglet?: boolean) => void;
  deplier: (cles: string[], deplie?: boolean) => void;
  definirOnglets: (changement: (etat: TabsState) => TabsState) => void;
  definirRenommage: (cle: string | null) => void;
}

/** Création d'une page : son nom d'abord, puis son contenu ; abandonnée par Échap, elle disparaît. */
export function usePageCreation({ vault, selection, selectionner, deplier, definirOnglets, definirRenommage }: PageCreation) {
  // Page tout juste créée, en attente de son nom : une fois nommée, le curseur va dans son contenu.
  const creee = useRef<string | null>(null);
  // Page ouverte avant la dernière création, rouverte si la nouvelle page est abandonnée par Échap.
  const avantCreation = useRef<string | null>(null);
  const [aEcrire, definirAEcrire] = useState<string | null>(null);
  const contenuRejoint = useCallback(() => definirAEcrire(null), []);
  /**
   * Nouvelle page sous « parent » (null pour la racine), aussitôt en renommage comme dans Notion.
   * Sans « index », elle va en dernière position.
   */
  const creer = useCallback(
    async (parent: TreeNode | null, index?: number) => {
      const page = await vault.creerPage(parent?.chemin ?? '', titreParDefaut, index);
      if (page === null) {
        return;
      }
      if (parent !== null) {
        deplier([cleDeNoeud(parent)]);
      }
      avantCreation.current = selection;
      // Une page créée s'ouvre dans un nouvel onglet, comme une page ouverte depuis l'arborescence.
      selectionner(page.id, true);
      creee.current = page.id;
      definirRenommage(page.id);
    },
    [vault, deplier, selectionner, selection, definirRenommage],
  );

  /**
   * Échap sur le nom d'une page encore « Sans titre » : elle est supprimée si elle est vide, son
   * onglet se ferme et la page ouverte avant elle revient. Rend la clé de la ligne qui prend le focus, null si la page
   * avait quelque chose et reste en place.
   */
  const abandonnerPage = useCallback(
    async (noeud: TreeNode): Promise<string | null> => {
      const parent = trouverNoeud(vault.arbre, dossierParent(noeud.chemin));
      // Sans attendre : la fin du renommage, qui suit, enverrait sinon le curseur dans la page.
      creee.current = null;
      if ((await vault.supprimerPageVide(noeud.chemin)) === null) {
        return null;
      }
      const suivante = avantCreation.current ?? (parent === null ? null : cleDeNoeud(parent));
      avantCreation.current = null;
      if (selection === cleDeNoeud(noeud)) {
        definirOnglets((etat) => {
          const sansElle = etat.actif === null ? etat : fermer(etat, etat.actif);
          return suivante === null ? sansElle : ouvrir(sansElle, suivante);
        });
      }
      return suivante;
    },
    [vault, selection, definirOnglets],
  );

  /** Le renommage commence (clé de la ligne) ou finit (null) : une page neuve nommée reçoit le curseur. */
  const finDeRenommage = useCallback((cle: string | null) => {
    definirRenommage(cle);
    if (cle === null && creee.current !== null) {
      definirAEcrire(creee.current);
    }
    if (cle !== creee.current) {
      creee.current = null;
    }
  }, [definirRenommage]);

  return { creer, abandonnerPage, finDeRenommage, aEcrire, definirAEcrire, contenuRejoint };
}

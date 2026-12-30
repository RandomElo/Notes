import type { TreeNode } from '@notes/core';
import { useEffect, useRef } from 'react';
import { estListeDeTextes, useStoredState } from '../../state/useStoredState';
import { ajouterRecente } from '../mentions/recent-pages';
import { compterOuverture, estCompteDOuvertures } from '../page-search/page-suggestions';
import type { OpenCounts } from '../page-search/page-suggestions';
import { trouverParCle } from '../sidebar/tree-model';

/** Pages récentes et nombre d'ouvertures de chacune, pour les mentions et la recherche de pages. */
export function useRecentPages(selection: string | null, arbre: TreeNode[]) {
  const [recentes, definirRecentes] = useStoredState<string[]>('notes.recentes', [], estListeDeTextes);
  // Ouvertures de chaque page, pour les suggestions de la recherche de pages.
  const [ouvertures, definirOuvertures] = useStoredState<OpenCounts>('notes.ouvertures', {}, estCompteDOuvertures);
  const derniereComptee = useRef<string | null>(null);
  // Pages récentes, proposées d'abord par les mentions : chaque page ouverte passe en tête.
  useEffect(() => {
    if (selection !== null && trouverParCle(arbre, selection)?.importe === true) {
      definirRecentes((liste) => (liste[0] === selection ? liste : ajouterRecente(liste, selection)));
      // Une ouverture par changement de page, pas à chaque relecture de l'arborescence.
      if (derniereComptee.current !== selection) {
        derniereComptee.current = selection;
        definirOuvertures((comptes) => compterOuverture(comptes, selection));
      }
    } else if (selection === null) {
      derniereComptee.current = null;
    }
  }, [selection, arbre, definirRecentes, definirOuvertures]);

  return { recentes, ouvertures };
}

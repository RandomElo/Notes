import { modifierCorps } from '@notes/document';
import type { Transform } from '@tiptap/pm/transform';
import { useCallback } from 'react';
import { useNotes } from './NotesContext';
import type { PageWrites } from './usePageWrites';

/**
 * Modifications d'une page créée sans NAS (choix d'Eloi, 2026-10-11) : rien
 * ne part sur le NAS, le contenu attend sur le téléphone avec la page et
 * part avec elle. Même forme que `usePageWrites`, pour que l'éditeur et la
 * liste ne fassent pas la différence. `chemin` null : ce n'est pas une page
 * en attente.
 */
export function usePendingPageWrites(chemin: string | null, modeListe: boolean): PageWrites {
  const { pageEnAttente, corpsCree, ecrireEnAttente } = useNotes();
  const corps = chemin === null ? null : (pageEnAttente(chemin)?.corps ?? null);
  // Partie entre deux rendus, la page reçoit quand même la frappe (`ecrireEnAttente` la redirige).
  const lire = useCallback((page: string) => pageEnAttente(page)?.corps ?? corpsCree(page), [pageEnAttente, corpsCree]);

  const remplacer = useCallback(
    (nouveau: string) => {
      const avant = chemin === null ? null : lire(chemin);
      if (chemin === null || avant === null || nouveau === avant) {
        return false;
      }
      void ecrireEnAttente(chemin, nouveau);
      return true;
    },
    [chemin, lire, ecrireEnAttente],
  );

  const appliquer = useCallback(
    (operation: (tr: Transform) => unknown) => {
      const avant = chemin === null ? null : lire(chemin);
      if (avant === null) {
        return false;
      }
      const nouveau = modifierCorps(avant, operation, modeListe);
      return nouveau !== null && remplacer(nouveau);
    },
    [chemin, lire, modeListe, remplacer],
  );

  return { corps, appliquer, remplacer };
}

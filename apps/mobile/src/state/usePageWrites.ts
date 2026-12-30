import { modifierCorps } from '@notes/document';
import type { Transform } from '@tiptap/pm/transform';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNotes } from './NotesContext';

export interface PageWrites {
  /** Le corps à afficher : celui du cache, avec les modifications pas encore confirmées par le NAS. */
  corps: string | null;
  /**
   * Applique une opération tout de suite à l'écran, puis l'écrit sur le NAS
   * en arrière-plan, après celles d'avant. Faux si elle ne change rien.
   */
  appliquer: (operation: (tr: Transform) => unknown) => boolean;
  /**
   * Remplace tout le corps (bloc retouché dans l'éditeur). Faux si rien ne change.
   * `vu` : le corps sur lequel la retouche a été faite, quand celui de l'écran a changé depuis.
   */
  remplacer: (nouveau: string, vu?: string) => boolean;
}

/**
 * Modifications d'une page sur le téléphone, affichées avant d'être écrites
 * (choix d'Eloi du 2026-10-10). Chacune est d'abord gardée dans le journal de
 * secours, puis envoyée sur le NAS (rescue-journal.ts). Tant que le NAS ne
 * l'a pas, c'est la version du journal qui s'affiche ; mise à côté (page
 * changée sur le PC), l'écran revient à la version du NAS.
 */
export function usePageWrites(page: string | null, id: string | null, corpsDuCache: string | null, modeListe: boolean): PageWrites {
  const { noterModification, envoyerModification, modificationEnAttente, misesDeCote } = useNotes();
  const [affiche, definirAffiche] = useState<string | null>(null);
  const courant = useRef<string | null>(null);
  const enCours = useRef(0);
  const duJournal = page === null ? null : (modificationEnAttente(page)?.corps ?? null);
  const ecartees = page === null ? 0 : misesDeCote(page);

  // Le journal vidé par un envoi réussi, l'écran garde sa version jusqu'à ce que le cache, relu, l'ait aussi.
  useEffect(() => {
    if (duJournal !== null) {
      courant.current = duJournal;
      definirAffiche(duJournal);
    }
  }, [duJournal]);

  // Le cache a la version du NAS : sans écriture en cours ni en attente, c'est elle qu'on montre.
  useEffect(() => {
    if (enCours.current === 0 && (page === null || modificationEnAttente(page) === null)) {
      courant.current = null;
      definirAffiche(null);
    }
  }, [corpsDuCache]);

  useEffect(() => {
    courant.current = null;
    definirAffiche(null);
  }, [ecartees]);

  const corps = duJournal ?? affiche ?? corpsDuCache;

  const remplacer = useCallback(
    (nouveau: string, vu?: string) => {
      const avant = vu ?? (page === null ? null : modificationEnAttente(page)?.corps) ?? courant.current ?? corpsDuCache;
      if (page === null || avant === null || nouveau === avant) {
        return false;
      }
      courant.current = nouveau;
      definirAffiche(nouveau);
      noterModification(page, id, avant, nouveau);
      enCours.current += 1;
      void envoyerModification(page).finally(() => {
        enCours.current -= 1;
      });
      return true;
    },
    // modificationEnAttente lit le journal au moment de l'appel : pas une dépendance.
    [page, id, corpsDuCache, noterModification, envoyerModification],
  );

  const appliquer = useCallback(
    (operation: (tr: Transform) => unknown) => {
      const avant = (page === null ? null : modificationEnAttente(page)?.corps) ?? courant.current ?? corpsDuCache;
      if (avant === null) {
        return false;
      }
      const nouveau = modifierCorps(avant, operation, modeListe);
      return nouveau !== null && remplacer(nouveau);
    },
    [page, corpsDuCache, modeListe, remplacer],
  );

  return { corps, appliquer, remplacer };
}

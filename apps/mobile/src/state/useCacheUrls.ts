import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AdressesDuCache } from './cache-urls';
import { useNotes } from './NotesContext';

const typesParExtension: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  svg: 'image/svg+xml',
};

function typeDuFichier(chemin: string): string {
  return typesParExtension[chemin.slice(chemin.lastIndexOf('.') + 1).toLowerCase()] ?? 'application/octet-stream';
}

/** Adresses des fichiers du cache, et ceux qui n'ont pas pu être lus (ni dans le cache, ni sur le NAS). */
export interface FichiersDuCache {
  adresse: (chemin: string) => string | null;
  echoue: (chemin: string) => boolean;
}

/** Adresses `blob:` des fichiers du vault, voir `useFichiersDuCache`. */
export function useCacheUrls(): (chemin: string) => string | null {
  return useFichiersDuCache().adresse;
}

/**
 * Adresses `blob:` des fichiers du vault à afficher (images, icônes,
 * favicons). Un fichier absent du cache est demandé au NAS ; tant qu'il n'est
 * pas là, l'adresse est null, et `adresse` change d'identité quand il arrive
 * ou change, ce qui redessine la page. Les adresses sont libérées quand elles
 * sont remplacées et en quittant l'écran.
 */
export function useFichiersDuCache(): FichiersDuCache {
  const { lireFichier, versionDuCache, etat } = useNotes();
  const [adresses, definirAdresses] = useState<ReadonlyMap<string, string | null>>(new Map());
  const demandes = useRef(new Set<string>());
  const [gardees] = useState(
    () =>
      new AdressesDuCache(
        (chemin, octets) => URL.createObjectURL(new Blob([octets as Uint8Array<ArrayBuffer>], { type: typeDuFichier(chemin) })),
        (adresse) => URL.revokeObjectURL(adresse),
      ),
  );
  const versionLue = useRef(versionDuCache);

  const charger = useCallback(
    (chemin: string) => {
      void gardees.lire(chemin, lireFichier).then((adresse) => {
        if (adresse !== undefined) {
          definirAdresses((avant) => (avant.get(chemin) === adresse ? avant : new Map(avant).set(chemin, adresse)));
        }
      });
    },
    [gardees, lireFichier],
  );

  // Après une sync, une image changée sur le NAS a été retirée du cache : on relit, l'ancienne reste affichée d'ici là.
  useEffect(() => {
    if (versionLue.current === versionDuCache) {
      return;
    }
    versionLue.current = versionDuCache;
    demandes.current.forEach(charger);
  }, [versionDuCache, charger]);

  // Le NAS répond de nouveau : ce qui n'avait pas pu être téléchargé est redemandé.
  useEffect(() => {
    if (etat.genre !== 'a-jour') {
      return;
    }
    definirAdresses((avant) => {
      const echecs = [...avant].filter(([, adresse]) => adresse === null).map(([chemin]) => chemin);
      if (echecs.length === 0) {
        return avant;
      }
      echecs.forEach((chemin) => demandes.current.delete(chemin));
      const suivantes = new Map(avant);
      echecs.forEach((chemin) => suivantes.delete(chemin));
      return suivantes;
    });
  }, [etat.genre]);

  // Les adresses remplacées sont libérées une fois les nouvelles rendues.
  useEffect(() => gardees.liberer(), [gardees, adresses]);
  useEffect(() => () => gardees.vider(), [gardees]);

  const adresse = useCallback(
    (chemin: string) => {
      const connue = adresses.get(chemin);
      if (connue !== undefined) {
        return connue;
      }
      if (!demandes.current.has(chemin)) {
        demandes.current.add(chemin);
        charger(chemin);
      }
      return null;
    },
    [adresses, charger],
  );
  const echoue = useCallback((chemin: string) => adresses.get(chemin) === null, [adresses]);
  return useMemo(() => ({ adresse, echoue }), [adresse, echoue]);
}

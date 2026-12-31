import { estHoteValide, validerReglagesNas } from '@notes/core';
import type { NasSettings } from '@notes/core';
import type { ReglagesSauvegardes } from '../platform/plugins';

/** Adresse proposée à la première connexion. */
export const hoteParDefaut = 'nas.home';

/** Le fichier contient le mot de passe du NAS : une phrase courte se devinerait. */
export const longueurMinimaleDeLaPhrase = 12;

export function erreurDePhrase(phrase: string, confirmation: string): string | null {
  if (phrase.length < longueurMinimaleDeLaPhrase) {
    return `Au moins ${longueurMinimaleDeLaPhrase} caractères.`;
  }
  return phrase === confirmation ? null : 'Les deux phrases sont différentes.';
}

export function aSauvegarder(nas: NasSettings, hoteTailscale: string): ReglagesSauvegardes {
  const { hote, partage, dossierVault, utilisateur } = nas;
  return { hote, partage, dossierVault, utilisateur, hoteTailscale };
}

/** Un fichier relu passe par les mêmes contrôles qu'une saisie. Null : réglages refusés. */
export function depuisSauvegarde(lus: ReglagesSauvegardes): { nas: NasSettings; hoteTailscale: string } | null {
  const validation = validerReglagesNas(lus);
  const hoteTailscale = lus.hoteTailscale.trim();
  if (!validation.ok || (hoteTailscale !== '' && !estHoteValide(hoteTailscale))) {
    return null;
  }
  return { nas: validation.valeur, hoteTailscale };
}

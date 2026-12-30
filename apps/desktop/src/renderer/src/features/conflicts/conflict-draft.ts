import type { ConflictState } from './conflict-model';

/**
 * Choix en cours d'un conflit, gardés quand la fenêtre se ferme (docs/spec/sync.md) :
 * rouvrir la même version reprend où on en était. Ils ne valent que pour les deux mêmes
 * contenus ; si la page ou l'autre version a changé, ils sont oubliés.
 */

const prefixe = 'notes.conflit.';

interface Brouillon {
  empreinte: string;
  etat: ConflictState;
}

/** Empreinte courte des deux contenus comparés (FNV-1a), pour ne pas stocker les textes une seconde fois. */
function empreinteDe(corpsPage: string, corpsSauvegarde: string): string {
  let h = 0x811c9dc5;
  const texte = `${corpsPage}\u0000${corpsSauvegarde}`;
  for (let i = 0; i < texte.length; i += 1) {
    h ^= texte.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${texte.length}-${h.toString(16)}`;
}

export function lireBrouillon(sauvegarde: string, corpsPage: string, corpsSauvegarde: string): ConflictState | null {
  try {
    const lu = window.localStorage.getItem(prefixe + sauvegarde);
    if (lu === null) {
      return null;
    }
    const brouillon = JSON.parse(lu) as Brouillon;
    return brouillon.empreinte === empreinteDe(corpsPage, corpsSauvegarde) && Array.isArray(brouillon.etat) ? brouillon.etat : null;
  } catch {
    return null;
  }
}

export function enregistrerBrouillon(sauvegarde: string, corpsPage: string, corpsSauvegarde: string, etat: ConflictState): void {
  try {
    const brouillon: Brouillon = { empreinte: empreinteDe(corpsPage, corpsSauvegarde), etat };
    window.localStorage.setItem(prefixe + sauvegarde, JSON.stringify(brouillon));
  } catch {
    // Stockage plein ou indisponible : les choix ne seront simplement pas repris.
  }
}

export function oublierBrouillon(sauvegarde: string): void {
  window.localStorage.removeItem(prefixe + sauvegarde);
}

/** Retire les choix des versions qui ne sont plus dans le dossier des notes. */
export function oublierBrouillonsSauf(sauvegardes: readonly string[]): void {
  const gardees = new Set(sauvegardes.map((chemin) => prefixe + chemin));
  for (const cle of Object.keys(window.localStorage)) {
    if (cle.startsWith(prefixe) && !gardees.has(cle)) {
      window.localStorage.removeItem(cle);
    }
  }
}

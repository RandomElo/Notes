/**
 * Mise en forme des événements du rapport de problème (docs/spec/rapport.md) : une touche, une cible (ce qu'on a
 * touché), une sélection. Fonctions pures, sans DOM propre : ce qu'elles lisent d'un élément tient dans `Cible`.
 */

export interface Cible {
  tagName: string;
  getAttribute(nom: string): string | null;
  closest(selecteur: string): Cible | null;
  textContent?: string | null;
  isContentEditable?: boolean;
}

const secret = /mot de passe|password|passw|cl[ée] d['’ ]?api|cl[ée] secr|token|secret/i;

/** Un champ où l'on tape un secret : ses touches ne sont jamais notées. */
export function estChampSecret(cible: Cible | null): boolean {
  if (cible === null) {
    return false;
  }
  if (cible.getAttribute('type') === 'password') {
    return true;
  }
  return [cible.getAttribute('aria-label'), cible.getAttribute('name'), cible.getAttribute('placeholder'), cible.getAttribute('id')].some((valeur) => valeur !== null && secret.test(valeur));
}

const court = (texte: string, longueur: number): string => {
  const propre = texte.replace(/\s+/g, ' ').trim();
  return propre.length > longueur ? `${propre.slice(0, longueur)}…` : propre;
};

/** Ce qu'on a touché, en quelques mots : le bloc de l'éditeur, ou le champ ou le bouton avec son nom. */
export function decrireCible(cible: Cible | null): string {
  if (cible === null) {
    return '(rien)';
  }
  const bloc = cible.closest('p, h1, h2, h3, h4, h5, li, td, th, pre, blockquote, [data-callout], figure');
  if (cible.closest('.ProseMirror') !== null) {
    return bloc === null ? 'éditeur' : `éditeur (${bloc.tagName.toLowerCase()})`;
  }
  const nom = cible.getAttribute('aria-label') ?? cible.getAttribute('title') ?? cible.getAttribute('placeholder');
  const etiquette = nom ?? court(cible.textContent ?? '', 30);
  const balise = cible.tagName.toLowerCase();
  const genre = balise === 'input' || balise === 'textarea' || balise === 'select' ? 'champ' : balise === 'button' || cible.getAttribute('role') === 'button' ? 'bouton' : balise;
  return etiquette === '' ? genre : `${genre} « ${court(etiquette, 40)} »`;
}

const nomsDeTouches: Record<string, string> = {
  ' ': 'Espace',
  Enter: 'Entrée',
  Backspace: 'Retour arrière',
  Delete: 'Suppr',
  Escape: 'Échap',
  ArrowLeft: '←',
  ArrowRight: '→',
  ArrowUp: '↑',
  ArrowDown: '↓',
  Control: 'Ctrl',
  Shift: 'Maj',
  Alt: 'Alt',
  Meta: 'Méta',
};

export interface Touche {
  key: string;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  metaKey: boolean;
  repeat: boolean;
  isComposing: boolean;
}

/** Une touche : `Ctrl+Maj+F`, `a`, `Entrée`, `←`. Dans un champ secret, un caractère devient `•`. */
export function decrireTouche(touche: Touche, secretCible: boolean): string {
  if (secretCible && touche.key.length === 1) {
    return '•';
  }
  const nom = nomsDeTouches[touche.key] ?? touche.key;
  const modificateurs = [touche.ctrlKey && touche.key !== 'Control' ? 'Ctrl' : '', touche.metaKey && touche.key !== 'Meta' ? 'Méta' : '', touche.altKey && touche.key !== 'Alt' ? 'Alt' : '', touche.shiftKey && touche.key !== 'Shift' && (touche.key.length > 1 || touche.ctrlKey || touche.altKey) ? 'Maj' : ''].filter((m) => m !== '');
  const complet = [...modificateurs, touche.key.length === 1 && modificateurs.length > 0 ? touche.key.toUpperCase() : nom].join('+');
  return `${complet}${touche.repeat ? ' (répétée)' : ''}${touche.isComposing ? ' (composition)' : ''}`;
}

/** Une ligne de la chronologie : le temps depuis le début en secondes, le genre d'événement, le détail. */
export function ligneDuRapport(depuisLeDebutMs: number, genre: string, detail: string): string {
  return `${(depuisLeDebutMs / 1000).toFixed(2).padStart(7)}  ${genre.padEnd(9)} ${detail}`;
}

export interface SelectionVue {
  /** Nom de la classe de la sélection : `TextSelection`, `BlockSelection`, `CellSelection`… */
  genre: string;
  de: number;
  a: number;
  vide: boolean;
  /** Type du bloc qui contient le début de la sélection. */
  bloc: string;
}

/** La sélection de l'éditeur : curseur ou plage, dans quel bloc. Jamais le texte. */
export function decrireSelection({ genre, de, a, vide, bloc }: SelectionVue): string {
  const nature = genre.replace('Selection', '').toLowerCase();
  return vide ? `curseur ${de} dans ${bloc}` : `${nature} ${de}→${a} (${a - de}) dans ${bloc}`;
}

import type { Transform } from '@tiptap/pm/transform';
import { modifierTexteDItem, supprimerItem, texteDeLItem } from './list-items';

/*
 * Mémo vocal d'une tâche (docs/spec/memos.md) : la tâche porte un texte
 * provisoire, la « marque » du mémo, que le PC remplace par la transcription.
 * Dans le fichier, c'est du texte ordinaire : rien de spécial à lire.
 */

const typesDItem = new Set(['taskItem', 'listItem']);

/** Positions des items dont le texte contient la marque, dans l'ordre de lecture. */
function itemsAvecMarque(tr: Transform, marque: string): number[] {
  const positions: number[] = [];
  tr.doc.descendants((noeud, position) => {
    if (typesDItem.has(noeud.type.name) && noeud.firstChild?.type.name === 'paragraph' && noeud.firstChild.textContent.includes(marque)) {
      positions.push(position);
    }
    return true;
  });
  return positions;
}

/** Remplace la marque par le texte donné, sur une seule ligne. Faux si la marque n'est nulle part. */
export function remplacerMarque(tr: Transform, marque: string, texte: string): boolean {
  // Une tâche tient sur une ligne : les puces de la mise en forme du mémo (« - Acheter du pain. ») tombent.
  const propre = texte
    .split('\n')
    .map((ligneDuTexte) => ligneDuTexte.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '').trim())
    .filter((ligneDuTexte) => ligneDuTexte !== '')
    .join(' ');
  const position = itemsAvecMarque(tr, marque)[0];
  if (position === undefined) {
    return false;
  }
  const ligne = texteDeLItem(tr.doc, position);
  return modifierTexteDItem(tr, position, ligne.replace(marque, propre).replace(/\s{2,}/g, ' ').trim());
}

/** Retire la marque (le mémo a été jeté) ; une tâche qui ne contenait qu'elle disparaît. Faux si elle n'y est pas. */
export function retirerMarque(tr: Transform, marque: string): boolean {
  const position = itemsAvecMarque(tr, marque)[0];
  if (position !== undefined && texteDeLItem(tr.doc, position).trim() === marque) {
    return supprimerItem(tr, position);
  }
  return remplacerMarque(tr, marque, '');
}

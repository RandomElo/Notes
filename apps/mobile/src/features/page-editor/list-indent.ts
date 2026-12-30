import type { Editor } from '@tiptap/core';

/** Le type des items de la liste du curseur : tâche ou puce/numéro. */
const typeDItem = (editeur: Editor): 'taskItem' | 'listItem' => (editeur.isActive('taskList') ? 'taskItem' : 'listItem');

/** Vrai si le curseur est dans une liste (puces, numéros ou tâches). */
export const dansUneListe = (editeur: Editor): boolean => editeur.isActive('bulletList') || editeur.isActive('taskList') || editeur.isActive('orderedList');

/** Décale l'item du curseur d'un niveau, sans toucher au focus. Rend faux s'il ne peut pas bouger (premier item, premier niveau). */
export function decaler(editeur: Editor, sens: 1 | -1): boolean {
  const type = typeDItem(editeur);
  return sens === 1 ? editeur.commands.sinkListItem(type) : editeur.commands.liftListItem(type);
}

/**
 * Décale l'item du curseur d'un niveau (docs/spec/android.md) : vers la droite (+1), il passe sous l'item du
 * dessus ; vers la gauche (-1), il remonte d'un niveau. Le curseur reste dans l'éditeur (le clavier ne se ferme pas).
 */
export function decalerItem(editeur: Editor, sens: 1 | -1): boolean {
  const fait = decaler(editeur, sens);
  editeur.commands.focus();
  return fait;
}

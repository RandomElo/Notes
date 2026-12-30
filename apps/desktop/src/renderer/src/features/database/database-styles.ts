export const cellule = 'border-(--tableau-bordure) border px-2 py-1 align-top';
// Cellules du corps : le contenu trop large est rogné (une colonne étroite ne déborde pas) ; le titre d'une ligne revient à la ligne.
export const celluleCorps = `${cellule} overflow-hidden`;
export const boutonDeLigne =
  'text-discret hover:bg-texte/10 hover:text-texte focus-visible:bg-texte/20 flex size-6 shrink-0 items-center justify-center rounded opacity-0 outline-0 group-hover/ligne:opacity-100 focus-visible:opacity-100';

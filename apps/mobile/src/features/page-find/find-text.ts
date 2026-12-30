/**
 * Recherche dans une page, sur le téléphone (docs/spec/android.md) : le texte d'un bloc est cherché sans tenir compte
 * des accents ni de la casse (« ete » trouve « Été »), comme sur le PC (docs/spec/editeur.md).
 */

/** Un caractère sans accent ni majuscule ; plusieurs si la lettre se décompose (« œ » reste « œ », « ﬁ » devient « fi »). */
function simplifier(caractere: string): string {
  return caractere.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
}

/** Le texte simplifié, et pour chacun de ses caractères la place du caractère d'origine. */
export function normaliser(texte: string): { norme: string; origines: number[] } {
  let norme = '';
  const origines: number[] = [];
  let place = 0;
  for (const caractere of texte) {
    for (const simple of simplifier(caractere)) {
      norme += simple;
      origines.push(place);
    }
    place += caractere.length;
  }
  return { norme, origines };
}

export interface Passage {
  /** Début et fin (exclue) dans le texte d'origine. */
  debut: number;
  fin: number;
}

/** Les passages du texte qui contiennent la requête, du premier au dernier, sans se chevaucher. Une requête vide n'en trouve aucun. */
export function trouverPassages(texte: string, requete: string): Passage[] {
  const cherche = normaliser(requete.trim()).norme;
  if (cherche === '') {
    return [];
  }
  const { norme, origines } = normaliser(texte);
  const passages: Passage[] = [];
  for (let rang = norme.indexOf(cherche); rang !== -1; rang = norme.indexOf(cherche, rang + cherche.length)) {
    const debut = origines[rang]!;
    const dernier = rang + cherche.length - 1;
    // La fin est celle du caractère d'origine du dernier caractère trouvé (une lettre accentuée compte en entier).
    const finDuDernier = dernier + 1 < origines.length ? origines[dernier + 1]! : texte.length;
    passages.push({ debut, fin: finDuDernier });
  }
  return passages;
}

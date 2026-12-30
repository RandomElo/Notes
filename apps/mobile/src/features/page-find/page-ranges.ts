import { trouverPassages } from './find-text';

/** Les éléments dont le texte se cherche d'un bloc : un passage ne déborde pas d'un paragraphe sur le suivant. */
const blocs = 'p, h1, h2, h3, h4, h5, h6, li, td, th, pre, figcaption, blockquote, summary';

/** Les passages de la page qui contiennent la requête, comme des plages du document, dans l'ordre de lecture. */
export function plagesTrouvees(racine: HTMLElement, requete: string): Range[] {
  const plages: Range[] = [];
  if (requete.trim() === '') {
    return plages;
  }
  // Les textes d'un bloc se suivent dans le parcours : on les regroupe par leur bloc le plus proche.
  const groupes = new Map<Element, Text[]>();
  const parcours = document.createTreeWalker(racine, NodeFilter.SHOW_TEXT);
  for (let noeud = parcours.nextNode(); noeud !== null; noeud = parcours.nextNode()) {
    const texte = noeud as Text;
    const bloc = texte.parentElement?.closest(blocs) ?? racine;
    groupes.set(bloc, [...(groupes.get(bloc) ?? []), texte]);
  }
  for (const textes of groupes.values()) {
    const complet = textes.map((texte) => texte.data).join('');
    for (const { debut, fin } of trouverPassages(complet, requete)) {
      const plage = document.createRange();
      let decalage = 0;
      let commence = false;
      for (const texte of textes) {
        const longueur = texte.data.length;
        if (!commence && debut < decalage + longueur) {
          plage.setStart(texte, debut - decalage);
          commence = true;
        }
        if (commence && fin <= decalage + longueur) {
          plage.setEnd(texte, fin - decalage);
          break;
        }
        decalage += longueur;
      }
      if (commence) {
        plages.push(plage);
      }
    }
  }
  // Les groupes sont dans l'ordre du premier texte de chaque bloc ; un bloc dans un bloc (une liste dans un item) remet l'ordre en cause.
  return plages.sort((a, b) => a.compareBoundaryPoints(Range.START_TO_START, b));
}

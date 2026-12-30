import { joindreChemins } from '../fs/paths';
import { cleDeNom, nomLibre } from '../page/naming';
import { dossierDesMemos } from '../memos/memos';
import { dossierAssets } from '../vault/assets';
import { VaultError } from '../vault/context';
import type { VaultContext } from '../vault/context';
import { idsDesEnfants, nomsPris } from '../vault/operations';
import { ecrireOrdre } from '../vault/order';
import { lireArbre } from '../vault/tree';
import type { TreeNode } from '../vault/tree';
import { dossierCorbeille, stockageLocal } from './storage';
import type { TrashEntry } from './meta';
import { exigerEntree } from './entries';
import { idDePage } from './put';

/**
 * Remet une entrée de la corbeille du poste dans le dossier des notes. Une
 * page revient sous son parent d'origine (retrouvé par identifiant, même
 * déplacé), à la racine s'il n'existe plus, à sa place parmi ses sœurs
 * (`placeDOrigine`) ; une image
 * dans le dossier `assets/` de sa page. Rien n'est écrasé : un nom pris en
 * donne un autre. L'entrée de la corbeille du NAS se rapatrie d'abord
 * (`restaurerDepuisLeNas`).
 */
export async function restaurerEntree(contexte: VaultContext, entree: string): Promise<{ chemin: string; id: string | null }> {
  const { fs } = contexte;
  const lue = await exigerEntree(stockageLocal(fs), entree);
  const dossier = joindreChemins(dossierCorbeille, entree);
  const arbre = await lireArbre(fs);
  const parent = lue.parentId === null ? null : cheminParId(arbre, lue.parentId);

  if (lue.nature !== 'page') {
    const chemin = await destinationDUnFichier(contexte, lue);
    await fs.renommer(joindreChemins(dossier, lue.nom), chemin);
    await fs.supprimer(dossier);
    return { chemin, id: null };
  }

  if (lue.id !== null && cheminParId(arbre, lue.id) !== null) {
    throw new VaultError('deja_presente', 'Cette page est déjà dans le dossier des notes : elle reste dans la corbeille.');
  }
  const destinationParent = parent ?? '';
  const chemin = joindreChemins(destinationParent, nomLibre(lue.nom, await nomsPris(fs, destinationParent)));
  await fs.renommer(joindreChemins(dossier, lue.nom), chemin);
  await fs.supprimer(dossier);
  const id = (await idDePage(fs, chemin)) ?? lue.id;
  if (id !== null) {
    const ordre = (await idsDesEnfants(fs, destinationParent)).filter((autre) => autre !== id);
    // Sous un autre parent que celui d'origine, ses anciennes sœurs n'y sont pas : elle va en dernier.
    const position = parent === null && lue.parentId !== null ? ordre.length : placeDOrigine(ordre, lue);
    await ecrireOrdre(fs, destinationParent, [...ordre.slice(0, position), id, ...ordre.slice(position)]);
  }
  return { chemin, id };
}

/**
 * Où revient le fichier d'une entrée « image » ou « memo », son dossier créé sur
 * le poste. `prisAilleurs` ajoute les noms pris dans ce dossier côté NAS.
 */
export async function destinationDUnFichier(contexte: VaultContext, lue: TrashEntry, prisAilleurs: (dossier: string) => Promise<readonly string[]> = async () => []): Promise<string> {
  const { fs } = contexte;
  let dossier = dossierDesMemos;
  // Un mémo revient attendre sa transcription.
  if (lue.nature === 'image') {
    // Sans sa page, une image n'a nulle part où aller : on la laisse dans la corbeille.
    const page = lue.parentId === null ? '' : cheminParId(await lireArbre(fs), lue.parentId);
    if (page === null) {
      throw new VaultError('introuvable', "La page de cette image n'existe plus : elle reste dans la corbeille.");
    }
    dossier = joindreChemins(page, dossierAssets);
  }
  await fs.creerDossier(dossier);
  return joindreChemins(dossier, nomDeFichierLibre(lue.nom, [...(await nomsPris(fs, dossier)), ...(await prisAilleurs(dossier))]));
}

/**
 * Rang où remettre une page parmi ses sœurs actuelles : avant la sœur qui la
 * suivait, sinon après celle qui la précédait, sinon à son ancien rang, sinon
 * en dernier. La suivante passe d'abord : deux sœurs voisines supprimées
 * ensemble reviennent dans leur ordre, quel que soit l'ordre des restaurations.
 */
export function placeDOrigine(ordre: readonly string[], entree: Pick<TrashEntry, 'suivantId' | 'precedentId' | 'rang'>): number {
  const suivante = entree.suivantId === null ? -1 : ordre.indexOf(entree.suivantId);
  if (suivante !== -1) {
    return suivante;
  }
  const precedente = entree.precedentId === null ? -1 : ordre.indexOf(entree.precedentId);
  if (precedente !== -1) {
    return precedente + 1;
  }
  return entree.rang === null ? ordre.length : Math.min(entree.rang, ordre.length);
}

function cheminParId(arbre: readonly TreeNode[], id: string): string | null {
  for (const noeud of arbre) {
    if (noeud.id === id) {
      return noeud.chemin;
    }
    const trouve = cheminParId(noeud.enfants, id);
    if (trouve !== null) {
      return trouve;
    }
  }
  return null;
}

/** « photo.png », sinon « photo 2.png », « photo 3.png »... sans distinction de casse. */
function nomDeFichierLibre(nom: string, pris: readonly string[]): string {
  const cles = new Set(pris.map(cleDeNom));
  const point = nom.lastIndexOf('.');
  const base = point > 0 ? nom.slice(0, point) : nom;
  const extension = point > 0 ? nom.slice(point) : '';
  let candidat = nom;
  for (let numero = 2; cles.has(cleDeNom(candidat)); numero++) {
    candidat = `${base} ${numero}${extension}`;
  }
  return candidat;
}

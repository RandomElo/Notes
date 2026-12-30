import { joindreChemins, verifierCheminRelatif } from '../fs/paths';
import { tailleMaxDeFichier } from '../fs/remote-fs';
import { versTexte } from '../fs/utf8';
import { analyserPage, cheminDuFichierPage } from '../page/page-file';
import { dossierAssets } from '../vault/assets';
import { VaultError } from '../vault/context';
import { dossierCorbeille } from './storage';
import type { TrashStorage } from './storage';
import { fichierMetaCorbeille, dateDuNom, lireMeta } from './meta';
import type { TrashEntry, TrashPreview } from './meta';

/** Une entrée plus vieille que ce délai est purgée au démarrage. */
export const retentionCorbeilleMs = 30 * 24 * 60 * 60 * 1000;

/** Vrai pour un nom d'entrée acceptable venant de l'écran : un seul segment, ni caché ni temporaire. */
export function estNomDEntree(nom: unknown): nom is string {
  return typeof nom === 'string' && nom !== '' && !nom.includes('/') && !nom.startsWith('.') && verifierCheminRelatif(nom) === null;
}

/** Entrées complètes d'une corbeille, les plus récentes en premier. */
export async function listerCorbeille(stockage: TrashStorage): Promise<TrashEntry[]> {
  const entrees: TrashEntry[] = [];
  for (const dossier of await stockage.lister(dossierCorbeille)) {
    if (dossier.estDossier && estNomDEntree(dossier.nom)) {
      const entree = await lireEntree(stockage, dossier.nom).catch(() => null);
      if (entree !== null) {
        entrees.push(entree);
      }
    }
  }
  return entrees.sort((a, b) => (a.supprimeLe < b.supprimeLe ? 1 : a.supprimeLe > b.supprimeLe ? -1 : 0));
}

/** Lit une entrée. null si elle est incomplète (description illisible, élément absent). */
async function lireEntree(stockage: TrashStorage, entree: string): Promise<TrashEntry | null> {
  const dossier = joindreChemins(dossierCorbeille, entree);
  const contenu = await stockage.lister(dossier);
  if (!contenu.some((element) => element.nom === fichierMetaCorbeille && !element.estDossier)) {
    return null;
  }
  const meta = lireMeta(versTexte(await stockage.lire(joindreChemins(dossier, fichierMetaCorbeille))), entree);
  if (meta === null) {
    return null;
  }
  const element = contenu.find((candidat) => candidat.nom === meta.nom);
  return element !== undefined && element.estDossier === (meta.nature === 'page') ? meta : null;
}

export async function exigerEntree(stockage: TrashStorage, entree: string): Promise<TrashEntry> {
  const lue = estNomDEntree(entree) ? await lireEntree(stockage, entree) : null;
  if (lue === null) {
    throw new VaultError('introuvable', "Cet élément n'est plus dans la corbeille.");
  }
  return lue;
}

/** Ce que montre l'aperçu : le texte de la page et ses sous-pages, ou l'image. */
export async function lireApercu(stockage: TrashStorage, entree: string): Promise<TrashPreview> {
  const lue = await exigerEntree(stockage, entree);
  const element = joindreChemins(dossierCorbeille, entree, lue.nom);
  if (lue.nature === 'image' || lue.nature === 'memo') {
    return { nature: lue.nature, titre: lue.titre, octets: await stockage.lire(element) };
  }
  const corps = analyserPage(versTexte(await stockage.lire(cheminDuFichierPage(element)))).corps;
  return { nature: 'page', titre: lue.titre, corps, sousPages: await titresDesSousPages(stockage, element) };
}

/** Titres de toute la descendance, en profondeur d'abord, indentés de deux espaces par niveau. */
async function titresDesSousPages(stockage: TrashStorage, dossier: string, niveau = 0): Promise<string[]> {
  const titres: string[] = [];
  for (const enfant of await stockage.lister(dossier)) {
    if (!enfant.estDossier || enfant.nom.startsWith('.') || enfant.nom === dossierAssets) {
      continue;
    }
    const chemin = joindreChemins(dossier, enfant.nom);
    const page = await stockage.lire(cheminDuFichierPage(chemin)).catch(() => null);
    const meta = page === null ? null : analyserPage(versTexte(page)).meta;
    if (meta !== null) {
      titres.push(`${'  '.repeat(niveau)}${meta.titre}`, ...(await titresDesSousPages(stockage, chemin, niveau + 1)));
    }
  }
  return titres;
}

/** Supprime définitivement une entrée. */
export async function supprimerEntree(stockage: TrashStorage, entree: string): Promise<void> {
  if (!estNomDEntree(entree)) {
    throw new VaultError('chemin_invalide', 'Élément de la corbeille invalide.');
  }
  await stockage.supprimerTout(joindreChemins(dossierCorbeille, entree));
}

/** Vide une corbeille, entrées incomplètes comprises. */
export async function viderCorbeille(stockage: TrashStorage): Promise<void> {
  for (const element of await stockage.lister(dossierCorbeille)) {
    await stockage.supprimerTout(joindreChemins(dossierCorbeille, element.nom));
  }
}

/**
 * Supprime les entrées de plus de 30 jours, d'après leur description, ou
 * d'après l'horodatage de leur nom si elle est illisible. Rend leur nombre.
 * Une entrée qui garde un fichier trop gros pour être transporté n'est jamais
 * purgée : elle peut en être le seul exemplaire.
 */
export async function purgerCorbeille(stockage: TrashStorage, maintenant: number): Promise<number> {
  let purgees = 0;
  for (const element of await stockage.lister(dossierCorbeille)) {
    if (!element.estDossier) {
      continue;
    }
    const lue = estNomDEntree(element.nom) ? await lireEntree(stockage, element.nom).catch(() => null) : null;
    const date = Date.parse(lue?.supprimeLe ?? dateDuNom(element.nom.replace(/^\./, '')) ?? '');
    const dossier = joindreChemins(dossierCorbeille, element.nom);
    if (Number.isFinite(date) && maintenant - date > retentionCorbeilleMs && !(await contientUnFichierTropGros(stockage, dossier))) {
      await stockage.supprimerTout(dossier);
      purgees++;
    }
  }
  return purgees;
}

async function contientUnFichierTropGros(stockage: TrashStorage, dossier: string): Promise<boolean> {
  for (const element of await stockage.lister(dossier)) {
    if (element.estDossier ? await contientUnFichierTropGros(stockage, joindreChemins(dossier, element.nom)) : element.taille > tailleMaxDeFichier) {
      return true;
    }
  }
  return false;
}

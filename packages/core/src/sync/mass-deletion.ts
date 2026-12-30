import type { LocalFs } from '../fs/local-fs';
import { estDansDossier, joindreChemins, nomDeBase } from '../fs/paths';
import { tailleMaxDeFichier } from '../fs/remote-fs';
import type { RemoteFs } from '../fs/remote-fs';
import { dossierCorbeille, listerCorbeille, stockageDistant, stockageLocal } from '../trash/trash';
import { fichierOrdre } from '../vault/order';
import { memeTampon } from './delta';
import type { SyncAction } from './delta';
import { sha256 } from './hash';
import type { SyncIndex } from './index-store';
import type { Releve } from './scan';

/**
 * Garde-fou des suppressions en masse (docs/spec/sync.md) : un dossier presque
 * vidé (copie partielle, mauvaise manipulation) ne doit pas vider l'autre
 * côté. Ne comptent pas les fichiers déplacés ou renommés, ni ceux mis à la
 * corbeille : leur contenu existe toujours.
 */

/** En dessous, aucune suppression n'est retenue, quelle que soit la part du total. */
const minimumRetenu = 10;

export interface SuppressionsEnMasse {
  /** Côté où les fichiers manquent. */
  cote: 'local' | 'distant';
  manquants: number;
  connus: number;
}

interface Contexte {
  local: LocalFs;
  distant: RemoteFs;
  empreinte?: (octets: Uint8Array) => string;
}

/** null si le cycle peut supprimer. */
export async function chercherSuppressionsEnMasse(
  contexte: Contexte,
  actions: readonly SyncAction[],
  index: SyncIndex,
  releveLocal: Releve,
  releveDistant: Releve,
): Promise<SuppressionsEnMasse | null> {
  const connus = Object.keys(index.fichiers).length;
  const tropNombreux = (nombre: number): boolean => nombre >= minimumRetenu && nombre > connus / 2;

  for (const cote of ['local', 'distant'] as const) {
    // Un fichier qui manque sur le poste serait supprimé sur le NAS, et inversement.
    const type = cote === 'local' ? 'supprimerDistant' : 'supprimerLocal';
    let manquants = actions.filter((action) => action.type === type).map((action) => action.chemin);
    if (!tropNombreux(manquants.length)) {
      continue;
    }
    const releve = cote === 'local' ? releveLocal : releveDistant;
    manquants = await sansLesDeplaces(contexte, cote, manquants, index, releve);
    if (tropNombreux(manquants.length)) {
      manquants = await sansLaCorbeille(contexte, manquants);
    }
    if (tropNombreux(manquants.length)) {
      return { cote, manquants: manquants.length, connus };
    }
  }
  return null;
}

/**
 * Vrai si tous les fichiers que l'index connaît, hors ordre des pages, sont à la corbeille : le côté
 * sans aucun fichier a été vidé par elle. Les `.order` sont retirés avec la dernière page, jamais rangés.
 */
export async function videParLaCorbeille(contexte: Contexte, index: SyncIndex): Promise<boolean> {
  const manquants = Object.keys(index.fichiers).filter((chemin) => nomDeBase(chemin) !== fichierOrdre);
  return manquants.length > 0 && (await sansLaCorbeille(contexte, manquants)).length === 0;
}

/** Retire les fichiers dont le contenu existe encore ailleurs du même côté. */
async function sansLesDeplaces(contexte: Contexte, cote: 'local' | 'distant', manquants: string[], index: SyncIndex, releve: Releve): Promise<string[]> {
  const tailles = new Set(manquants.map((chemin) => index.fichiers[chemin]?.[cote].taille));
  const presents = new Set<string>();
  for (const [chemin, entree] of releve) {
    if (entree.estDossier) {
      continue;
    }
    const connu = index.fichiers[chemin];
    if (connu !== undefined && memeTampon(entree, connu[cote])) {
      presents.add(connu.hash);
    } else if (tailles.has(entree.taille) && entree.taille <= tailleMaxDeFichier) {
      const lecture = cote === 'local' ? contexte.local.lireOctets(chemin) : contexte.distant.lire(chemin);
      // Illisible ou disparu entre-temps : il ne prouve rien.
      const octets = await lecture.catch(() => null);
      if (octets !== null) {
        presents.add((contexte.empreinte ?? sha256)(octets));
      }
    }
  }
  return manquants.filter((chemin) => !presents.has(index.fichiers[chemin]?.hash ?? ''));
}

/** Retire les fichiers qui sont dans la corbeille, du poste ou du NAS : une suppression faite dans l'application. */
async function sansLaCorbeille(contexte: Contexte, manquants: string[]): Promise<string[]> {
  let restants = manquants;
  const corbeilles = [
    { stockage: stockageLocal(contexte.local), existe: (chemin: string) => contexte.local.infos(chemin) },
    { stockage: stockageDistant(contexte.distant), existe: (chemin: string) => contexte.distant.infos(chemin) },
  ];
  for (const { stockage, existe } of corbeilles) {
    for (const { entree, nom, cheminOrigine } of await listerCorbeille(stockage)) {
      const gardes: string[] = [];
      for (const chemin of restants) {
        const dansLEntree =
          estDansDossier(chemin, cheminOrigine) && (await existe(joindreChemins(dossierCorbeille, entree, nom) + chemin.slice(cheminOrigine.length))) !== null;
        if (!dansLEntree) {
          gardes.push(chemin);
        }
      }
      restants = gardes;
    }
  }
  return restants;
}

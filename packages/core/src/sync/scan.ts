import { LocalFsError } from '../fs/local-fs';
import type { LocalFs } from '../fs/local-fs';
import { dossierParent, joindreChemins, verifierCheminRelatif } from '../fs/paths';
import { RemoteFsError } from '../fs/remote-fs';
import type { RemoteFs } from '../fs/remote-fs';

/** Un fichier ou un dossier relevé d'un côté, chemin relatif à la racine du vault. */
export interface ScanEntry {
  estDossier: boolean;
  modifieLe: number;
  taille: number;
}

export type Releve = Map<string, ScanEntry>;

/** Nom du verrou d'une page sur le NAS (voir lock.ts). */
export const nomDuVerrou = '.lock';

/**
 * Corbeille (J10, `trash/trash.ts`) : celle du poste n'est qu'un passage, celle du NAS ne descend
 * jamais sur le poste. Elle passe de l'une à l'autre par `transfererCorbeille`, pas par la sync.
 */
const corbeille = '.trash';

/**
 * Ce que la sync ne transporte jamais : les verrous, qui n'ont de sens que sur
 * le NAS, les fichiers temporaires d'une écriture en cours (« .nom.xxxx.tmp »)
 * et la corbeille.
 */
export function estIgnore(chemin: string): boolean {
  const nom = chemin.slice(chemin.lastIndexOf('/') + 1);
  return nom === nomDuVerrou || /^\..+\.tmp$/.test(nom) || chemin === corbeille;
}

/** Relevé complet du vault local. Les noms que SMB refuserait sont mis de côté : ils ne peuvent pas partir sur le NAS. */
export async function releverLocal(fs: LocalFs): Promise<{ releve: Releve; refuses: string[] }> {
  const releve: Releve = new Map();
  const refuses: string[] = [];
  const parcourir = async (dossier: string): Promise<void> => {
    for (const entree of await listerSiPresent(() => fs.lister(dossier), dossier)) {
      const chemin = joindreChemins(dossier, entree.nom);
      if (verifierCheminRelatif(chemin) !== null) {
        refuses.push(chemin);
        continue;
      }
      if (estIgnore(chemin)) {
        continue;
      }
      releve.set(chemin, { estDossier: entree.estDossier, modifieLe: entree.modifieLe, taille: entree.taille });
      if (entree.estDossier) {
        await parcourir(chemin);
      }
    }
  };
  await parcourir('');
  return { releve, refuses };
}

/** Listages du NAS menés de front : le gain vient des allers-retours qui se chevauchent. */
const listagesSimultanes = 6;

/**
 * Relevé du vault sur le NAS, six dossiers à la fois. Avec `precedent` (relevé incrémental), un dossier sans
 * sous-dossier dont la date n'a pas changé n'est pas relisté : son contenu est repris tel quel. Le NAS change la
 * date d'un dossier quand on y crée, renomme ou retire une entrée (c'est ainsi que l'application écrit), pas quand
 * un autre outil réécrit un fichier sur place : le moteur refait donc un relevé complet de temps en temps, et avant
 * de croire à une absence.
 */
export async function releverDistant(fs: RemoteFs, precedent?: Releve): Promise<Releve> {
  const releve: Releve = new Map();
  const contenus = precedent === undefined ? null : contenuDesDossiersSansSousDossier(precedent);
  const aLister = [''];
  let enCours = 0;
  let echec: { erreur: unknown } | null = null;

  const lister = async (dossier: string): Promise<void> => {
    for (const entree of await listerSiPresent(() => fs.lister(dossier), dossier)) {
      const chemin = joindreChemins(dossier, entree.nom);
      if (verifierCheminRelatif(chemin) !== null || estIgnore(chemin)) {
        continue;
      }
      releve.set(chemin, { estDossier: entree.estDossier, modifieLe: entree.modifieLe, taille: entree.taille });
      if (!entree.estDossier) {
        continue;
      }
      const connus = contenus?.get(chemin);
      // Date à 0 : le NAS ne la donne pas, elle ne prouve rien.
      if (connus !== undefined && entree.modifieLe > 0 && precedent?.get(chemin)?.modifieLe === entree.modifieLe) {
        for (const [fichier, connu] of connus) {
          releve.set(fichier, { ...connu });
        }
      } else {
        aLister.push(chemin);
      }
    }
  };

  await new Promise<void>((resoudre, rejeter) => {
    const avancer = (): void => {
      while (echec === null && enCours < listagesSimultanes && aLister.length > 0) {
        enCours++;
        lister(aLister.shift()!).then(
          () => {
            enCours--;
            avancer();
          },
          (erreur: unknown) => {
            enCours--;
            echec ??= { erreur };
            avancer();
          },
        );
      }
      // On attend les listages partis avant d'échouer : aucun ne doit rester en vol quand la session se ferme.
      if (enCours === 0) {
        if (echec !== null) {
          rejeter(echec.erreur);
        } else if (aLister.length === 0) {
          resoudre();
        }
      }
    };
    avancer();
  });
  // Ordre stable, quel que soit l'ordre d'arrivée des réponses.
  return new Map([...releve].sort(([a], [b]) => (a < b ? -1 : 1)));
}

/** Pour chaque dossier du relevé qui n'a pas de sous-dossier, les fichiers qu'il contenait. */
function contenuDesDossiersSansSousDossier(releve: Releve): Map<string, [string, ScanEntry][]> {
  const contenus = new Map<string, [string, ScanEntry][]>();
  for (const [chemin, entree] of releve) {
    if (entree.estDossier) {
      contenus.set(chemin, []);
    }
  }
  const avecSousDossier = new Set<string>();
  for (const [chemin, entree] of releve) {
    const parent = dossierParent(chemin);
    if (entree.estDossier) {
      avecSousDossier.add(parent);
    } else {
      contenus.get(parent)?.push([chemin, entree]);
    }
  }
  for (const dossier of avecSousDossier) {
    contenus.delete(dossier);
  }
  return contenus;
}

/**
 * Un sous-dossier renommé ou supprimé pendant le relevé est simplement sauté :
 * son nouvel emplacement est relevé ailleurs, ou au cycle suivant.
 */
async function listerSiPresent<T>(lister: () => Promise<T[]>, dossier: string): Promise<T[]> {
  try {
    return await lister();
  } catch (erreur) {
    const disparu = (erreur instanceof LocalFsError || erreur instanceof RemoteFsError) && erreur.code === 'introuvable';
    if (disparu && dossier !== '') {
      return [];
    }
    throw erreur;
  }
}

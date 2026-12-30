import type { LocalFs } from '../fs/local-fs';
import { dossierParent, joindreChemins } from '../fs/paths';
import { RemoteFsError } from '../fs/remote-fs';
import type { RemoteFs } from '../fs/remote-fs';

export const dossierCorbeille = '.trash';

/** Une corbeille, sur le poste ou sur le NAS. Chemins relatifs à la racine du vault. */
export interface TrashStorage {
  /** Contenu direct d'un dossier, vide s'il n'existe pas. */
  lister(chemin: string): Promise<{ nom: string; estDossier: boolean; taille: number }[]>;
  lire(chemin: string): Promise<Uint8Array>;
  /** Écrit un fichier, dossiers parents créés. */
  ecrire(chemin: string, octets: Uint8Array): Promise<void>;
  /** Crée un dossier et ses parents. Sans effet s'il existe. */
  creerDossier(chemin: string): Promise<void>;
  /** Supprime un fichier ou un dossier et tout son contenu. Sans effet s'il n'existe pas. */
  supprimerTout(chemin: string): Promise<void>;
}

export function stockageLocal(fs: LocalFs): TrashStorage {
  return {
    lister: async (chemin) => ((await fs.infos(chemin))?.estDossier === true ? fs.lister(chemin) : []),
    lire: (chemin) => fs.lireOctets(chemin),
    ecrire: async (chemin, octets) => {
      await fs.creerDossier(dossierParent(chemin));
      await fs.ecrireOctets(chemin, octets);
    },
    creerDossier: (chemin) => fs.creerDossier(chemin),
    supprimerTout: async (chemin) => {
      if ((await fs.infos(chemin)) !== null) {
        await fs.supprimer(chemin);
      }
    },
  };
}

export function stockageDistant(fs: RemoteFs): TrashStorage {
  const lister = async (chemin: string) => {
    try {
      return await fs.lister(chemin);
    } catch (erreur) {
      if (erreur instanceof RemoteFsError && erreur.code === 'introuvable') {
        return [];
      }
      throw erreur;
    }
  };
  // Le NAS ne supprime qu'un dossier vide : on vide d'abord, en profondeur.
  const supprimerTout = async (chemin: string): Promise<void> => {
    const infos = await fs.infos(chemin);
    if (infos === null) {
      return;
    }
    if (infos.estDossier) {
      for (const enfant of await lister(chemin)) {
        await supprimerTout(joindreChemins(chemin, enfant.nom));
      }
    }
    await fs.supprimer(chemin);
  };
  return {
    lister,
    lire: (chemin) => fs.lire(chemin),
    ecrire: async (chemin, octets) => {
      await fs.creerDossier(dossierParent(chemin));
      await fs.ecrire(chemin, octets);
    },
    creerDossier: (chemin) => fs.creerDossier(chemin),
    supprimerTout,
  };
}

import { LocalFsError } from '../fs/local-fs';
import type { LocalFs } from '../fs/local-fs';
import { dossierParent, joindreChemins, nomDeBase } from '../fs/paths';
import { estErreurDeSession, tailleMaxDeFichier } from '../fs/remote-fs';
import type { RemoteFs } from '../fs/remote-fs';
import { dossierCorbeille, stockageLocal, stockageDistant } from './storage';
import type { TrashStorage } from './storage';
import { fichierMetaCorbeille } from './meta';
import { listerCorbeille, exigerEntree } from './entries';

/**
 * Copie une entrée de la corbeille du NAS dans celle du poste, en passant par
 * un dossier caché que listages et transferts ignorent, puis la retire du
 * NAS. Elle se restaure ensuite comme une entrée du poste.
 *
 * Un fichier trop gros pour être lu reste sur le NAS, et l'entrée du NAS avec
 * lui. Rend ces fichiers, en chemins relatifs à l'entrée.
 */
export async function rapatrierEntree(fs: LocalFs, distant: RemoteFs, entree: string): Promise<string[]> {
  const nas = stockageDistant(distant);
  await exigerEntree(nas, entree);
  const destination = joindreChemins(dossierCorbeille, entree);
  if ((await fs.infos(destination)) !== null) {
    throw new LocalFsError('existe_deja', 'Cet élément est déjà dans la corbeille du poste.');
  }
  const provisoire = joindreChemins(dossierCorbeille, `.${entree}.rapatriement`);
  const poste = stockageLocal(fs);
  await poste.supprimerTout(provisoire);
  const dossier = joindreChemins(dossierCorbeille, entree);
  const laisses: string[] = [];
  await copier(nas, dossier, poste, provisoire, (chemin) => void laisses.push(chemin.slice(dossier.length + 1)));
  await fs.renommer(provisoire, destination);
  if (laisses.length === 0) {
    await nas.supprimerTout(dossier);
  }
  return laisses;
}

/**
 * Dépose les entrées de la corbeille du poste dans celle du NAS, puis les
 * retire du poste. Le contenu part d'abord, la description en dernier : sur
 * le NAS, une entrée coupée en route n'est pas complète et sera réécrite au
 * cycle suivant. Rend le nombre d'entrées transférées.
 *
 * Avec `surEchec`, une entrée que le NAS refuse (nom interdit par SMB) reste sur le poste, est
 * signalée, et les autres partent quand même. Une session perdue arrête toujours le transfert.
 */
export async function transfererCorbeille(fs: LocalFs, distant: RemoteFs, surEchec?: (entree: string, erreur: unknown) => void): Promise<number> {
  const poste = stockageLocal(fs);
  const nas = stockageDistant(distant);
  let transferees = 0;
  for (const lue of await listerCorbeille(poste)) {
    const dossier = joindreChemins(dossierCorbeille, lue.entree);
    try {
      await copier(poste, joindreChemins(dossier, lue.nom), nas, joindreChemins(dossier, lue.nom));
      await nas.ecrire(joindreChemins(dossier, fichierMetaCorbeille), await poste.lire(joindreChemins(dossier, fichierMetaCorbeille)));
      await poste.supprimerTout(dossier);
      transferees++;
    } catch (erreur) {
      if (surEchec === undefined || estErreurDeSession(erreur)) {
        throw erreur;
      }
      surEchec(lue.entree, erreur);
    }
  }
  return transferees;
}

/** Copie un fichier ou un dossier d'une corbeille à l'autre. Les verrous et fichiers temporaires restent où ils sont. */
async function copier(source: TrashStorage, depuis: string, cible: TrashStorage, vers: string, laisser?: (chemin: string) => void): Promise<void> {
  const parent = await source.lister(dossierParent(depuis));
  const element = parent.find((candidat) => candidat.nom === nomDeBase(depuis));
  if (element === undefined) {
    return;
  }
  if (!element.estDossier) {
    if (laisser !== undefined && element.taille > tailleMaxDeFichier) {
      laisser(depuis);
      return;
    }
    await cible.ecrire(vers, await source.lire(depuis));
    return;
  }
  await cible.creerDossier(vers);
  for (const enfant of await source.lister(depuis)) {
    if (enfant.nom === '.lock' || /^\..+\.tmp$/.test(enfant.nom)) {
      continue;
    }
    await copier(source, joindreChemins(depuis, enfant.nom), cible, joindreChemins(vers, enfant.nom), laisser);
  }
}

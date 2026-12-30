import { dossierParent, joindreChemins } from '../fs/paths';
import { tailleMaxDeFichier } from '../fs/remote-fs';
import type { RemoteFs } from '../fs/remote-fs';
import type { VaultContext } from '../vault/context';
import { exigerEntree } from './entries';
import { destinationDUnFichier, restaurerEntree } from './restore';
import { dossierCorbeille, stockageDistant, stockageLocal } from './storage';
import { rapatrierEntree } from './transfer';

/**
 * Restaure une entrée de la corbeille du NAS. Elle est rapatriée puis restaurée
 * comme une entrée du poste. Un fichier trop gros pour passer par le poste est
 * déplacé sur le NAS même, à sa place restaurée ; si elle y est prise, il
 * reste dans l'entrée.
 */
export async function restaurerDepuisLeNas(contexte: VaultContext, distant: RemoteFs, entree: string): Promise<{ chemin: string; id: string | null }> {
  const nas = stockageDistant(distant);
  const lue = await exigerEntree(nas, entree);
  const dossier = joindreChemins(dossierCorbeille, entree);

  if (lue.nature !== 'page' && ((await distant.infos(joindreChemins(dossier, lue.nom)))?.taille ?? 0) > tailleMaxDeFichier) {
    const chemin = await destinationDUnFichier(contexte, lue, async (cible) => (await nas.lister(cible)).map((element) => element.nom));
    if (await deplacer(distant, joindreChemins(dossier, lue.nom), chemin)) {
      await nas.supprimerTout(dossier);
    }
    return { chemin, id: null };
  }

  const laisses = await rapatrierEntree(contexte.fs, distant, entree);
  let restauree: { chemin: string; id: string | null };
  try {
    restauree = await restaurerEntree(contexte, entree);
  } catch (erreur) {
    // L'entrée du NAS est restée complète : la copie partielle du poste ne doit pas la masquer.
    if (laisses.length > 0) {
      await stockageLocal(contexte.fs).supprimerTout(dossier);
    }
    throw erreur;
  }
  let tousDeplaces = laisses.length > 0;
  for (const relatif of laisses) {
    const chemin = joindreChemins(restauree.chemin, relatif.slice(lue.nom.length + 1));
    tousDeplaces = (await deplacer(distant, joindreChemins(dossier, relatif), chemin)) && tousDeplaces;
  }
  if (tousDeplaces) {
    await nas.supprimerTout(dossier);
  }
  return restauree;
}

/** Déplace un fichier sur le NAS sans rien écraser. Faux si la place est prise. */
async function deplacer(distant: RemoteFs, depuis: string, vers: string): Promise<boolean> {
  const parent = dossierParent(vers);
  if (parent !== '') {
    await distant.creerDossier(parent);
  }
  if ((await distant.infos(vers)) !== null) {
    return false;
  }
  await distant.renommer(depuis, vers);
  return true;
}

import type { LocalFs } from '../fs/local-fs';
import { dossierParent, joindreChemins, nomDeBase } from '../fs/paths';
import { nomLibre } from '../page/naming';
import { analyserPage } from '../page/page-file';
import { cheminDeMemoValide } from '../memos/memos';
import { fichierPage } from '../page/types';
import { dossierAssets, estFichierJoint } from '../vault/assets';
import { VaultError } from '../vault/context';
import type { VaultContext } from '../vault/context';
import { chargerPage, idsDesEnfants, nomsPris } from '../vault/operations';
import type { PageLocation } from '../vault/operations';
import { ecrireOrdre, lireOrdre } from '../vault/order';
import { dossierCorbeille } from './storage';
import { fichierMetaCorbeille, horodatage, ecrireMeta } from './meta';
import type { TrashEntry } from './meta';

/** Met une page et toute sa descendance dans la corbeille du poste. Rend le parent qu'elle quitte. */
export async function mettreALaCorbeille(contexte: VaultContext, chemin: string): Promise<PageLocation> {
  const { fs } = contexte;
  const { meta } = await chargerPage(fs, chemin);
  const parent = dossierParent(chemin);
  const soeurs = await idsDesEnfants(fs, parent);
  const rang = soeurs.indexOf(meta.id);
  await deposer(contexte, chemin, {
    nature: 'page',
    titre: meta.titre,
    id: meta.id,
    parentId: parent === '' ? null : await idDePage(fs, parent),
    suivantId: rang === -1 ? null : (soeurs[rang + 1] ?? null),
    precedentId: rang <= 0 ? null : (soeurs[rang - 1] ?? null),
    rang: rang === -1 ? null : rang,
  });
  const ordre = await lireOrdre(fs, parent);
  if (ordre.includes(meta.id)) {
    await ecrireOrdre(fs, parent, ordre.filter((id) => id !== meta.id));
  }
  return { chemin: parent, id: meta.id };
}

/**
 * Met un fichier joint (image ou PDF) du dossier `assets/` d'une page dans la corbeille du poste
 * (fichier inutilisé). Il y est de nature « image » : il revient de même dans le dossier `assets/` de sa page.
 */
export async function mettreFichierJointALaCorbeille(contexte: VaultContext, chemin: string): Promise<void> {
  const { fs } = contexte;
  const assets = dossierParent(chemin);
  if (nomDeBase(assets) !== dossierAssets || !estFichierJoint(chemin) || (await fs.infos(chemin))?.estDossier !== false) {
    throw new VaultError('introuvable', 'Ce fichier est introuvable.');
  }
  const page = dossierParent(assets);
  await deposer(contexte, chemin, {
    nature: 'image',
    titre: nomDeBase(chemin),
    id: null,
    parentId: page === '' ? null : await idDePage(fs, page),
    suivantId: null,
    precedentId: null,
    rang: null,
  });
}

/** Met l'audio d'un mémo vocal à la corbeille : transcrit (accepté) ou écarté sans transcription. */
export async function mettreMemoALaCorbeille(contexte: VaultContext, chemin: string, titre: string): Promise<void> {
  if (!cheminDeMemoValide(chemin) || (await contexte.fs.infos(chemin))?.estDossier !== false) {
    throw new VaultError('introuvable', 'Ce mémo est introuvable.');
  }
  await deposer(contexte, chemin, { nature: 'memo', titre, id: null, parentId: null, suivantId: null, precedentId: null, rang: null });
}

/**
 * Range un dossier de page ou une image dans une nouvelle entrée. La
 * description est écrite avant le déplacement : une entrée sans son élément
 * (arrêt entre les deux) n'est jamais prise pour complète, et l'élément ne se
 * retrouve jamais dans la corbeille sans description.
 */
async function deposer(contexte: VaultContext, chemin: string, description: Omit<TrashEntry, 'entree' | 'nom' | 'cheminOrigine' | 'supprimeLe'>): Promise<void> {
  const { fs } = contexte;
  const maintenant = contexte.maintenant();
  const nom = nomDeBase(chemin);
  await fs.creerDossier(dossierCorbeille);
  const entree = nomLibre(`${horodatage(maintenant)} ${nom}`, await nomsPris(fs, dossierCorbeille));
  const dossier = joindreChemins(dossierCorbeille, entree);
  await fs.creerDossier(dossier);
  await fs.ecrireTexte(
    joindreChemins(dossier, fichierMetaCorbeille),
    ecrireMeta({ ...description, entree, nom, cheminOrigine: chemin, supprimeLe: new Date(maintenant).toISOString() }),
  );
  await fs.renommer(chemin, joindreChemins(dossier, nom));
}

export async function idDePage(fs: LocalFs, dossier: string): Promise<string | null> {
  const chemin = joindreChemins(dossier, fichierPage);
  if ((await fs.infos(chemin)) === null) {
    return null;
  }
  return analyserPage(await fs.lireTexte(chemin)).meta?.id ?? null;
}

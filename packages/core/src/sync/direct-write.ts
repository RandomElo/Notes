import { joindreChemins } from '../fs/paths';
import { RemoteAsLocalFs } from '../fs/remote-as-local';
import type { RemoteFs } from '../fs/remote-fs';
import { versOctets, versTexte } from '../fs/utf8';
import { lireValeurs } from '../page/database';
import { assemblerPage, decouperPage } from '../page/front-matter';
import type { FrontMatterChanges } from '../page/front-matter';
import type { LocalFs } from '../fs/local-fs';
import { genererId } from '../page/id';
import { cleDeNom, longueurMaxNom, nomDeDossier, nomLibre, verifierTitre } from '../page/naming';
import { analyserPage, cheminDuFichierPage, modifierMetaDansTexte, texteDePageNeuve } from '../page/page-file';
import { VaultError } from '../vault/context';
import { idsDesEnfants } from '../vault/operations';
import type { PageLocation } from '../vault/operations';
import { fichierOrdre, lireOrdre } from '../vault/order';
import type { LockManager } from './lock';

/*
 * Écriture depuis le téléphone (docs/spec/sync.md, « Écriture depuis Android ») : pas
 * de copie modifiée en attente, chaque modification va directement sur le
 * NAS, sous le verrou de la page, appliquée à la version fraîchement relue.
 * Le cache n'est mis à jour qu'une fois le NAS écrit. Le téléphone ne peut
 * donc pas créer de conflit.
 */

export interface DirectWriteContext {
  /** Le dossier du vault sur le NAS, vu comme une racine. */
  distant: RemoteFs;
  /** Verrous de ce téléphone. Une page déjà tenue (saisie en cours) le reste après l'écriture. */
  verrous: LockManager;
  maintenant(): number;
  /** Recopie dans le cache un fichier que l'on vient d'écrire ou de relire sur le NAS. */
  copierDansLeCache(chemin: string, contenu: Uint8Array): Promise<void>;
}

export type DirectWriteResult =
  /** `texte` : le fichier tel qu'il est maintenant sur le NAS. */
  | { ok: true; ecrit: boolean; texte: string }
  /** Un autre appareil édite la page. */
  | { ok: false; raison: 'verrou'; nom: string }
  /** La page a changé sur le NAS depuis son affichage : rien n'est écrit, le cache a la nouvelle version. */
  | { ok: false; raison: 'changee'; texte: string }
  | { ok: false; raison: 'introuvable' };

export interface PageChange {
  /** Le corps sur lequel l'opération a été préparée (celui affiché), ou null pour l'appliquer à ce qu'il y a. */
  corpsAttendu: string | null;
  /** Rend le nouveau corps, ou null pour ne rien écrire. */
  operation: (corps: string) => string | null;
  /** Changements de l'en-tête (icône de la page), appliqués en plus. */
  meta?: FrontMatterChanges;
  /**
   * Une valeur d'une ligne de base de données (docs/spec/base-de-donnees.md), mêlée aux valeurs lues sous le verrou :
   * une autre valeur changée entre-temps n'est pas écrasée. null retire la valeur.
   */
  valeurDeBase?: { champ: string; valeur: string | null };
}

/**
 * Applique une modification au corps d'une page, sur le NAS : verrou,
 * relecture, application, écriture, cache, déverrouillage. Échoue avec
 * l'erreur du NAS s'il ne répond pas, sans rien avoir changé.
 */
export async function modifierPageSurLeNas(contexte: DirectWriteContext, page: string, { corpsAttendu, operation, meta, valeurDeBase }: PageChange): Promise<DirectWriteResult> {
  const { distant, verrous } = contexte;
  const fichier = cheminDuFichierPage(page);
  const infos = await distant.infos(fichier);
  if (infos === null || infos.estDossier) {
    return { ok: false, raison: 'introuvable' };
  }
  const dejaTenu = verrous.pagesTenues().includes(page);
  if (!dejaTenu) {
    const prise = await verrous.prendre(page);
    if (!prise.ok) {
      return { ok: false, raison: 'verrou', nom: prise.nom };
    }
  }
  try {
    const octets = await distant.lire(fichier);
    const texte = versTexte(octets);
    const morceaux = decouperPage(texte);
    if (corpsAttendu !== null && morceaux.corps !== corpsAttendu) {
      await contexte.copierDansLeCache(fichier, octets);
      return { ok: false, raison: 'changee', texte };
    }
    const corps = operation(morceaux.corps) ?? morceaux.corps;
    let modifie =
      corps === morceaux.corps
        ? texte
        : assemblerPage({
            ...morceaux,
            corps,
            apresFermeture: morceaux.apresFermeture === '' && corps !== '' ? morceaux.finDeLigne : morceaux.apresFermeture,
          });
    if (meta !== undefined) {
      modifie = modifierMetaDansTexte(modifie, meta);
    }
    if (valeurDeBase !== undefined) {
      const valeurs = { ...lireValeurs(morceaux.enTete) };
      if (valeurDeBase.valeur === null) {
        delete valeurs[valeurDeBase.champ];
      } else {
        valeurs[valeurDeBase.champ] = valeurDeBase.valeur;
      }
      modifie = modifierMetaDansTexte(modifie, { valeurs });
    }
    if (modifie === texte) {
      return { ok: true, ecrit: false, texte };
    }
    const nouveau = modifierMetaDansTexte(modifie, { modifieLe: new Date(contexte.maintenant()).toISOString() });
    const ecrits = versOctets(nouveau);
    await distant.ecrire(fichier, ecrits);
    await contexte.copierDansLeCache(fichier, ecrits);
    return { ok: true, ecrit: true, texte: nouveau };
  } finally {
    if (!dejaTenu) {
      // Un verrou qu'on n'arrive pas à retirer (coupure) périme seul en 90 s.
      await verrous.relacher(page).catch(() => undefined);
    }
  }
}

/**
 * Crée une page simple sur le NAS (docs/spec/android.md), avec les mêmes règles que sur
 * le desktop (nom du dossier, page en dernier dans l'ordre du parent), puis
 * la recopie dans le cache avec l'ordre du parent. Le NAS n'est interrogé que
 * pour l'essentiel (parent, noms pris, ordre) : les pages sœurs se lisent dans
 * le cache, qui les a toutes, au lieu d'ouvrir chacune sur le NAS. `corps` :
 * ce qui a été écrit dans la page pendant qu'elle attendait le NAS sur le
 * téléphone (choix d'Eloi, 2026-10-11).
 *
 * `id` : identifiant tiré à l'avance. L'appel peut alors être refait après une
 * coupure sans doublon : une page de cet identifiant sous le parent est
 * reprise telle qu'elle est, et un dossier resté sans `page.md` est terminé.
 * Rend aussi le corps que la page a sur le NAS.
 */
export async function creerPageSurLeNas(
  contexte: DirectWriteContext & { octetsAleatoires(taille: number): Uint8Array; cache: LocalFs },
  demande: { parent: string; titre: string; modeListe: boolean; corps?: string; id?: string },
): Promise<PageLocation & { corps: string }> {
  const { distant } = contexte;
  const refus = verifierTitre(demande.titre);
  if (refus !== null) {
    throw new VaultError('titre_invalide', refus);
  }
  const titre = demande.titre.trim();
  if (demande.parent !== '' && (await distant.infos(cheminDuFichierPage(demande.parent))) === null) {
    throw new VaultError('introuvable', `Page parente introuvable : ${demande.parent}`);
  }
  const entrees = await distant.lister(demande.parent);
  const homonymes = entrees.filter((entree) => entree.estDossier && estHomonyme(entree.nom, nomDeDossier(titre))).map((entree) => entree.nom);
  const reprise = demande.id === undefined ? null : await chercherLaPage(distant, demande.parent, entrees, homonymes, demande.id);
  const id = demande.id ?? genererId(contexte.maintenant(), contexte.octetsAleatoires(10));

  let chemin: string;
  let page: Uint8Array;
  if (reprise !== null) {
    ({ chemin, octets: page } = reprise);
  } else {
    const abandonne = demande.id === undefined ? null : await dossierInacheve(distant, demande.parent, homonymes);
    chemin = joindreChemins(demande.parent, abandonne ?? nomLibre(nomDeDossier(titre), entrees.map((entree) => entree.nom)));
    const date = new Date(contexte.maintenant()).toISOString();
    const neuve = texteDePageNeuve({ id, titre, creeLe: date, modifieLe: date }, demande.corps ?? '');
    page = versOctets(demande.modeListe ? modifierMetaDansTexte(neuve, { mode: 'todo' }) : neuve);
    await distant.creerDossier(chemin);
    await distant.ecrire(cheminDuFichierPage(chemin), page);
  }
  const ordre = await ajouterALOrdre(contexte, demande.parent, id);
  await contexte.copierDansLeCache(cheminDuFichierPage(chemin), page);
  if (ordre !== null) {
    await contexte.copierDansLeCache(joindreChemins(demande.parent, fichierOrdre), ordre);
  }
  return { chemin, id, corps: analyserPage(versTexte(page)).corps };
}

/** « Nom », « Nom 2 », « Nom 3 »... : les noms qu'une création a pu donner au dossier (`nomLibre`). */
function estHomonyme(nom: string, voulu: string): boolean {
  if (cleDeNom(nom) === cleDeNom(voulu)) {
    return true;
  }
  const sansNumero = nom.replace(/ \d+$/, '');
  if (sansNumero === nom) {
    return false;
  }
  // Un nom trop long est raccourci pour laisser la place au numéro.
  return cleDeNom(sansNumero) === cleDeNom(voulu) || ([...nom].length >= longueurMaxNom - 1 && cleDeNom(voulu).startsWith(cleDeNom(sansNumero)));
}

/**
 * La page de cet identifiant déjà créée sous le parent. Les dossiers au nom
 * attendu d'abord ; tous les autres seulement si l'ordre du parent la connaît
 * (renommée entre-temps).
 */
async function chercherLaPage(distant: RemoteFs, parent: string, entrees: readonly { nom: string; estDossier: boolean }[], homonymes: string[], id: string): Promise<{ chemin: string; octets: Uint8Array } | null> {
  const parmi = async (noms: string[]) => {
    for (const nom of noms) {
      const chemin = joindreChemins(parent, nom);
      if ((await distant.infos(cheminDuFichierPage(chemin))) === null) {
        continue;
      }
      const octets = await distant.lire(cheminDuFichierPage(chemin));
      if (analyserPage(versTexte(octets)).meta?.id === id) {
        return { chemin, octets };
      }
    }
    return null;
  };
  const trouvee = await parmi(homonymes);
  if (trouvee !== null || !entrees.some((entree) => entree.nom === fichierOrdre) || !(await lireOrdre(new RemoteAsLocalFs(distant), parent)).includes(id)) {
    return trouvee;
  }
  return parmi(entrees.filter((entree) => entree.estDossier && !homonymes.includes(entree.nom)).map((entree) => entree.nom));
}

/** Un dossier au nom attendu, resté vide (ou avec le seul fichier temporaire d'une écriture coupée). */
async function dossierInacheve(distant: RemoteFs, parent: string, homonymes: string[]): Promise<string | null> {
  for (const nom of homonymes) {
    const contenu = await distant.lister(joindreChemins(parent, nom));
    if (contenu.every((entree) => !entree.estDossier && entree.nom.startsWith('.') && entree.nom.endsWith('.tmp'))) {
      return nom;
    }
  }
  return null;
}

/**
 * Met la page en dernier dans l'ordre du parent, sous le verrou du parent. Un
 * parent tenu par un autre appareil garde son ordre : la page existe quand
 * même, null.
 */
async function ajouterALOrdre(contexte: DirectWriteContext & { cache: LocalFs }, parent: string, id: string): Promise<Uint8Array | null> {
  const { distant, verrous } = contexte;
  const dejaTenu = verrous.pagesTenues().includes(parent);
  if (!dejaTenu && !(await verrous.prendre(parent)).ok) {
    return null;
  }
  try {
    const fichier = joindreChemins(parent, fichierOrdre);
    const present = (await distant.infos(fichier)) !== null;
    const ordreDuNas = present ? await lireOrdre(new RemoteAsLocalFs(distant), parent) : [];
    if (ordreDuNas.includes(id)) {
      return await distant.lire(fichier);
    }
    const ordreDuCache = await idsDesEnfants(contexte.cache, parent).catch(() => []);
    const ids = [...ordreDuNas, ...ordreDuCache.filter((autre) => autre !== id && !ordreDuNas.includes(autre)), id];
    const ordre = versOctets(`${ids.join('\n')}\n`);
    await distant.ecrire(fichier, ordre);
    return ordre;
  } finally {
    if (!dejaTenu) {
      await verrous.relacher(parent).catch(() => undefined);
    }
  }
}

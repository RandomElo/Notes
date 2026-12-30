import { RemoteAsLocalFs, analyserPage, cheminDuFichierPage, dossierParent, joindreChemins, modifierPageSurLeNas, nomDeBase, nomDuFichierDeConflit, nomLibre, trouverPageParId, verifierCheminRelatif, versOctets, versTexte } from '@notes/core';
import type { DirectWriteContext } from '@notes/core';

/*
 * Journal de secours (docs/spec/android.md, « Écriture sur le NAS ») : une
 * modification est écrite dans les fichiers de l'application, hors du cache,
 * avant de partir sur le NAS, et y reste tant que le NAS ne l'a pas. Une
 * application fermée trop vite l'envoie à la réouverture. Si la page a changé
 * entre-temps, la version du téléphone est mise à côté : rien n'est écrasé. Une
 * page renommée ou déplacée est suivie par son identifiant.
 */

export const fichierDuJournal = 'journal-de-secours.json';

export const messageGardee = 'Le NAS ne répond pas : la modification est gardée sur le téléphone et partira dès qu’il répondra.';

export function messageDeVerrou(nom: string): string {
  return `${nom === '' ? 'Un autre appareil' : `« ${nom} »`} modifie cette page. Ta modification est gardée sur le téléphone et partira quand il l’aura quittée.`;
}

export interface EntreeDeSecours {
  /** Dossier de la page. */
  page: string;
  /** Identifiant de la page, pour ne pas écrire dans une autre qui aurait pris sa place. */
  id: string | null;
  /** Corps sur lequel la modification a été préparée. */
  corpsVu: string;
  /** Versions dont l'envoi a commencé sans être confirmé : le NAS peut les avoir, elles viennent d'ici. */
  envois: string[];
  /** La dernière version du téléphone. */
  corps: string;
  date: number;
}

export interface StockageDuJournal {
  lire(chemin: string): Promise<string | null>;
  ecrire(chemin: string, texte: string): Promise<void>;
}

export class JournalDeSecours {
  private pages = new Map<string, EntreeDeSecours>();
  private chargement: Promise<void> | null = null;
  /** Les écritures du fichier, une à la fois et dans l'ordre. */
  private file: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly stockage: StockageDuJournal,
    private readonly maintenant: () => number,
    private readonly auChangement: () => void = () => undefined,
  ) {}

  /**
   * Lit le fichier, une seule fois. Illisible en tout ou partie, il est gardé à
   * côté. Une lecture ratée lève et sera refaite : rien n'est réécrit avant.
   */
  charger(): Promise<void> {
    this.chargement ??= (async () => {
      const texte = await this.stockage.lire(fichierDuJournal);
      if (texte === null) {
        return;
      }
      const { entrees, abime } = lireEntrees(texte);
      // Lu tard (après une lecture ratée) : ce qui a été noté depuis gagne, l'ancien fichier est gardé à côté.
      if (abime || entrees.some((entree) => this.pages.has(entree.page))) {
        const date = new Date(this.maintenant()).toISOString().replace(/[:.]/g, '-');
        await this.stockage.ecrire(fichierDuJournal.replace('.json', `.illisible-${date}.json`), texte);
      }
      // La dernière entrée d'une page gagne.
      const notees = new Set(this.pages.keys());
      for (const entree of entrees) {
        if (!notees.has(entree.page)) {
          this.pages.set(entree.page, entree);
        }
      }
      this.auChangement();
    })().catch((erreur: unknown) => {
      this.chargement = null;
      throw erreur;
    });
    return this.chargement;
  }

  entree(page: string): EntreeDeSecours | null {
    return this.pages.get(page) ?? null;
  }

  entrees(): EntreeDeSecours[] {
    return [...this.pages.values()];
  }

  /** Garde une modification. Une page qui en a déjà une garde son corps vu et prend le nouveau corps. */
  noter(page: string, id: string | null, corpsVu: string, corps: string): Promise<void> {
    const avant = this.pages.get(page);
    this.pages.set(page, avant === undefined ? { page, id, corpsVu, envois: [], corps, date: this.maintenant() } : { ...avant, corps, date: this.maintenant() });
    return this.enregistrer();
  }

  /** L'envoi de cette version commence. */
  noterEnvoi(page: string, corps: string): Promise<void> {
    const entree = this.pages.get(page);
    if (entree === undefined || entree.envois.includes(corps)) {
      return this.file.then(() => undefined);
    }
    this.pages.set(page, { ...entree, envois: [...entree.envois, corps].slice(-20) });
    return this.enregistrer();
  }

  /** Le NAS a cette version : l'entrée s'efface, sauf si une modification plus récente attend. */
  confirmer(page: string, corps: string): Promise<void> {
    const entree = this.pages.get(page);
    if (entree === undefined) {
      return Promise.resolve();
    }
    if (entree.corps === corps) {
      this.pages.delete(page);
    } else {
      this.pages.set(page, { ...entree, corpsVu: corps, envois: [] });
    }
    return this.enregistrer();
  }

  /** La page a changé de dossier : son entrée la suit, sauf si une autre attend déjà là-bas. */
  async deplacer(page: string, vers: string): Promise<boolean> {
    const entree = this.pages.get(page);
    if (entree === undefined || this.pages.has(vers)) {
      return false;
    }
    this.pages.delete(page);
    this.pages.set(vers, { ...entree, page: vers });
    // Un disque qui refuse n'empêche pas l'envoi.
    await this.enregistrer().catch(() => undefined);
    return true;
  }

  /** Efface cette entrée, si rien n'a été noté depuis sur sa page. */
  retirer(entree: EntreeDeSecours): Promise<void> {
    if (this.pages.get(entree.page)?.corps !== entree.corps) {
      return Promise.resolve();
    }
    this.pages.delete(entree.page);
    return this.enregistrer();
  }

  private enregistrer(): Promise<void> {
    this.auChangement();
    const ecriture = this.file.then(async () => {
      await this.charger();
      await this.stockage.ecrire(fichierDuJournal, JSON.stringify(this.entrees()));
    });
    this.file = ecriture.catch(() => undefined);
    return ecriture;
  }
}

function lireEntrees(texte: string): { entrees: EntreeDeSecours[]; abime: boolean } {
  let brut: unknown;
  try {
    brut = JSON.parse(texte);
  } catch {
    return { entrees: [], abime: true };
  }
  if (!Array.isArray(brut)) {
    return { entrees: [], abime: true };
  }
  const entrees = brut.flatMap((element: unknown): EntreeDeSecours[] => {
    if (typeof element !== 'object' || element === null) {
      return [];
    }
    const { page, id, corpsVu, envois, corps, date } = element as Record<string, unknown>;
    if (typeof page !== 'string' || page === '' || verifierCheminRelatif(page) !== null || typeof corpsVu !== 'string' || typeof corps !== 'string') {
      return [];
    }
    return [
      {
        page,
        id: typeof id === 'string' ? id : null,
        corpsVu,
        envois: Array.isArray(envois) ? envois.filter((envoi): envoi is string => typeof envoi === 'string') : [],
        corps,
        date: typeof date === 'number' ? date : 0,
      },
    ];
  });
  return { entrees, abime: entrees.length !== brut.length };
}

export type IssueDuRejeu =
  /** Rien n'attendait pour cette page. */
  | { genre: 'rien' }
  | { genre: 'sur-le-nas' }
  /** Un autre appareil édite la page : l'entrée reste. */
  | { genre: 'verrou'; nom: string }
  /** La page a changé (`fichier` : sa version en conflit) ou disparu (`fichier` : une note à part). */
  | { genre: 'mise-de-cote'; fichier: string; disparue: boolean };

/**
 * Envoie ce qui attend pour une page, sous son verrou : le NAS a encore ce que
 * le téléphone a vu, on écrit ; il a déjà la nouvelle version, on efface ;
 * sinon la version du téléphone part à côté et la page n'est pas touchée.
 * Une page qui n'est plus à sa place est cherchée par son identifiant :
 * `surDeplacement` dit où l'entrée attend désormais.
 * Lève l'erreur du NAS s'il ne répond pas : l'entrée reste.
 */
export async function rejouerLEntree(
  contexte: DirectWriteContext,
  journal: JournalDeSecours,
  page: string,
  surDeplacement: (vers: string) => void = () => undefined,
): Promise<IssueDuRejeu> {
  let entree = journal.entree(page);
  if (entree === null) {
    return { genre: 'rien' };
  }
  // Le journal est sur le disque avant que quoi que ce soit parte ; un disque qui refuse n'empêche pas l'envoi.
  await journal.noterEnvoi(page, entree.corps).catch(() => undefined);
  let cible = page;
  if (entree.id !== null && !(await estEncoreLa(contexte, page, entree.id))) {
    const trouvee = await trouverPageParId(new RemoteAsLocalFs(contexte.distant), entree.id, dossierParent(page));
    if (trouvee === null) {
      return mettreDeCote(contexte, journal, entree, page, null);
    }
    cible = trouvee;
    if (await journal.deplacer(page, cible)) {
      entree = { ...entree, page: cible };
      surDeplacement(cible);
    }
  }
  const { corps: envoye, corpsVu, envois } = entree;
  const fichier = cheminDuFichierPage(cible);
  const nous = { changee: false };
  const resultat = await modifierPageSurLeNas(contexte, cible, {
    corpsAttendu: null,
    operation: (corps) => {
      if (corps === envoye) {
        return null;
      }
      if (corps === corpsVu || envois.includes(corps)) {
        return envoye;
      }
      nous.changee = true;
      return null;
    },
  });
  if (!resultat.ok) {
    if (resultat.raison === 'verrou') {
      return { genre: 'verrou', nom: resultat.nom };
    }
    return mettreDeCote(contexte, journal, entree, cible, null);
  }
  if (!resultat.ecrit) {
    await contexte.copierDansLeCache(fichier, versOctets(resultat.texte));
  }
  if (!nous.changee) {
    await journal.confirmer(entree.page, envoye);
    return { genre: 'sur-le-nas' };
  }
  // La page a changé, mais le téléphone n'y avait finalement rien changé : rien à garder.
  if (entree.corps === entree.corpsVu) {
    await journal.retirer(entree);
    return { genre: 'sur-le-nas' };
  }
  return mettreDeCote(contexte, journal, entree, cible, resultat.texte);
}

/** Faux si le dossier n'a plus de page, ou si une autre page a pris ce chemin. */
async function estEncoreLa(contexte: DirectWriteContext, page: string, id: string): Promise<boolean> {
  const fichier = cheminDuFichierPage(page);
  if ((await contexte.distant.infos(fichier)) === null) {
    return false;
  }
  const present = analyserPage(versTexte(await contexte.distant.lire(fichier))).meta?.id;
  return present === undefined || present === id;
}

/**
 * Garde la version du téléphone à part. `texteDuNas` : la page telle qu'elle est
 * dans `cible`, dont l'en-tête est repris pour un `page.conflit-[date].md`, comme
 * les conflits du PC. Null si elle a disparu : une note à part dans le dossier
 * parent, ou à la racine s'il a disparu aussi. Jamais un conflit, qui passerait
 * pour celui de la page parente.
 */
async function mettreDeCote(contexte: DirectWriteContext, journal: JournalDeSecours, entree: EntreeDeSecours, cible: string, texteDuNas: string | null): Promise<IssueDuRejeu> {
  const { distant } = contexte;
  // Ce qui a été tapé pendant l'envoi part avec.
  const derniere = journal.entree(entree.page) ?? entree;
  let dossier = cible;
  let contenu = derniere.corps;
  if (texteDuNas === null) {
    dossier = dossierParent(cible);
    if (dossier !== '' && (await distant.infos(dossier))?.estDossier !== true) {
      dossier = '';
    }
  } else {
    const enTete = texteDuNas.slice(0, texteDuNas.length - analyserPage(texteDuNas).corps.length);
    contenu = `${enTete}${enTete === '' || enTete.endsWith('\n') ? '' : '\n'}${derniere.corps}`;
  }
  const pris = (await distant.lister(dossier)).map((present) => present.nom);
  const nom = texteDuNas === null ? nomDeNoteRecuperee(nomDeBase(cible), pris) : nomDuFichierDeConflit(new Date(contexte.maintenant()), pris);
  const chemin = joindreChemins(dossier, nom);
  const octets = versOctets(contenu);
  await distant.ecrire(chemin, octets);
  await journal.retirer(derniere);
  if (texteDuNas === null) {
    // La note paraît tout de suite ; à défaut, la sync suivante la rapporte.
    await contexte.copierDansLeCache(chemin, octets).catch(() => undefined);
  }
  return { genre: 'mise-de-cote', fichier: chemin, disparue: texteDuNas === null };
}

/** « Courses (récupéré du téléphone).md », numéroté si le nom est pris. */
function nomDeNoteRecuperee(page: string, pris: readonly string[]): string {
  // Raccourci pour que le nom complet reste accepté par le NAS.
  const nom = [...page].slice(0, 70).join('').trimEnd();
  return `${nomLibre(`${nom} (récupéré du téléphone)`, pris.map((present) => present.replace(/\.md$/i, '')))}.md`;
}

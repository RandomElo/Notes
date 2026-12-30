import { VaultError, creerPageSurLeNas, estId, genererId, modifierPageSurLeNas, verifierCheminRelatif, verifierTitre } from '@notes/core';
import type { DirectWriteContext, LocalFs, TreeNode } from '@notes/core';

/*
 * Pages créées sur le téléphone sans NAS (choix d'Eloi du 2026-10-10, seule
 * exception avec les mémos vocaux à « rien sans le NAS », docs/spec/android.md) : elles
 * attendent dans les fichiers de l'application, hors du cache, et sont créées
 * sur le NAS dès qu'il répond. D'ici là, elles sont dans l'arborescence et
 * s'écrivent (choix d'Eloi, 2026-10-11) : leur contenu attend avec elles, et
 * part avec la page. Aucun conflit possible, elle n'existe nulle part ailleurs.
 */

export interface PageEnAttente {
  /** Identifiant local, tiré au hasard. */
  cle: string;
  /** Dossier de la page parente, vide pour la racine. */
  parent: string;
  titre: string;
  modeListe: boolean;
  creeLe: number;
  /** Markdown écrit dans la page pendant qu'elle attend. */
  corps: string;
  /** Identifiant qu'aura la page, tiré à la création : un envoi refait après une coupure la retrouve. */
  id?: string;
  /** Corps dont l'envoi a commencé : le NAS peut les avoir, ils viennent d'ici. */
  envois?: string[];
}

export const fichierDesPagesEnAttente = 'pages-en-attente.json';
const prefixe = 'attente:';

/** Chemin d'une page en attente dans l'arborescence : jamais un chemin du vault (« : » y est refusé). */
export function cheminEnAttente(cle: string): string {
  return `${prefixe}${cle}`;
}

export function estEnAttente(chemin: string): boolean {
  return chemin.startsWith(prefixe);
}

/** Lecture tolérante : une entrée abîmée est oubliée. */
export function lirePagesEnAttente(texte: string | null): PageEnAttente[] {
  let brut: unknown;
  try {
    brut = texte === null ? [] : JSON.parse(texte);
  } catch {
    return [];
  }
  if (!Array.isArray(brut)) {
    return [];
  }
  return brut.flatMap((entree: unknown): PageEnAttente[] => {
    if (typeof entree !== 'object' || entree === null) {
      return [];
    }
    const { cle, parent, titre, modeListe, creeLe, corps, id, envois } = entree as Record<string, unknown>;
    const valide =
      typeof cle === 'string' &&
      /^[0-9a-z-]{8,64}$/i.test(cle) &&
      typeof parent === 'string' &&
      (parent === '' || verifierCheminRelatif(parent) === null) &&
      typeof titre === 'string' &&
      verifierTitre(titre) === null &&
      typeof creeLe === 'number';
    if (!valide) {
      return [];
    }
    const page: PageEnAttente = { cle, parent, titre: titre.trim(), modeListe: modeListe === true, creeLe, corps: typeof corps === 'string' ? corps : '' };
    if (estId(id)) {
      page.id = id;
    }
    if (Array.isArray(envois)) {
      page.envois = envois.filter((envoi): envoi is string => typeof envoi === 'string');
    }
    return [page];
  });
}

/**
 * Lit le fichier des pages en attente. Illisible en tout ou partie, il est gardé
 * à côté avant toute réécriture. Une lecture ratée lève.
 */
export async function chargerPagesEnAttente(
  stockage: { lire(chemin: string): Promise<string | null>; ecrire(chemin: string, texte: string): Promise<void> },
  maintenant: () => number,
): Promise<PageEnAttente[]> {
  const texte = await stockage.lire(fichierDesPagesEnAttente);
  const pages = lirePagesEnAttente(texte);
  if (texte !== null && pages.length !== nombreDEntrees(texte)) {
    const date = new Date(maintenant()).toISOString().replace(/[:.]/g, '-');
    await stockage.ecrire(fichierDesPagesEnAttente.replace('.json', `.illisible-${date}.json`), texte);
  }
  return pages;
}

/** Null si le texte n'est pas une liste. */
function nombreDEntrees(texte: string): number | null {
  try {
    const brut: unknown = JSON.parse(texte);
    return Array.isArray(brut) ? brut.length : null;
  } catch {
    return null;
  }
}

/** L'arborescence du cache avec les pages en attente, chacune en dernier sous son parent (ou à la racine si le parent a disparu). */
export function avecPagesEnAttente(arbre: readonly TreeNode[], attente: readonly PageEnAttente[]): TreeNode[] {
  if (attente.length === 0) {
    return [...arbre];
  }
  const noeud = (page: PageEnAttente): TreeNode => ({
    chemin: cheminEnAttente(page.cle),
    genre: 'page',
    importe: true,
    id: null,
    titre: page.titre,
    icone: null,
    mode: page.modeListe ? 'todo' : null,
    enfants: [],
  });
  const placees = new Set<string>();
  const parcourir = (noeuds: readonly TreeNode[]): TreeNode[] =>
    noeuds.map((existant) => {
      const enfants = attente.filter((page) => page.parent === existant.chemin);
      enfants.forEach((page) => placees.add(page.cle));
      const sous = parcourir(existant.enfants);
      return enfants.length === 0 && sous.every((enfant, index) => enfant === existant.enfants[index]) ? existant : { ...existant, enfants: [...sous, ...enfants.map(noeud)] };
    });
  const racine = parcourir(arbre);
  return [...racine, ...attente.filter((page) => !placees.has(page.cle)).map(noeud)];
}

/** Le nœud d'une page en attente et ses ancêtres : son chemin ne dit pas où elle est rangée. */
export function trouverPageEnAttente(arbre: readonly TreeNode[], chemin: string): { noeud: TreeNode; parents: TreeNode[] } | null {
  for (const noeud of arbre) {
    if (noeud.chemin === chemin) {
      return { noeud, parents: [] };
    }
    const trouve = trouverPageEnAttente(noeud.enfants, chemin);
    if (trouve !== null) {
      return { noeud: trouve.noeud, parents: [noeud, ...trouve.parents] };
    }
  }
  return null;
}

/** Attente avant un nouvel essai, après ce nombre d'échecs de suite : 5 s, puis de plus en plus espacé. */
export function delaiDeNouvelEssai(echecs: number): number {
  const delais = [5000, 5000, 8000, 12000, 20000];
  return delais[Math.max(0, echecs - 1)] ?? 30000;
}

/** La file des pages en attente, relue à chaque fois : on continue d'y écrire pendant l'envoi. */
export interface FileDAttente {
  lire(cle: string): PageEnAttente | null;
  completer(cle: string, champs: Pick<PageEnAttente, 'id' | 'envois'>): Promise<void>;
}

export interface PageEnvoyee {
  chemin: string;
  id: string;
  /** Le dernier corps tapé. */
  corps: string;
  /**
   * Ce que le NAS avait avant ce corps, quand il ne l'a pas pris (page tenue ou
   * changée par un autre appareil) : le journal de secours s'en charge. null :
   * le NAS a le dernier corps.
   */
  corpsVu: string | null;
}

/**
 * Envoie une page en attente : création, puis ce qui a été tapé pendant
 * l'envoi, jusqu'à ce que le NAS ait le dernier corps. L'appelant la retire de
 * la file aussitôt, sans rien attendre. Une coupure lève l'erreur du NAS : la
 * page reste en attente et l'envoi suivant reprend où il en était.
 * `relire` : relit l'arborescence, pour qu'elle ait la page avant son retrait.
 */
export async function envoyerPageEnAttente(
  contexte: DirectWriteContext & { octetsAleatoires(taille: number): Uint8Array; cache: LocalFs },
  file: FileDAttente,
  cle: string,
  relire: () => Promise<void>,
): Promise<PageEnvoyee | null> {
  const lue = file.lire(cle);
  if (lue === null) {
    return null;
  }
  const id = lue.id ?? genererId(contexte.maintenant(), contexte.octetsAleatoires(10));
  const envois = [...(lue.envois ?? [])];
  const noterEnvoi = async (corps: string) => {
    if (!envois.includes(corps)) {
      envois.push(corps);
    }
    // Sur le disque avant de partir.
    await file.completer(cle, { id, envois: envois.slice(-20) });
  };
  await noterEnvoi(lue.corps);

  const demande = { parent: lue.parent, titre: lue.titre, modeListe: lue.modeListe, corps: lue.corps, id };
  let creee: Awaited<ReturnType<typeof creerPageSurLeNas>>;
  try {
    creee = await creerPageSurLeNas(contexte, demande);
  } catch (erreur) {
    // Parent supprimé ou renommé sur le PC entre-temps : la page va à la racine plutôt que d'être perdue.
    if (!(erreur instanceof VaultError) || demande.parent === '') {
      throw erreur;
    }
    creee = await creerPageSurLeNas(contexte, { ...demande, parent: '' });
  }

  const { chemin } = creee;
  let surLeNas = creee.corps;
  for (;;) {
    const corps = file.lire(cle)?.corps ?? surLeNas;
    if (corps === surLeNas) {
      await relire();
      if ((file.lire(cle)?.corps ?? surLeNas) === surLeNas) {
        return { chemin, id, corps: surLeNas, corpsVu: null };
      }
      continue;
    }
    // Changée ailleurs depuis un envoi coupé : rien n'est écrasé.
    if (surLeNas !== lue.corps && !envois.includes(surLeNas)) {
      await relire();
      return { chemin, id, corps, corpsVu: lue.envois?.at(-1) ?? lue.corps };
    }
    await noterEnvoi(corps);
    const nous = { changee: false };
    const resultat = await modifierPageSurLeNas(contexte, chemin, {
      corpsAttendu: null,
      operation: (present) => {
        if (present === corps) {
          return null;
        }
        if (present === surLeNas || envois.includes(present)) {
          return corps;
        }
        nous.changee = true;
        return null;
      },
    });
    if (!resultat.ok || nous.changee) {
      await relire();
      return { chemin, id, corps: file.lire(cle)?.corps ?? corps, corpsVu: surLeNas };
    }
    surLeNas = corps;
  }
}

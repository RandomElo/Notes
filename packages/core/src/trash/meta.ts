import { parse, stringify } from 'yaml';
import { verifierCheminRelatif } from '../fs/paths';
import { estId } from '../page/id';

export const fichierMetaCorbeille = '.trashmeta.yaml';

/** Une page avec sa descendance, une image d'une page, ou l'audio d'un mémo vocal transcrit (docs/spec/memos.md). */
export type TrashKind = 'page' | 'image' | 'memo';

/** Une entrée de la corbeille, telle que décrite par son `.trashmeta.yaml`. */
export interface TrashEntry {
  /** Nom du dossier horodaté dans `.trash/` : il identifie l'entrée. */
  entree: string;
  nature: TrashKind;
  /** Nom du dossier de la page, ou du fichier image, rangé dans l'entrée. */
  nom: string;
  /** Titre de la page, nom du fichier pour une image. */
  titre: string;
  cheminOrigine: string;
  /** Date ISO 8601. */
  supprimeLe: string;
  /** Identifiant de la page, null pour une image. */
  id: string | null;
  /** Page qui la contenait (la page de l'image), null à la racine. */
  parentId: string | null;
  /**
   * Place de la page parmi ses sœurs au moment de la suppression : la sœur
   * qui la suivait, celle qui la précédait, et son rang. null pour une image.
   */
  suivantId: string | null;
  precedentId: string | null;
  rang: number | null;
}

/** Ce que montre l'aperçu d'une entrée. */
export type TrashPreview =
  | { nature: 'page'; titre: string; corps: string; sousPages: string[] }
  | { nature: 'image'; titre: string; octets: Uint8Array }
  | { nature: 'memo'; titre: string; octets: Uint8Array };

/** « 2026-10-04T10-12-30-123Z » : une date ISO sans les caractères que SMB refuse. */
export function horodatage(ms: number): string {
  return new Date(ms).toISOString().replace(/[:.]/g, '-');
}

/** Date ISO tirée de l'horodatage au début d'un nom d'entrée, null s'il n'y en a pas. */
export function dateDuNom(nom: string): string | null {
  const morceaux = /^(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z/.exec(nom);
  return morceaux === null ? null : `${morceaux[1]}T${morceaux[2]}:${morceaux[3]}:${morceaux[4]}.${morceaux[5]}Z`;
}

export function ecrireMeta(entree: TrashEntry): string {
  return stringify({
    kind: entree.nature,
    title: entree.titre,
    name: entree.nom,
    path: entree.cheminOrigine,
    deleted: entree.supprimeLe,
    id: entree.id,
    parent: entree.parentId,
    ...(entree.nature === 'page' ? { next: entree.suivantId, previous: entree.precedentId, position: entree.rang } : {}),
  });
}

/** Lecture tolérante d'un `.trashmeta.yaml` : null s'il manque l'essentiel. */
export function lireMeta(texte: string, entree: string): TrashEntry | null {
  let brut: unknown;
  try {
    brut = parse(texte);
  } catch {
    return null;
  }
  if (typeof brut !== 'object' || brut === null) {
    return null;
  }
  const champs = brut as Record<string, unknown>;
  const nature = champs['kind'];
  const nom = champs['name'];
  const chemin = champs['path'];
  const date = champs['deleted'];
  if ((nature !== 'page' && nature !== 'image' && nature !== 'memo') || typeof nom !== 'string' || nom.includes('/') || verifierCheminRelatif(nom) !== null) {
    return null;
  }
  if (typeof chemin !== 'string' || typeof date !== 'string' || !Number.isFinite(Date.parse(date))) {
    return null;
  }
  const id = champs['id'];
  const parent = champs['parent'];
  const titre = champs['title'];
  return {
    entree,
    nature,
    nom,
    titre: typeof titre === 'string' && titre.trim() !== '' ? titre : nom,
    cheminOrigine: chemin,
    supprimeLe: date,
    id: typeof id === 'string' && estId(id) ? id : null,
    parentId: typeof parent === 'string' && estId(parent) ? parent : null,
    suivantId: typeof champs['next'] === 'string' && estId(champs['next']) ? champs['next'] : null,
    precedentId: typeof champs['previous'] === 'string' && estId(champs['previous']) ? champs['previous'] : null,
    rang: typeof champs['position'] === 'number' && Number.isInteger(champs['position']) && champs['position'] >= 0 ? champs['position'] : null,
  };
}

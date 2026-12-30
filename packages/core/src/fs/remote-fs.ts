/**
 * Accès aux fichiers du NAS. Chaque application fournit sa propre
 * implémentation : binaire compagnon côté desktop, plugin Capacitor côté
 * Android. Les chemins sont relatifs à la racine du partage (voir paths.ts).
 */
export interface RemoteFs {
  /** Métadonnées d'un fichier ou d'un dossier, null s'il n'existe pas. */
  infos(chemin: string): Promise<RemoteEntry | null>;
  /** Contenu d'un dossier. Le chemin vide désigne la racine du partage. */
  lister(chemin: string): Promise<RemoteEntry[]>;
  lire(chemin: string): Promise<Uint8Array>;
  /** Crée le fichier ou remplace son contenu. */
  ecrire(chemin: string, contenu: Uint8Array): Promise<void>;
  /** Crée le dossier et ses parents manquants. Sans effet s'il existe. */
  creerDossier(chemin: string): Promise<void>;
  renommer(chemin: string, vers: string): Promise<void>;
  /** Supprime un fichier ou un dossier vide. */
  supprimer(chemin: string): Promise<void>;
}

/**
 * Plus gros fichier transporté vers ou depuis le NAS. Il passe entier en mémoire et en base64 : le compagnon
 * SMB refuse de lire au-delà (même valeur dans `internal/smbfs/operations.go`).
 */
export const tailleMaxDeFichier = 48 * 1024 * 1024;

export interface RemoteEntry {
  nom: string;
  estDossier: boolean;
  /** Taille en octets, 0 pour un dossier. */
  taille: number;
  /** Date de dernière modification, en millisecondes depuis l'époque Unix. */
  modifieLe: number;
}

/** Codes d'erreur communs à toutes les implémentations de RemoteFs. */
export type RemoteFsErrorCode =
  | 'injoignable'
  | 'identifiants_refuses'
  | 'partage_introuvable'
  | 'chiffrement_absent'
  /** Une autre machine que le NAS déjà vu répond à cette adresse : les identifiants ne sont pas envoyés. */
  | 'identite_inconnue'
  | 'introuvable'
  | 'existe_deja'
  | 'dossier_non_vide'
  | 'acces_refuse'
  | 'non_connecte'
  | 'requete_invalide'
  | 'interne';

const codesConnus: ReadonlySet<string> = new Set<RemoteFsErrorCode>([
  'injoignable',
  'identifiants_refuses',
  'partage_introuvable',
  'chiffrement_absent',
  'identite_inconnue',
  'introuvable',
  'existe_deja',
  'dossier_non_vide',
  'acces_refuse',
  'non_connecte',
  'requete_invalide',
  'interne',
]);

/** Ramène un code reçu de l'extérieur à un code connu. */
export function versCodeErreur(code: unknown): RemoteFsErrorCode {
  return typeof code === 'string' && codesConnus.has(code) ? (code as RemoteFsErrorCode) : 'interne';
}

/** Vrai pour une erreur après laquelle la session ne sert plus : le NAS ne répond plus ou la refuse. */
export function estErreurDeSession(erreur: unknown): boolean {
  return erreur instanceof RemoteFsError && codesDeSession.has(erreur.code);
}

const codesDeSession: ReadonlySet<RemoteFsErrorCode> = new Set<RemoteFsErrorCode>(['injoignable', 'identifiants_refuses', 'partage_introuvable', 'chiffrement_absent', 'identite_inconnue', 'non_connecte']);

export class RemoteFsError extends Error {
  readonly code: RemoteFsErrorCode;

  constructor(code: RemoteFsErrorCode, message: string) {
    super(message);
    this.name = 'RemoteFsError';
    this.code = code;
  }
}

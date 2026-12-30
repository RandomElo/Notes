import { LocalFsError, VaultError, verifierCheminRelatif } from '@notes/core';
import type { VaultFailure } from '../../shared/ipc-contract';

/** Ce que les gestionnaires IPC partagent pour vérifier une demande du renderer et répondre un échec. */

export function champs(demande: unknown): Record<string, unknown> {
  return typeof demande === 'object' && demande !== null ? (demande as Record<string, unknown>) : {};
}

export function estChemin(valeur: unknown): valeur is string {
  return typeof valeur === 'string' && verifierCheminRelatif(valeur) === null;
}

export function requeteInvalide(): VaultFailure {
  return { ok: false, erreur: { code: 'requete_invalide', message: 'Demande invalide.' } };
}

export function versErreur(erreur: unknown): VaultFailure['erreur'] {
  if (erreur instanceof VaultError || erreur instanceof LocalFsError) {
    return { code: erreur.code, message: erreur.message };
  }
  return { code: 'interne', message: 'Erreur inattendue.' };
}

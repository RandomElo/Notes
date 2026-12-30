/**
 * Rapport de problème (docs/spec/rapport.md) : ce que l'affichage envoie après un enregistrement, vérifié dans sa
 * forme, et le texte du rapport qui en sort. Le rapport reste sur le poste : un dossier dans le profil.
 */

import { masquer } from '../errors/mask';

export const tailleMaxDesEvenements = 3 * 1024 * 1024;
export const tailleMaxDeLaDescription = 20_000;
export const tailleMaxDeLaPage = 2 * 1024 * 1024;

export interface RapportRecu {
  description: string;
  /** Les événements notés pendant l'enregistrement, un par ligne, déjà mis en forme par l'affichage. */
  evenements: string;
  /** Début et fin de l'enregistrement, en millisecondes depuis 1970. */
  debut: number;
  fin: number;
  /** Ce que l'affichage sait de lui-même : thème, taille de la fenêtre, page ouverte. */
  contexte: Record<string, string>;
  /** La page ouverte, jointe si l'utilisateur le veut. */
  page: { chemin: string; corps: string } | null;
}

const estTexte = (valeur: unknown, taille: number): valeur is string => typeof valeur === 'string' && valeur.length <= taille;

/** Vérifie la forme d'un rapport reçu de l'affichage ; null s'il est mal formé ou démesuré. */
export function rapportRecu(brut: unknown): RapportRecu | null {
  if (typeof brut !== 'object' || brut === null) {
    return null;
  }
  const { description, evenements, debut, fin, contexte, page } = brut as Record<string, unknown>;
  if (!estTexte(description, tailleMaxDeLaDescription) || !estTexte(evenements, tailleMaxDesEvenements)) {
    return null;
  }
  if (typeof debut !== 'number' || typeof fin !== 'number' || !Number.isFinite(debut) || !Number.isFinite(fin) || fin < debut) {
    return null;
  }
  if (typeof contexte !== 'object' || contexte === null || Array.isArray(contexte)) {
    return null;
  }
  const contexteLu: Record<string, string> = {};
  for (const [cle, valeur] of Object.entries(contexte)) {
    if (!estTexte(valeur, 500) || cle.length > 60) {
      return null;
    }
    contexteLu[cle] = valeur;
  }
  let pageLue: RapportRecu['page'] = null;
  if (page !== null && page !== undefined) {
    const { chemin, corps } = page as Record<string, unknown>;
    if (!estTexte(chemin, 1000) || !estTexte(corps, tailleMaxDeLaPage)) {
      return null;
    }
    pageLue = { chemin, corps };
  }
  return { description: description.trim(), evenements, debut, fin, contexte: contexteLu, page: pageLue };
}

const deuxChiffres = (nombre: number): string => String(nombre).padStart(2, '0');

/** Nom du dossier d'un rapport : `rapport-2026-11-14-1530`, à la minute, en heure locale. */
export function nomDuDossier(date: Date): string {
  return `rapport-${date.getFullYear()}-${deuxChiffres(date.getMonth() + 1)}-${deuxChiffres(date.getDate())}-${deuxChiffres(date.getHours())}${deuxChiffres(date.getMinutes())}`;
}

const heure = (date: Date): string => `${deuxChiffres(date.getHours())}:${deuxChiffres(date.getMinutes())}:${deuxChiffres(date.getSeconds())}`;

export interface EntreesDuRapport {
  rapport: RapportRecu;
  environnement: Record<string, string>;
  /** Ce que le processus principal a noté pendant l'enregistrement (console, erreurs). */
  principal: string[];
  /** Fichiers écrits à côté, par nom. */
  fichiers: string[];
}

/** Le texte du rapport : le problème d'abord, puis le poste, ce que le processus principal a noté, la chronologie. */
export function texteDuRapport({ rapport, environnement, principal, fichiers }: EntreesDuRapport): string {
  const debut = new Date(rapport.debut);
  const secondes = Math.round((rapport.fin - rapport.debut) / 1000);
  const lignes: string[] = [
    '# Rapport de problème',
    '',
    `${debut.toLocaleDateString('fr-FR')} de ${heure(debut)} à ${heure(new Date(rapport.fin))} (${secondes} s)`,
    '',
    '## Le problème',
    '',
    rapport.description === '' ? '(non décrit)' : rapport.description,
    '',
    '## Le poste',
    '',
    ...Object.entries({ ...environnement, ...rapport.contexte }).map(([cle, valeur]) => `- ${cle} : ${valeur}`),
    '',
    '## Processus principal',
    '',
    ...(principal.length === 0 ? ['Rien de noté.'] : ['```', ...principal, '```']),
    '',
    '## Ce qui s\'est passé',
    '',
    'Chaque ligne : le temps depuis le début (en secondes), puis l\'événement. Les champs de mot de passe sont masqués.',
    '',
    '```',
    rapport.evenements.trimEnd() === '' ? '(aucun événement)' : rapport.evenements.trimEnd(),
    '```',
  ];
  if (fichiers.length > 0) {
    lignes.push('', '## Fichiers joints', '', ...fichiers.map((fichier) => `- ${fichier}`));
  }
  return masquer(`${lignes.join('\n')}\n`);
}

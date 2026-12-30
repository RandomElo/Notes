import { app } from 'electron';

/** La variable d'environnement, ou undefined si elle est absente ou vide. */
export function variable(nom: string): string | undefined {
  const valeur = process.env[nom];
  return valeur === undefined || valeur === '' ? undefined : valeur;
}

/** Une variable réservée aux essais de bout en bout : l'application installée l'ignore. */
export function variableDEssai(nom: string): string | undefined {
  return app.isPackaged ? undefined : variable(nom);
}

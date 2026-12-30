/**
 * Ce que le processus principal écrit dans sa console, gardé en mémoire (les 300 dernières lignes) pour le rapport de
 * problème. Rien n'est écrit sur le disque, et la console garde son comportement.
 */

import { masquer } from '../errors/mask';

interface Ligne {
  moment: number;
  niveau: string;
  texte: string;
}

const lignes: Ligne[] = [];
const maximum = 300;

/** Branche la capture sur la console du processus. À appeler une fois, au démarrage. */
export function capturerLaConsole(): void {
  for (const niveau of ['log', 'info', 'warn', 'error'] as const) {
    const origine = console[niveau].bind(console);
    console[niveau] = (...morceaux: unknown[]): void => {
      lignes.push({ moment: Date.now(), niveau, texte: masquer(morceaux.map((morceau) => (morceau instanceof Error ? `${morceau.message}` : String(morceau))).join(' ')).slice(0, 500) });
      if (lignes.length > maximum) {
        lignes.shift();
      }
      origine(...morceaux);
    };
  }
}

/** Les lignes de la console depuis ce moment, avec leur heure. */
export function consoleDepuis(moment: number): string[] {
  return lignes.filter((ligne) => ligne.moment >= moment).map((ligne) => `${new Date(ligne.moment).toISOString()} ${ligne.niveau} ${ligne.texte}`);
}

import { join } from 'node:path';
import { app } from 'electron';
import { ErrorLog } from '../errors/error-log';

/** Ce que le main voit d'un plantage : processus de la page perdu, page figée, processus annexe perdu, erreur non rattrapée. */
export function surveillerLesPlantages(): ErrorLog {
  const journal = new ErrorLog(join(app.getPath('userData'), 'erreurs.log'), app.getVersion());
  const pile = (erreur: unknown): string | undefined => (erreur instanceof Error ? erreur.stack : undefined);
  // « Monitor » : note sans changer ce que fait Electron d'une erreur non rattrapée.
  process.on('uncaughtExceptionMonitor', (erreur) => journal.noter({ origine: 'main', message: String(erreur), detail: pile(erreur) }));
  process.on('unhandledRejection', (raison) => journal.noter({ origine: 'main (promesse)', message: String(raison), detail: pile(raison) }));
  app.on('child-process-gone', (_evenement, details) => {
    journal.noter({ origine: 'processus', message: `${details.type} arrêté : ${details.reason} (code ${details.exitCode})` });
  });
  app.on('web-contents-created', (_evenement, contenu) => {
    contenu.on('render-process-gone', (_e, details) => journal.noter({ origine: 'affichage', message: `processus de la page arrêté : ${details.reason} (code ${details.exitCode})` }));
    contenu.on('unresponsive', () => journal.noter({ origine: 'affichage', message: 'la page ne répond plus' }));
    contenu.on('preload-error', (_e, _chemin, erreur) => journal.noter({ origine: 'preload', message: String(erreur), detail: erreur.stack }));
    contenu.on('did-fail-load', (_e, code, description, _url, principal) => {
      if (principal) {
        journal.noter({ origine: 'affichage', message: `chargement raté : ${description} (${code})` });
      }
    });
  });
  return journal;
}

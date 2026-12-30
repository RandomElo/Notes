import { app } from 'electron';
import { join } from 'node:path';

/** Ressources livrées avec l'application (compagnon, détourage), jamais cherchées sur le système. */
export function dossierRessources(): string {
  return app.isPackaged ? process.resourcesPath : join(app.getAppPath(), 'resources');
}

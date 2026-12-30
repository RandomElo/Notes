import { arch, cpus, freemem, release, totalmem } from 'node:os';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { app } from 'electron';
import { consoleDepuis } from '../report/main-console';
import { creerServiceDeRapport } from '../report/report-service';
import { fenetrePrincipale } from './window';

/** Le service du rapport de problème (docs/spec/rapport.md) : captures de la fenêtre, puis dossier du rapport dans le profil. */
export function serviceDeRapport() {
  const donnees = app.getPath('userData');
  return creerServiceDeRapport({
    dossier: join(donnees, 'rapports'),
    capturer: async () => {
      const fenetre = fenetrePrincipale();
      return fenetre === null ? null : (await fenetre.webContents.capturePage()).toPNG();
    },
    environnement: () => {
      const fenetre = fenetrePrincipale();
      const taille = fenetre?.getBounds();
      return {
        'version de Notes': app.getVersion(),
        système: `${process.platform} ${release()} (${arch()})`,
        'Electron / Chrome / Node': `${process.versions.electron} / ${process.versions.chrome} / ${process.versions.node}`,
        processeur: `${cpus().length} cœurs`,
        mémoire: `${Math.round(freemem() / 1024 ** 3)} Go libres sur ${Math.round(totalmem() / 1024 ** 3)} Go`,
        fenêtre: taille === undefined ? 'fermée' : `${taille.width} × ${taille.height}${fenetre?.isMaximized() === true ? ' (agrandie)' : ''}`,
      };
    },
    lireErreurs: () => readFile(join(donnees, 'erreurs.log'), 'utf8'),
    consoleDepuis,
  });
}

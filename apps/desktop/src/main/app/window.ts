import { BrowserWindow, app } from 'electron';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { evenements } from '../../shared/ipc-contract';
import type { creerHandlersFenetre } from '../ipc/window';
import { durcirContenu } from '../security/window-security';
import { dossierRessources } from './resources';

export const urlDeveloppement = app.isPackaged ? undefined : process.env['ELECTRON_RENDERER_URL'];
const fichierRenderer = join(import.meta.dirname, '../renderer/index.html');
export const urlApplication = urlDeveloppement ?? pathToFileURL(fichierRenderer).href;

let fenetre: BrowserWindow | null = null;

export function fenetrePrincipale(): BrowserWindow | null {
  return fenetre;
}

/** Envoie un événement au renderer, s'il y a une fenêtre. */
export function prevenirLaFenetre(canal: string, ...arguments_: unknown[]): void {
  fenetre?.webContents.send(canal, ...arguments_);
}

const preferencesDesFenetres = {
  preload: join(import.meta.dirname, '../preload/index.cjs'),
  sandbox: true,
  contextIsolation: true,
  nodeIntegration: false,
  webSecurity: true,
};

/** Charge la page de l'application dans une fenêtre, durcie. */
function chargerApplication(cible: BrowserWindow): void {
  durcirContenu(cible.webContents, urlApplication);
  if (urlDeveloppement !== undefined) {
    void cible.loadURL(urlDeveloppement);
  } else {
    void cible.loadFile(fichierRenderer);
  }
}

/** Ramène la fenêtre au premier plan, même réduite ou derrière une autre. */
export function ramenerFenetre(): void {
  if (fenetre === null) {
    return;
  }
  if (fenetre.isMinimized()) {
    fenetre.restore();
  }
  fenetre.show();
  fenetre.moveTop();
  fenetre.focus();
}

/**
 * Fenêtre principale. La fermer l'enregistre, puis quitte Notes.
 */
export function creerFenetre(handlers: ReturnType<typeof creerHandlersFenetre>): void {
  handlers.reinitialiser();
  fenetre = new BrowserWindow({
    // Icône de la barre des tâches (docs/spec/packaging.md) ; celle de l'AppImage vient d'electron-builder.
    icon: join(dossierRessources(), 'icon', '256x256.png'),
    width: 1100,
    height: 760,
    minWidth: 720,
    minHeight: 480,
    show: false,
    backgroundColor: '#16171b',
    title: 'Notes',
    // Pas de cadre du système : la barre de titre est dessinée par l'application (features/title-bar).
    frame: false,
    autoHideMenuBar: true,
    webPreferences: preferencesDesFenetres,
  });
  fenetre.once('ready-to-show', () => ramenerFenetre());
  const signalerAgrandissement = (): void => fenetre?.webContents.send(evenements.fenetreAgrandie, fenetre.isMaximized());
  fenetre.on('maximize', signalerAgrandissement);
  fenetre.on('unmaximize', signalerAgrandissement);
  // La fermeture attend que le renderer ait enregistré la page ouverte (voir ipc/window.ts).
  fenetre.on('close', (evenement) => {
    handlers.surDemandeDeFermeture(evenement, () => fenetre?.webContents.send(evenements.fermetureDemandee));
  });
  fenetre.on('closed', () => {
    fenetre = null;
  });

  chargerApplication(fenetre);
}

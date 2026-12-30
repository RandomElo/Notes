import { join } from 'node:path';
import { Menu, app, session } from 'electron';
import { evenements } from '../shared/ipc-contract';
import { ancienneCleLitellm } from './ai/ai-service';
import { surveillerLesPlantages } from './app/crash-watch';
import { creerFenetre, fenetrePrincipale, prevenirLaFenetre, ramenerFenetre, urlDeveloppement } from './app/window';
import { creerConnexionsAuNas, creerSync } from './composition/nas';
import { brancherLInterface } from './composition/ipc';
import { creerServicesLocaux } from './composition/local-services';
import { variable, variableDEssai } from './config/env';
import { declarerSchemaDesImages, servirLesImages } from './images/asset-protocol';
import { pageDemandee, sansPage } from './launch/page-argument';
import { ouvrirLaBarre } from './launch/search-bar';
import { permettreEnEssai, protegerSession } from './links/blocked-hosts';
import { capturerLaConsole } from './report/main-console';
import { chiffreSafeStorage } from './secrets/safe-storage-cipher';
import { SecretStore } from './secrets/secret-store';
import { durcirSession } from './security/window-security';
import { SettingsStore } from './settings/settings-store';
import { attendreLaFinDeLAncienne, relancerApresLaFin } from './update/relaunch';
import { UpdateWatcher } from './update/update-watcher';
import { creerFileDAttente } from './vault/serial-queue';
import { VaultService } from './vault/vault-service';

// La console du processus principal est gardée en mémoire pour le rapport de problème.
capturerLaConsole();

/**
 * Page demandée par `--page=<id>` (la barre de recherche du poste), au
 * lancement ou par une seconde instance : le renderer la prend au démarrage
 * et à chaque avis, si bien qu'une demande arrivée avant son chargement
 * n'est pas perdue.
 */
let pageEnAttente = pageDemandee(process.argv);
function demanderPage(id: string): void {
  pageEnAttente = id;
  prevenirLaFenetre(evenements.pageDemandee);
}
/** Ramène la fenêtre principale. Branchée une fois l'application prête. */
let ouvrirFenetrePrincipale = (): void => undefined;
/** Une nouvelle version a remplacé l'AppImage (`npm run installer`) : relancer dès que possible. */
let miseAJourInstallee = false;

/**
 * Quitte : la fenêtre principale enregistre d'abord sa page, puis
 * l'application s'arrête (fermer la fenêtre quitte Notes, choix d'Eloi du
 * 2026-10-12). Avec « relancer », elle redémarre sur la nouvelle version.
 */
function quitterNotes(relancer = false): void {
  const appImage = variable('APPIMAGE');
  if (relancer && appImage !== undefined) {
    // Mêmes arguments qu'au lancement (profil, etc.), sans la page demandée : les onglets sont retrouvés.
    // Hors AppImage, Electron reçoit en plus le dossier de l'application, qui n'est pas un argument de l'utilisateur.
    relancerApresLaFin(appImage, sansPage(process.argv.slice(app.isPackaged ? 1 : 2)));
  }
  const fenetre = fenetrePrincipale();
  if (fenetre === null) {
    app.quit();
  } else {
    fenetre.close();
  }
}

// Pas de menu : la fenêtre n'a pas de cadre système, et ses raccourcis sont gérés par l'application.
// Sans ça, les accélérateurs du menu par défaut (Ctrl+W fermer, Ctrl+Q quitter…) agiraient tout seuls.
Menu.setApplicationMenu(null);
app.enableSandbox();
declarerSchemaDesImages();

// Une application installée ne doit pas pouvoir être pilotée de l'extérieur par le port de débogage de Chromium.
if (app.isPackaged) {
  app.commandLine.removeSwitch('remote-debugging-port');
  app.commandLine.removeSwitch('remote-debugging-pipe');
}

// Relancée après une mise à jour : l'ancienne instance doit être finie avant de prendre sa place.
void attendreLaFinDeLAncienne(process.env).then(demarrer);

/** Les sessions de la fenêtre et celles, à part, du réseau extérieur (sans la boucle locale ni le lien-local). */
function preparerLesSessions() {
  durcirSession(session.defaultSession, urlDeveloppement !== undefined);
  // Hors AppImage, NOTES_HOTE_LOCAL_PERMIS laisse les essais de bout en bout joindre leur propre serveur.
  const hoteDEssai = variableDEssai('NOTES_HOTE_LOCAL_PERMIS');
  if (hoteDEssai !== undefined) {
    permettreEnEssai(hoteDEssai);
  }
  const sessionDApercus = session.fromPartition('apercus-sites');
  const sessionDImages = session.fromPartition('telechargements-images');
  protegerSession(sessionDApercus);
  protegerSession(sessionDImages);
  return { sessionDApercus, sessionDImages };
}

/** Mise à jour locale : l'AppImage remplacée par `npm run installer`. La barre de titre propose de relancer. */
function surveillerLaMiseAJour(arrets: (() => void)[]): void {
  const appImage = variable('APPIMAGE');
  if (appImage === undefined) {
    return;
  }
  const surveillance = new UpdateWatcher(appImage, () => {
    miseAJourInstallee = true;
    prevenirLaFenetre(evenements.miseAJourInstallee);
  });
  void surveillance.demarrer().catch(() => undefined);
  arrets.push(() => surveillance.arreter());
}

/** Racine de composition : ce qui est créé une fois Electron prêt, puis la fenêtre. */
async function demarrerApresPret(journal: ReturnType<typeof surveillerLesPlantages>): Promise<void> {
  const sessions = preparerLesSessions();
  const arrets: (() => void)[] = [];
  app.on('will-quit', () => arrets.forEach((arreter) => arreter()));

  const donnees = app.getPath('userData');
  const reglages = new SettingsStore(join(donnees, 'settings.json'));
  // Toute modification du dossier des notes est montrée au renderer et part au NAS peu après (docs/spec/sync.md).
  let surModificationLocale = (): void => undefined;
  const vault = new VaultService(reglages, () => {
    prevenirLaFenetre(evenements.vaultModifie);
    surModificationLocale();
  });
  await vault.demarrer();
  arrets.push(() => vault.arreter());
  servirLesImages(() => vault.fsOuNull());

  const secrets = new SecretStore(join(donnees, 'secrets.enc'), chiffreSafeStorage);
  // LiteLLM est abandonné (2026-10-09) : sa clé, si une version 0.12.x l'avait enregistrée, ne reste pas sur le disque.
  void secrets.oublier(ancienneCleLitellm).catch(() => undefined);
  // Enregistrements de pages et écritures de la sync passent par la même file : aucun ne se glisse entre la vérification et l'écriture de l'autre.
  const fileDuVault = creerFileDAttente();
  const creerConnexion = creerConnexionsAuNas();
  const sync = creerSync({ reglages, enSerie: fileDuVault.enSerie, secrets, vault, creerConnexion }, arrets);
  surModificationLocale = () => sync.signalerModificationLocale();

  const handlersFenetre = brancherLInterface({
    vault,
    fileDuVault,
    reglages,
    secrets,
    sync,
    creerConnexion,
    services: creerServicesLocaux(arrets),
    journal,
    lancement: {
      quitter: () => quitterNotes(),
      relancer: () => quitterNotes(true),
      miseAJourEnAttente: () => miseAJourInstallee,
      prendrePage: () => {
        const id = pageEnAttente;
        pageEnAttente = null;
        return id;
      },
      barreDeRecherche: () => ouvrirLaBarre(),
    },
    ...sessions,
    arrets,
  });

  ouvrirFenetrePrincipale = () => {
    if (fenetrePrincipale() === null) {
      creerFenetre(handlersFenetre);
    } else {
      ramenerFenetre();
    }
  };
  ouvrirFenetrePrincipale();
  sync.demarrer();
  surveillerLaMiseAJour(arrets);
}

function demarrer(): void {
  const journal = surveillerLesPlantages();
  if (!app.requestSingleInstanceLock()) {
    app.quit();
    return;
  }
  app.on('second-instance', (_evenement, argv) => {
    ouvrirFenetrePrincipale();
    const id = pageDemandee(argv);
    if (id !== null) {
      demanderPage(id);
    }
  });
  void app.whenReady().then(() => demarrerApresPret(journal));
  // Fermer la fenêtre quitte Notes (choix d'Eloi, 2026-10-12) ; la sync s'arrête proprement avant (`before-quit`).
  app.on('window-all-closed', () => app.quit());
}

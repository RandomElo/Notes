import { randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { app, shell } from 'electron';
import type { Session } from 'electron';
import { evenements } from '../../shared/ipc-contract';
import { AiService } from '../ai/ai-service';
import { choisirArchivesNotion, choisirDestinationDExport, choisirDossierVault, choisirImages } from '../app/dialogs';
import { serviceDeRapport } from '../app/problem-report';
import { dossierRessources } from '../app/resources';
import { fenetrePrincipale, prevenirLaFenetre, urlApplication } from '../app/window';
import { convertirEnWav, dureeAudio } from '../audio/ffmpeg';
import type { ErrorLog } from '../errors/error-log';
import { imprimerEnPdf } from '../export/pdf';
import { lireImageDuVault } from '../images/asset-protocol';
import { telechargerImage } from '../images/download';
import { creerHandlersBase } from '../ipc/database';
import { creerHandlersExport } from '../ipc/export';
import { creerHandlersImages } from '../ipc/images';
import { creerHandlersLiens } from '../ipc/links';
import { creerHandlersDepotMarkdown } from '../ipc/markdown-drop';
import { creerHandlersMemos } from '../ipc/memos';
import { creerHandlersNas } from '../ipc/nas';
import { creerHandlersNotion } from '../ipc/notion';
import { enregistrerCanaux } from '../ipc/register';
import type { IpcDependencies } from '../ipc/register';
import { creerHandlersCorrection } from '../ipc/spellcheck';
import { creerHandlersSync } from '../ipc/sync';
import { creerHandlersTheme } from '../ipc/theme';
import { creerHandlersCorbeille } from '../ipc/trash';
import { creerHandlersVault } from '../ipc/vault';
import { creerHandlersFenetre } from '../ipc/window';
import { apercuDuSite } from '../links/site-preview';
import type { SecretStore } from '../secrets/secret-store';
import { DesignatedFiles } from '../security/designated-files';
import { memeOrigine } from '../security/window-security';
import type { SettingsStore } from '../settings/settings-store';
import type { SyncScheduler } from '../sync/scheduler';
import type { creerFileDAttente } from '../vault/serial-queue';
import type { VaultService } from '../vault/vault-service';
import { identiteDuNas } from './nas';
import type { creerConnexionsAuNas } from './nas';
import type { creerServicesLocaux } from './local-services';

export interface HandlersDependencies {
  vault: VaultService;
  fileDuVault: ReturnType<typeof creerFileDAttente>;
  reglages: SettingsStore;
  secrets: SecretStore;
  sync: SyncScheduler;
  creerConnexion: ReturnType<typeof creerConnexionsAuNas>;
  services: ReturnType<typeof creerServicesLocaux>;
  journal: ErrorLog;
  lancement: IpcDependencies['lancement'];
  /** Sessions à part pour le réseau extérieur. */
  sessionDApercus: Session;
  sessionDImages: Session;
  arrets: (() => void)[];
}

/** Construit les gestionnaires de chaque domaine et les branche sur leurs canaux. Rend ceux de la fenêtre. */
export function brancherLInterface({ vault, fileDuVault, reglages, secrets, sync, creerConnexion, services, journal, lancement, sessionDApercus, sessionDImages, arrets }: HandlersDependencies) {
  const { detourage, correction, obtenirCartes, whisper } = services;
  const handlersVault = creerHandlersVault({ vault, file: fileDuVault, choisirDossier: () => choisirDossierVault(vault.etat().dossierPropose) });
  const handlersFenetre = creerHandlersFenetre(fenetrePrincipale, handlersVault.attendre);
  const handlersCorbeille = creerHandlersCorbeille({ vault, file: fileDuVault, avecNas: (action) => sync.avecNas(action) });
  // Purge de la corbeille au démarrage (docs/spec/corbeille.md) : celle du poste ici, celle du NAS au premier cycle.
  void handlersCorbeille.purgerAuDemarrage();
  vault.surChangementDeDossier(() => void handlersCorbeille.purgerAuDemarrage());
  // Fonctions IA (docs/spec/ia.md) : Ollama sur le poste, modèle choisi selon la carte graphique.
  const ia = new AiService({
    // La carte ne change pas pendant une session : lue une fois, à la première demande.
    cartes: obtenirCartes,
    reglages,
    contexte: () => vault.contexte(),
    enSerie: handlersVault.enSerie,
    surAvancement: (avancement) => prevenirLaFenetre(evenements.avancementIa, avancement),
    surHistorique: () => prevenirLaFenetre(evenements.historiqueIaModifie),
    octetsAleatoires: (taille) => randomBytes(taille),
  });
  const ffmpeg = join(dossierRessources(), 'ffmpeg', 'ffmpeg');
  const autorises = new DesignatedFiles();
  const notion = creerHandlersNotion({
    autorises,
    vault,
    enSerie: handlersVault.enSerie,
    dossierTemporaire: () => app.getPath('temp'),
    choisirArchives: choisirArchivesNotion,
    signalerAvancement: (avancement) => prevenirLaFenetre(evenements.avancementNotion, avancement),
  });
  arrets.push(() => void notion.arreter());
  enregistrerCanaux({
    autorises,
    journal,
    rapport: serviceDeRapport(),
    notion,
    fenetre: handlersFenetre,
    vault: handlersVault,
    depot: creerHandlersDepotMarkdown({ autorises, vault, enSerie: handlersVault.enSerie }),
    theme: creerHandlersTheme({ vault, ouvrirFichier: (chemin) => shell.openPath(chemin) }),
    nas: creerHandlersNas({
      reglages,
      secrets,
      creerConnexion,
      oublierIdentite: () => identiteDuNas().oublier(),
      surChangement: () => void sync.reconfigurer(),
    }),
    sync: creerHandlersSync({
      sync,
      montrerFichier: (chemin) => {
        const dossier = vault.etat().dossier;
        if (dossier !== null) {
          shell.showItemInFolder(join(dossier, ...chemin.split('/')));
        }
      },
    }),
    base: creerHandlersBase({ vault, enSerie: handlersVault.enSerie }),
    // Une session à part, sans cookies ni cache partagés avec la fenêtre, comme pour les images.
    liens: creerHandlersLiens({
      vault,
      enSerie: handlersVault.enSerie,
      apercu: (adresse) => apercuDuSite(adresse, (url, options) => sessionDApercus.fetch(url, options)),
    }),
    images: creerHandlersImages({
      vault,
      enSerie: handlersVault.enSerie,
      choisirFichiers: choisirImages,
      detourage,
      ouvrirFichier: (chemin) => shell.openPath(chemin),
      // Une session à part, sans cookies ni cache partagés avec la fenêtre.
      telecharger: (adresse) => telechargerImage(adresse, (url, options) => sessionDImages.fetch(url, options)),
    }),
    exports: creerHandlersExport({
      choisirDestination: choisirDestinationDExport,
      imprimer: imprimerEnPdf,
      ecrire: (chemin, octets) => writeFile(chemin, octets),
      montrer: (chemin) => shell.showItemInFolder(chemin),
      ouvrir: (chemin) => void shell.openPath(chemin),
      lireImage: (chemin) => lireImageDuVault(chemin, vault.fsOuNull()),
    }),
    corbeille: handlersCorbeille,
    correction: creerHandlersCorrection({ correction, vault, enSerie: handlersVault.enSerie }),
    ia,
    memos: creerHandlersMemos({
      vault,
      enSerie: handlersVault.enSerie,
      reglages,
      whisper,
      ia,
      // Décodeur livré dans l'AppImage (scripts/build-ffmpeg.sh), jamais cherché sur le poste.
      convertir: (fichier) => convertirEnWav(ffmpeg, fichier),
      dureeAudio: (fichier) => dureeAudio(ffmpeg, fichier),
      ouvrirDossier: (dossier) => shell.openPath(dossier),
    }),
    lancement,
    expediteurAutorise: (evenement) =>
      evenement.senderFrame !== null &&
      memeOrigine(evenement.senderFrame.url, urlApplication) &&
      evenement.senderFrame === fenetrePrincipale()?.webContents.mainFrame,
  });
  return handlersFenetre;
}

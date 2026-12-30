import { contextBridge, ipcRenderer, webUtils } from 'electron';
import { canaux, evenements } from '../shared/ipc-contract';
import type { AiProgress } from '../shared/ai-contract';
import type { WhisperState } from '../shared/memos-contract';
import type { InvokeChannel, NotesApi, SpellcheckState, SyncStatus } from '../shared/ipc-contract';

/** Tout ce que le preload écrit lui-même : les abonnements aux événements et le chemin d'un fichier déposé. */
type MethodesEcrites = Exclude<keyof NotesApi, InvokeChannel>;

// Chaque canal qui répond devient la méthode du même nom ; une méthode du contrat sans canal ne compile pas.
const appels = Object.fromEntries(
  Object.entries(canaux)
    .filter(([nom]) => nom !== 'designerFichier')
    .map(([nom, canal]) => [nom, (...demande: unknown[]) => ipcRenderer.invoke(canal, ...demande)]),
) as Pick<NotesApi, InvokeChannel & keyof NotesApi>;

const ecrites: Pick<NotesApi, MethodesEcrites> = {
  surFenetreAgrandie: (ecouteur) => {
    const relais = (_evenement: unknown, agrandie: unknown): void => ecouteur(agrandie === true);
    ipcRenderer.on(evenements.fenetreAgrandie, relais);
    return () => ipcRenderer.removeListener(evenements.fenetreAgrandie, relais);
  },

  surFermetureDemandee: (ecouteur) => {
    const relais = (): void => ecouteur();
    ipcRenderer.on(evenements.fermetureDemandee, relais);
    return () => ipcRenderer.removeListener(evenements.fermetureDemandee, relais);
  },

  // Le chemin d'un fichier déposé ne se lit plus sur l'objet File : seul le preload peut le demander.
  cheminDuFichier: (fichier) => {
    // Seul un vrai fichier déposé a un chemin : le main ne lira que ceux désignés ainsi.
    const chemin = webUtils.getPathForFile(fichier);
    if (chemin !== '') {
      ipcRenderer.send(canaux.designerFichier, chemin);
    }
    return chemin;
  },
  surVaultModifie: (ecouteur) => {
    const relais = (): void => ecouteur();
    ipcRenderer.on(evenements.vaultModifie, relais);
    return () => ipcRenderer.removeListener(evenements.vaultModifie, relais);
  },

  surPageDemandee: (ecouteur) => {
    const relais = (): void => ecouteur();
    ipcRenderer.on(evenements.pageDemandee, relais);
    return () => ipcRenderer.removeListener(evenements.pageDemandee, relais);
  },
  surAvancementNotion: (ecouteur) => {
    const relais = (_evenement: unknown, avancement: Parameters<typeof ecouteur>[0]): void => ecouteur(avancement);
    ipcRenderer.on(evenements.avancementNotion, relais);
    return () => ipcRenderer.removeListener(evenements.avancementNotion, relais);
  },
  surMiseAJourInstallee: (ecouteur) => {
    const relais = (): void => ecouteur();
    ipcRenderer.on(evenements.miseAJourInstallee, relais);
    return () => ipcRenderer.removeListener(evenements.miseAJourInstallee, relais);
  },

  surEtatSync: (ecouteur) => {
    const relais = (_evenement: unknown, etat: SyncStatus): void => ecouteur(etat);
    ipcRenderer.on(evenements.etatSyncModifie, relais);
    return () => ipcRenderer.removeListener(evenements.etatSyncModifie, relais);
  },

  surEtatCorrection: (ecouteur) => {
    const relais = (_evenement: unknown, etat: SpellcheckState): void => ecouteur(etat);
    ipcRenderer.on(evenements.etatCorrectionModifie, relais);
    return () => ipcRenderer.removeListener(evenements.etatCorrectionModifie, relais);
  },

  surAvancementIa: (ecouteur) => {
    const relais = (_evenement: unknown, avancement: AiProgress): void => ecouteur(avancement);
    ipcRenderer.on(evenements.avancementIa, relais);
    return () => ipcRenderer.removeListener(evenements.avancementIa, relais);
  },
  surHistoriqueIa: (ecouteur) => {
    const relais = (): void => ecouteur();
    ipcRenderer.on(evenements.historiqueIaModifie, relais);
    return () => ipcRenderer.removeListener(evenements.historiqueIaModifie, relais);
  },

  surEtatWhisper: (ecouteur) => {
    const relais = (_evenement: unknown, etat: WhisperState): void => ecouteur(etat);
    ipcRenderer.on(evenements.etatWhisperModifie, relais);
    return () => ipcRenderer.removeListener(evenements.etatWhisperModifie, relais);
  },
};

const api: NotesApi = { ...appels, ...ecrites };

// Seule surface offerte au renderer : des fonctions nommées, jamais ipcRenderer lui-même.
contextBridge.exposeInMainWorld('notes', api);

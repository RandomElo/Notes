import { app, net } from 'electron';
import { join } from 'node:path';
import { evenements } from '../../shared/ipc-contract';
import { dossierRessources } from '../app/resources';
import { prevenirLaFenetre } from '../app/window';
import { cleMotDePasse } from '../ipc/nas';
import type { SecretStore } from '../secrets/secret-store';
import type { SettingsStore } from '../settings/settings-store';
import { CompanionProcess, lanceurDeBinaire } from '../smb/companion-process';
import type { CompanionCredentials } from '../smb/protocol';
import { CompanionRemoteFs } from '../smb/companion-remote-fs';
import { NasIdentity } from '../smb/nas-identity';
import { identiteDuPoste } from '../sync/device';
import { IndexFile } from '../sync/index-file';
import { SyncScheduler } from '../sync/scheduler';
import type { creerFileDAttente } from '../vault/serial-queue';
import type { VaultService } from '../vault/vault-service';

/** Le NAS déjà reconnu à chaque adresse, partagé par la sync et le test de connexion. */
export function identiteDuNas(): NasIdentity {
  return new NasIdentity(join(app.getPath('userData'), 'nas-identity.json'));
}

/** Connexions au NAS par le binaire compagnon, livré avec l'application et jamais cherché sur le système. */
export function creerConnexionsAuNas(): (identifiants: CompanionCredentials) => CompanionRemoteFs {
  const lancerCompagnon = lanceurDeBinaire(join(dossierRessources(), 'bin', 'smb-companion'));
  return (identifiants) => new CompanionRemoteFs(new CompanionProcess(lancerCompagnon), identifiants, identiteDuNas());
}

interface SyncDependencies {
  reglages: SettingsStore;
  enSerie: ReturnType<typeof creerFileDAttente>['enSerie'];
  secrets: SecretStore;
  vault: VaultService;
  creerConnexion: ReturnType<typeof creerConnexionsAuNas>;
}

/**
 * La synchronisation et ce qui la réveille : réseau perdu ou retrouvé, autre dossier, fermeture de Notes.
 * `arrets` reçoit ce qu'il faut arrêter à la sortie.
 */
export function creerSync({ reglages, enSerie, secrets, vault, creerConnexion }: SyncDependencies, arrets: (() => void)[]): SyncScheduler {
  const sync = new SyncScheduler({
    reglages,
    enSerie,
    lireMotDePasse: () => secrets.lire(cleMotDePasse),
    localFs: () => vault.fsOuNull(),
    creerConnexion,
    index: new IndexFile(join(app.getPath('userData'), 'cache', 'sync-index.json')),
    appareil: identiteDuPoste(reglages),
    surEtat: (etat) => prevenirLaFenetre(evenements.etatSyncModifie, etat),
  });
  // Câble débranché ou wifi coupé : « NAS injoignable » tout de suite, cycle relancé au retour du réseau.
  let enLigne = net.isOnline();
  if (!enLigne) {
    sync.signalerReseau(false);
  }
  const surveillanceReseau = setInterval(() => {
    if (net.isOnline() !== enLigne) {
      enLigne = !enLigne;
      sync.signalerReseau(enLigne);
    }
  }, 1_000);
  arrets.push(() => clearInterval(surveillanceReseau));
  vault.surChangementDeDossier(() => void sync.reconfigurer());
  // Dernier cycle à la fermeture (docs/spec/sync.md) : la fenêtre est déjà fermée, l'application attend la fin de la sync.
  let syncTerminee = false;
  app.on('before-quit', (evenement) => {
    if (syncTerminee) {
      return;
    }
    evenement.preventDefault();
    void sync.arreter().finally(() => {
      syncTerminee = true;
      app.quit();
    });
  });
  return sync;
}

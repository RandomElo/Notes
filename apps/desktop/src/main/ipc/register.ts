import { app, ipcMain, shell } from 'electron';
import { join } from 'node:path';
import type { IpcMainEvent, IpcMainInvokeEvent } from 'electron';
import { canaux } from '../../shared/ipc-contract';
import type { InvokeChannel } from '../../shared/ipc-contract';
import type { DesignatedFiles } from '../security/designated-files';
import type { AiService } from '../ai/ai-service';
import type { creerHandlersExport } from './export';
import type { creerHandlersImages } from './images';
import type { creerHandlersBase } from './database';
import type { creerHandlersLiens } from './links';
import type { creerHandlersMemos } from './memos';
import type { creerHandlersNas } from './nas';
import type { creerHandlersCorrection } from './spellcheck';
import type { creerHandlersSync } from './sync';
import type { creerHandlersTheme } from './theme';
import type { creerHandlersCorbeille } from './trash';
import type { creerHandlersVault } from './vault';
import type { creerHandlersDepotMarkdown } from './markdown-drop';
import type { creerHandlersFenetre } from './window';
import type { creerHandlersNotion } from './notion';
import type { ErrorEntry, ErrorLog } from '../errors/error-log';
import type { creerServiceDeRapport } from '../report/report-service';
import { rapportRecu } from '../report/report-text';

export interface IpcDependencies {
  nas: ReturnType<typeof creerHandlersNas>;
  vault: ReturnType<typeof creerHandlersVault>;
  depot: ReturnType<typeof creerHandlersDepotMarkdown>;
  fenetre: ReturnType<typeof creerHandlersFenetre>;
  theme: ReturnType<typeof creerHandlersTheme>;
  sync: ReturnType<typeof creerHandlersSync>;
  images: ReturnType<typeof creerHandlersImages>;
  liens: ReturnType<typeof creerHandlersLiens>;
  base: ReturnType<typeof creerHandlersBase>;
  exports: ReturnType<typeof creerHandlersExport>;
  corbeille: ReturnType<typeof creerHandlersCorbeille>;
  correction: ReturnType<typeof creerHandlersCorrection>;
  ia: AiService;
  memos: ReturnType<typeof creerHandlersMemos>;
  /** Fichiers désignés par un glisser-déposer. */
  autorises: DesignatedFiles;
  journal: ErrorLog;
  rapport: ReturnType<typeof creerServiceDeRapport>;
  notion: ReturnType<typeof creerHandlersNotion>;
  /** Quitter, relancer sur une nouvelle version, page demandée par `--page=<id>`, barre de recherche du poste. */
  lancement: {
    quitter: () => void;
    relancer: () => void;
    miseAJourEnAttente: () => boolean;
    prendrePage: () => string | null;
    barreDeRecherche: () => Promise<boolean>;
  };
  /** Vrai si l'appel vient bien de la page de l'application. */
  expediteurAutorise: (evenement: IpcMainInvokeEvent | IpcMainEvent) => boolean;
}

/** Branche chaque canal du contrat sur son handler, derrière le contrôle de l'expéditeur. */
export function enregistrerCanaux({ nas, vault, depot, fenetre, theme, sync, images, liens, base, exports, corbeille, correction, ia, memos, autorises, journal, rapport, notion, lancement, expediteurAutorise }: IpcDependencies): void {
  const brancher = (canal: string, handler: (...arguments_: unknown[]) => unknown): void => {
    ipcMain.handle(canal, (evenement, ...arguments_) => {
      if (!expediteurAutorise(evenement)) {
        throw new Error('Appel refusé.');
      }
      return handler(...arguments_);
    });
  };

  /** Message sans réponse, envoyé par le preload seul. */
  const ecouter = (canal: string, ecouteur: (argument: unknown) => void): void => {
    ipcMain.on(canal, (evenement, argument) => {
      if (expediteurAutorise(evenement)) {
        ecouteur(argument);
      }
    });
  };

  ecouter(canaux.designerFichier, (chemin) => {
    if (typeof chemin === 'string' && chemin !== '') {
      autorises.designer([chemin]);
    }
  });

  // Le compilateur exige un handler pour chaque canal du contrat, et n'en admet aucun autre.
  const handlers: Record<InvokeChannel, (...arguments_: never[]) => unknown> = {
    version: () => app.getVersion(),

    reduireFenetre: () => fenetre.reduire(),
    basculerAgrandissementFenetre: () => fenetre.basculerAgrandissement(),
    fermerFenetre: () => fenetre.fermer(),
    fenetreEstAgrandie: () => fenetre.estAgrandie(),
    confirmerFermeture: () => fenetre.confirmerFermeture(),

    lireEtatNas: () => nas.lireEtat(),
    enregistrerNas: (saisie) => nas.enregistrer(saisie),
    oublierMotDePasse: () => nas.oublierMotDePasse(),
    testerConnexion: () => nas.tester(),

    etatVault: () => vault.etat(),
    choisirDossierVault: () => vault.choisirDossier(),
    utiliserDossierPropose: () => vault.utiliserDossierPropose(),
    lireArbre: () => vault.lireArbre(),
    creerPage: (demande) => vault.creerPage(demande),
    renommerPage: (demande) => vault.renommerPage(demande),
    listerMentionsCassees: () => vault.listerMentionsCassees(),
    changerIcone: (demande) => vault.changerIcone(demande),
    changerMode: (demande) => vault.changerMode(demande),
    lireBase: (demande) => base.lire(demande),
    changerConfigDeBase: (demande) => base.changerConfig(demande),
    changerValeurDeBase: (demande) => base.changerValeur(demande),
    renommerChampDeBase: (demande) => base.renommerChamp(demande),
    renommerChoixDeBase: (demande) => base.renommerChoix(demande),
    retirerChoixDeBase: (demande) => base.retirerChoix(demande),
    ajouterIconeImage: (demande) => vault.ajouterIconeImage(demande),
    deplacerPage: (demande) => vault.deplacerPage(demande),
    deplacerPages: (demande) => vault.deplacerPages(demande),
    dupliquerPage: (demande) => vault.dupliquerPage(demande),
    supprimerPageVide: (demande) => vault.supprimerPageVide(demande),
    importer: (demande) => vault.importer(demande),
    lirePage: (demande) => vault.lirePage(demande),
    enregistrerPage: (demande) => vault.enregistrerPage(demande),
    enregistrerLargeursDesTableaux: (demande) => vault.enregistrerLargeursDesTableaux(demande),
    creerPagesDepuisMarkdown: (demande) => depot.creerPages(demande),
    markdownAAjouter: (demande) => depot.texteAAjouter(demande),
    listerConflits: (demande) => vault.listerConflits(demande),
    lireConflit: (demande) => vault.lireConflit(demande),
    resoudreConflit: (demande) => vault.resoudreConflit(demande),
    ecarterConflitDOrdre: (demande) => vault.ecarterConflitDOrdre(demande),
    prendreConflitDOrdre: (demande) => vault.prendreConflitDOrdre(demande),
    lireConflitDOrdre: (demande) => vault.lireConflitDOrdre(demande),

    lireTheme: () => theme.lire(),
    creerTheme: () => theme.creer(),
    ouvrirTheme: () => theme.ouvrir(),
    enregistrerTheme: (recu) => theme.enregistrer(recu),

    lireEtatSync: () => sync.lireEtat(),
    synchroniserMaintenant: () => sync.synchroniser(),
    etatVerrou: (demande) => sync.etatVerrou(demande),
    prendreVerrou: (demande) => sync.prendreVerrou(demande),
    quitterPage: (demande) => sync.quitterPage(demande),
    montrerFichier: (demande) => sync.montrerFichier(demande),
    pagesEnAttente: (demande) => sync.pagesEnAttente(demande),

    quitterNotes: () => lancement.quitter(),
    relancerNotes: () => lancement.relancer(),
    miseAJourEnAttente: () => lancement.miseAJourEnAttente(),
    prendrePageDemandee: () => lancement.prendrePage(),
    ouvrirBarreDeRecherche: () => lancement.barreDeRecherche(),
    choisirArchivesNotion: () => notion.choisir(),
    analyserNotion: (demande) => notion.analyser(demande),
    importerNotion: (demande) => notion.importer(demande),
    apercuNotion: (demande) => notion.apercu(demande),
    abandonnerNotion: () => notion.abandonner(),
    signalerErreur: (erreur) => {
      const recue = erreurRecue(erreur);
      if (recue !== null) {
        journal.noter(recue);
      }
    },

    capturerPourRapport: (demande) => {
      const moment = (demande as { moment?: unknown } | null)?.moment;
      return moment === 'debut' || moment === 'fin' ? rapport.capturer(moment) : undefined;
    },
    abandonnerRapport: () => rapport.abandonner(),
    ecrireRapport: (recu) => {
      const lu = rapportRecu(recu);
      return lu === null ? { ok: false, message: 'Le rapport est mal formé ou trop gros.' } : rapport.ecrire(lu);
    },
    montrerRapport: () => {
      const dossier = rapport.dernierDossier();
      if (dossier === null) {
        return false;
      }
      shell.showItemInFolder(join(dossier, 'rapport.md'));
      return true;
    },

    choisirImages: () => images.choisir(),
    ajouterImage: (demande) => images.ajouter(demande),
    telechargerImage: (demande) => images.telecharger(demande),
    listerImagesAConvertir: () => images.aConvertir(),
    lireImage: (demande) => images.lire(demande),
    convertirImage: (demande) => images.convertir(demande),
    listerFichiersInutilises: () => images.inutilises(),
    retirerLeFond: (demande) => images.retirerLeFond(demande),
    copierImage: (demande) => images.copier(demande),
    ouvrirPdf: (demande) => images.ouvrirPdf(demande),
    apercuDuSite: (demande) => liens.apercuDuSite(demande),
    enregistrerFavicon: (demande) => liens.enregistrerFavicon(demande),

    exporter: (demande) => exports.exporter(demande),
    montrerExport: (demande) => exports.montrer(demande),
    lireImageDExport: (demande) => exports.lireImage(demande),

    mettreALaCorbeille: (demande) => corbeille.mettre(demande),
    mettreFichierJointALaCorbeille: (demande) => corbeille.mettreFichierJoint(demande),
    listerCorbeille: () => corbeille.lister(),
    apercuCorbeille: (demande) => corbeille.apercu(demande),
    restaurerDeLaCorbeille: (demande) => corbeille.restaurer(demande),
    supprimerDeLaCorbeille: (demande) => corbeille.supprimer(demande),
    viderCorbeille: () => corbeille.vider(),

    etatCorrection: () => correction.etat(),
    installerCorrection: () => correction.installer(),
    annulerInstallationCorrection: () => correction.annuler(),
    desinstallerCorrection: () => correction.desinstaller(),
    relancerCorrection: () => correction.relancer(),
    chercherMiseAJourCorrection: () => correction.chercherMiseAJour(),
    verifierOrthographe: (demande) => correction.verifier(demande),
    lireDictionnaire: () => correction.lireDictionnaire(),
    ajouterAuDictionnaire: (demande) => correction.ajouterAuDictionnaire(demande),
    lireIgnores: () => correction.lireIgnores(),
    ignorerRemarque: (demande) => correction.ignorer(demande),

    etatIa: () => ia.etat(),
    enregistrerReglagesIa: (reglages) => ia.enregistrerReglages(reglages),
    consigneIa: (demande) => ia.consigne(demande),
    estimerIa: (demande) => ia.estimer(demande),
    lancerIa: (demande) => ia.lancer(demande),
    annulerIa: () => ia.annuler(),
    historiqueIa: () => ia.lireHistorique(),

    etatMemos: () => memos.etat(),
    masquerMemos: (demande) => memos.masquer(demande),
    lireMemo: (demande) => memos.lire(demande),
    transcrireMemo: (demande) => memos.transcrire(demande),
    accepterMemo: (demande) => memos.accepter(demande),
    ecarterMemo: (demande) => memos.ecarter(demande),
    convertirMemo: (demande) => memos.convertir(demande),
    ouvrirDossierMemos: () => memos.ouvrirDossier(),
    estimerMemos: (demande) => memos.estimer(demande),
    estimerMiseEnFormeMemo: (demande) => memos.estimerMiseEnForme(demande),
    installerModeleWhisper: () => memos.installerModele(),
    annulerInstallationWhisper: () => memos.annulerInstallation(),
  };
  for (const [nom, handler] of Object.entries(handlers)) {
    brancher(canaux[nom as InvokeChannel], handler as (...arguments_: unknown[]) => unknown);
  }
}

const naturesDErreur: Record<string, string> = { erreur: 'affichage', promesse: 'affichage (promesse)', react: 'affichage (composant)' };

/** Erreur envoyée par le renderer, vérifiée : null si elle n'a pas la forme attendue. */
export function erreurRecue(erreur: unknown): ErrorEntry | null {
  if (typeof erreur !== 'object' || erreur === null) {
    return null;
  }
  const { nature, message, detail } = erreur as Record<string, unknown>;
  const origine = typeof nature === 'string' ? naturesDErreur[nature] : undefined;
  if (origine === undefined || typeof message !== 'string' || (detail !== undefined && typeof detail !== 'string')) {
    return null;
  }
  return detail === undefined ? { origine, message } : { origine, message, detail };
}

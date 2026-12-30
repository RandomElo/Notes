import { app, session } from 'electron';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { evenements } from '../../shared/ipc-contract';
import { carteRetenue, detecterCartes, sourcesDuPoste } from '../ai/hardware';
import type { GpuInfo } from '../ai/hardware';
import { dossierRessources } from '../app/resources';
import { prevenirLaFenetre } from '../app/window';
import { variable, variableDEssai } from '../config/env';
import { BackgroundRemoval } from '../images/background-removal';
import { cheminDuDemarrage } from '../languagetool/launcher';
import { dossierDeLanguageTool } from '../languagetool/location';
import { SpellcheckService } from '../languagetool/spellcheck-service';
import { dossierDeWhisper } from '../whisper/model';
import { TranscriptionMeasures } from '../whisper/timing';
import { WhisperService } from '../whisper/whisper-service';

/** Les cartes graphiques du poste, lues une fois, à la première demande. */
function lecteurDeCartes(): () => Promise<GpuInfo[]> {
  let cartesDuPoste: Promise<GpuInfo[]> | null = null;
  // Hors AppImage, NOTES_CARTES_ESSAI donne une carte imaginaire (essais de bout en bout) : un essai ne dépend pas de la carte du poste.
  const cartesDEssai = (): Promise<GpuInfo[]> | null => {
    const brut = variableDEssai('NOTES_CARTES_ESSAI');
    return brut === undefined ? null : Promise.resolve(JSON.parse(brut) as GpuInfo[]);
  };
  // Le nom des cartes vu par Chromium (« AMD Radeon RX 7600 (radeonsi, navi33…) ») : /sys ne le donne pas.
  const nomsDesCartes = async (): Promise<string[]> => {
    const infos = (await app.getGPUInfo('complete')) as { auxAttributes?: { glRenderer?: unknown }; gpuDevice?: Array<{ deviceString?: unknown }> };
    const noms = [infos.auxAttributes?.glRenderer, ...(infos.gpuDevice ?? []).map((carte) => carte.deviceString)];
    return noms.filter((nom): nom is string => typeof nom === 'string' && nom !== '');
  };
  return () => (cartesDuPoste ??= cartesDEssai() ?? detecterCartes(sourcesDuPoste(nomsDesCartes)));
}

function creerCorrection(): SpellcheckService {
  // Correction orthographique (docs/spec/correction.md) : LanguageTool installé par Notes à côté de l'AppImage, démarré avec la session.
  // Hors AppImage, NOTES_LANGUAGETOOL_ADRESSE désigne un serveur déjà lancé (essais de bout en bout).
  const adresseExterne = variableDEssai('NOTES_LANGUAGETOOL_ADRESSE');
  const brutDeMemoire = variableDEssai('NOTES_MEMOIRE_ESSAI');
  const memoireDEssai = brutDeMemoire === undefined ? undefined : Number(brutDeMemoire);
  return new SpellcheckService({
    dossier: dossierDeLanguageTool(process.env, homedir()),
    demarrageDeSession: cheminDuDemarrage(variable('XDG_CONFIG_HOME') ?? join(homedir(), '.config')),
    // Une session à part, sans cookies ni cache partagés avec la fenêtre.
    telecharger: (adresse, signal) => session.fromPartition('telechargements-languagetool').fetch(adresse, { signal }),
    surEtat: (etat) => prevenirLaFenetre(evenements.etatCorrectionModifie, etat),
    ...(adresseExterne === undefined ? {} : { adresseExterne }),
    // Hors AppImage, NOTES_MEMOIRE_ESSAI simule un poste à cette mémoire (essais de bout en bout).
    ...(memoireDEssai === undefined ? {} : { capacite: async () => ({ memoire: memoireDEssai, processeurs: 16, libre: null }) }),
  });
}

function creerWhisper(obtenirCartes: () => Promise<GpuInfo[]>): WhisperService {
  // Mémos vocaux (docs/spec/memos.md) : serveur whisper.cpp livré dans l'AppImage, modèle téléchargé à la demande à côté d'elle.
  // Hors AppImage, NOTES_WHISPER_ADRESSE désigne un serveur déjà lancé (essais de bout en bout).
  const adresseWhisper = variableDEssai('NOTES_WHISPER_ADRESSE');
  return new WhisperService({
    dossier: dossierDeWhisper(process.env, homedir()),
    binaire: join(dossierRessources(), 'whisper', 'whisper-server'),
    // Une session à part, sans cookies ni cache partagés avec la fenêtre.
    telecharger: (adresse, signal) => session.fromPartition('telechargements-whisper').fetch(adresse, { signal }),
    surEtat: (etat) => prevenirLaFenetre(evenements.etatWhisperModifie, etat),
    carte: async () => {
      const carte = carteRetenue(await obtenirCartes());
      return carte?.dediee === true ? carte.nom : null;
    },
    ...(adresseWhisper === undefined ? {} : { adresseExterne: adresseWhisper }),
    // Vitesse de transcription propre à ce poste : à côté des réglages, pas dans le dossier des notes.
    mesures: new TranscriptionMeasures(join(app.getPath('userData'), 'transcriptions.json')),
  });
}

/** Détourage, correction, cartes graphiques et transcription : ce qui tourne sur le poste. */
export function creerServicesLocaux(arrets: (() => void)[]) {
  const detourage = new BackgroundRemoval(join(dossierRessources(), 'background-removal'));
  arrets.push(() => detourage.arreter());
  const correction = creerCorrection();
  void correction.demarrer();
  // Notes quitte : seule une installation en cours s'arrête, LanguageTool continue pour l'extension du navigateur.
  arrets.push(() => correction.arreter());
  const obtenirCartes = lecteurDeCartes();
  const whisper = creerWhisper(obtenirCartes);
  void whisper.demarrer();
  arrets.push(() => whisper.arreter());
  return { detourage, correction, obtenirCartes, whisper };
}

import type { Editor } from '@tiptap/react';
import { useSyncExternalStore } from 'react';
import type { NotesApi } from '../../../../shared/ipc-contract';
import { decrireCible, decrireSelection, decrireTouche, estChampSecret, ligneDuRapport } from './report-format';
import type { Cible } from './report-format';

/**
 * Enregistreur du rapport de problème (docs/spec/rapport.md). Pendant une durée choisie, il note ce qui se passe :
 * touches, clics, focus, collage, erreurs, console, appels au processus principal, transactions de l'éditeur,
 * état de la sync. Les caractères tapés dans un champ de mot de passe ou de clé sont masqués. Rien ne sort du
 * poste : le rapport est écrit dans le profil.
 */

export type EtatDuRapport = 'repos' | 'enregistre' | 'description' | 'fait';

export interface InstantaneDuRapport {
  etat: EtatDuRapport;
  /** Durée choisie en millisecondes, null pour « jusqu'à l'arrêt ». */
  duree: number | null;
  /** Millisecondes écoulées depuis le début de l'enregistrement. */
  ecoule: number;
  /** Dossier du rapport écrit, ou message d'erreur. */
  resultat: { ok: true; dossier: string } | { ok: false; message: string } | null;
}

/** Au-delà, les plus anciennes lignes sont oubliées (et le rapport le dit). */
const maxLignes = 20_000;

let instantane: InstantaneDuRapport = { etat: 'repos', duree: null, ecoule: 0, resultat: null };
const abonnes = new Set<() => void>();
let debut = 0;
let fin = 0;
let lignes: string[] = [];
let oubliees = 0;
let minuteur: ReturnType<typeof setInterval> | null = null;
let retirerLesEcouteurs: (() => void) | null = null;
let contexte: () => { chemin: string | null; titre: string | null; onglets: number } = () => ({ chemin: null, titre: null, onglets: 0 });

function changer(modification: Partial<InstantaneDuRapport>): void {
  instantane = { ...instantane, ...modification };
  for (const abonne of abonnes) {
    abonne();
  }
}

/** Un événement de plus, daté depuis le début. Sans effet hors enregistrement. */
export function noter(genre: string, detail: string): void {
  if (instantane.etat !== 'enregistre') {
    return;
  }
  lignes.push(ligneDuRapport(Date.now() - debut, genre, detail));
  if (lignes.length > maxLignes) {
    lignes.shift();
    oubliees += 1;
  }
}

export const enregistrementEnCours = (): boolean => instantane.etat === 'enregistre';

/** Le rapport sait quelle page est ouverte : donnée par la fenêtre principale. */
export function definirContexteDuRapport(lire: typeof contexte): void {
  contexte = lire;
}

/** La page ouverte, telle que la fenêtre principale la donne. */
export const lireContexteDuRapport = (): ReturnType<typeof contexte> => contexte();

/** Résumé d'une sélection de l'éditeur : son genre, ses bornes, le bloc, jamais le texte. */
function resumeDeLaSelection(editeur: Editor): string {
  const { selection } = editeur.state;
  return decrireSelection({ genre: selection.constructor.name, de: selection.from, a: selection.to, vide: selection.empty, bloc: selection.$from.parent.type.name });
}

/** Suit un éditeur de page : transactions du document et changements de sélection. Rend la fonction qui l'arrête. */
export function observerEditeur(editeur: Editor): () => void {
  const surTransaction = ({ transaction }: { transaction: { docChanged: boolean; steps: { toJSON(): { stepType?: string } }[]; getMeta(cle: string): unknown } }): void => {
    if (!enregistrementEnCours() || !transaction.docChanged) {
      return;
    }
    const types = [...new Set(transaction.steps.map((etape) => etape.toJSON().stepType ?? '?'))].join(', ');
    const origine = transaction.getMeta('uiEvent');
    noter('éditeur', `document modifié (${transaction.steps.length} étape${transaction.steps.length > 1 ? 's' : ''} : ${types})${typeof origine === 'string' ? `, origine ${origine}` : ''} ; ${resumeDeLaSelection(editeur)}`);
  };
  let derniere = '';
  const surSelection = (): void => {
    if (!enregistrementEnCours()) {
      return;
    }
    const resume = resumeDeLaSelection(editeur);
    if (resume !== derniere) {
      derniere = resume;
      noter('sélection', resume);
    }
  };
  const surFocus = (): void => noter('éditeur', 'prend le focus');
  const surPerteDeFocus = (): void => noter('éditeur', 'perd le focus');
  editeur.on('transaction', surTransaction);
  editeur.on('selectionUpdate', surSelection);
  editeur.on('focus', surFocus);
  editeur.on('blur', surPerteDeFocus);
  return () => {
    editeur.off('transaction', surTransaction);
    editeur.off('selectionUpdate', surSelection);
    editeur.off('focus', surFocus);
    editeur.off('blur', surPerteDeFocus);
  };
}

const commeCible = (element: EventTarget | null): Cible | null => (element instanceof Element ? (element as unknown as Cible) : null);

/** Résumé des arguments d'un appel : seulement les champs courts qui disent où (chemin, identifiant), jamais un contenu. */
function resumeDesArguments(args: unknown[]): string {
  const premier = args[0];
  if (typeof premier !== 'object' || premier === null) {
    return '';
  }
  const gardes = ['chemin', 'id', 'parent', 'ligne', 'champ', 'format', 'moment'];
  const morceaux = gardes.flatMap((cle) => {
    const valeur = (premier as Record<string, unknown>)[cle];
    return typeof valeur === 'string' && valeur.length <= 80 ? [`${cle}=${valeur}`] : [];
  });
  return morceaux.join(' ');
}

/** Enveloppe l'API du processus principal : chaque appel est noté (nom, durée, refus), sans les contenus. */
export function instrumenter(api: NotesApi): NotesApi {
  // Une copie, pas un proxy : l'objet du preload est figé, un proxy ne peut pas en changer les valeurs.
  const copie: Record<string, unknown> = {};
  for (const [nom, valeur] of Object.entries(api)) {
    if (typeof valeur !== 'function' || nom.startsWith('sur')) {
      copie[nom] = valeur;
      continue;
    }
    copie[nom] = (...args: unknown[]): unknown => {
      const depart = Date.now();
      const resultat = (valeur as (...a: unknown[]) => unknown)(...args);
      if (enregistrementEnCours() && resultat instanceof Promise) {
        const arguments_ = resumeDesArguments(args);
        resultat.then(
          (retour: unknown) => {
            const refus = typeof retour === 'object' && retour !== null && (retour as { ok?: unknown }).ok === false;
            noter('appel', `${nom}${arguments_ === '' ? '' : ` ${arguments_}`} ${Date.now() - depart} ms${refus ? ` REFUSÉ : ${JSON.stringify((retour as { erreur?: unknown; message?: unknown }).erreur ?? (retour as { message?: unknown }).message ?? '').slice(0, 200)}` : ''}`);
          },
          (erreur: unknown) => noter('appel', `${nom}${arguments_ === '' ? '' : ` ${arguments_}`} ${Date.now() - depart} ms ÉCHEC : ${erreur instanceof Error ? erreur.message : String(erreur)}`),
        );
      }
      return resultat;
    };
  }
  return copie as unknown as NotesApi;
}

/** Branche tous les écouteurs de la fenêtre ; rend la fonction qui les retire. */
function brancherLesEcouteurs(): () => void {
  const cles: [string, (evenement: never) => void][] = [];
  const ecouter = <T extends Event>(type: string, reaction: (evenement: T) => void): void => {
    const fonction = reaction as (evenement: never) => void;
    window.addEventListener(type, fonction as unknown as EventListener, true);
    cles.push([type, fonction]);
  };

  ecouter<KeyboardEvent>('keydown', (evenement) => {
    const cible = commeCible(evenement.target);
    noter('touche', `${decrireTouche(evenement, estChampSecret(cible))}  → ${decrireCible(cible)}`);
  });
  ecouter<MouseEvent>('mousedown', (evenement) => {
    noter('clic', `${['gauche', 'milieu', 'droit'][evenement.button] ?? `bouton ${evenement.button}`}${evenement.detail > 1 ? ` ×${evenement.detail}` : ''} en ${Math.round(evenement.clientX)},${Math.round(evenement.clientY)} → ${decrireCible(commeCible(evenement.target))}`);
  });
  ecouter<MouseEvent>('contextmenu', (evenement) => noter('clic droit', `menu contextuel → ${decrireCible(commeCible(evenement.target))}`));
  ecouter<FocusEvent>('focusin', (evenement) => noter('focus', decrireCible(commeCible(evenement.target))));
  for (const type of ['copy', 'cut', 'paste'] as const) {
    ecouter<ClipboardEvent>(type, (evenement) => {
      const types = [...(evenement.clipboardData?.types ?? [])].join(' ');
      const taille = evenement.clipboardData?.getData('text/plain').length ?? 0;
      noter(type === 'paste' ? 'coller' : type === 'copy' ? 'copier' : 'couper', `${taille} caractères (${types}) → ${decrireCible(commeCible(evenement.target))}`);
    });
  }
  for (const type of ['dragstart', 'drop'] as const) {
    ecouter<DragEvent>(type, (evenement) => noter('glisser', `${type} → ${decrireCible(commeCible(evenement.target))}`));
  }
  ecouter<ErrorEvent>('error', (evenement) => noter('ERREUR', `${evenement.message} (${evenement.filename.split('/').pop() ?? ''}:${evenement.lineno})`));
  ecouter<PromiseRejectionEvent>('unhandledrejection', (evenement) => noter('ERREUR', `promesse rejetée : ${evenement.reason instanceof Error ? evenement.reason.message : String(evenement.reason)}`));
  ecouter<Event>('resize', () => noter('fenêtre', `taille ${window.innerWidth} × ${window.innerHeight}`));
  ecouter<Event>('online', () => noter('réseau', 'poste en ligne'));
  ecouter<Event>('offline', () => noter('réseau', 'poste hors ligne'));
  const visibilite = (): void => noter('fenêtre', document.visibilityState === 'visible' ? 'visible' : 'masquée');
  document.addEventListener('visibilitychange', visibilite);

  // La console de l'affichage : erreurs et avertissements.
  const originaux = { error: console.error, warn: console.warn };
  for (const niveau of ['error', 'warn'] as const) {
    console[niveau] = (...morceaux: unknown[]): void => {
      noter(`console ${niveau}`, morceaux.map((morceau) => (morceau instanceof Error ? morceau.message : String(morceau))).join(' ').slice(0, 400));
      originaux[niveau].apply(console, morceaux);
    };
  }
  // L'état de la sync, tel que le processus principal le tient.
  const desabonnerSync = window.notes.surEtatSync((etat) => noter('sync', `${etat.etat}`));

  return () => {
    for (const [type, fonction] of cles) {
      window.removeEventListener(type, fonction as unknown as EventListener, true);
    }
    document.removeEventListener('visibilitychange', visibilite);
    console.error = originaux.error;
    console.warn = originaux.warn;
    desabonnerSync();
  };
}

/** Lance l'enregistrement pour `duree` millisecondes (null : jusqu'à l'arrêt). */
export function demarrer(duree: number | null): void {
  if (instantane.etat === 'enregistre') {
    return;
  }
  lignes = [];
  oubliees = 0;
  debut = Date.now();
  changer({ etat: 'enregistre', duree, ecoule: 0, resultat: null });
  const { chemin, titre, onglets } = contexte();
  noter('début', `${chemin === null ? 'aucune page ouverte' : `page ouverte : ${titre ?? ''} (${chemin})`}, ${onglets} onglet${onglets > 1 ? 's' : ''}`);
  retirerLesEcouteurs = brancherLesEcouteurs();
  void window.notes.capturerPourRapport({ moment: 'debut' });
  minuteur = setInterval(() => {
    const ecoule = Date.now() - debut;
    changer({ ecoule });
    if (instantane.duree !== null && ecoule >= instantane.duree) {
      void terminer();
    }
  }, 250);
}

function arreter(): void {
  if (minuteur !== null) {
    clearInterval(minuteur);
    minuteur = null;
  }
  retirerLesEcouteurs?.();
  retirerLesEcouteurs = null;
}

/** Arrête l'enregistrement (durée écoulée ou arrêt demandé) et passe à la description du problème. */
export async function terminer(): Promise<void> {
  if (instantane.etat !== 'enregistre') {
    return;
  }
  noter('fin', 'enregistrement terminé');
  arreter();
  fin = Date.now();
  changer({ etat: 'description', ecoule: fin - debut });
  await window.notes.capturerPourRapport({ moment: 'fin' }).catch(() => undefined);
}

/** Abandonne l'enregistrement ou la description : rien n'est écrit. */
export function annuler(): void {
  arreter();
  lignes = [];
  void window.notes.abandonnerRapport();
  changer({ etat: 'repos', ecoule: 0, resultat: null });
}

/** Retour à l'état de départ, après avoir montré le résultat. */
export function fermer(): void {
  changer({ etat: 'repos', ecoule: 0, resultat: null });
}

/** Écrit le rapport : description, chronologie, captures, et la page ouverte si on la joint. */
export async function enregistrerLeRapport(description: string, joindreLaPage: boolean): Promise<boolean> {
  if (instantane.etat !== 'description') {
    return false;
  }
  const { chemin, titre } = contexte();
  let page: { chemin: string; corps: string } | null = null;
  if (joindreLaPage && chemin !== null) {
    const lue = await window.notes.lirePage({ chemin });
    page = lue.ok ? { chemin: `${titre ?? ''} (${chemin})`, corps: lue.corps } : null;
  }
  const entete = oubliees === 0 ? [] : [`(${oubliees} lignes les plus anciennes oubliées)`];
  const resultat = await window.notes.ecrireRapport({
    description,
    evenements: [...entete, ...lignes].join('\n'),
    debut,
    fin,
    contexte: {
      thème: document.documentElement.dataset['theme'] ?? 'défaut',
      'fenêtre (affichage)': `${window.innerWidth} × ${window.innerHeight}, zoom ${Math.round(window.devicePixelRatio * 100)} %`,
      langue: navigator.language,
    },
    page,
  });
  // Un échec garde la description : on peut réessayer sans rien perdre.
  changer({ etat: resultat.ok ? 'fait' : 'description', resultat });
  if (resultat.ok) {
    lignes = [];
  }
  return resultat.ok;
}

export const magasinDeRapport = {
  lire: (): InstantaneDuRapport => instantane,
  abonner: (abonne: () => void): (() => void) => {
    abonnes.add(abonne);
    return () => abonnes.delete(abonne);
  },
};

export function useRapport(): InstantaneDuRapport {
  return useSyncExternalStore(magasinDeRapport.abonner, magasinDeRapport.lire);
}

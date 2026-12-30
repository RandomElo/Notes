import { Extension } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';

/*
 * Mémo vocal d'une tâche (docs/spec/memos.md) : la tâche porte la marque du mémo,
 * « 🎤 Mémo vocal du 25/11/2026 à 10:12:33 ». Deux boutons la suivent dans
 * l'éditeur : « Écouter » lit le mémo sur place, « Écrire » ouvre la fenêtre où
 * Eloi écoute le mémo et écrit ce qu'il dit (`TaskMemoDialog`), dont le texte prend
 * la place de la marque.
 */

const motifDeMarque = /🎤 Mémo vocal du \d{2}\/\d{2}\/\d{4} à \d{2}:\d{2}:\d{2}/g;

export type MemoReplacement = 'ecrit' | 'verrou' | 'absente';

export interface TaskMemoRequest {
  genre: 'ecrire' | 'ecouter';
  marque: string;
  /** Remplace la marque par ce texte, sur une ligne. */
  remplacer: (texte: string) => MemoReplacement;
  /** Nom de l'appareil qui édite la page ('' s'il est inconnu), null si la page est modifiable ici. */
  verrou: () => string | null;
  /** Reprend la page à l'autre appareil. */
  forcer: () => Promise<void>;
}

export interface TaskMemoOptions {
  /** Nom de l'appareil qui tient le verrou de la page, null si personne. */
  verrou: () => string | null;
  forcer: () => Promise<void>;
}

const ecouteurs = new Set<(demande: TaskMemoRequest) => void>();

/** Appelé à chaque clic sur « Écouter » ou « Écrire » ; rend de quoi se désabonner. */
export function ecouterMemosDeTaches(ecouteur: (demande: TaskMemoRequest) => void): () => void {
  ecouteurs.add(ecouteur);
  return () => ecouteurs.delete(ecouteur);
}

// Mémo en cours de lecture : son bouton « Écouter » devient « Pause ».
let marqueEnLecture: string | null = null;

/** Change l'état des boutons « Écouter » de la page affichée. */
export function signalerLecture(marque: string | null): void {
  marqueEnLecture = marque;
  for (const element of document.querySelectorAll<HTMLButtonElement>('button[data-memo-ecouter]')) {
    dessinerEcoute(element, element.dataset.memoEcouter === marque);
  }
}

const espaceSvg = 'http://www.w3.org/2000/svg';

/** Icône au trait, comme celles de Lucide, construite sans HTML. */
function icone(formes: [string, Record<string, string>][]): SVGSVGElement {
  const svg = document.createElementNS(espaceSvg, 'svg');
  for (const [nom, valeur] of Object.entries({ viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) {
    svg.setAttribute(nom, valeur);
  }
  for (const [balise, attributs] of formes) {
    const forme = document.createElementNS(espaceSvg, balise);
    for (const [nom, valeur] of Object.entries(attributs)) {
      forme.setAttribute(nom, valeur);
    }
    svg.append(forme);
  }
  return svg;
}

const iconeLecture = (): SVGSVGElement => icone([['polygon', { points: '6 3 20 12 6 21 6 3' }]]);
const iconePause = (): SVGSVGElement =>
  icone([
    ['rect', { x: '14', y: '4', width: '4', height: '16', rx: '1' }],
    ['rect', { x: '6', y: '4', width: '4', height: '16', rx: '1' }],
  ]);
const iconeCrayon = (): SVGSVGElement =>
  icone([
    ['path', { d: 'M13 21h8' }],
    ['path', { d: 'M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z' }],
  ]);

function dessinerEcoute(element: HTMLButtonElement, enLecture: boolean): void {
  const libelle = document.createElement('span');
  libelle.textContent = enLecture ? 'Pause' : 'Écouter';
  element.replaceChildren(enLecture ? iconePause() : iconeLecture(), libelle);
  element.title = enLecture ? 'Mettre le mémo en pause' : 'Écouter le mémo';
}

/** Début et fin de la première occurrence de la marque dans la page. */
function trouverMarque(doc: ProseMirrorNode, marque: string): { de: number; a: number } | null {
  let trouvee: { de: number; a: number } | null = null;
  doc.descendants((noeud, position) => {
    if (trouvee !== null) {
      return false;
    }
    const rang = noeud.isText ? (noeud.text ?? '').indexOf(marque) : -1;
    if (rang !== -1) {
      trouvee = { de: position + rang, a: position + rang + marque.length };
    }
    return true;
  });
  return trouvee;
}

/** Remplace la marque par le texte, réduit à une ligne : une tâche n'en a qu'une. */
export function remplacerMarqueDansLaVue(vue: EditorView, marque: string, texte: string): MemoReplacement {
  const lieu = trouverMarque(vue.state.doc, marque);
  const propre = texte.replace(/\s+/g, ' ').trim();
  if (!vue.editable) {
    return 'verrou';
  }
  if (lieu === null || propre === '') {
    return 'absente';
  }
  vue.dispatch(vue.state.tr.insertText(propre, lieu.de, lieu.a));
  return 'ecrit';
}

function boutons(vue: EditorView, marque: string, options: TaskMemoOptions): HTMLElement {
  const demande = (genre: TaskMemoRequest['genre']): TaskMemoRequest => ({
    genre,
    marque,
    remplacer: (texte) => remplacerMarqueDansLaVue(vue, marque, texte),
    verrou: () => (vue.editable ? null : (options.verrou() ?? '')),
    forcer: options.forcer,
  });
  const creer = (genre: TaskMemoRequest['genre'], classe: string): HTMLButtonElement => {
    const element = document.createElement('button');
    element.type = 'button';
    element.className = `bouton-memo-de-tache ${classe}`;
    // Le curseur reste où il est : le clic ne doit pas entrer dans le contenu.
    element.addEventListener('mousedown', (evenement) => evenement.preventDefault());
    element.addEventListener('click', () => {
      const envoyee = demande(genre);
      for (const ecouteur of ecouteurs) {
        ecouteur(envoyee);
      }
    });
    return element;
  };
  const ecouter = creer('ecouter', 'bouton-memo-ecouter');
  ecouter.dataset.memoEcouter = marque;
  dessinerEcoute(ecouter, marqueEnLecture === marque);
  const ecrire = creer('ecrire', 'bouton-memo-ecrire');
  ecrire.title = 'Écouter le mémo et écrire ce qu’il dit';
  const libelle = document.createElement('span');
  libelle.textContent = 'Écrire';
  ecrire.append(iconeCrayon(), libelle);
  const groupe = document.createElement('span');
  groupe.className = 'boutons-memo-de-tache';
  groupe.contentEditable = 'false';
  groupe.append(ecouter, ecrire);
  return groupe;
}

function decorations(doc: ProseMirrorNode, options: TaskMemoOptions): DecorationSet {
  const liste: Decoration[] = [];
  doc.descendants((noeud, position) => {
    if (!noeud.isText) {
      return true;
    }
    for (const trouve of (noeud.text ?? '').matchAll(motifDeMarque)) {
      const marque = trouve[0];
      liste.push(Decoration.widget(position + trouve.index + marque.length, (vue) => boutons(vue, marque, options), { side: 1, key: `memo-${marque}`, ignoreSelection: true, stopEvent: () => true }));
    }
    return false;
  });
  return liste.length === 0 ? DecorationSet.empty : DecorationSet.create(doc, liste);
}

const cle = new PluginKey<DecorationSet>('memosDeTaches');

/** Les boutons « Écouter » et « Écrire » après chaque marque de mémo vocal. */
export const TaskMemoMarkers = Extension.create<TaskMemoOptions>({
  name: 'memosDeTaches',

  addOptions() {
    return { verrou: () => null, forcer: () => Promise.resolve() };
  },

  addProseMirrorPlugins() {
    const options = this.options;
    return [
      new Plugin<DecorationSet>({
        key: cle,
        state: {
          init: (_config, etat) => decorations(etat.doc, options),
          apply: (tr, ancien) => (tr.docChanged ? decorations(tr.doc, options) : ancien),
        },
        props: {
          decorations: (etat) => cle.getState(etat),
        },
      }),
    ];
  },
});

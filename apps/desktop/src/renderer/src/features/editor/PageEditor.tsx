import { natureDIcone } from '@notes/core';
import type { PageMode, TreeNode } from '@notes/core';
import { avecLargeursDesTableaux, convertirEnListe, documentDuCorps, estTableauDeBase, ouvrirNouvelleTache, ecrireMarkdown, largeursDesTableaux, libelleDAdresse, lireMarkdown, mentionsARenommer } from '@notes/document';
import type { ImageAttributes, OutlineEntry } from '@notes/document';
import { SubpagesBlock, TableauDeBaseCache, classeDePage, definirTableauDeBaseCache, extensionsDAffichage, variablesDeSurcharge } from '@notes/ui';
import { Node as NoeudTiptap } from '@tiptap/core';
import type { AnyExtension } from '@tiptap/core';
import { Dropcursor, Gapcursor, Placeholder, UndoRedo } from '@tiptap/extensions';
import { history } from '@tiptap/pm/history';
import { EditorContent, ReactNodeViewRenderer, useEditor } from '@tiptap/react';
import type { MentionedPage, Theme } from '@notes/ui';
import type { Editor } from '@tiptap/react';
import { Copy, Download, EllipsisVertical, FileText, List, ListChecks, Lock, Settings2, Sparkles, Table2, X } from 'lucide-react';
import { Selection, TextSelection } from '@tiptap/pm/state';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { MemosState } from '../../../../shared/memos-contract';
import { api } from '../../lib/ipc';
import { estBooleen, useStoredState } from '../../state/useStoredState';
import { AiDialog } from '../ai/AiDialog';
import { blocsSelectionnes } from '../ai/selected-blocks';
import type { BlockRange } from '../ai/selected-blocks';
import { MemoList } from '../voice-memos/MemoList';
import { BlockHandle } from '../blocks/BlockHandle';
import { BlockKeys } from '../blocks/block-extension';
import { CodeBlockView } from '../code-block/CodeBlockView';
import { CodePaste } from '../code-block/code-paste';
import { ConflictNotice, useConflits } from '../conflicts/ConflictNotice';
import { ImageCopy } from '../images/image-copy';
import { ImageFiles, ajouterEnWebp } from '../images/image-files';
import { ImageLinkPrompt } from '../images/ImageLinkPrompt';
import { MarkdownPaste, collerEnTexte } from '../markdown-paste/markdown-paste';
import { MarkdownPastePrompt } from '../markdown-paste/MarkdownPastePrompt';
import { ImageResizeHandles } from '../images/ImageResizeHandles';
import { adresseDImage } from '../images/image-url';
import { ImageToolbar } from '../images/ImageToolbar';
import { ImageViewer } from '../images/ImageViewer';
import { insererImages } from '../images/insert-images';
import { LinkBehaviour } from '../links/link-extension';
import type { LinkOptions } from '../links/link-extension';
import { LinkTooltip } from '../links/LinkTooltip';
import { adresseDeFavicon, mentionnerLeSite } from '../links/site-mention';
import { MentionKeys } from '../mentions/mention-extension';
import { MentionMenu } from '../mentions/MentionMenu';
import { annuaireDesPages } from '../mentions/pages-directory';
import { inscrireEditeurOuvert } from '../mentions/rename-follow';
import { PageHeaderIcon } from '../page-icon/PageHeaderIcon';
import { PageIcon } from '../page-icon/PageIcon';
import { ContextMenu } from '../sidebar/ContextMenu';
import type { MenuItem } from '../sidebar/ContextMenu';
import { SlashMenu } from '../slash-menu/SlashMenu';
import { SpellcheckDecorations } from '../spellcheck/spellcheck-extension';
import { SpellPopover } from '../spellcheck/SpellPopover';
import { SlashKeys } from '../slash-menu/slash-extension';
import type { SlashActions } from '../slash-menu/slash-extension';
import { TableGridPicker } from '../tables/TableGridPicker';
import { RowColumnGrips } from '../tables/RowColumnGrips';
import { TableHandles } from '../tables/TableHandles';
import { ColumnResize } from '../tables/column-resize';
import { inscrireCibleDAjout } from '../markdown-drop/append-target';
import { TableKeys } from '../tables/table-keys';
import { OutlineDialog } from '../outline/OutlineDialog';
import { OutlineRail } from '../outline/OutlineRail';
import { allerAuTitre, useOutline } from '../outline/useOutline';
import { FloatingToolbar } from '../toolbar/FloatingToolbar';
import { FindBar } from '../find/FindBar';
import { BaseModeDialog } from '../database/BaseModeDialog';
import { DatabaseView } from '../database/DatabaseView';
import { PageFind } from '../find/find-extension';
import { TodoMode, cleDuModeListe, definirModeListe } from '../todo-mode/todo-extension';
import { TaskMemoMarkers, type TaskMemoOptions } from '../voice-memos/memo-marker-extension';
import { allerALaFin } from './end-click';
import { CurseurItalique } from './italic-caret';
import { PageSaver } from './page-saver';
import type { SaveState } from './page-saver';
import { PageTitle } from './PageTitle';
import { observerEditeur } from '../bug-report/recorder';
import { inscrireVidage } from './pending-saves';
import { SaveIndicator } from './SaveIndicator';
import { usePageLock } from './usePageLock';

/** Temps sans frappe avant l'enregistrement automatique. */
const delaiEnregistrementMs = 800;
const delaiDeRepriseMs = 5000;

interface ExtensionsDeLEditeur {
  /** Chemin actuel de la page, lu au moment où il sert (la page peut être renommée pendant qu'elle est ouverte). */
  chemin: () => string;
  agrandir: (attributs: ImageAttributes, adresse: string) => void;
  surErreurDImage: (message: string) => void;
  surLienDImage: (adresse: string, position: number) => void;
  surMarkdown: (texte: string, position: number) => void;
  /** Ouverture d'une page par un lien ou une mention, et titre d'une page pour un lien collé. */
  liens: LinkOptions;
  /** « Terminé » replié ou déplié, en mode liste. */
  surRepli: (replie: boolean) => void;
  /** Verrou de la page, pour la fenêtre d'un mémo de tâche. */
  memos: TaskMemoOptions;
}

/** Icône d'une page mentionnée : celle de la page, sinon une page blanche. */
function IconeDeMention({ page }: { page: MentionedPage }) {
  return <PageIcon icone={page.icone} chemin={page.chemin} defaut={<FileText className="inline size-[1em]" aria-hidden="true" />} />;
}

/**
 * Ce que l'éditeur ajoute au schéma partagé et à son affichage : barre des
 * blocs de code, gestion des blocs au clavier, menu « / », tableaux, images
 * collées ou déposées, correction orthographique, annuler et rétablir,
 * curseur entre deux blocs, repère de dépôt, invite.
 */
function extensionsDeLEditeur({ chemin, agrandir, surErreurDImage, surLienDImage, surMarkdown, liens, surRepli, memos }: ExtensionsDeLEditeur): AnyExtension[] {
  const affichage = extensionsDAffichage(
    { resoudre: (src) => adresseDImage(chemin(), src), agrandir },
    { pages: annuaireDesPages, Icone: IconeDeMention, ouvrir: liens.ouvrirPage },
    { favicon: adresseDeFavicon },
  );
  return [
    ...affichage.map((extension) => (extension instanceof NoeudTiptap && extension.name === 'codeBlock' ? extension.extend({ addNodeView: () => ReactNodeViewRenderer(CodeBlockView) }) : extension)),
    BlockKeys,
    SlashKeys,
    MentionKeys,
    TableKeys,
    ColumnResize,
    CodePaste,
    ImageFiles.configure({ chemin, surErreur: surErreurDImage, surLienDImage }),
    MarkdownPaste.configure({ surMarkdown }),
    ImageCopy.configure({ chemin, surErreur: surErreurDImage }),
    // Après les images : un lien d'image collé leur revient.
    LinkBehaviour.configure(liens),
    SpellcheckDecorations,
    CurseurItalique,
    PageFind,
    TableauDeBaseCache,
    TodoMode.configure({ surRepli }),
    TaskMemoMarkers.configure(memos),
    UndoRedo,
    Gapcursor,
    Dropcursor.configure({ color: 'var(--color-accent)', width: 2 }),
    Placeholder.configure({
      // Page vide. L'invite d'une tâche vide vient du mode liste (todo-extension.ts).
      placeholder: ({ editor }) => (cleDuModeListe.getState(editor.state)?.actif === true ? 'Nouvelle tâche' : 'Écris ici, ou tape / pour choisir un bloc'),
    }),
  ];
}

type Chargement = { etat: 'lecture' } | { etat: 'pret'; corps: string; surcharges: Record<string, string>; largeurs: number[][] } | { etat: 'erreur'; message: string };

interface PageEditorProps {
  /** La page ouverte. Le composant est recréé quand on change de page (clé = identifiant). */
  noeud: TreeNode;
  /** Renomme la page ouverte. Rend le message d'erreur en cas d'échec, null sinon. */
  surRenommage: (titre: string) => Promise<string | null>;
  /** Crée une sous-page de la page ouverte (commande « Page enfant » du menu « / »). */
  surSousPage: () => void;
  /** Vrai quand le curseur doit aller dans le contenu (page qui vient d'être créée et nommée). */
  entrer: boolean;
  surEntree: () => void;
  /** Le thème appliqué : les couleurs propres à la page s'y ajoutent. */
  theme: Theme;
  /** Ouvre l'écran de résolution d'une version en conflit de cette page. */
  surConflit: (sauvegarde: string) => void;
  /** Ouvre une page depuis un lien ou une mention. « nouvelOnglet » : Ctrl+clic ou clic du milieu. */
  surOuvrirPage: (id: string, nouvelOnglet: boolean) => void;
  /** Ouvre le choix de l'icône de la page sous ce point. */
  surIcone: (x: number, y: number) => void;
  /** Ouvre la fenêtre d'export de la page. */
  surExport: () => void;
  /** Passe la page en mode liste de tâches, ou l'en sort. Rend le message d'erreur, null sinon. */
  surMode: (mode: PageMode | null) => Promise<string | null>;
  /** Mémos en attente, pour la page « Mémos vocaux » seulement (docs/spec/memos.md) ; null pour toute autre page. */
  memos: MemosState | null;
  surMemos: (etat: MemosState) => void;
  /** Les sous-pages ont changé hors de l'arborescence (ligne ajoutée à une base) : elle se relit. */
  surArbreModifie: () => void;
  /** Met des pages à la corbeille (une ligne d'une base), leurs onglets se fermant. */
  surCorbeille: (noeuds: TreeNode[]) => Promise<boolean>;
}

/** Page ouverte : fil d'Ariane, titre, puis l'éditeur de son contenu. */
export function PageEditor({
  noeud,
  surRenommage,
  surSousPage,
  entrer,
  surEntree,
  theme,
  surConflit,
  surOuvrirPage,
  surIcone,
  surExport,
  surMode,
  memos,
  surMemos,
  surArbreModifie,
  surCorbeille,
}: PageEditorProps) {
  // Entrée ou flèche bas dans le titre : le curseur passe au début du contenu.
  const [descentes, descendre] = useState(0);
  const [chargement, definirChargement] = useState<Chargement>({ etat: 'lecture' });
  const [enregistrement, definirEnregistrement] = useState<SaveState>({ genre: 'enregistre' });
  const cheminDeDepart = useRef(noeud.chemin);
  const verrou = usePageLock(noeud.chemin);
  const lectureSeule = verrou.verrou.etat === 'autre';
  const conflits = useConflits(noeud.chemin);
  const [editeur, definirEditeur] = useState<Editor | null>(null);
  const sommaire = useOutline(editeur);
  const [sommaireOuvert, definirSommaireOuvert] = useState(false);
  const [iaOuverte, definirIaOuverte] = useState(false);
  // Blocs sélectionnés à l'ouverture des fonctions IA : elles ne portent que sur eux. null : toute la page.
  const [zoneIa, definirZoneIa] = useState<BlockRange | null>(null);
  // Menu « ⋮ » du haut de la page, ouvert sous son bouton.
  const [menu, definirMenu] = useState<{ x: number; y: number } | null>(null);
  const boutonMenu = useRef<HTMLButtonElement>(null);
  // Le fil d'Ariane de la page : titres séparés par « / ». « Copier le chemin » en copie exactement ce texte.
  const filDAriane = noeud.chemin.split('/').join(' / ');
  const [cheminCopie, definirCheminCopie] = useState(false);
  useEffect(() => {
    if (!cheminCopie) {
      return;
    }
    const attente = window.setTimeout(() => definirCheminCopie(false), 1500);
    return () => window.clearTimeout(attente);
  }, [cheminCopie]);
  const modeListe = noeud.mode === 'todo';
  const [erreurDeMode, definirErreurDeMode] = useState<string | null>(null);
  // Activer le mode écrit `mode: todo`, puis convertit la page en tâches dans l'éditeur : une étape d'annulation,
  // enregistrée comme une frappe. Le quitter ne touche pas au contenu, les tâches restent des cases normales.
  const basculerModeListe = async (): Promise<void> => {
    const activer = !modeListe;
    const erreur = await surMode(activer ? 'todo' : null);
    definirErreurDeMode(erreur);
    if (erreur === null && activer && editeur !== null && !editeur.isDestroyed) {
      // La page devient une liste, et une tâche vide attend avant « Terminé » : on peut écrire tout de suite.
      const tr = editeur.state.tr;
      convertirEnListe(tr);
      const curseur = ouvrirNouvelleTache(tr);
      editeur.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, curseur)).scrollIntoView());
      editeur.view.focus();
    }
  };
  // Base de données (docs/spec/base-de-donnees.md) : seul l'en-tête change ; la vue de la base écrit ensuite son tableau dans la page.
  const modeBase = noeud.mode === 'base';
  // En passant en base, une question : une page par ligne, ou des lignes sans page (le tableau de la page).
  const [choixDuModeDeBase, definirChoixDuModeDeBase] = useState(false);
  const [parametresDeBase, definirParametresDeBase] = useState(false);
  const basculerBase = async (): Promise<void> => {
    if (modeBase) {
      definirErreurDeMode(await surMode(null));
    } else {
      definirChoixDuModeDeBase(true);
    }
  };
  const passerEnBase = async (lignes: 'pages' | 'tableau'): Promise<void> => {
    definirChoixDuModeDeBase(false);
    // Le mode des lignes s'écrit avant : la vue de la base s'ouvre directement dans le bon mode (passer en base garde une configuration présente).
    const lue = await api.lireBase({ chemin: noeud.chemin });
    if (lue.ok && lignes === 'pages' && lue.config.lignes !== 'tableau') {
      definirErreurDeMode(await surMode('base'));
      return;
    }
    const ecrite = lue.ok ? await api.changerConfigDeBase({ chemin: noeud.chemin, config: lignes === 'tableau' ? { ...lue.config, lignes: 'tableau', repliees: [] } : { ...lue.config, lignes: 'pages' } }) : lue;
    definirErreurDeMode(ecrite.ok ? await surMode('base') : ecrite.erreur.message);
  };
  useEffect(() => {
    if (editeur !== null && !editeur.isDestroyed) {
      definirTableauDeBaseCache(editeur.view, modeBase);
    }
  }, [editeur, modeBase]);
  // Corps de la page tel qu'il est dans l'éditeur, en Markdown (fourni par la surface d'édition).
  const lireCorps = useRef<(() => string) | null>(null);
  const lireLeCorps = useMemo(() => () => lireCorps.current?.() ?? '', []);
  const allerA = (entree: OutlineEntry): void => {
    definirSommaireOuvert(false);
    if (editeur !== null && !editeur.isDestroyed) {
      allerAuTitre(editeur, entree);
    }
  };

  useEffect(() => {
    let actif = true;
    void api.lirePage({ chemin: cheminDeDepart.current }).then((lu) => {
      if (actif) {
        definirChargement(lu.ok ? { etat: 'pret', corps: lu.corps, surcharges: lu.surcharges, largeurs: lu.largeursDesTableaux } : { etat: 'erreur', message: lu.erreur.message });
      }
    });
    return () => {
      actif = false;
    };
  }, []);

  // Couleurs propres à cette page (`theme_overrides` du front-matter) : posées sur son conteneur, elles ne
  // débordent pas sur l'arborescence. Ce qui n'est pas une couleur de la palette est ignoré.
  const surcharges = chargement.etat === 'pret' ? chargement.surcharges : null;
  const couleurs = useMemo(() => (surcharges === null ? {} : variablesDeSurcharge(surcharges, theme).variables), [surcharges, theme]);
  const surSurcharges = useMemo(
    () => (recues: Record<string, string>) =>
      definirChargement((actuel) => (actuel.etat === 'pret' && JSON.stringify(actuel.surcharges) !== JSON.stringify(recues) ? { ...actuel, surcharges: recues } : actuel)),
    [],
  );

  return (
    <div data-zone-page style={couleurs as CSSProperties} className="bg-fond text-texte -mr-6 -ml-12 flex min-h-full pr-6 pl-12">
      <article className="mx-auto max-w-(--ui-largeur-contenu) min-w-0 flex-1 pb-[40vh]">
        {/* Reste visible quand la page défile : c'est là que s'affiche le résultat de l'enregistrement. */}
        <div data-haut-de-page className="bg-fond sticky top-0 z-10 -mx-2 flex items-center justify-between gap-4 px-2 py-2">
          <p className="text-discret min-w-0 truncate text-xs">{filDAriane}</p>
          <div className="flex shrink-0 items-center gap-2">
            {cheminCopie && (
              <p role="status" className="text-discret shrink-0 text-xs">
                Chemin copié
              </p>
            )}
            {chargement.etat === 'pret' && <SaveIndicator etat={enregistrement} />}
            <button
              ref={boutonMenu}
              type="button"
              // Menu ouvert : le clic sur ce bouton le referme, sans que le menu se ferme d'abord puis se rouvre.
              onMouseDown={(evenement) => menu !== null && evenement.stopPropagation()}
              onClick={(evenement) => {
                const boite = evenement.currentTarget.getBoundingClientRect();
                // Aligné à droite sous le bouton (le menu fait au moins 12 rem de large).
                definirMenu(menu === null ? { x: boite.right - 224, y: boite.bottom + 4 } : null);
              }}
              aria-label="Actions de la page"
              aria-haspopup="menu"
              aria-expanded={menu !== null}
              title="Sommaire, mode liste, base de données, fonctions IA, export"
              className={`flex size-6 items-center justify-center rounded outline-0 ${menu === null ? 'text-discret hover:bg-texte/10 hover:text-texte focus-visible:bg-texte/20 focus-visible:text-texte' : 'bg-texte/20 text-texte'}`}
            >
              <EllipsisVertical className="size-4" aria-hidden="true" />
            </button>
          </div>
        </div>
        {/* Le titre de la page est le niveau 1 : dans le contenu, `#` est le premier niveau en dessous. */}
        <div className={`group/entete ${natureDIcone(noeud.icone) === null ? 'pt-3.5' : 'pt-6'}`}>
          <PageHeaderIcon icone={noeud.icone} chemin={noeud.chemin} lectureSeule={lectureSeule} surOuverture={surIcone} />
          <PageTitle titre={noeud.titre} surRenommage={surRenommage} surDescente={() => descendre((compte) => compte + 1)} lectureSeule={lectureSeule} />
        </div>

        {modeBase ? (
          <DatabaseView
            chemin={noeud.chemin}
            signatureDesLignes={noeud.enfants.map((enfant) => `${enfant.id ?? ''}:${enfant.titre}:${enfant.icone ?? ''}`).join('|')}
            etats={theme.database.states}
            lectureSeule={lectureSeule}
            editeur={editeur}
            surOuvrirPage={surOuvrirPage}
            surArbreModifie={surArbreModifie}
            surCorbeille={async (cheminDeLaLigne) => {
              const enfant = noeud.enfants.find((autre) => autre.chemin === cheminDeLaLigne);
              return enfant === undefined ? false : surCorbeille([enfant]);
            }}
            parametresOuverts={parametresDeBase}
            surFermerParametres={() => definirParametresDeBase(false)}
          />
        ) : (
          <SubpagesBlock
            pages={noeud.enfants.filter((enfant) => enfant.id !== null).map((enfant) => ({ cle: enfant.id!, titre: enfant.titre }))}
            icone={(page) => {
              const enfant = noeud.enfants.find((autre) => autre.id === page.cle);
              return enfant === undefined ? null : (
                <PageIcon
                  icone={enfant.icone}
                  chemin={enfant.chemin}
                  defaut={enfant.mode === 'todo' ? <ListChecks className="size-[1em]" /> : <FileText className="size-[1em]" />}
                  className="text-discret"
                />
              );
            }}
            ouvrir={(page, evenement) => surOuvrirPage(page.cle, evenement.button === 1 || !(evenement.ctrlKey || evenement.metaKey))}
            {...(lectureSeule ? {} : { creer: surSousPage })}
          />
        )}
        {verrou.verrou.etat === 'autre' && <LockNotice nom={verrou.verrou.nom} surForcage={verrou.forcer} />}
        <ConflictNotice conflits={conflits} surResolution={surConflit} />
        {memos !== null && <MemoList etat={memos} surEtat={surMemos} />}
        {erreurDeMode !== null && (
          <p role="alert" className="bg-erreur/10 mb-4 rounded-md p-3 text-sm">
            Le mode de la page n'a pas pu être changé : {erreurDeMode}
          </p>
        )}

        {chargement.etat === 'erreur' && (
          <p role="alert" className="bg-erreur/10 rounded-md p-3 text-sm">
            Cette page n'a pas pu être lue : {chargement.message}
          </p>
        )}
        {chargement.etat === 'pret' && (
          <EditorSurface
            corps={chargement.corps}
            largeurs={chargement.largeurs}
            id={noeud.id ?? ''}
            chemin={noeud.chemin}
            surOuvrirPage={surOuvrirPage}
            surEtat={definirEnregistrement}
            surSousPage={surSousPage}
            descentes={descentes}
            entrer={entrer}
            surEntree={surEntree}
            surSurcharges={surSurcharges}
            lectureSeule={lectureSeule}
            nomDuVerrou={verrou.verrou.etat === 'autre' ? verrou.verrou.nom : null}
            surForcage={verrou.forcer}
            surFrappe={verrou.signalerFrappe}
            surEditeur={definirEditeur}
            surLecteurDeCorps={(lecteur) => {
              lireCorps.current = lecteur;
            }}
            modeListe={modeListe}
            surModeListe={() => void basculerModeListe()}
          />
        )}
      </article>
      {choixDuModeDeBase && (
        <BaseModeDialog aDesSousPages={noeud.enfants.some((enfant) => enfant.id !== null)} remplaceUnTableau={editeur?.state.doc.content.content.some(estTableauDeBase) === true} surChoix={(lignes) => void passerEnBase(lignes)} surAnnulation={() => definirChoixDuModeDeBase(false)} />
      )}
      {menu !== null && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          elements={[
            { libelle: 'Sommaire de la page', icone: List, action: () => definirSommaireOuvert(true) },
            // Ce qui modifie la page n'est pas proposé en lecture seule ni avant qu'elle soit chargée.
            ...(lectureSeule || chargement.etat !== 'pret'
              ? []
              : ([
                  { libelle: modeListe ? 'Quitter le mode liste' : 'Passer en liste de tâches', icone: ListChecks, action: () => void basculerModeListe() },
                  ...(modeBase ? [{ libelle: 'Paramètres de la base', icone: Settings2, action: () => definirParametresDeBase(true) }] : []),
                  { libelle: modeBase ? 'Quitter la base de données' : 'Passer en base de données', icone: Table2, action: () => void basculerBase() },
                  {
                    libelle: 'Fonctions IA',
                    icone: Sparkles,
                    action: () => {
                      definirZoneIa(editeur === null ? null : blocsSelectionnes(editeur.state));
                      definirIaOuverte(true);
                    },
                  },
                ] satisfies MenuItem[])),
            { libelle: 'Copier le chemin', icone: Copy, action: () => void navigator.clipboard.writeText(filDAriane).then(() => definirCheminCopie(true)) },
            { libelle: 'Exporter la page', icone: Download, action: surExport },
          ]}
          surFermeture={() => definirMenu(null)}
          // Après un choix, le focus va à ce que l'action ouvre (fenêtre, contenu) : seul Échap le rend au bouton.
          surAnnulation={() => boutonMenu.current?.focus()}
        />
      )}
      <OutlineRail entrees={sommaire.entrees} courant={sommaire.courant} surChoix={allerA} />
      {iaOuverte && editeur !== null && (
        <AiDialog
          titre={noeud.titre}
          lireCorps={zoneIa === null ? lireLeCorps : () => ecrireMarkdown(editeur.state.doc.cut(zoneIa.from, zoneIa.to))}
          surLaSelection={zoneIa !== null}
          surAcceptation={(markdown) => {
            if (editeur.isDestroyed) {
              return;
            }
            // Une seule transaction, gardée dans l'historique : Ctrl+Z rend la page d'avant. L'enregistrement suit comme pour une frappe.
            if (zoneIa === null) {
              editeur.commands.setContent(lireMarkdown(markdown).document.toJSON() as object, { emitUpdate: true });
            } else {
              // Seuls les blocs sélectionnés sont remplacés ; la fenêtre, modale, a empêché toute frappe entre-temps.
              const contenu = editeur.schema.nodeFromJSON(lireMarkdown(markdown).document.toJSON()).content;
              editeur.view.dispatch(editeur.state.tr.replaceWith(zoneIa.from, zoneIa.to, contenu));
            }
          }}
          surFermeture={() => {
            definirIaOuverte(false);
            editeur.view.focus();
          }}
        />
      )}
      {sommaireOuvert && (
        <OutlineDialog
          titre={noeud.titre}
          entrees={sommaire.entrees}
          courant={sommaire.courant}
          surChoix={allerA}
          surFermeture={() => {
            definirSommaireOuvert(false);
            editeur?.commands.focus(undefined, { scrollIntoView: false });
          }}
        />
      )}
    </div>
  );
}

interface EditorSurfaceProps {
  corps: string;
  /** Largeur des colonnes de chaque tableau, lue dans l'en-tête de la page (`table_widths`). */
  largeurs: number[][];
  /** Identifiant de la page : son éditeur suit le renommage des pages qu'elle mentionne. */
  id: string;
  surOuvrirPage: (id: string, nouvelOnglet: boolean) => void;
  /** Chemin actuel de la page : il change si elle est renommée ou déplacée pendant qu'elle est ouverte. */
  chemin: string;
  surEtat: (etat: SaveState) => void;
  surSousPage: () => void;
  /** Augmente chaque fois que le titre passe la main au contenu. */
  descentes: number;
  entrer: boolean;
  surEntree: () => void;
  /** Les surcharges de thème relues quand le fichier change sur le disque. */
  surSurcharges: (surcharges: Record<string, string>) => void;
  /** Un autre appareil édite la page : on la lit sans pouvoir la modifier. */
  lectureSeule: boolean;
  /** Appareil qui édite la page, null si personne. */
  nomDuVerrou: string | null;
  /** Reprend la page à l'autre appareil. */
  surForcage: () => Promise<void>;
  /** Appelé à chaque modification du contenu, pour le verrou de la page. */
  surFrappe: () => void;
  /** Donne l'éditeur à la page, pour son sommaire. */
  surEditeur: (editeur: Editor | null) => void;
  /** Donne à la page de quoi lire son corps en Markdown, pour les fonctions IA. */
  surLecteurDeCorps: (lecteur: (() => string) | null) => void;
  /** La page est en mode liste de tâches (docs/spec/liste-de-taches.md). */
  modeListe: boolean;
  surModeListe: () => void;
}

function EditorSurface({
  corps,
  largeurs,
  id,
  surOuvrirPage,
  chemin,
  surEtat,
  surSousPage,
  descentes,
  entrer,
  surEntree,
  surSurcharges,
  lectureSeule,
  nomDuVerrou,
  surForcage,
  surFrappe,
  surEditeur,
  surLecteurDeCorps,
  modeListe,
  surModeListe,
}: EditorSurfaceProps) {
  const [erreurDImage, definirErreurDImage] = useState<string | null>(null);
  // Position où ouvrir la grille de taille d'un tableau (`/tableau`), null quand elle est fermée.
  const [grille, definirGrille] = useState<number | null>(null);
  const [visionneuse, definirVisionneuse] = useState<{ attributs: ImageAttributes; adresse: string } | null>(null);
  // Lien d'image collé, en attente de la réponse : télécharger ou garder le lien.
  const [lienColle, definirLienColle] = useState<{ adresse: string; position: number } | null>(null);
  const [markdownColle, definirMarkdownColle] = useState<{ texte: string; position: number } | null>(null);
  const depart = useMemo(() => lireMarkdown(corps), [corps]);
  // Les largeurs de l'en-tête, posées une fois sur les tableaux du document de départ (le Markdown n'en dit rien).
  const largeursDeDepart = useRef(largeurs);
  const documentDeDepart = useMemo(() => avecLargeursDesTableaux(depart.document, largeursDeDepart.current), [depart]);
  // Dernières largeurs connues du fichier : une bordure glissée, un tableau ajouté ou retiré les change.
  const largeursEnregistrees = useRef(JSON.stringify(largeursDesTableaux(documentDeDepart)));
  // « Terminé » replié ou non, retenu page par page : une préférence d'affichage, pas le contenu.
  const [replie, definirReplie] = useStoredState(`notes.termine-replie.${id}`, false, estBooleen);
  const modeListeActuel = useRef({ modeListe, surModeListe });
  useEffect(() => {
    modeListeActuel.current = { modeListe, surModeListe };
  }, [modeListe, surModeListe]);
  // Texte d'origine de chaque bloc : c'est ce qui permet de ne réécrire que les blocs modifiés.
  const source = useRef(depart.source);
  const cheminActuel = useRef(chemin);
  // Lus au clic sur un mémo de tâche : les extensions ne sont pas recréées quand le verrou change.
  const verrouActuel = useRef({ nom: nomDuVerrou, forcer: surForcage });
  const editeurActuel = useRef<Editor | null>(null);
  const ouvrirPage = useRef(surOuvrirPage);
  useEffect(() => {
    cheminActuel.current = chemin;
    ouvrirPage.current = surOuvrirPage;
  }, [chemin, surOuvrirPage]);
  useEffect(() => {
    verrouActuel.current = { nom: nomDuVerrou, forcer: surForcage };
  }, [nomDuVerrou, surForcage]);
  const liens = useMemo<LinkOptions>(
    () => ({
      ouvrirPage: (cible, nouvelOnglet) => ouvrirPage.current(cible, nouvelOnglet),
      titreDePage: (cible) => annuaireDesPages.lire(cible)?.titre ?? null,
      ouvrirPdf: (adresse) => void api.ouvrirPdf({ page: cheminActuel.current, adresse }),
      // Le lien collé reste un lien si le site ne répond pas, ou si on l'a déjà modifié entre-temps.
      surAdresseCollee: (adresse) => {
        const editeur = editeurActuel.current;
        if (editeur !== null) {
          void mentionnerLeSite(editeur, adresse, (lien) => lien.titre === null && lien.texte === libelleDAdresse(adresse));
        }
      },
    }),
    [],
  );

  const sauvegarde = useMemo(
    () =>
      new PageSaver({
        corpsDeBase: corps,
        delaiMs: delaiEnregistrementMs,
        delaiDeRepriseMs,
        lireCorps: () => (editeurActuel.current === null ? corps : ecrireMarkdown(editeurActuel.current.state.doc, source.current)),
        enregistrer: (nouveau, corpsDeBase) =>
          api.enregistrerPage({
            chemin: cheminActuel.current,
            corps: nouveau,
            corpsDeBase,
            ...(editeurActuel.current === null ? {} : { largeursDesTableaux: largeursDesTableaux(editeurActuel.current.state.doc) }),
          }),
        surEtat,
        // Une version gardée à côté se signale par le bandeau des conflits, relu au changement du dossier.
        surEnregistre: (ecrit) => {
          source.current = lireMarkdown(ecrit).source;
        },
      }),
    [corps, surEtat],
  );

  const extensions = useMemo(
    () =>
      extensionsDeLEditeur({
        chemin: () => cheminActuel.current,
        agrandir: (attributs, adresse) => definirVisionneuse({ attributs, adresse }),
        surErreurDImage: definirErreurDImage,
        surLienDImage: (adresse, position) => definirLienColle({ adresse, position }),
        surMarkdown: (texte, position) => definirMarkdownColle({ texte, position }),
        liens,
        surRepli: definirReplie,
        memos: { verrou: () => verrouActuel.current.nom, forcer: () => verrouActuel.current.forcer() },
      }),
    [liens, definirReplie],
  );

  const editeur = useEditor({
    extensions,
    content: documentDeDepart.toJSON() as object,
    editorProps: {
      attributes: { class: `${classeDePage} min-h-64`, 'aria-label': 'Contenu de la page', spellcheck: 'false' },
      // La ligne en cours ne descend jamais dans le dernier tiers de la fenêtre : la page défile avant (docs/spec/editeur.md).
      // En haut, de quoi rester sous la barre collante de la page.
      scrollThreshold: { top: 64, bottom: Math.round(window.innerHeight / 3), left: 0, right: 0 },
      scrollMargin: { top: 64, bottom: Math.round(window.innerHeight / 3), left: 0, right: 0 },
      // Flèche haut tout au début du contenu : le curseur remonte dans le titre de la page.
      handleKeyDown: (vue, evenement) => {
        const { selection, doc } = vue.state;
        if (evenement.key !== 'ArrowUp' || evenement.shiftKey || evenement.ctrlKey || !selection.empty || selection.from !== Selection.atStart(doc).from) {
          return false;
        }
        const titre = vue.dom.closest('article')?.querySelector<HTMLElement>('.titre-de-page');
        if (titre === null || titre === undefined) {
          return false;
        }
        titre.focus();
        window.getSelection()?.selectAllChildren(titre);
        window.getSelection()?.collapseToEnd();
        return true;
      },
    },
    onUpdate: ({ editor: modifie }) => {
      // Largeurs changées sans que le corps change (bordure glissée, Ctrl+Z) : elles partent seules dans l'en-tête.
      const largeursActuelles = largeursDesTableaux(modifie.state.doc);
      if (JSON.stringify(largeursActuelles) !== largeursEnregistrees.current) {
        largeursEnregistrees.current = JSON.stringify(largeursActuelles);
        void api.enregistrerLargeursDesTableaux({ chemin: cheminActuel.current, largeursDesTableaux: largeursActuelles });
      }
      sauvegarde.signalerModification();
      surFrappe();
    },
  });

  // ProseMirror n'écoute plus le clavier d'un éditeur non modifiable : raccourcis des blocs compris.
  // Sans le second argument, TipTap émettrait une mise à jour et la page se croirait modifiée.
  // La dernière frappe part sur le disque avant le passage en lecture seule : la sync la gardera si l'autre appareil a écrit aussi.
  useEffect(() => {
    if (editeur.isEditable === lectureSeule) {
      if (lectureSeule) {
        void sauvegarde.vider();
      }
      editeur.setEditable(!lectureSeule, false);
    }
  }, [editeur, lectureSeule, sauvegarde]);
  useEffect(() => {
    editeurActuel.current = editeur;
    surEditeur(editeur);
    return () => surEditeur(null);
  }, [editeur, surEditeur]);
  useEffect(() => {
    // Mêmes octets que l'enregistrement : les blocs inchangés gardent leur texte d'origine.
    surLecteurDeCorps(() => ecrireMarkdown(editeur.state.doc, source.current));
    return () => surLecteurDeCorps(null);
  }, [editeur, surLecteurDeCorps]);

  // Une page mentionnée ici est renommée : ses mentions prennent le nouveau titre dans l'éditeur, puis dans le
  // fichier à l'enregistrement suivant. Le main ne touche pas au fichier de la page ouverte.
  useEffect(
    () =>
      inscrireEditeurOuvert(id, (renommee, titre) => {
        if (editeur.isDestroyed) {
          return;
        }
        const positions = mentionsARenommer(editeur.state.doc, renommee, titre);
        if (positions.length > 0) {
          const transaction = editeur.state.tr;
          for (const position of positions) {
            transaction.setNodeAttribute(position, 'libelle', titre);
          }
          editeur.view.dispatch(transaction.setMeta('addToHistory', false));
        }
      }),
    [editeur, id],
  );

  // Le texte d'un fichier Markdown déposé dans la fenêtre peut s'ajouter à la fin de cette page (docs/spec/interface.md),
  // pas en lecture seule ni en mode liste, où tout bloc devient une tâche.
  useEffect(() => {
    if (lectureSeule || modeListe) {
      return undefined;
    }
    return inscrireCibleDAjout((markdown) => {
      if (editeur.isDestroyed) {
        return;
      }
      const contenu = editeur.schema.nodeFromJSON(lireMarkdown(markdown).document.toJSON()).content;
      editeur.view.dispatch(editeur.state.tr.insert(editeur.state.doc.content.size, contenu).scrollIntoView());
    });
  }, [editeur, lectureSeule, modeListe]);

  // L'état de repli n'est lu qu'à l'activation : ensuite, c'est le bouton de la section qui le change dans l'éditeur.
  const replieRetenu = useRef(replie);
  useEffect(() => {
    if (!editeur.isDestroyed) {
      definirModeListe(editeur.view, modeListe, replieRetenu.current);
    }
  }, [editeur, modeListe]);

  useEffect(() => {
    if (descentes > 0) {
      editeur.commands.focus('start');
    }
  }, [descentes, editeur]);

  // Après l'arborescence, qui reprend le focus à la fin du renommage : les effets d'un même rendu vont dans l'ordre de l'arbre.
  // Une fenêtre ouverte entre-temps garde le focus. Sans délai : la commande `focus` de TipTap attend
  // l'image suivante, et prendrait le focus à une fenêtre ouverte d'ici là.
  useEffect(() => {
    if (entrer) {
      if (document.querySelector('[aria-modal="true"]') === null && !editeur.isDestroyed) {
        editeur.view.dispatch(editeur.state.tr.setSelection(Selection.atStart(editeur.state.doc)));
        editeur.view.focus();
      }
      surEntree();
    }
  }, [entrer, editeur, surEntree]);

  // Le rapport de problème note les transactions et la sélection de l'éditeur pendant un enregistrement.
  useEffect(() => (editeur === null ? undefined : observerEditeur(editeur)), [editeur]);

  // Changement de page ou fermeture de la fenêtre : ce qui n'est pas enregistré l'est tout de suite.
  useEffect(() => {
    sauvegarde.demarrer();
    const retirer = inscrireVidage(() => sauvegarde.vider());
    return () => {
      retirer();
      // Une fois la dernière frappe écrite, le verrou de la page est rendu dès qu'elle est sur le NAS.
      const page = cheminActuel.current;
      void sauvegarde.vider().finally(() => void api.quitterPage({ chemin: page }));
      sauvegarde.arreter();
    };
  }, [sauvegarde]);

  // Le fichier a changé sur le disque (autre outil, sync) : la page est rechargée, sauf si une frappe attend
  // d'être enregistrée. Dans ce cas c'est l'enregistrement qui garde l'autre version en sauvegarde de conflit.
  useEffect(
    () =>
      api.surVaultModifie(() => {
        if (sauvegarde.aDesModifications()) {
          return;
        }
        void api.lirePage({ chemin: cheminActuel.current }).then((lu) => {
          if (lu.ok && !editeur.isDestroyed) {
            surSurcharges(lu.surcharges);
          }
          if (!lu.ok || lu.corps === sauvegarde.base || sauvegarde.aDesModifications() || editeur.isDestroyed) {
            return;
          }
          const relu = lireMarkdown(lu.corps);
          source.current = relu.source;
          sauvegarde.remplacerBase(lu.corps);
          // Les largeurs des tableaux viennent avec la nouvelle version : sans elles, la frappe suivante les effacerait de l'en-tête.
          const document = avecLargeursDesTableaux(relu.document, lu.largeursDesTableaux);
          largeursEnregistrees.current = JSON.stringify(largeursDesTableaux(document));
          editeur.commands.setContent(document.toJSON() as object, { emitUpdate: false });
          // L'historique repart de la version reçue : un Ctrl+Z l'annulerait sinon, ou annulerait une frappe
          // d'avant par-dessus elle, et l'enregistrement l'écraserait sans conflit.
          editeur.unregisterPlugin('history');
          editeur.registerPlugin(history());
        });
      }),
    [editeur, sauvegarde, surSurcharges],
  );

  // Clic dans le vide sous le dernier bloc : le curseur va à la fin, dans un paragraphe vide créé s'il le faut.
  useEffect(() => {
    const surClic = (evenement: MouseEvent): void => {
      const cible = evenement.target;
      if (evenement.button !== 0 || lectureSeule || !(cible instanceof Element) || cible.closest('[data-zone-page]') === null) {
        return;
      }
      // En mode liste, le vide de l'éditeur sous la dernière tâche compte aussi : c'est là qu'on clique pour en ajouter une.
      const sousLaListe = modeListeActuel.current.modeListe && cible === editeur.view.dom && evenement.clientY > (editeur.view.dom.lastElementChild?.getBoundingClientRect().bottom ?? Infinity);
      // Seulement le fond : ni le contenu, ni un bouton, un champ ou un message.
      if (!sousLaListe && (editeur.view.dom.contains(cible) || cible.closest('button, a, input, textarea, nav, [role="alert"], [contenteditable]') !== null)) {
        return;
      }
      if (!sousLaListe && evenement.clientY <= editeur.view.dom.getBoundingClientRect().bottom) {
        return;
      }
      evenement.preventDefault();
      if (modeListeActuel.current.modeListe) {
        // En mode liste : une tâche vide avant « Terminé », comme la ligne d'ajout de Keep.
        const tr = editeur.state.tr;
        const curseur = ouvrirNouvelleTache(tr);
        editeur.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, curseur)).scrollIntoView());
      } else {
        editeur.view.dispatch(allerALaFin(editeur.state));
      }
      editeur.view.focus();
    };
    document.addEventListener('mousedown', surClic);
    return () => document.removeEventListener('mousedown', surClic);
  }, [editeur, lectureSeule]);

  const actions = useMemo<SlashActions>(
    () => ({
      surSousPage,
      surTableau: () => definirGrille(editeur.state.selection.from),
      modeListe: () => modeListeActuel.current.modeListe,
      surModeListe: () => modeListeActuel.current.surModeListe(),
      surImage: () => {
        const position = editeur.state.selection.from;
        void api.choisirImages().then(async (resultat) => {
          if (!resultat.ok) {
            definirErreurDImage(`L'image n'a pas été ajoutée : ${resultat.erreur.message}`);
            return;
          }
          const { adresses, erreurs } = await ajouterEnWebp(cheminActuel.current, resultat.fichiers);
          if (erreurs.length > 0) {
            definirErreurDImage(erreurs.join(' '));
          }
          insererImages(editeur, adresses, position);
        });
      },
    }),
    [editeur, surSousPage],
  );

  return (
    <>
      {erreurDImage !== null && (
        <div role="alert" className="bg-erreur/10 mb-4 flex items-start gap-3 rounded-md p-3 text-sm">
          <p className="flex-1">{erreurDImage}</p>
          <button type="button" onClick={() => definirErreurDImage(null)} aria-label="Fermer le message" className="text-discret hover:bg-texte/10 hover:text-texte shrink-0 rounded p-0.5">
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      )}
      <EditorContent editor={editeur} />
      <SpellPopover editor={editeur} />
      <FindBar editor={editeur} />
      {!lectureSeule && (
        <>
          <BlockHandle editor={editeur} />
          <FloatingToolbar editor={editeur} />
          <ImageToolbar
            editor={editeur}
            surAgrandir={(attributs) => {
              const adresse = adresseDImage(cheminActuel.current, attributs.src);
              if (adresse !== null) {
                definirVisionneuse({ attributs, adresse });
              }
            }}
          />
          <ImageResizeHandles editor={editeur} />
          <TableHandles editor={editeur} />
          <RowColumnGrips editor={editeur} />
          <SlashMenu editor={editeur} actions={actions} />
          <MentionMenu editor={editeur} />
          <LinkTooltip editor={editeur} options={liens} />
          {grille !== null && <TableGridPicker editor={editeur} position={grille} surFermeture={() => definirGrille(null)} />}
        </>
      )}
      {markdownColle !== null && <PastedMarkdown editeur={editeur} colle={markdownColle} surFin={() => definirMarkdownColle(null)} />}
      {lienColle !== null && <PastedImageLink editeur={editeur} lien={lienColle} chemin={() => cheminActuel.current} surFin={() => definirLienColle(null)} surErreur={definirErreurDImage} />}
      {visionneuse !== null && (
        <ImageViewer
          attributs={visionneuse.attributs}
          adresse={visionneuse.adresse}
          surFermeture={() => {
            definirVisionneuse(null);
            editeur.commands.focus();
          }}
        />
      )}
    </>
  );
}

interface LockNoticeProps {
  /** Nom de l'appareil qui tient le verrou. */
  nom: string;
  surForcage: () => Promise<void>;
}

/** La page est éditée sur un autre appareil : elle reste lisible, et se met à jour à chaque synchronisation. */
function LockNotice({ nom, surForcage }: LockNoticeProps) {
  const [enCours, definirEnCours] = useState(false);
  return (
    <div role="status" className="bg-alerte/15 mb-4 flex items-start gap-3 rounded-md p-3 text-sm">
      <Lock className="text-alerte mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <p className="flex-1">Cette page est en cours de modification sur {nom === '' ? 'un autre appareil' : `« ${nom} »`}. Elle est en lecture seule ici et se met à jour à chaque synchronisation.</p>
      <button
        type="button"
        disabled={enCours}
        onClick={() => {
          definirEnCours(true);
          void surForcage().finally(() => definirEnCours(false));
        }}
        title="L'autre appareil passera en lecture seule. S'il avait des modifications pas encore synchronisées, elles seront gardées à côté de la page."
        className="bg-texte/10 hover:bg-texte/20 focus-visible:bg-accent/40 shrink-0 rounded px-2 py-1 outline-0 disabled:opacity-50"
      >
        Forcer l'édition
      </button>
    </div>
  );
}

interface PastedMarkdownProps {
  editeur: Editor;
  colle: { texte: string; position: number };
  surFin: () => void;
}

/** La question sur un texte Markdown collé, placée au curseur, et ce que fait chaque réponse. */
function PastedMarkdown({ editeur, colle, surFin }: PastedMarkdownProps) {
  const position = Math.min(colle.position, editeur.state.doc.content.size);
  const coordonnees = editeur.view.coordsAtPos(position);
  return (
    <MarkdownPastePrompt
      gauche={coordonnees.left}
      haut={coordonnees.bottom + 6}
      surTexte={() => {
        editeur.view.focus();
        collerEnTexte(editeur.view, colle.texte);
        surFin();
      }}
      surMiseEnForme={() => {
        const contenu = documentDuCorps(colle.texte).toJSON().content as Record<string, unknown>[] | undefined;
        editeur.chain().focus().insertContentAt(position, contenu ?? []).run();
        surFin();
      }}
    />
  );
}

interface PastedImageLinkProps {
  editeur: Editor;
  lien: { adresse: string; position: number };
  chemin: () => string;
  surFin: () => void;
  surErreur: (message: string) => void;
}

/** La question sur un lien d'image collé, placée au curseur, et ce que fait chaque réponse. */
function PastedImageLink({ editeur, lien, chemin, surFin, surErreur }: PastedImageLinkProps) {
  const position = Math.min(lien.position, editeur.state.doc.content.size);
  const coordonnees = editeur.view.coordsAtPos(position);
  const garderLeLien = (): void => {
    editeur.chain().focus().insertContentAt(Math.min(lien.position, editeur.state.doc.content.size), lien.adresse).run();
    surFin();
  };
  return (
    <ImageLinkPrompt
      adresse={lien.adresse}
      gauche={coordonnees.left}
      haut={coordonnees.bottom + 6}
      surRefus={garderLeLien}
      surTelechargement={async () => {
        const resultat = await api.telechargerImage({ adresse: lien.adresse });
        if (editeur.isDestroyed) {
          return null;
        }
        // Une image téléchargée est convertie en WebP comme toute image reçue, puis copiée dans la page.
        const ajout = resultat.ok ? await ajouterEnWebp(chemin(), resultat.fichiers) : null;
        if (ajout !== null && ajout.adresses.length > 0) {
          insererImages(editeur, ajout.adresses, Math.min(lien.position, editeur.state.doc.content.size));
          surFin();
          return null;
        }
        // Sans réseau ou sans image au bout du lien : le lien reste en texte, rien n'est bloqué.
        const message = resultat.ok ? (ajout?.erreurs[0] ?? "L'image n'a pas été ajoutée.") : `L'image n'a pas été téléchargée : ${resultat.erreur.message}`;
        surErreur(`${message} Le lien est gardé en texte.`);
        garderLeLien();
        return message;
      }}
    />
  );
}

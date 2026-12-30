import { avecLargeursDesTableaux, ouvrirNouvelleTache, ecrireMarkdown, largeursDesTableaux, libelleDAdresse, lireMarkdown, mentionsARenommer } from '@notes/document';
import type { ImageAttributes } from '@notes/document';
import { classeDePage } from '@notes/ui';
import { history } from '@tiptap/pm/history';
import { EditorContent, useEditor } from '@tiptap/react';
import type { Editor } from '@tiptap/react';
import { X } from 'lucide-react';
import { Selection, TextSelection } from '@tiptap/pm/state';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../lib/ipc';
import { estBooleen, useStoredState } from '../../state/useStoredState';
import { BlockHandle } from '../blocks/BlockHandle';
import { ajouterEnWebp } from '../images/image-files';
import { ImageResizeHandles } from '../images/ImageResizeHandles';
import { adresseDImage } from '../images/image-url';
import { ImageToolbar } from '../images/ImageToolbar';
import { ImageViewer } from '../images/ImageViewer';
import { insererImages } from '../images/insert-images';
import type { LinkOptions } from '../links/link-extension';
import { LinkTooltip } from '../links/LinkTooltip';
import { mentionnerLeSite } from '../links/site-mention';
import { MentionMenu } from '../mentions/MentionMenu';
import { annuaireDesPages } from '../mentions/pages-directory';
import { inscrireEditeurOuvert } from '../mentions/rename-follow';
import { SlashMenu } from '../slash-menu/SlashMenu';
import { SpellPopover } from '../spellcheck/SpellPopover';
import type { SlashActions } from '../slash-menu/slash-extension';
import { TableGridPicker } from '../tables/TableGridPicker';
import { RowColumnGrips } from '../tables/RowColumnGrips';
import { TableHandles } from '../tables/TableHandles';
import { inscrireCibleDAjout } from '../markdown-drop/append-target';
import { FloatingToolbar } from '../toolbar/FloatingToolbar';
import { FindBar } from '../find/FindBar';
import { definirModeListe } from '../todo-mode/todo-extension';
import { allerALaFin } from './end-click';
import { PageSaver } from './page-saver';
import type { SaveState } from './page-saver';
import { observerEditeur } from '../bug-report/recorder';
import { inscrireVidage } from './pending-saves';
import { extensionsDeLEditeur } from './editor-extensions';
import { PastedImageLink, PastedMarkdown } from './PastedContent';

/** Temps sans frappe avant l'enregistrement automatique. */
const delaiEnregistrementMs = 800;
const delaiDeRepriseMs = 5000;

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

export function EditorSurface({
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

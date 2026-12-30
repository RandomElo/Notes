import type { ImageAttributes } from '@notes/document';
import { TableauDeBaseCache, extensionsDAffichage } from '@notes/ui';
import { Node as NoeudTiptap } from '@tiptap/core';
import type { AnyExtension } from '@tiptap/core';
import { Dropcursor, Gapcursor, Placeholder, UndoRedo } from '@tiptap/extensions';
import { ReactNodeViewRenderer } from '@tiptap/react';
import type { MentionedPage } from '@notes/ui';
import { FileText } from 'lucide-react';
import { BlockKeys } from '../blocks/block-extension';
import { CodeBlockView } from '../code-block/CodeBlockView';
import { CodePaste } from '../code-block/code-paste';
import { ImageCopy } from '../images/image-copy';
import { ImageFiles } from '../images/image-files';
import { MarkdownPaste } from '../markdown-paste/markdown-paste';
import { adresseDImage } from '../images/image-url';
import { LinkBehaviour } from '../links/link-extension';
import type { LinkOptions } from '../links/link-extension';
import { adresseDeFavicon } from '../links/site-mention';
import { MentionKeys } from '../mentions/mention-extension';
import { annuaireDesPages } from '../mentions/pages-directory';
import { PageIcon } from '../page-icon/PageIcon';
import { SpellcheckDecorations } from '../spellcheck/spellcheck-extension';
import { SlashKeys } from '../slash-menu/slash-extension';
import { ColumnResize } from '../tables/column-resize';
import { TableKeys } from '../tables/table-keys';
import { PageFind } from '../find/find-extension';
import { TodoMode, cleDuModeListe } from '../todo-mode/todo-extension';
import { TaskMemoMarkers, type TaskMemoOptions } from '../voice-memos/memo-marker-extension';
import { CurseurItalique } from './italic-caret';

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
export function extensionsDeLEditeur({ chemin, agrandir, surErreurDImage, surLienDImage, surMarkdown, liens, surRepli, memos }: ExtensionsDeLEditeur): AnyExtension[] {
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

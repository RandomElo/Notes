import { documentDuCorps } from '@notes/document';
import type { Editor } from '@tiptap/react';
import { api } from '../../lib/ipc';
import { ajouterEnWebp } from '../images/image-files';
import { ImageLinkPrompt } from '../images/ImageLinkPrompt';
import { collerEnTexte } from '../markdown-paste/markdown-paste';
import { MarkdownPastePrompt } from '../markdown-paste/MarkdownPastePrompt';
import { insererImages } from '../images/insert-images';

interface PastedMarkdownProps {
  editeur: Editor;
  colle: { texte: string; position: number };
  surFin: () => void;
}

/** La question sur un texte Markdown collé, placée au curseur, et ce que fait chaque réponse. */
export function PastedMarkdown({ editeur, colle, surFin }: PastedMarkdownProps) {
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
export function PastedImageLink({ editeur, lien, chemin, surFin, surErreur }: PastedImageLinkProps) {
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

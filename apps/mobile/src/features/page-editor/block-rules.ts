import { Extension } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import type { Transaction } from '@tiptap/pm/state';
import { ReplaceStep } from '@tiptap/pm/transform';
import { canJoin } from '@tiptap/pm/transform';

/** Une coupure de bloc (Entrée) : un seul pas qui ouvre et referme un bloc au même endroit. */
export function estUneCoupure(transaction: Transaction): boolean {
  const [pas] = transaction.steps;
  return (
    transaction.steps.length === 1 &&
    pas instanceof ReplaceStep &&
    pas.from === pas.to &&
    pas.slice.openStart === 1 &&
    pas.slice.openEnd === 1 &&
    pas.slice.content.childCount === 2
  );
}

const listesAJoindre = new Set(['taskList', 'bulletList', 'orderedList']);

/** Les positions où deux listes de même nature se touchent, de la dernière à la première (les positions restent valables en joignant dans cet ordre). */
export function jointuresDeListes(document: ProseMirrorNode): number[] {
  const positions: number[] = [];
  document.descendants((noeud, position) => {
    noeud.forEach((enfant, decalage, rang) => {
      const precedent = rang > 0 ? noeud.child(rang - 1) : null;
      if (precedent !== null && listesAJoindre.has(enfant.type.name) && precedent.type === enfant.type) {
        positions.push(position + (noeud.type.name === 'doc' ? 0 : 1) + decalage);
      }
    });
    return true;
  });
  return positions.reverse();
}

/**
 * Règles de blocs du téléphone (docs/spec/android.md), pour que la frappe au doigt ne laisse pas de blocs en trop :
 * - Entrée à la fin d'un titre ouvre un paragraphe, jamais un autre titre (le clavier du téléphone ne passe pas toujours
 *   par la même route que celui du PC) ;
 * - deux listes de même nature qui se touchent (tâches posées une à une sur des lignes voisines) n'en font qu'une, comme
 *   dans le fichier Markdown, où elles ne peuvent pas être séparées.
 */
export const ReglesDeBlocs = Extension.create({
  name: 'reglesDeBlocs',

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('reglesDeBlocs'),
        appendTransaction: (transactions, _avant, apres) => {
          if (!transactions.some((transaction) => transaction.docChanged)) {
            return null;
          }
          let suite = apres.tr;
          const { $from, empty } = apres.selection;
          // Un titre vide juste après un titre, créé par une coupure : un paragraphe à la place.
          if (empty && transactions.some(estUneCoupure) && $from.parent.type.name === 'heading' && $from.parent.content.size === 0) {
            const avant = $from.index($from.depth - 1) > 0 ? $from.node($from.depth - 1).child($from.index($from.depth - 1) - 1) : null;
            if (avant !== null && avant.type.name === 'heading' && avant.content.size > 0) {
              suite = suite.setNodeMarkup($from.before(), apres.schema.nodes['paragraph']);
            }
          }
          for (const position of jointuresDeListes(suite.doc)) {
            if (canJoin(suite.doc, position)) {
              suite = suite.join(position);
            }
          }
          return suite.docChanged ? suite : null;
        },
      }),
    ];
  },
});

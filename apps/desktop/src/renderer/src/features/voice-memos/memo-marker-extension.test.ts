import { Schema } from '@tiptap/pm/model';
import { EditorState } from '@tiptap/pm/state';
import type { Transaction } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import { describe, expect, it } from 'vitest';
import { remplacerMarqueDansLaVue } from './memo-marker-extension';

const marque = '🎤 Mémo vocal du 25/11/2026 à 10:12:33';
const schema = new Schema({ nodes: { doc: { content: 'paragraph+' }, paragraph: { content: 'text*' }, text: {} } });

/** Vue simulée : l'état de ProseMirror, sans le DOM. */
function fausseVue(texte: string, editable = true) {
  let etat = EditorState.create({ doc: schema.node('doc', null, [schema.node('paragraph', null, [schema.text(texte)])]) });
  const vue = {
    editable,
    get state() {
      return etat;
    },
    dispatch: (transaction: Transaction) => void (etat = etat.apply(transaction)),
  };
  return { vue: vue as unknown as EditorView, texte: () => etat.doc.textContent, paragraphes: () => etat.doc.childCount };
}

describe('remplacement de la marque d’un mémo', () => {
  it('met le texte à sa place, sur une seule ligne', () => {
    const { vue, texte, paragraphes } = fausseVue(`Courses : ${marque} ce soir`);
    expect(remplacerMarqueDansLaVue(vue, marque, '  acheter du pain\n\net\tdu lait  ')).toBe('ecrit');
    expect(texte()).toBe('Courses : acheter du pain et du lait ce soir');
    expect(paragraphes()).toBe(1);
  });

  it('ne touche à rien pour un texte vide : « absente »', () => {
    const { vue, texte } = fausseVue(marque);
    expect(remplacerMarqueDansLaVue(vue, marque, ' \n ')).toBe('absente');
    expect(texte()).toBe(marque);
  });

  it('ne touche à rien quand la page n’est pas modifiable : « verrou »', () => {
    const { vue, texte } = fausseVue(marque, false);
    expect(remplacerMarqueDansLaVue(vue, marque, 'acheter du pain')).toBe('verrou');
    expect(texte()).toBe(marque);
  });
});

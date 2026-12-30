import { extensionsDuSchema } from '@notes/document';
import { Editor } from '@tiptap/core';
import { describe, expect, it } from 'vitest';
import { ReglesDeBlocs } from './block-rules';
import { decaler } from './list-indent';

const creer = (contenu: object[]): Editor => new Editor({ element: null, extensions: [...extensionsDuSchema, ReglesDeBlocs], content: { type: 'doc', content: contenu } });
const texte = (valeur: string): object => ({ type: 'paragraph', content: [{ type: 'text', text: valeur }] });
const tache = (valeur: string, ...sous: object[]): object => ({ type: 'taskItem', attrs: { checked: false }, content: [texte(valeur), ...sous] });
const types = (editeur: Editor): string[] => editeur.state.doc.content.toJSON().map((noeud: { type: string; attrs?: { level?: number } }) => `${noeud.type}${noeud.attrs?.level ?? ''}`);
const entree = (editeur: Editor): boolean =>
  editeur.commands.first(({ commands }) => [() => commands.newlineInCode(), () => commands.createParagraphNear(), () => commands.liftEmptyBlock(), () => commands.splitBlock()]);

describe('règles de blocs du téléphone', () => {
  it('Entrée à la fin d’un titre ouvre un paragraphe, pas un autre titre', () => {
    const editeur = creer([{ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Titre' }] }]);
    editeur.commands.setTextSelection(6);
    entree(editeur);
    expect(types(editeur)).toEqual(['heading2', 'paragraph']);
    editeur.destroy();
  });

  it('laisse deux titres qu’on a voulus (la coupure n’est pas en cause)', () => {
    const editeur = creer([{ type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Un' }] }, { type: 'paragraph' }]);
    editeur.commands.setTextSelection(editeur.state.doc.content.size - 1);
    editeur.view.dispatch(editeur.state.tr.setBlockType(editeur.state.selection.from, editeur.state.selection.to, editeur.schema.nodes['heading']!, { level: 1 }));
    expect(types(editeur)).toEqual(['heading1', 'heading1']);
    editeur.destroy();
  });

  it('joint deux listes de tâches qui se touchent', () => {
    const editeur = creer([texte('a'), texte('b')]);
    editeur.commands.setTextSelection(2);
    editeur.commands.toggleTaskList();
    editeur.commands.setTextSelection(editeur.state.doc.content.size - 1);
    editeur.commands.toggleTaskList();
    expect(types(editeur)).toEqual(['taskList']);
    expect(editeur.state.doc.child(0).childCount).toBe(2);
    editeur.destroy();
  });
});

describe('décalage d’un item de liste', () => {
  it('range une tâche sous celle du dessus, puis la remonte', () => {
    const editeur = creer([{ type: 'taskList', content: [tache('a'), tache('b')] }]);
    editeur.commands.setTextSelection(editeur.state.doc.content.size - 2);
    expect(decaler(editeur, 1)).toBe(true);
    expect(JSON.stringify(editeur.state.doc.toJSON())).toMatch(/"text":"a".*"taskList".*"text":"b"/);
    expect(decaler(editeur, -1)).toBe(true);
    expect(editeur.state.doc.child(0).childCount).toBe(2);
    editeur.destroy();
  });

  it('ne bouge pas le premier item', () => {
    const editeur = creer([{ type: 'bulletList', content: [{ type: 'listItem', content: [texte('a')] }, { type: 'listItem', content: [texte('b')] }] }]);
    editeur.commands.setTextSelection(3);
    expect(decaler(editeur, 1)).toBe(false);
    editeur.destroy();
  });
});

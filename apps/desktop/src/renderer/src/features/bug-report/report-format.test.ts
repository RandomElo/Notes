import { describe, expect, it } from 'vitest';
import { decrireCible, decrireSelection, decrireTouche, estChampSecret, ligneDuRapport } from './report-format';
import type { Cible, Touche } from './report-format';

const touche = (key: string, plus: Partial<Touche> = {}): Touche => ({ key, ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, repeat: false, isComposing: false, ...plus });

function cible(balise: string, attributs: Record<string, string> = {}, options: { editeur?: string; texte?: string } = {}): Cible {
  const element: Cible = {
    tagName: balise.toUpperCase(),
    getAttribute: (nom) => attributs[nom] ?? null,
    textContent: options.texte ?? null,
    closest: (selecteur) => {
      if (selecteur === '.ProseMirror') {
        return options.editeur === undefined ? null : element;
      }
      return options.editeur === undefined ? null : { ...element, tagName: options.editeur.toUpperCase() };
    },
  };
  return element;
}

describe('touches du rapport', () => {
  it('nomme les touches et les raccourcis', () => {
    expect(decrireTouche(touche('a'), false)).toBe('a');
    expect(decrireTouche(touche('Enter'), false)).toBe('Entrée');
    expect(decrireTouche(touche('f', { ctrlKey: true, shiftKey: true }), false)).toBe('Ctrl+Maj+F');
    expect(decrireTouche(touche('ArrowLeft'), false)).toBe('←');
    expect(decrireTouche(touche('Control', { ctrlKey: true }), false)).toBe('Ctrl');
    expect(decrireTouche(touche('A', { shiftKey: true }), false)).toBe('A');
    expect(decrireTouche(touche('a', { repeat: true }), false)).toBe('a (répétée)');
  });

  it('masque les caractères d’un champ secret', () => {
    expect(decrireTouche(touche('m'), true)).toBe('•');
    expect(decrireTouche(touche('Enter'), true)).toBe('Entrée');
    expect(estChampSecret(cible('input', { type: 'password' }))).toBe(true);
    expect(estChampSecret(cible('input', { 'aria-label': 'Mot de passe du NAS' }))).toBe(true);
    expect(estChampSecret(cible('input', { 'aria-label': 'Titre de la page' }))).toBe(false);
    expect(estChampSecret(null)).toBe(false);
  });
});

describe('cibles et sélections', () => {
  it('décrit ce qu’on a touché', () => {
    expect(decrireCible(cible('p', {}, { editeur: 'p' }))).toBe('éditeur (p)');
    expect(decrireCible(cible('button', { 'aria-label': 'Gras' }))).toBe('bouton « Gras »');
    expect(decrireCible(cible('input', { placeholder: 'Titre' }))).toBe('champ « Titre »');
    expect(decrireCible(cible('button', {}, { texte: '  Nouvelle   ligne ' }))).toBe('bouton « Nouvelle ligne »');
    expect(decrireCible(null)).toBe('(rien)');
  });

  it('décrit la sélection sans son texte, et une ligne de la chronologie', () => {
    expect(decrireSelection({ genre: 'TextSelection', de: 5, a: 5, vide: true, bloc: 'paragraph' })).toBe('curseur 5 dans paragraph');
    expect(decrireSelection({ genre: 'CellSelection', de: 10, a: 24, vide: false, bloc: 'tableCell' })).toBe('cell 10→24 (14) dans tableCell');
    expect(ligneDuRapport(1234, 'touche', 'a')).toBe('   1.23  touche    a');
  });
});

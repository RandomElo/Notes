import { documentDuCorps, modifierCorps } from '@notes/document';
import { describe, expect, it } from 'vitest';
import { ecrireTache, insererTache, lignesDeTaches, trouverLigne } from './todo-rows';
import type { Repere, Saisie } from './todo-rows';

describe('lignes de la liste façon Keep', () => {
  it('suit l’ordre de lecture, avec sous-tâches, blocs dessous et section « Terminé »', () => {
    const corps = '- [ ] lait *bio*\n  - [ ] demi-écrémé\n- [ ] pain\n\n  ```\n  code\n  ```\n- [x] beurre\n';
    const { lignes, horsListe } = lignesDeTaches(documentDuCorps(corps));
    expect(lignes.map((ligne) => [ligne.texteBrut, ligne.profondeur, ligne.rang, ligne.coche, ligne.termine])).toEqual([
      ['lait bio', 0, 0, false, false],
      ['demi-écrémé', 1, 0, false, false],
      ['pain', 0, 1, false, false],
      ['beurre', 0, 2, true, true],
    ]);
    expect(lignes[0]!.texte).toBe('lait *bio*');
    expect(lignes[2]!.blocsSous).toContain('code');
    expect(horsListe).toBe('');
  });

  it('relie chaque tâche à sa liste, et marque ce qui est sous « Terminé »', () => {
    const { lignes } = lignesDeTaches(documentDuCorps('- [ ] a\n  - [ ] a1\n  - [ ] a2\n- [x] b\n  - [x] b1\n'));
    const [a, a1, a2, b, b1] = lignes;
    expect(a1!.liste).toBe(a2!.liste);
    expect(a1!.liste).not.toBe(a!.liste);
    expect(a!.liste).toBe(b!.liste);
    expect(lignes.map((ligne) => ligne.enTermine)).toEqual([false, false, false, true, true]);
    expect(b1!.termine).toBe(false);
  });

  it('montre à part ce qui n’est pas dans la liste', () => {
    const { lignes, horsListe } = lignesDeTaches(documentDuCorps('Un paragraphe.\n\n- [ ] a\n'));
    expect(lignes).toHaveLength(1);
    expect(horsListe).toBe('Un paragraphe.\n');
  });

  it('montre une sous-tâche cochée en tête de « Terminé », sous le rappel de ses parents', () => {
    const { lignes } = lignesDeTaches(documentDuCorps('- [ ] courses\n  - [x] pain\n  - [ ] lait\n- [x] fini\n'));
    expect(lignes.map((ligne) => [ligne.texteBrut, ligne.profondeur, ligne.coche, ligne.termine, ligne.enTermine, ligne.copie])).toEqual([
      ['courses', 0, false, false, false, false],
      ['lait', 1, false, false, false, false],
      ['courses', 0, false, false, true, true],
      ['pain', 1, true, true, true, false],
      ['fini', 0, true, true, true, false],
    ]);
  });

  it('ne répète pas le rappel des parents pour des sous-tâches cochées voisines', () => {
    const { lignes } = lignesDeTaches(documentDuCorps('- [ ] jour\n  - [ ] notes\n    - [x] a\n    - [x] b\n  - [ ] autre\n    - [x] c\n'));
    expect(lignes.filter((ligne) => ligne.enTermine).map((ligne) => [ligne.texteBrut, ligne.profondeur, ligne.copie])).toEqual([
      ['jour', 0, true],
      ['notes', 1, true],
      ['a', 2, false],
      ['b', 2, false],
      ['autre', 1, true],
      ['c', 2, false],
    ]);
  });

  it('rend une liste vide pour une page vide', () => {
    expect(lignesDeTaches(documentDuCorps('')).lignes).toEqual([]);
  });
});

describe('saisie pendant que la liste change', () => {
  const saisie = (index: number, depart: string, texte: string): Saisie => ({ origine: { index, texte: depart }, depart, texte });
  /** Le corps après écriture de la saisie ; « corps » est la liste telle que le PC l'a laissée. */
  const ecrire = (corps: string, s: Saisie): string => modifierCorps(corps, (tr) => ecrireTache(tr, s), true) ?? corps;

  it('suit une tâche décalée', () => {
    expect(ecrire('- [ ] neuf\n- [ ] a\n- [ ] b\n', saisie(1, 'b', 'b2'))).toBe('- [ ] neuf\n- [ ] a\n- [ ] b2\n');
  });

  it('n’écrit rien sans frappe, tâche décalée ou disparue', () => {
    expect(ecrire('- [ ] neuf\n- [ ] a\n- [ ] b\n', saisie(1, 'b', 'b'))).toBe('- [ ] neuf\n- [ ] a\n- [ ] b\n');
    expect(ecrire('- [ ] a\n- [ ] c\n', saisie(1, 'b', 'b'))).toBe('- [ ] a\n- [ ] c\n');
  });

  it('ajoute le texte d’une tâche disparue sans en écraser une autre', () => {
    expect(ecrire('- [ ] a\n- [ ] c\n', saisie(1, 'b', 'b2'))).toBe('- [ ] b2\n- [ ] a\n- [ ] c\n');
  });

  it('ne supprime rien pour une tâche disparue puis vidée', () => {
    expect(ecrire('- [ ] a\n- [ ] c\n', saisie(1, 'b', ''))).toBe('- [ ] a\n- [ ] c\n');
  });

  it('supprime la bonne tâche quand son texte est vidé', () => {
    expect(ecrire('- [ ] neuf\n- [ ] a\n- [ ] b\n', saisie(0, 'a', ''))).toBe('- [ ] neuf\n- [ ] b\n');
  });

  it('départage des textes identiques par le rang d’origine', () => {
    const { lignes } = lignesDeTaches(documentDuCorps('- [ ] x\n- [ ] a\n- [ ] y\n- [ ] z\n- [ ] a\n'));
    const rang = (index: number): number => trouverLigne(lignes, { index, texte: 'a' });
    expect([rang(1), rang(4), rang(2), rang(3)]).toEqual([1, 4, 1, 4]);
    expect(ecrire('- [ ] a\n- [ ] y\n- [ ] a\n', saisie(3, 'a', 'b'))).toBe('- [ ] a\n- [ ] y\n- [ ] b\n');
  });

  it('ignore le rappel d’un parent dans « Terminé »', () => {
    const { lignes } = lignesDeTaches(documentDuCorps('- [ ] courses\n  - [x] pain\n'));
    expect(trouverLigne(lignes, { index: 1, texte: 'courses' })).toBe(0);
  });

  it('insère après la ligne suivie, même décalée, ou en tête si elle a disparu', () => {
    let ajoutee: Repere | null = null;
    const inserer = (corps: string): string | null =>
      modifierCorps(corps, (tr) => (ajoutee = insererTache(tr, { index: 0, texte: 'a' }, 'n')), true);
    expect(inserer('- [ ] neuf\n- [ ] a\n  - [ ] a1\n- [ ] b\n')).toBe('- [ ] neuf\n- [ ] a\n  - [ ] a1\n- [ ] n\n- [ ] b\n');
    expect(ajoutee).toEqual({ index: 3, texte: 'n' });
    expect(inserer('- [ ] b\n')).toBe('- [ ] n\n- [ ] b\n');
    expect(ajoutee).toEqual({ index: 0, texte: 'n' });
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { enregistrerBrouillon, lireBrouillon, oublierBrouillon } from './conflict-draft';
import type { ConflictState } from './conflict-model';

const sauvegarde = 'Courses/page.conflit-2026-12-01-100000.md';
const etat: ConflictState = [{ id: 0, genre: 'bloc', a: 'Pain', b: 'Lait', choix: 'ab', deplace: false }];

beforeEach(() => {
  const valeurs = new Map<string, string>();
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (cle: string) => valeurs.get(cle) ?? null,
      setItem: (cle: string, valeur: string) => void valeurs.set(cle, valeur),
      removeItem: (cle: string) => void valeurs.delete(cle),
    },
  });
});

afterEach(() => void vi.unstubAllGlobals());

describe('choix en cours d’un conflit', () => {
  it('sont repris pour les deux mêmes contenus', () => {
    enregistrerBrouillon(sauvegarde, 'Pain\n', 'Lait\n', etat);
    expect(lireBrouillon(sauvegarde, 'Pain\n', 'Lait\n')).toEqual(etat);
  });

  it('sont refusés quand la page ou l’autre version a changé', () => {
    enregistrerBrouillon(sauvegarde, 'Pain\n', 'Lait\n', etat);
    expect(lireBrouillon(sauvegarde, 'Sel\n', 'Lait\n')).toBeNull();
    expect(lireBrouillon(sauvegarde, 'Pain\n', 'Sel\n')).toBeNull();
    expect(lireBrouillon(sauvegarde, 'Lait\n', 'Pain\n')).toBeNull();
  });

  it('ne sont plus là une fois oubliés', () => {
    enregistrerBrouillon(sauvegarde, 'Pain\n', 'Lait\n', etat);
    oublierBrouillon(sauvegarde);
    expect(lireBrouillon(sauvegarde, 'Pain\n', 'Lait\n')).toBeNull();
  });
});

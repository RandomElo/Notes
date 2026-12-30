import { describe, expect, it } from 'vitest';
import { collisionsDeCasse } from './case';
import type { Releve } from './scan';

const releve = (chemins: string[]): Releve => new Map(chemins.map((chemin) => [chemin, { estDossier: !chemin.endsWith('.md'), modifieLe: 1, taille: 1 }]));

describe('collisionsDeCasse', () => {
  it('ne signale rien sans doublon', () => {
    expect(collisionsDeCasse(releve(['A', 'A/page.md', 'B', 'B/page.md']))).toEqual([]);
  });

  it('ne garde que les dossiers les plus hauts', () => {
    expect(collisionsDeCasse(releve(['Note', 'note', 'Note/page.md', 'note/page.md']))).toEqual(['Note', 'note']);
  });

  it('signale deux fichiers d’un même dossier qui ne diffèrent que par la casse', () => {
    expect(collisionsDeCasse(releve(['A', 'A/x.md', 'A/X.md']))).toEqual(['A/X.md', 'A/x.md']);
  });
});

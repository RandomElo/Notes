import { describe, expect, it } from 'vitest';
import { normaliser, trouverPassages } from './find-text';

describe('recherche dans le texte', () => {
  it('ne tient compte ni des accents ni de la casse', () => {
    expect(trouverPassages('Un Été chaud, l’ete suivant.', 'ete')).toEqual([
      { debut: 3, fin: 6 },
      { debut: 16, fin: 19 },
    ]);
    expect(trouverPassages('ÉTÉ', 'été')).toEqual([{ debut: 0, fin: 3 }]);
  });

  it('rend les bornes du texte d’origine, lettres accentuées entières', () => {
    const [passage] = trouverPassages('crème brûlée', 'brulee');
    expect(passage).toEqual({ debut: 6, fin: 12 });
    expect('crème brûlée'.slice(passage!.debut, passage!.fin)).toBe('brûlée');
  });

  it('ne se chevauche pas et ignore une requête vide', () => {
    expect(trouverPassages('aaaa', 'aa')).toEqual([
      { debut: 0, fin: 2 },
      { debut: 2, fin: 4 },
    ]);
    expect(trouverPassages('texte', '  ')).toEqual([]);
    expect(trouverPassages('texte', 'absent')).toEqual([]);
  });

  it('garde la place d’origine quand une lettre se décompose', () => {
    expect(normaliser('é').origines).toEqual([0]);
    expect(trouverPassages('ﬁn de ﬁl', 'fi')).toEqual([
      { debut: 0, fin: 1 },
      { debut: 6, fin: 7 },
    ]);
  });
});

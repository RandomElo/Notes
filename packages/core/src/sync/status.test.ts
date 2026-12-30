import { describe, expect, it } from 'vitest';
import type { CycleReport } from './engine';
import { etatApresCycle, etatApresEchec, etatDesactive, etatEnCours, messageInjoignable } from './status';

const rapport = (extra: Partial<CycleReport> = {}): CycleReport => ({
  pousses: [],
  tires: [],
  supprimesLocal: [],
  supprimesDistant: [],
  conflits: [],
  sauvegardes: [],
  reportes: [],
  erreurs: [],
  refuses: [],
  indexIgnore: false,
  durees: { releveDistant: 0, total: 0 },
  ...extra,
});

describe('état de la sync', () => {
  it('synchronisé, en attente, ou en conflit (le conflit passe devant)', () => {
    expect(etatApresCycle(rapport(), 5)).toMatchObject({ etat: 'synchronise', derniereSync: 5, injoignableDepuis: null });
    expect(etatApresCycle(rapport({ reportes: ['a'] }), 5).etat).toBe('en_attente');
    expect(etatApresCycle(rapport({ erreurs: [{ chemin: 'a', message: 'm' }] }), 5).etat).toBe('en_attente');
    expect(etatApresCycle(rapport({ sauvegardes: ['s'], reportes: ['a'] }), 5)).toMatchObject({ etat: 'conflit', message: 'Une version en conflit gardée à côté' });
    expect(etatApresCycle(rapport({ sauvegardes: ['s', 't'] }), 5).message).toBe('2 versions en conflit gardées à côté');
  });

  it('garde l’heure du premier échec d’une série et le reste de l’état précédent', () => {
    const avant = etatApresCycle(rapport({ refuses: ['a:b'] }), 5);
    const premier = etatApresEchec('injoignable', etatEnCours(avant), 10);
    expect(premier).toMatchObject({ etat: 'injoignable', message: messageInjoignable, injoignableDepuis: 10, derniereSync: 5, refuses: ['a:b'] });
    expect(etatApresEchec('identifiants_refuses', premier, 20)).toMatchObject({ message: 'Identifiants refusés par le NAS', injoignableDepuis: 10 });
  });

  it('désactivée n’a ni date ni erreur', () => {
    expect(etatDesactive('pas de NAS')).toEqual({ etat: 'desactivee', message: 'pas de NAS', derniereSync: null, injoignableDepuis: null, sauvegardes: [], erreurs: [], refuses: [] });
  });
});

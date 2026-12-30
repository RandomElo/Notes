import { describe, expect, it } from 'vitest';
import { AdressesDuCache } from './cache-urls';

function monter() {
  const revoquees: string[] = [];
  let numero = 0;
  const adresses = new AdressesDuCache(
    () => `blob:${++numero}`,
    (adresse) => revoquees.push(adresse),
  );
  return { adresses, revoquees };
}

const contenu = (...octets: number[]) => () => Promise.resolve(new Uint8Array(octets));

describe('AdressesDuCache', () => {
  it('garde l’adresse d’un fichier inchangé', async () => {
    const { adresses, revoquees } = monter();
    expect(await adresses.lire('a.png', contenu(1, 2))).toBe('blob:1');
    expect(await adresses.lire('a.png', contenu(1, 2))).toBe('blob:1');
    adresses.liberer();
    expect(revoquees).toEqual([]);
  });

  it('libère l’ancienne adresse d’un fichier changé, pas avant qu’on le demande', async () => {
    const { adresses, revoquees } = monter();
    await adresses.lire('a.png', contenu(1));
    expect(await adresses.lire('a.png', contenu(2))).toBe('blob:2');
    expect(revoquees).toEqual([]);
    adresses.liberer();
    expect(revoquees).toEqual(['blob:1']);
    expect(await adresses.lire('a.png', () => Promise.reject(new Error('absent')))).toBeNull();
    adresses.vider();
    expect(revoquees).toEqual(['blob:1', 'blob:2']);
  });

  it('ignore la réponse d’une lecture dépassée ou arrivée après le départ', async () => {
    const { adresses } = monter();
    const ancienne = adresses.lire('a.png', contenu(1));
    const recente = adresses.lire('a.png', contenu(2));
    expect(await ancienne).toBeUndefined();
    expect(await recente).toBe('blob:1');
    const tardive = adresses.lire('b.png', contenu(3));
    adresses.vider();
    expect(await tardive).toBeUndefined();
  });
});

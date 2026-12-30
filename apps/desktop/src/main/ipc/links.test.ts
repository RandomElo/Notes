import { describe, expect, it, vi } from 'vitest';
import { creerHandlersLiens } from './links';

function monter() {
  const apercu = vi.fn(async () => ({ ok: true }));
  const contexte = vi.fn();
  const handlers = creerHandlersLiens({ vault: { contexte } as never, enSerie: (tache) => tache(), apercu: apercu as never });
  return { handlers, apercu, contexte };
}

describe('handlers liens', () => {
  it('ne demande un aperçu que pour une adresse de 4000 caractères au plus', async () => {
    const { handlers, apercu } = monter();
    for (const demande of [null, {}, { adresse: 3 }, { adresse: 'x'.repeat(4001) }]) {
      expect(await handlers.apercuDuSite(demande)).toMatchObject({ ok: false });
    }
    expect(apercu).not.toHaveBeenCalled();
    await handlers.apercuDuSite({ adresse: 'https://exemple.fr' });
    expect(apercu).toHaveBeenCalledWith('https://exemple.fr');
  });

  it('refuse une favicon mal formée sans toucher au vault', async () => {
    const { handlers, contexte } = monter();
    expect(await handlers.enregistrerFavicon({ hote: 'a.fr', octets: [1] })).toMatchObject({ ok: false, erreur: { code: 'requete_invalide' } });
    expect(await handlers.enregistrerFavicon({ octets: new Uint8Array(1) })).toMatchObject({ ok: false });
    expect(contexte).not.toHaveBeenCalled();
  });
});

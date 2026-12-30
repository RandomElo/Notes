import { describe, expect, it, vi } from 'vitest';
import { creerHandlersSync } from './sync';

function monter() {
  const sync = {
    etat: vi.fn(() => ({ etat: 'synchronise' })),
    synchroniserEnEntier: vi.fn(async () => undefined),
    etatVerrou: vi.fn(async () => ({ etat: 'libre' })),
    prendreVerrou: vi.fn(async () => ({ ok: true })),
    quitterPage: vi.fn(async () => undefined),
    pagesEnAttente: vi.fn(async (chemins: string[]) => chemins),
  };
  const montrerFichier = vi.fn();
  const handlers = creerHandlersSync({ sync: sync as never, montrerFichier });
  return { sync, montrerFichier, handlers };
}

const hostiles = [undefined, null, 'a', 42, {}, { chemin: 42 }, { chemin: '' }, { chemin: '../secret' }, { chemin: '/etc/passwd' }, { chemin: 'a/../../b' }, { chemin: 'a\\b' }];

describe('handlers sync', () => {
  it.each(hostiles)('refuse %j sans appeler le moteur ni montrer de fichier', async (demande) => {
    const { handlers, sync, montrerFichier } = monter();
    expect(await handlers.etatVerrou(demande)).toEqual({ etat: 'inconnu' });
    expect(await handlers.prendreVerrou(demande)).toEqual({ ok: false, nom: '' });
    await handlers.quitterPage(demande);
    await handlers.montrerFichier(demande);
    expect(sync.etatVerrou).not.toHaveBeenCalled();
    expect(sync.prendreVerrou).not.toHaveBeenCalled();
    expect(sync.quitterPage).not.toHaveBeenCalled();
    expect(montrerFichier).not.toHaveBeenCalled();
  });

  it('ne force que si forcer vaut exactement true', async () => {
    const { handlers, sync } = monter();
    for (const forcer of ['true', 1, {}, undefined]) {
      await handlers.prendreVerrou({ chemin: 'A', forcer });
    }
    await handlers.prendreVerrou({ chemin: 'A', forcer: true });
    expect(sync.prendreVerrou.mock.calls.map((appel: unknown[]) => appel[1])).toEqual([false, false, false, false, true]);
  });

  it('filtre les chemins invalides des pages en attente et refuse plus de 100 demandes', async () => {
    const { handlers, sync } = monter();
    expect(await handlers.pagesEnAttente({ chemins: ['A', '../x', 42, null, 'B/C'] })).toEqual(['A', 'B/C']);
    sync.pagesEnAttente.mockClear();
    expect(await handlers.pagesEnAttente({ chemins: Array(101).fill('A') })).toEqual([]);
    expect(await handlers.pagesEnAttente({ chemins: 'A' })).toEqual([]);
    expect(await handlers.pagesEnAttente(null)).toEqual([]);
    expect(sync.pagesEnAttente).not.toHaveBeenCalled();
    await handlers.pagesEnAttente({ chemins: Array(100).fill('A') });
    expect(sync.pagesEnAttente).toHaveBeenCalledOnce();
  });

  it('rend l’état après la synchronisation, et n’attend pas le départ d’une page', async () => {
    const { handlers, sync } = monter();
    expect(await handlers.synchroniser()).toEqual({ etat: 'synchronise' });
    expect(sync.synchroniserEnEntier).toHaveBeenCalledBefore(sync.etat);
    sync.quitterPage.mockImplementation(() => Promise.reject(new Error('NAS parti')));
    await expect(handlers.quitterPage({ chemin: 'A' })).resolves.toBeUndefined();
  });
});

import { LockManager, PullCache, RemoteFsError, analyserPage } from '@notes/core';
// Les doubles en mémoire ne sont exportés que par ce point d'entrée, réservé aux essais.
// eslint-disable-next-line no-restricted-imports
import { MemoryIndexStore, MemoryLocalFs, MemoryRemoteFs } from '@notes/core/testing';
import { describe, expect, it } from 'vitest';
import { avecPagesEnAttente, cheminEnAttente, delaiDeNouvelEssai, envoyerPageEnAttente, lirePagesEnAttente, trouverPageEnAttente } from './pending-pages';
import type { FileDAttente, PageEnAttente } from './pending-pages';
import { JournalDeSecours, rejouerLEntree } from './rescue-journal';

const cle = '0199a0b0-0000-7000-8000-0000000000c1';
const attente = (champs: Partial<PageEnAttente> = {}): PageEnAttente => ({ cle, parent: '', titre: 'Courses', modeListe: false, creeLe: 1, corps: 'Pain\n', ...champs });

function telephone(depart: PageEnAttente) {
  const nas = new MemoryRemoteFs();
  const local = new MemoryLocalFs();
  const cache = new PullCache({ local, distant: nas, index: new MemoryIndexStore(), cle: 'nas' });
  const contexte = {
    distant: nas,
    verrous: new LockManager(nas, { appareil: 'telephone', nom: 'téléphone', pid: 0 }, () => 1000, async () => undefined),
    maintenant: () => 1000,
    copierDansLeCache: (chemin: string, contenu: Uint8Array) => cache.noterCopie(chemin, contenu),
    octetsAleatoires: (taille: number) => new Uint8Array(taille).fill(7),
    cache: local,
  };
  let page = depart;
  const file: FileDAttente & { taper(corps: string): void; page(): PageEnAttente } = {
    lire: () => page,
    completer: async (_, champs) => void (page = { ...page, ...champs }),
    taper: (corps) => void (page = { ...page, corps }),
    page: () => page,
  };
  const corps = (chemin = 'Courses') => analyserPage(nas.contenu()[`${chemin}/page.md`]!).corps;
  const pages = () => Object.keys(nas.contenu()).filter((nom) => nom.endsWith('/page.md'));
  return { nas, contexte, file, corps, pages };
}

const rien = async () => undefined;

describe('envoi d’une page en attente', () => {
  it('envoie une ancienne attente sans identifiant, et lui en donne un avant de partir', async () => {
    const { contexte, file, corps } = telephone(attente());
    const envoyee = await envoyerPageEnAttente(contexte, file, cle, rien);
    expect(envoyee).toMatchObject({ chemin: 'Courses', corps: 'Pain\n', corpsVu: null });
    expect(file.page().id).toBe(envoyee!.id);
    expect(corps()).toBe('Pain\n');
  });

  it('envoie aussi ce qui est tapé pendant l’envoi et pendant la relecture', async () => {
    const { nas, contexte, file, corps, pages } = telephone(attente());
    nas.avantOperation = (operation, chemin) => {
      if (operation === 'ecrire' && chemin === '.order') {
        file.taper('Pain\n\nLait\n');
      }
    };
    let relectures = 0;
    const envoyee = await envoyerPageEnAttente(contexte, file, cle, async () => {
      if (++relectures === 1) {
        file.taper('Pain\n\nLait\n\nSel\n');
      }
    });
    expect(envoyee).toMatchObject({ corps: 'Pain\n\nLait\n\nSel\n', corpsVu: null });
    expect(corps()).toBe('Pain\n\nLait\n\nSel\n');
    expect(pages()).toEqual(['Courses/page.md']);
  });

  it('coupée après la création, reprend la même page avec le dernier texte', async () => {
    const { nas, contexte, file, corps, pages } = telephone(attente());
    nas.avantOperation = (operation, chemin) => {
      if (operation === 'ecrire' && chemin === '.order') {
        file.taper('Pain\n\nLait\n');
      }
      if (operation === 'lire' && chemin === 'Courses/page.md') {
        throw new RemoteFsError('injoignable', 'Coupure.');
      }
    };
    await expect(envoyerPageEnAttente(contexte, file, cle, rien)).rejects.toMatchObject({ code: 'injoignable' });
    nas.avantOperation = null;
    file.taper('Pain\n\nLait\n\nSel\n');
    const envoyee = await envoyerPageEnAttente(contexte, file, cle, rien);
    expect(envoyee).toMatchObject({ chemin: 'Courses', corps: 'Pain\n\nLait\n\nSel\n', corpsVu: null });
    expect(corps()).toBe('Pain\n\nLait\n\nSel\n');
    expect(pages()).toEqual(['Courses/page.md']);
  });

  it('n’écrase pas la page changée sur le PC depuis un envoi coupé', async () => {
    const { nas, contexte, file, corps } = telephone(attente());
    const premiere = await envoyerPageEnAttente(contexte, file, cle, rien);
    nas.poser('Courses/page.md', `---\nid: ${premiere!.id}\ntitle: Courses\n---\nÉcrit sur le PC\n`);
    file.taper('Pain\n\nLait\n');
    const envoyee = await envoyerPageEnAttente(contexte, file, cle, rien);
    expect(envoyee).toMatchObject({ corps: 'Pain\n\nLait\n', corpsVu: 'Pain\n' });
    expect(corps()).toBe('Écrit sur le PC\n');
  });

  it('page tenue par un autre appareil : le journal de secours garde la suite, puis l’envoie une fois le verrou rendu', async () => {
    const { nas, contexte, file, corps, pages } = telephone(attente());
    const pc = new LockManager(nas, { appareil: 'pc', nom: 'pc-fixe', pid: 1 }, () => 1000, async () => undefined);
    nas.avantOperation = (operation, chemin) => {
      if (operation === 'ecrire' && chemin === '.order') {
        file.taper('Pain\n\nLait\n');
      }
    };
    // Le PC prend la page après sa création, avant l'envoi de ce qui vient d'être tapé.
    const completer = file.completer;
    file.completer = async (cleLue, champs) => {
      await completer(cleLue, champs);
      if (champs.envois?.includes('Pain\n\nLait\n')) {
        await pc.prendre('Courses');
      }
    };
    const envoyee = await envoyerPageEnAttente(contexte, file, cle, rien);
    expect(envoyee).toMatchObject({ chemin: 'Courses', corps: 'Pain\n\nLait\n', corpsVu: 'Pain\n' });
    expect(corps()).toBe('Pain\n');

    // La suite de l'application : la page quitte la file, ce qui reste passe au journal de secours.
    const fichiers = new Map<string, string>();
    const journal = new JournalDeSecours(
      { lire: async (chemin) => fichiers.get(chemin) ?? null, ecrire: async (chemin, texte) => void fichiers.set(chemin, texte) },
      () => 1000,
    );
    await journal.noter(envoyee!.chemin, envoyee!.id, envoyee!.corpsVu!, envoyee!.corps);
    expect(await rejouerLEntree(contexte, journal, 'Courses')).toEqual({ genre: 'verrou', nom: 'pc-fixe' });
    expect(journal.entrees()).toHaveLength(1);
    expect(corps()).toBe('Pain\n');

    await pc.relacher('Courses');
    expect(await rejouerLEntree(contexte, journal, 'Courses')).toEqual({ genre: 'sur-le-nas' });
    expect(corps()).toBe('Pain\n\nLait\n');
    expect(journal.entrees()).toEqual([]);
    expect(pages()).toEqual(['Courses/page.md']);
  });

  it('retrouve une sous-page en attente dans l’arborescence, avec ses parents', () => {
    const arbre = avecPagesEnAttente([{ chemin: 'Maison', genre: 'page', importe: true, id: 'm', titre: 'Maison', icone: null, mode: null, enfants: [] }], [attente({ parent: 'Maison' })]);
    const trouve = trouverPageEnAttente(arbre, cheminEnAttente(cle));
    expect(trouve?.noeud.titre).toBe('Courses');
    expect(trouve?.parents.map((parent) => parent.chemin)).toEqual(['Maison']);
  });

  it('relit l’identifiant et les envois commencés', () => {
    const page = attente({ id: '0199a0b0-0000-7000-8000-00000000000a', envois: ['Pain\n'] });
    expect(lirePagesEnAttente(JSON.stringify([page]))).toEqual([page]);
  });

  it('espace les essais de 5 à 30 secondes', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 20].map(delaiDeNouvelEssai)).toEqual([5000, 5000, 5000, 8000, 12000, 20000, 30000, 30000]);
  });
});

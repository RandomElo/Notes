import { beforeEach, describe, expect, it, vi } from 'vitest';
import { chargerPagesEnAttente, fichierDesPagesEnAttente } from '../state/pending-pages';
import { JournalDeSecours, fichierDuJournal } from '../state/rescue-journal';
import { CapacitorLocalFs, fichierDeLApplication } from './capacitor-local-fs';

/** Le plugin Filesystem d'Android, en mémoire, avec une application tuée ou une lecture ratée à la demande. */
const disque = vi.hoisted(() => {
  const fichiers = new Map<string, string>();
  const pannes: { coupure: 'ecriture' | 'renommage' | null; lecture: boolean } = { coupure: null, lecture: false };
  const absent = () => Object.assign(new Error('le fichier manque'), { code: 'OS-PLUG-FILE-0008' });
  const lire = (path: string) => {
    const contenu = fichiers.get(path);
    if (contenu === undefined) {
      throw absent();
    }
    return contenu;
  };
  const plugin = {
    readFile: async ({ path }: { path: string }) => {
      if (pannes.lecture) {
        throw new Error('erreur d’entrée-sortie');
      }
      return { data: lire(path) };
    },
    stat: async ({ path }: { path: string }) => ({ type: 'file', size: lire(path).length, mtime: 0 }),
    writeFile: async ({ path, data }: { path: string; data: string }) => {
      if (pannes.coupure === 'ecriture') {
        fichiers.set(path, data.slice(0, data.length / 2));
        throw new Error('application tuée');
      }
      fichiers.set(path, data);
    },
    // Comme sur Android : la cible est supprimée, puis la source renommée.
    rename: async ({ from, to }: { from: string; to: string }) => {
      const contenu = lire(from);
      fichiers.delete(to);
      if (pannes.coupure === 'renommage') {
        throw new Error('application tuée');
      }
      fichiers.set(to, contenu);
      fichiers.delete(from);
    },
  };
  return { fichiers, pannes, plugin };
});

vi.mock('@capacitor/filesystem', () => ({ Filesystem: disque.plugin, Directory: { Data: 'DATA' }, Encoding: { UTF8: 'utf8' } }));

beforeEach(() => {
  disque.fichiers.clear();
  disque.pannes.coupure = null;
  disque.pannes.lecture = false;
});

const fichier = 'pages-en-attente.json';

describe('petits fichiers de l’application', () => {
  it('gardent l’ancienne version quand l’écriture est coupée au milieu', async () => {
    await fichierDeLApplication.ecrire(fichier, 'ancienne');
    disque.pannes.coupure = 'ecriture';
    await expect(fichierDeLApplication.ecrire(fichier, 'nouvelle version')).rejects.toThrow();
    expect(await fichierDeLApplication.lire(fichier)).toBe('ancienne');
  });

  it('gardent la nouvelle version quand la coupure tombe entre la suppression et le renommage, même recoupée ensuite', async () => {
    await fichierDeLApplication.ecrire(fichier, 'ancienne');
    disque.pannes.coupure = 'renommage';
    await expect(fichierDeLApplication.ecrire(fichier, 'nouvelle')).rejects.toThrow();
    expect(await fichierDeLApplication.lire(fichier)).toBe('nouvelle');
    disque.pannes.coupure = null;
    // La remise en place réussit, puis l'écriture suivante est coupée.
    const { writeFile } = disque.plugin;
    disque.plugin.writeFile = async (options) => {
      disque.pannes.coupure = 'ecriture';
      await writeFile(options);
    };
    await expect(fichierDeLApplication.ecrire(fichier, 'troisième')).rejects.toThrow();
    disque.plugin.writeFile = writeFile;
    expect(await fichierDeLApplication.lire(fichier)).toBe('nouvelle');
  });

  it('distinguent un fichier absent d’une lecture ratée', async () => {
    expect(await fichierDeLApplication.lire(fichier)).toBeNull();
    await fichierDeLApplication.ecrire(fichier, 'contenu');
    disque.pannes.lecture = true;
    await expect(fichierDeLApplication.lire(fichier)).rejects.toThrow('Lecture impossible');
  });

  it('les fichiers du cache restent entiers si l’écriture est coupée', async () => {
    const cache = new CapacitorLocalFs('cache');
    await cache.ecrireTexte('page.md', 'ancienne');
    const avant = disque.fichiers.get('cache/page.md');
    disque.pannes.coupure = 'ecriture';
    await expect(cache.ecrireTexte('page.md', 'nouvelle version')).rejects.toThrow();
    expect(disque.fichiers.get('cache/page.md')).toBe(avant);
  });
});

describe('données qui n’existent que sur le téléphone', () => {
  const instant = () => Date.UTC(2026, 0, 2);
  const entree = { page: 'Courses', id: null, corpsVu: 'lait\n', envois: [], corps: 'lait\npain\n', date: 1 };

  it('le journal n’est pas réécrit tant qu’il n’a pas pu être lu', async () => {
    await fichierDeLApplication.ecrire(fichierDuJournal, JSON.stringify([entree]));
    const avant = disque.fichiers.get(fichierDuJournal);
    disque.pannes.lecture = true;
    const journal = new JournalDeSecours(fichierDeLApplication, instant);
    await expect(journal.charger()).rejects.toThrow();
    await expect(journal.noter('Idées', null, '', 'une idée')).rejects.toThrow();
    expect(disque.fichiers.get(fichierDuJournal)).toBe(avant);
    disque.pannes.lecture = false;
    await journal.noter('Idées', null, '', 'une autre idée');
    expect(journal.entrees().map(({ page }) => page).sort()).toEqual(['Courses', 'Idées']);
    expect(JSON.parse(disque.fichiers.get(fichierDuJournal)!)).toHaveLength(2);
  });

  it('un fichier de pages en attente abîmé est gardé à côté', async () => {
    await fichierDeLApplication.ecrire(fichierDesPagesEnAttente, '[{"cle":"coup');
    expect(await chargerPagesEnAttente(fichierDeLApplication, instant)).toEqual([]);
    expect(disque.fichiers.get('pages-en-attente.illisible-2026-01-02T00-00-00-000Z.json')).toBe('[{"cle":"coup');
  });
});

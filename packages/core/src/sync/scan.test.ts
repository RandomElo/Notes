import { describe, expect, it } from 'vitest';
import { LocalFsError } from '../fs/local-fs';
import { RemoteFsError } from '../fs/remote-fs';
import { MemoryLocalFs } from '../testing/memory-fs';
import { MemoryRemoteFs } from '../testing/memory-remote-fs';
import { estIgnore, releverDistant, releverLocal } from './scan';

describe('estIgnore', () => {
  it.each(['.lock', 'A/.lock', '.page.md.ab12.tmp', 'A/.x.tmp', '.trash'])('ignore %s', (chemin) => expect(estIgnore(chemin)).toBe(true));
  it.each(['A/page.md', '.order', 'A/.order', 'notes.tmp', '.tmp', 'A/.trash', '.lockfile', 'A/lock'])('transporte %s', (chemin) => expect(estIgnore(chemin)).toBe(false));
});

describe('relevés', () => {
  const fichiers = { 'A/page.md': 'a', 'A/B/page.md': 'b', '.order': 'x', 'A/.lock': 'v', '.trash/1/page.md': 'c', 'A/.page.md.1.tmp': 't' };

  it('parcourt tout sauf verrous, temporaires et corbeille, des deux côtés', async () => {
    const attendu = ['.order', 'A', 'A/B', 'A/B/page.md', 'A/page.md'];
    expect([...(await releverLocal(MemoryLocalFs.depuis(fichiers))).releve.keys()].sort()).toEqual(attendu);
    expect([...(await releverDistant(MemoryRemoteFs.depuis(fichiers))).keys()].sort()).toEqual(attendu);
  });

  it('met de côté côté poste les noms que SMB refuse, et les tait côté NAS', async () => {
    const { releve, refuses } = await releverLocal(MemoryLocalFs.depuis({ 'a:b.md': 'x', 'ok.md': 'y' }));
    expect(refuses).toEqual(['a:b.md']);
    expect([...releve.keys()]).toEqual(['ok.md']);
  });

  it('saute un sous-dossier disparu pendant le relevé', async () => {
    const nas = MemoryRemoteFs.depuis({ 'A/page.md': 'a', 'B/page.md': 'b' });
    const lister = nas.lister.bind(nas);
    nas.lister = async (chemin: string) => {
      if (chemin === 'A') {
        throw new RemoteFsError('introuvable', 'parti');
      }
      return lister(chemin);
    };
    expect([...(await releverDistant(nas)).keys()].sort()).toEqual(['A', 'B', 'B/page.md']);
  });

  it('propage la disparition de la racine et les autres erreurs : un NAS vide ne doit pas être inventé', async () => {
    const nas = new MemoryRemoteFs();
    nas.lister = async () => {
      throw new RemoteFsError('introuvable', 'partage absent');
    };
    await expect(releverDistant(nas)).rejects.toThrow('partage absent');
    const refus = MemoryRemoteFs.depuis({ 'A/page.md': 'a' });
    const lister = refus.lister.bind(refus);
    refus.lister = async (chemin: string) => {
      if (chemin === 'A') {
        throw new RemoteFsError('acces_refuse', 'interdit');
      }
      return lister(chemin);
    };
    await expect(releverDistant(refus)).rejects.toThrow('interdit');
    const local = new MemoryLocalFs();
    local.lister = async () => {
      throw new LocalFsError('introuvable', 'disque démonté');
    };
    await expect(releverLocal(local)).rejects.toThrow('disque démonté');
  });
});

describe('relevé du NAS : erreur d’un sous-dossier parmi d’autres', () => {
  it('fait échouer tout le relevé', async () => {
    const fichiers = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`P${i}/page.md`, 'x']));
    const nas = MemoryRemoteFs.depuis(fichiers);
    nas.echouerSur = (operation, chemin) => operation === 'lister' && chemin === 'P13';
    await expect(releverDistant(nas)).rejects.toMatchObject({ code: 'interne' });
  });
});

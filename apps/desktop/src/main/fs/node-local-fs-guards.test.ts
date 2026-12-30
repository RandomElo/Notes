import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type * as FsPromises from 'node:fs/promises';
import { describe, expect, it, vi } from 'vitest';
import { NodeLocalFs } from './node-local-fs';

vi.mock('node:fs/promises', async (importer) => {
  const reel = await importer<typeof FsPromises>();
  return {
    ...reel,
    // Un « .tmp » d'écriture atomique renommé entre readdir et lstat.
    lstat: (chemin: string) => (chemin.endsWith('parti.md') ? Promise.reject(Object.assign(new Error('parti'), { code: 'ENOENT' })) : reel.lstat(chemin)),
  };
});

describe('NodeLocalFs : fichier disparu pendant le listage', () => {
  // BUG (audit m1 / NO-D4) : tout le listage échoue, les fichiers passent pour supprimés.
  it.skip('BUG : ignore le fichier disparu et liste les autres', async () => {
    const racine = await mkdtemp(join(tmpdir(), 'notes-lstat-'));
    await writeFile(join(racine, 'parti.md'), 'x');
    await writeFile(join(racine, 'reste.md'), 'y');
    expect((await new NodeLocalFs(racine).lister('')).map((entree) => entree.nom)).toEqual(['reste.md']);
  });
});

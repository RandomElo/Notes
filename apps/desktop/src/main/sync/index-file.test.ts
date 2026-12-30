import { mkdtemp, readdir, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { IndexFile } from './index-file';

describe('IndexFile', () => {
  it('rend null sans fichier, puis écrit en créant le dossier, sans laisser de temporaire, en 0600', async () => {
    const dossier = join(await mkdtemp(join(tmpdir(), 'notes-index-')), 'cache');
    const index = new IndexFile(join(dossier, 'sync-index.json'));
    expect(await index.lire()).toBeNull();
    await index.ecrire('un');
    await index.ecrire('deux');
    expect(await index.lire()).toBe('deux');
    expect(await readdir(dossier)).toEqual(['sync-index.json']);
    expect((await stat(join(dossier, 'sync-index.json'))).mode & 0o777).toBe(0o600);
  });
});

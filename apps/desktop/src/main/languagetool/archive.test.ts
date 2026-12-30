import { mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it, vi } from 'vitest';
import { cheminDeDestination, extraireZip } from './archive';

describe('cheminDeDestination', () => {
  it('retire les dossiers de tête', () => {
    expect(cheminDeDestination('/d', 'racine/bin/java', 1)).toBe('/d/bin/java');
    expect(cheminDeDestination('/d', 'racine/', 1)).toBeNull();
    expect(cheminDeDestination('/d', './a//b', 0)).toBe('/d/a/b');
  });

  it.each(['../x', 'a/../../x', '/etc/passwd', 'a\\..\\x'])('refuse « %s »', (nom) => {
    expect(() => cheminDeDestination('/d', nom, 0)).toThrow('Chemin refusé');
    expect(() => cheminDeDestination('/d', nom, 5)).toThrow('Chemin refusé');
  });
});

describe('extraireZip', () => {
  const zip = async (fichiers: Record<string, string>) => {
    const dossier = await mkdtemp(join(tmpdir(), 'notes-zip-'));
    const fichier = join(dossier, 'a.zip');
    await writeFile(fichier, zipSync(Object.fromEntries(Object.entries(fichiers).map(([nom, texte]) => [nom, strToU8(texte)]))));
    return { fichier, destination: join(dossier, 'sortie'), dossier };
  };

  it('décompresse en retirant la racine et annonce la progression', async () => {
    const { fichier, destination } = await zip({ 'r/a.txt': 'A', 'r/s/b.txt': 'B' });
    const progression = vi.fn();
    await extraireZip({ fichier, destination, niveauxRetires: 1, surProgression: progression, signal: new AbortController().signal });
    expect(await readFile(join(destination, 's', 'b.txt'), 'utf8')).toBe('B');
    expect(progression).toHaveBeenCalled();
  });

  it('échoue sans rien écrire hors de la destination sur un nom en « .. », et s’arrête à l’annulation', async () => {
    const hostile = await zip({ '../evade.txt': 'x' });
    await expect(extraireZip({ ...hostile, niveauxRetires: 0, surProgression: () => undefined, signal: new AbortController().signal })).rejects.toThrow();
    expect(await readdir(hostile.dossier)).not.toContain('evade.txt');
    const annule = new AbortController();
    annule.abort();
    const sain = await zip({ 'a.txt': 'A' });
    await expect(extraireZip({ ...sain, niveauxRetires: 0, surProgression: () => undefined, signal: annule.signal })).rejects.toThrow();
  });
});

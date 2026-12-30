import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { archives } from './downloads';
import { comparerVersions, ecrireVersions, lireVersions, versionLisibleDeJava, versionsInitiales } from './versions';

describe('versions de LanguageTool', () => {
  it('compare numériquement', () => {
    expect(comparerVersions('6.10', '6.9')).toBeGreaterThan(0);
    expect(comparerVersions('6.6', '6.6.0')).toBe(0);
    expect(comparerVersions('6.6', '6.6.1')).toBeLessThan(0);
    expect(versionLisibleDeJava('jdk-17.0.20.1+1')).toBe('17.0.20.1');
  });

  it('lit ce qu’il écrit, reconnaît l’ancien version.txt, juge absente une installation illisible', async () => {
    const dossier = await mkdtemp(join(tmpdir(), 'notes-versions-'));
    expect(await lireVersions(dossier)).toBeNull();
    await writeFile(join(dossier, 'version.txt'), 'languagetool-6.6+temurin-17.0.20.1+ngrams-fr-20150913\n');
    expect(await lireVersions(dossier)).toEqual(versionsInitiales);
    await writeFile(join(dossier, 'versions.json'), '{"java":1}');
    expect(await lireVersions(dossier)).toBeNull();
    await ecrireVersions(dossier, { java: 'j', languagetool: 'l', ngrammes: 'n' });
    expect(await lireVersions(dossier)).toEqual({ java: 'j', languagetool: 'l', ngrammes: 'n' });
  });

  it('chaque archive d’installation a une empreinte SHA-256, une taille et une adresse https', () => {
    for (const archive of archives) {
      expect(archive.adresse).toMatch(/^https:\/\//);
      expect(archive.empreinte).toMatch(/^[0-9a-f]{64}$/);
      expect(archive.taille).toBeGreaterThan(0);
    }
  });
});

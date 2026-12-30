import { mkdir, mkdtemp, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MemoryLocalFs, contexteDeTest } from '@notes/core/testing';
import { describe, expect, it } from 'vitest';
import { creerPageDepuisMarkdown, estUnFichierMarkdown, markdownAAjouter } from './dropped-markdown';

/** Image PNG d'un pixel. */
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

async function fichierDepose(texte: string): Promise<{ dossier: string; fichier: string }> {
  const dossier = await mkdtemp(join(tmpdir(), 'notes-depot-'));
  await mkdir(join(dossier, 'images'));
  await writeFile(join(dossier, 'images', 'a.png'), png);
  await writeFile(join(dossier, 'note.md'), texte);
  return { dossier, fichier: join(dossier, 'note.md') };
}

describe('Markdown déposé', () => {
  it.each(['a.md', 'a.MD', 'a.markdown'])('reconnaît %s', (nom) => expect(estUnFichierMarkdown(nom)).toBe(true));
  it.each(['a.txt', 'a.md.exe', 'md', '.env'])('refuse %s', (nom) => expect(estUnFichierMarkdown(nom)).toBe(false));

  it('crée une page avec ses images du même dossier, sans suivre un ../', async () => {
    const { dossier, fichier } = await fichierDepose('# Titre\n\n![a](images/a.png)\n![b](../dehors.png)\n');
    await writeFile(join(dossier, '..', 'dehors.png'), png).catch(() => undefined);
    const fs = new MemoryLocalFs();
    const page = await creerPageDepuisMarkdown(contexteDeTest(fs), fichier, '');
    const corps = fs.contenu()[`${page.chemin}/page.md`];
    expect(corps).toContain('](assets/');
    expect(corps).toContain('](../dehors.png)');
  });

  it('ne suit pas un lien symbolique qui sort du dossier', async () => {
    const { dossier, fichier } = await fichierDepose('![a](images/lien.png)\n');
    const dehors = join(await mkdtemp(join(tmpdir(), 'notes-dehors-')), 'prive.png');
    await writeFile(dehors, png);
    await symlink(dehors, join(dossier, 'images', 'lien.png'));
    expect(await markdownAAjouter(contexteDeTest(new MemoryLocalFs()), fichier, 'P')).toContain('](images/lien.png)');
  });

  it('retire le front-matter d’un autre outil à l’ajout', async () => {
    const { fichier } = await fichierDepose('\uFEFF---\ntags: x\n---\r\nTexte\r\n');
    expect(await markdownAAjouter(contexteDeTest(new MemoryLocalFs()), fichier, 'P')).toBe('Texte\n');
  });

  it.each(['relatif.md', '/inexistant/nulle-part.md', '/etc/hostname'])('refuse %s', async (chemin) => {
    await expect(markdownAAjouter(contexteDeTest(new MemoryLocalFs()), chemin, 'P')).rejects.toThrow();
  });
});

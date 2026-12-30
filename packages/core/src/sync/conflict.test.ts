import { describe, expect, it } from 'vitest';
import { MemoryLocalFs } from '../testing/memory-fs';
import { versOctets } from '../fs/utf8';
import { estSauvegardeDeConflit, nomDeSauvegarde, sauvegarderVersionDistante } from './conflict';

const date = new Date(2026, 9, 3, 12, 0, 0);
const marque = /\.conflit-\d{4}-\d{2}-\d{2}-\d{6}/.source;

describe('nomDeSauvegarde', () => {
  it('garde l’extension après la marque de conflit', () => {
    expect(nomDeSauvegarde('page.md', date, [])).toMatch(new RegExp(`^page${marque}\\.md$`));
    expect(nomDeSauvegarde('theme.toml', date, [])).toMatch(new RegExp(`^theme${marque}\\.toml$`));
  });

  it('traite un nom qui commence par un point comme sans extension', () => {
    expect(nomDeSauvegarde('.order', date, [])).toMatch(new RegExp(`^\\.order${marque}$`));
  });

  it('gère un nom sans extension et un nom à plusieurs points', () => {
    expect(nomDeSauvegarde('LISEZMOI', date, [])).toMatch(new RegExp(`^LISEZMOI${marque}$`));
    expect(nomDeSauvegarde('a.b.tar', date, [])).toMatch(new RegExp(`^a\\.b${marque}\\.tar$`));
  });

  it('ne réutilise jamais un nom déjà pris, même plusieurs fois de suite', () => {
    const pris: string[] = [];
    for (let i = 0; i < 5; i++) {
      const nom = nomDeSauvegarde('page.md', date, pris);
      expect(pris).not.toContain(nom);
      expect(estSauvegardeDeConflit(nom)).toBe(true);
      pris.push(nom);
    }
  });
});

describe('estSauvegardeDeConflit', () => {
  it.each([
    'A/page.conflit-2026-10-03-120000.md',
    'page.conflit-2026-10-03-120000-2.md',
    'A/.order.conflit-2026-10-03-120000',
    'theme.conflit-2026-10-03-120000.toml',
  ])('reconnaît %s', (chemin) => expect(estSauvegardeDeConflit(chemin)).toBe(true));

  it.each([
    'A/notes.conflit-hier.md',
    'A/page.md',
    'page.conflit-2026-10-03.md',
    'A.conflit-2026-10-03-120000/page.md',
    'page.conflit-2026-10-03-120000.md.bak.md',
  ])('ne prend pas %s pour une sauvegarde', (chemin) => expect(estSauvegardeDeConflit(chemin)).toBe(false));
});

describe('sauvegarderVersionDistante', () => {
  it('écrit la version du NAS à côté, sans toucher au fichier d’origine', async () => {
    const fs = MemoryLocalFs.depuis({ 'A/page.md': 'locale\n' });
    const chemin = await sauvegarderVersionDistante(fs, 'A/page.md', versOctets('distante\n'), date);
    expect(chemin).toMatch(new RegExp(`^A/page${marque}\\.md$`));
    expect(fs.contenu()).toEqual({ 'A/page.md': 'locale\n', [chemin]: 'distante\n' });
  });

  it('évite aussi les noms pris sur le NAS seul', async () => {
    const fs = MemoryLocalFs.depuis({ 'page.md': 'locale\n' });
    const surLeNas = nomDeSauvegarde('page.md', date, []);
    const chemin = await sauvegarderVersionDistante(fs, 'page.md', versOctets('x'), date, [surLeNas]);
    expect(chemin).not.toBe(surLeNas);
  });
});

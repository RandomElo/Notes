import { mkdtemp, readdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { erreursDepuis, creerServiceDeRapport } from './report-service';
import { nomDuDossier, rapportRecu, texteDuRapport } from './report-text';

const valide = { description: 'Le curseur saute', evenements: '0.0 touche a\n1.2 clic bouton', debut: 1_000, fin: 61_000, contexte: { thème: 'sombre' }, page: null };

describe('rapport reçu de l’affichage', () => {
  it('accepte un rapport bien formé et refuse le reste', () => {
    expect(rapportRecu(valide)).toEqual({ ...valide, description: 'Le curseur saute' });
    expect(rapportRecu({ ...valide, fin: 0 })).toBeNull();
    expect(rapportRecu({ ...valide, evenements: 3 })).toBeNull();
    expect(rapportRecu({ ...valide, contexte: { a: 3 } })).toBeNull();
    expect(rapportRecu({ ...valide, page: { chemin: 'x', corps: 4 } })).toBeNull();
    expect(rapportRecu(null)).toBeNull();
  });

  it('écrit le problème, le poste et la chronologie', () => {
    const texte = texteDuRapport({ rapport: valide, environnement: { version: '0.28.0' }, principal: [], fichiers: ['capture-fin.png'] });
    expect(texte).toContain('## Le problème\n\nLe curseur saute');
    expect(texte).toContain('- version : 0.28.0');
    expect(texte).toContain('- thème : sombre');
    expect(texte).toContain('0.0 touche a\n1.2 clic bouton');
    expect(texte).toContain('- capture-fin.png');
    expect(nomDuDossier(new Date(2026, 10, 14, 9, 5))).toBe('rapport-2026-11-14-0905');
  });
});

describe('journal des erreurs', () => {
  it('ne garde que les entrées d’après le début, avec leur détail', () => {
    const texte = '2026-11-14T10:00:00.000Z [0.28.0] main : vieux\n    pile\n2026-11-14T10:05:00.000Z [0.28.0] main : récent\n    pile 1\n    pile 2\n';
    expect(erreursDepuis(texte, Date.parse('2026-11-14T10:02:00.000Z'))).toEqual(['2026-11-14T10:05:00.000Z [0.28.0] main : récent\n    pile 1\n    pile 2']);
  });
});

describe('service de rapport', () => {
  it('écrit le dossier du rapport avec ses captures, sans écraser le précédent', async () => {
    const dossier = await mkdtemp(join(tmpdir(), 'notes-rapport-'));
    const service = creerServiceDeRapport({
      dossier,
      capturer: async () => new Uint8Array([1, 2, 3]),
      environnement: () => ({ version: '0.28.0' }),
      lireErreurs: async () => '',
      consoleDepuis: () => ['2026-11-14T10:00:00.000Z error boum'],
      maintenant: () => new Date(2026, 10, 14, 15, 30),
    });
    await service.capturer('debut');
    await service.capturer('fin');
    const premier = await service.ecrire({ ...valide, page: { chemin: 'Courses', corps: '- [ ] Pâtes\n' } });
    const second = await service.ecrire(valide);
    expect(premier).toEqual({ ok: true, dossier: join(dossier, 'rapport-2026-11-14-1530') });
    expect(second).toEqual({ ok: true, dossier: join(dossier, 'rapport-2026-11-14-1530-2') });
    expect((await readdir(join(dossier, 'rapport-2026-11-14-1530'))).sort()).toEqual(['capture-debut.png', 'capture-fin.png', 'page.md', 'rapport.md']);
    expect(await readFile(join(dossier, 'rapport-2026-11-14-1530', 'rapport.md'), 'utf8')).toContain('error boum');
    expect(service.dernierDossier()).toBe(join(dossier, 'rapport-2026-11-14-1530-2'));
  });
});

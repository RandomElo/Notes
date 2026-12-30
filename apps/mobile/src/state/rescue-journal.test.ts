import { LockManager, PullCache, analyserPage, versTexte } from '@notes/core';
import type { DirectWriteContext } from '@notes/core';
// Un test n'entre pas dans l'application : la règle sur les outils de test ne le concerne pas.
// eslint-disable-next-line no-restricted-imports
import { MemoryIndexStore, MemoryLocalFs, MemoryRemoteFs } from '@notes/core/testing';
import { describe, expect, it } from 'vitest';
import { JournalDeSecours, fichierDuJournal, rejouerLEntree } from './rescue-journal';

const instant = Date.UTC(2026, 9, 10, 18, 0, 0);
const id = '0199a0b0-0000-7000-8000-000000000002';
const page = (corps: string, identifiant = id) => `---\nid: ${identifiant}\ntitle: Courses\nupdated: 2026-10-01T08:00:00.000Z\n---\n${corps}`;

function fauxStockage(depart: Record<string, string> = {}) {
  const fichiers = new Map(Object.entries(depart));
  return {
    fichiers,
    lire: async (chemin: string) => fichiers.get(chemin) ?? null,
    ecrire: async (chemin: string, texte: string) => void fichiers.set(chemin, texte),
  };
}

function telephone(fichiers: Record<string, string>) {
  const nas = MemoryRemoteFs.depuis(fichiers);
  const local = new MemoryLocalFs();
  const cache = new PullCache({ local, distant: nas, index: new MemoryIndexStore(), cle: 'nas' });
  const contexte: DirectWriteContext = {
    distant: nas,
    verrous: new LockManager(nas, { appareil: 'telephone', nom: 'téléphone', pid: 0 }, () => instant, async () => undefined),
    maintenant: () => instant,
    copierDansLeCache: (chemin, contenu) => cache.noterCopie(chemin, contenu),
  };
  const stockage = fauxStockage();
  const journal = new JournalDeSecours(stockage, () => instant);
  /** L'application relancée : le journal relu du stockage. */
  const relancer = async () => {
    const relu = new JournalDeSecours(stockage, () => instant);
    await relu.charger();
    return relu;
  };
  return { nas, local, contexte, stockage, journal, relancer };
}

const conflits = (nas: MemoryRemoteFs) => Object.keys(nas.contenu()).filter((chemin) => chemin.includes('.conflit-'));
const corpsDe = (nas: MemoryRemoteFs, chemin = 'Courses/page.md') => analyserPage(nas.contenu()[chemin]!).corps;

describe('journal de secours', () => {
  it('écrit une fois un envoi coupé puis rejoué', async () => {
    const { nas, contexte, journal, relancer, local } = telephone({ 'Courses/page.md': page('lait\n') });
    await journal.noter('Courses', id, 'lait\n', 'lait\npain\n');
    nas.echouerSur = (operation, chemin) => operation === 'ecrire' && chemin === 'Courses/page.md';
    await expect(rejouerLEntree(contexte, journal, 'Courses')).rejects.toThrow();
    nas.echouerSur = null;
    expect(corpsDe(nas)).toBe('lait\n');

    const relu = await relancer();
    expect(await rejouerLEntree(contexte, relu, 'Courses')).toEqual({ genre: 'sur-le-nas' });
    expect(corpsDe(nas)).toBe('lait\npain\n');
    expect(versTexte(await local.lireOctets('Courses/page.md'))).toBe(nas.contenu()['Courses/page.md']);
    expect(relu.entrees()).toEqual([]);
    expect((await relancer()).entrees()).toEqual([]);
    expect(await rejouerLEntree(contexte, relu, 'Courses')).toEqual({ genre: 'rien' });
    expect(conflits(nas)).toEqual([]);
  });

  it('ce qui est tapé pendant le rejeu reste, et part au rejeu suivant', async () => {
    const { nas, contexte, journal, relancer } = telephone({ 'Courses/page.md': page('a\n') });
    await journal.noter('Courses', id, 'a\n', 'ab\n');
    let frappe: Promise<void> | null = null;
    nas.avantOperation = (operation, chemin) => {
      if (operation === 'ecrire' && chemin === 'Courses/page.md') {
        frappe ??= journal.noter('Courses', id, 'ab\n', 'abc\n');
      }
    };
    expect(await rejouerLEntree(contexte, journal, 'Courses')).toEqual({ genre: 'sur-le-nas' });
    await frappe;
    expect(corpsDe(nas)).toBe('ab\n');
    expect((await relancer()).entrees()).toMatchObject([{ corpsVu: 'ab\n', corps: 'abc\n' }]);

    expect(await rejouerLEntree(contexte, journal, 'Courses')).toEqual({ genre: 'sur-le-nas' });
    expect(corpsDe(nas)).toBe('abc\n');
    expect(journal.entrees()).toEqual([]);
    expect(conflits(nas)).toEqual([]);
  });

  it('efface sans écrire une entrée déjà appliquée', async () => {
    const { nas, contexte, journal } = telephone({ 'Courses/page.md': page('lait\npain\n') });
    await journal.noter('Courses', id, 'lait\n', 'lait\npain\n');
    const avant = nas.contenu()['Courses/page.md'];
    const ecritures: string[] = [];
    nas.avantOperation = (operation, chemin) => void (operation === 'ecrire' && ecritures.push(chemin));
    expect(await rejouerLEntree(contexte, journal, 'Courses')).toEqual({ genre: 'sur-le-nas' });
    expect(ecritures.filter((chemin) => chemin.endsWith('.md'))).toEqual([]);
    expect(nas.contenu()['Courses/page.md']).toBe(avant);
    expect(journal.entrees()).toEqual([]);
  });

  it('met la version du téléphone à côté quand la page a changé, sans toucher la page', async () => {
    const duPc = page('lait\nbeurre\n');
    const { nas, contexte, journal } = telephone({ 'Courses/page.md': duPc });
    await journal.noter('Courses', id, 'lait\n', 'lait\npain\n');
    const issue = await rejouerLEntree(contexte, journal, 'Courses');
    expect(issue).toMatchObject({ genre: 'mise-de-cote', disparue: false });
    expect(nas.contenu()['Courses/page.md']).toBe(duPc);
    expect(conflits(nas)).toHaveLength(1);
    expect(conflits(nas)[0]).toMatch(/^Courses\/page\.conflit-\d{4}-\d{2}-\d{2}-\d{6}\.md$/);
    expect(nas.contenu()[conflits(nas)[0]!]).toBe(page('lait\npain\n'));
    expect(journal.entrees()).toEqual([]);
  });

  it('une version envoyée sans réponse reste la nôtre : la suivante s’écrit', async () => {
    const { nas, contexte, journal } = telephone({ 'Courses/page.md': page('a\n') });
    await journal.noter('Courses', id, 'a\n', 'ab\n');
    await journal.noterEnvoi('Courses', 'ab\n');
    nas.poser('Courses/page.md', page('ab\n'));
    await journal.noter('Courses', id, 'ab\n', 'abc\n');
    expect(await rejouerLEntree(contexte, journal, 'Courses')).toEqual({ genre: 'sur-le-nas' });
    expect(corpsDe(nas)).toBe('abc\n');
    expect(conflits(nas)).toEqual([]);
  });

  it('deux modifications d’une page : la dernière gagne, une seule écriture', async () => {
    const { nas, contexte, journal, relancer } = telephone({ 'Courses/page.md': page('a\n') });
    await journal.noter('Courses', id, 'a\n', 'ab\n');
    await journal.noter('Courses', id, 'ab\n', 'abc\n');
    const relu = await relancer();
    expect(relu.entrees()).toHaveLength(1);
    let ecritures = 0;
    nas.avantOperation = (operation, chemin) => void (operation === 'ecrire' && chemin === 'Courses/page.md' && ecritures++);
    await rejouerLEntree(contexte, relu, 'Courses');
    expect(ecritures).toBe(1);
    expect(corpsDe(nas)).toBe('abc\n');
  });

  it('deux entrées de la même page dans le fichier : la dernière gagne', async () => {
    const entree = (corps: string) => ({ page: 'Courses', id, corpsVu: 'a\n', envois: [], corps, date: instant });
    const journal = new JournalDeSecours(fauxStockage({ [fichierDuJournal]: JSON.stringify([entree('ab\n'), entree('ac\n')]) }), () => instant);
    await journal.charger();
    expect(journal.entrees().map((lue) => lue.corps)).toEqual(['ac\n']);
  });

  it('ignore un journal illisible et le garde à côté', async () => {
    const stockage = fauxStockage({ [fichierDuJournal]: '[{"page":"Cour' });
    const journal = new JournalDeSecours(stockage, () => instant);
    await journal.charger();
    expect(journal.entrees()).toEqual([]);
    const gardes = [...stockage.fichiers].filter(([nom]) => nom.includes('illisible'));
    expect(gardes.map(([, texte]) => texte)).toEqual(['[{"page":"Cour']);
  });

  it('garde l’entrée tant qu’un autre appareil tient la page', async () => {
    const { nas, contexte, journal } = telephone({ 'Courses/page.md': page('a\n') });
    await new LockManager(nas, { appareil: 'pc', nom: 'pc-fixe', pid: 1 }, () => instant, async () => undefined).prendre('Courses');
    await journal.noter('Courses', id, 'a\n', 'ab\n');
    expect(await rejouerLEntree(contexte, journal, 'Courses')).toEqual({ genre: 'verrou', nom: 'pc-fixe' });
    expect(corpsDe(nas)).toBe('a\n');
    expect(journal.entrees()).toHaveLength(1);
  });

  it('page supprimée : une note à part dans le dossier parent, sinon à la racine, jamais un conflit', async () => {
    const { nas, contexte, journal, local } = telephone({ 'Maison/page.md': page('', 'autre') });
    await journal.noter('Maison/Courses', id, 'a\n', 'ab\n');
    await journal.noter('Voyage/Valise', id, 'a\n', 'ac\n');
    const dansLeParent = 'Maison/Courses (récupéré du téléphone).md';
    const aLaRacine = 'Valise (récupéré du téléphone).md';
    expect(await rejouerLEntree(contexte, journal, 'Maison/Courses')).toEqual({ genre: 'mise-de-cote', fichier: dansLeParent, disparue: true });
    expect(await rejouerLEntree(contexte, journal, 'Voyage/Valise')).toEqual({ genre: 'mise-de-cote', fichier: aLaRacine, disparue: true });
    expect(nas.contenu()[dansLeParent]).toBe('ab\n');
    expect(nas.contenu()[aLaRacine]).toBe('ac\n');
    expect(versTexte(await local.lireOctets(dansLeParent))).toBe('ab\n');
    expect(conflits(nas)).toEqual([]);
    expect(journal.entrees()).toEqual([]);
  });

  it('numérote la note quand le nom est pris, sans tenir compte de la casse', async () => {
    const pris = 'courses (Récupéré du téléphone).md';
    const { nas, contexte, journal } = telephone({ [pris]: 'ancien\n' });
    await journal.noter('Courses', id, 'a\n', 'ab\n');
    expect(await rejouerLEntree(contexte, journal, 'Courses')).toMatchObject({ fichier: 'Courses (récupéré du téléphone) 2.md' });
    expect(nas.contenu()[pris]).toBe('ancien\n');
  });

  it('suit une page renommée ou déplacée', async () => {
    for (const chemin of ['Maison/Achats', 'Archives/2026/Courses']) {
      const { nas, contexte, journal } = telephone({ 'Maison/page.md': page('', 'autre'), [`${chemin}/page.md`]: page('a\n') });
      await journal.noter('Maison/Courses', id, 'a\n', 'ab\n');
      expect(await rejouerLEntree(contexte, journal, 'Maison/Courses')).toEqual({ genre: 'sur-le-nas' });
      expect(corpsDe(nas, `${chemin}/page.md`)).toBe('ab\n');
      expect(corpsDe(nas, 'Maison/page.md')).toBe('');
      expect(conflits(nas)).toEqual([]);
      expect(journal.entrees()).toEqual([]);
    }
  });

  it('page renommée et changée : le conflit va à côté d’elle, pas dans le parent', async () => {
    const { nas, contexte, journal } = telephone({ 'Maison/page.md': page('', 'autre'), 'Maison/Achats/page.md': page('pc\n') });
    await journal.noter('Maison/Courses', id, 'a\n', 'ab\n');
    expect(await rejouerLEntree(contexte, journal, 'Maison/Courses')).toMatchObject({ genre: 'mise-de-cote', disparue: false });
    expect(corpsDe(nas, 'Maison/Achats/page.md')).toBe('pc\n');
    expect(conflits(nas)).toEqual([expect.stringMatching(/^Maison\/Achats\/page\.conflit-/)]);
  });

  it('page renommée et tenue par le PC : l’entrée la suit et attend', async () => {
    const { nas, contexte, journal, relancer } = telephone({ 'Achats/page.md': page('a\n') });
    await new LockManager(nas, { appareil: 'pc', nom: 'pc-fixe', pid: 1 }, () => instant, async () => undefined).prendre('Achats');
    await journal.noter('Courses', id, 'a\n', 'ab\n');
    const suivis: string[] = [];
    expect(await rejouerLEntree(contexte, journal, 'Courses', (vers) => suivis.push(vers))).toEqual({ genre: 'verrou', nom: 'pc-fixe' });
    expect(suivis).toEqual(['Achats']);
    expect(corpsDe(nas, 'Achats/page.md')).toBe('a\n');
    expect((await relancer()).entrees().map((entree) => entree.page)).toEqual(['Achats']);
  });

  it('une autre page au même chemin n’est pas touchée', async () => {
    const autre = page('a\n', '0199a0b0-0000-7000-8000-000000000009');
    const { nas, contexte, journal } = telephone({ 'Courses/page.md': autre });
    await journal.noter('Courses', id, 'a\n', 'ab\n');
    expect(await rejouerLEntree(contexte, journal, 'Courses')).toMatchObject({ genre: 'mise-de-cote', disparue: true });
    expect(nas.contenu()['Courses/page.md']).toBe(autre);
    expect(nas.contenu()['Courses (récupéré du téléphone).md']).toBe('ab\n');
    expect(conflits(nas)).toEqual([]);
  });
});

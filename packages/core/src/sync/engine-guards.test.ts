import { describe, expect, it } from 'vitest';
import { RemoteFsError, tailleMaxDeFichier } from '../fs/remote-fs';
import { MemoryIndexStore, MemoryLocalFs } from '../testing/memory-fs';
import { MemoryRemoteFs } from '../testing/memory-remote-fs';
import { intervalleDesRelevesComplets, memoireVide, synchroniser } from './engine';
import { releverDistant } from './scan';
import type { Releve } from './scan';
import type { SyncContext } from './engine';

function appareil(fichiers: Record<string, string>, nas = new MemoryRemoteFs()) {
  const fs = MemoryLocalFs.depuis(fichiers);
  const index = new MemoryIndexStore();
  const contexte: SyncContext = { local: fs, distant: nas, index, cle: 'vault', maintenant: () => Date.UTC(2026, 9, 3, 12), appareil: 'a' };
  return { fs, nas, index, contexte, cycle: () => synchroniser(contexte) };
}

describe('moteur : garanties à conserver au découpage', () => {
  it('ne réécrit pas l’index quand rien n’a changé', async () => {
    const a = appareil({ 'A/page.md': 'a\n' });
    await a.cycle();
    let ecritures = 0;
    const ecrire = a.index.ecrire.bind(a.index);
    a.index.ecrire = async (texte) => {
      ecritures++;
      await ecrire(texte);
    };
    await a.cycle();
    expect(ecritures).toBe(0);
  });

  it('enregistre ce qui est déjà fait avant de propager une panne du NAS', async () => {
    const a = appareil({ 'a.md': '1\n', 'b.md': '2\n' });
    let envois = 0;
    a.nas.avantOperation = (operation) => {
      if (operation === 'ecrire' && ++envois === 2) {
        a.nas.panne = true;
      }
    };
    await expect(a.cycle()).rejects.toMatchObject({ code: 'injoignable' });
    expect(Object.keys(JSON.parse(a.index.texte!).fichiers ?? {})).toHaveLength(1);
  });

  it('ne supprime jamais rien au premier cycle, quel que soit le côté vide', async () => {
    const nas = MemoryRemoteFs.depuis({ 'N/page.md': 'nas\n' });
    const a = appareil({}, nas);
    const rapport = await a.cycle();
    expect(rapport.supprimesDistant).toEqual([]);
    expect(a.fs.contenu()).toEqual({ 'N/page.md': 'nas\n' });
  });

  it('écrit chaque fichier local reçu à travers la file d’exclusion', async () => {
    const nas = MemoryRemoteFs.depuis({ 'N/page.md': 'nas\n' });
    const a = appareil({}, nas);
    let dansLaFile = false;
    const ecrituresHorsFile: string[] = [];
    const ecrire = a.fs.ecrireOctets.bind(a.fs);
    a.fs.ecrireOctets = async (chemin, octets) => {
      if (!dansLaFile) {
        ecrituresHorsFile.push(chemin);
      }
      await ecrire(chemin, octets);
    };
    a.contexte.exclusion = async (tache) => {
      dansLaFile = true;
      try {
        return await tache();
      } finally {
        dansLaFile = false;
      }
    };
    expect((await a.cycle()).tires).toEqual(['N/page.md']);
    expect(ecrituresHorsFile).toEqual([]);
  });

  it('signale sans rien détruire un fichier d’un côté et un dossier de l’autre', async () => {
    const nas = MemoryRemoteFs.depuis({ 'X/page.md': 'dossier\n' });
    const a = appareil({ X: 'fichier\n' }, nas);
    const rapport = await a.cycle();
    expect(rapport.erreurs.map((e) => e.chemin)).toContain('X');
    expect(a.fs.contenu()['X']).toBe('fichier\n');
    expect(nas.contenu()['X/page.md']).toBe('dossier\n');
  });
});

const octets = (taille: number): string => 'a'.repeat(taille);

describe('moteur : un fichier trop gros n’est jamais une suppression', () => {
  it('le laisse de côté sans l’envoyer ni le recevoir, et le dit', async () => {
    const nas = MemoryRemoteFs.depuis({ 'N/assets/film.bin': octets(tailleMaxDeFichier + 1) });
    const a = appareil({ 'L/assets/son.bin': octets(tailleMaxDeFichier + 1), 'L/page.md': 'ok\n' }, nas);
    const rapport = await a.cycle();
    expect(rapport.pousses).toEqual(['L/page.md']);
    expect(rapport.tires).toEqual([]);
    expect(rapport.erreurs.map((e) => e.chemin)).toEqual(['L/assets/son.bin', 'N/assets/film.bin']);
    expect(nas.contenu()['L/assets/son.bin']).toBeUndefined();
  });

  it('ne supprime ni ne compte un fichier connu devenu trop gros', async () => {
    const fichiers = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`P${i}/page.md`, `${i}\n`]));
    const a = appareil(fichiers);
    await a.cycle();
    for (let i = 0; i < 12; i++) {
      a.nas.poser(`P${i}/page.md`, octets(tailleMaxDeFichier + 1));
      await a.fs.supprimer(`P${i}/page.md`);
    }
    const rapport = await a.cycle();
    expect(rapport.supprimesDistant).toEqual([]);
    expect(rapport.erreurs.some((e) => e.message.startsWith('Suppressions suspendues'))).toBe(false);
    expect(Object.keys(a.nas.contenu())).toHaveLength(12);
    // Douze fichiers de 48 Mo : bien plus de 5 s sur un poste chargé.
  }, 60_000);
});

describe('moteur : relevé incrémental', () => {
  const fichiers = { 'A/page.md': 'a\n', 'B/page.md': 'b\n', 'B/C/page.md': 'c\n', 'A/assets/x.txt': 'x' };

  async function avecMemoire() {
    const a = appareil(fichiers);
    a.contexte.memoire = memoireVide();
    await a.cycle();
    await a.cycle();
    return a;
  }

  const memeQueLeComplet = async (nas: MemoryRemoteFs, precedent: Releve): Promise<void> => {
    expect([...(await releverDistant(nas, precedent))]).toEqual([...(await releverDistant(nas))]);
  };

  it.each([
    ['suppression', (nas: MemoryRemoteFs) => nas.retirer('A/assets/x.txt')],
    ['ajout', (nas: MemoryRemoteFs) => nas.poser('A/assets/y.txt', 'y')],
    ['dossier renommé', (nas: MemoryRemoteFs) => nas.renommer('B/C', 'B/D')],
    ['dossier renommé à la racine', (nas: MemoryRemoteFs) => nas.renommer('A', 'Z')],
    ['date inchangée', () => undefined],
  ])('rend le même relevé que le complet : %s', async (_nom, changer) => {
    const nas = MemoryRemoteFs.depuis(fichiers);
    const precedent = await releverDistant(nas);
    await changer(nas);
    await memeQueLeComplet(nas, precedent);
  });

  it('ne reliste pas un dossier sans sous-dossier dont la date n’a pas changé', async () => {
    const nas = MemoryRemoteFs.depuis(fichiers);
    const precedent = await releverDistant(nas);
    const listes: string[] = [];
    nas.avantOperation = (operation, chemin) => void (operation === 'lister' && listes.push(chemin));
    await releverDistant(nas, precedent);
    expect(listes.sort()).toEqual(['', 'A', 'B']);
  });

  it('ne lit pas comme une suppression un fichier absent du relevé gardé', async () => {
    const a = await avecMemoire();
    a.contexte.memoire!.releve!.delete('A/assets/x.txt');
    const rapport = await a.cycle();
    expect(rapport.supprimesLocal).toEqual([]);
    expect(a.fs.contenu()['A/assets/x.txt']).toBe('x');
  });

  it('applique une vraie suppression du NAS', async () => {
    const a = await avecMemoire();
    a.nas.retirer('A/assets/x.txt');
    expect((await a.cycle()).supprimesLocal).toContain('A/assets/x.txt');
  });

  it('garde le relevé quand le seul signalement est un fichier trop gros', async () => {
    const a = await avecMemoire();
    a.nas.poser('A/assets/film.mp4', new Uint8Array(tailleMaxDeFichier + 1));
    a.contexte.memoire!.releve = null;
    const rapport = await a.cycle();
    expect(rapport.erreurs.map((erreur) => erreur.chemin)).toEqual(['A/assets/film.mp4']);
    expect(a.contexte.memoire!.releve).not.toBeNull();
  }, 60_000);

  it('dit quand un fichier trop gros est resté dans l’ancien dossier d’une page renommée', async () => {
    const a = await avecMemoire();
    a.nas.poser('A/assets/film.mp4', new Uint8Array(tailleMaxDeFichier + 1));
    a.contexte.memoire!.releve = null;
    await a.cycle();
    await a.fs.renommer('A', 'Z');
    for (let cycle = 0; cycle < 2; cycle++) {
      const rapport = await a.cycle();
      expect(rapport.erreurs).toEqual([{ chemin: 'A/assets/film.mp4', message: expect.stringContaining('dossier disparu du poste') }]);
    }
    expect((await a.nas.infos('A/assets/film.mp4'))?.taille).toBe(tailleMaxDeFichier + 1);
    expect(a.fs.contenu()['Z/page.md']).toBeDefined();
    expect(a.nas.contenu()['Z/page.md']).toBeDefined();
  }, 60_000);

  it('oublie le relevé après un transfert en échec', async () => {
    const a = await avecMemoire();
    await a.fs.ecrireTexte('A/page.md', 'modifiée\n');
    a.nas.avantOperation = (operation) => {
      if (operation === 'ecrire') {
        throw new RemoteFsError('acces_refuse', 'refus');
      }
    };
    await a.cycle();
    expect(a.contexte.memoire!.releve).toBeNull();
  });

  it('voit un fichier réécrit sur place au relevé complet suivant, sans jamais l’écraser entre-temps', async () => {
    const a = await avecMemoire();
    let instant = a.contexte.maintenant();
    a.contexte.maintenant = () => instant;
    a.nas.reecrireSurPlace('A/assets/x.txt', 'autre outil');
    expect((await a.cycle()).tires).toEqual([]);
    instant += intervalleDesRelevesComplets;
    expect((await a.cycle()).tires).toEqual(['A/assets/x.txt']);
  });
});

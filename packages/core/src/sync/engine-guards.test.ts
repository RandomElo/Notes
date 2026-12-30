import { describe, expect, it } from 'vitest';
import { MemoryIndexStore, MemoryLocalFs } from '../testing/memory-fs';
import { MemoryRemoteFs } from '../testing/memory-remote-fs';
import { synchroniser } from './engine';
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

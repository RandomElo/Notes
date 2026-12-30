import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { canaux } from '../../shared/ipc-contract';

// Contrat IPC listé à la main à trois endroits (audit m4) : un oubli n'apparaîtrait qu'à l'exécution.
const lire = (chemin: string) => readFile(fileURLToPath(new URL(chemin, import.meta.url)), 'utf8');

const noms = (texte: string, motif: RegExp): string[] => [...texte.matchAll(motif)].map((trouve) => trouve[1]!);

describe('contrat IPC', () => {
  it('branche chaque canal une fois et une seule dans le main', async () => {
    const branches = noms(await lire('./register.ts'), /(?:brancher|ecouter)\(canaux\.(\w+)/g);
    expect([...branches].sort()).toEqual(Object.keys(canaux).sort());
  });

  it('expose chaque canal dans le preload', async () => {
    const exposes = new Set(noms(await lire('../../preload/index.ts'), /canaux\.(\w+)/g));
    expect([...exposes].sort()).toEqual(Object.keys(canaux).sort());
  });

  it('n’a pas deux canaux de même nom', () => {
    expect(new Set(Object.values(canaux)).size).toBe(Object.values(canaux).length);
  });
});

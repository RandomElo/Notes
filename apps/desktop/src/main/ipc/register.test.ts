import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { canaux } from '../../shared/ipc-contract';

// Le compilateur exige déjà un handler par canal ; ici, l'envoi sans réponse et l'unicité des noms.
const lire = (chemin: string) => readFile(fileURLToPath(new URL(chemin, import.meta.url)), 'utf8');

describe('contrat IPC', () => {
  it('écoute dans le main le seul envoi sans réponse', async () => {
    expect((await lire('./register.ts')).match(/ecouter\(canaux\.\w+/g)).toEqual(['ecouter(canaux.designerFichier']);
  });

  it('n’a pas deux canaux de même nom', () => {
    expect(new Set(Object.values(canaux)).size).toBe(Object.values(canaux).length);
  });
});

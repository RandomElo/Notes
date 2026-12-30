import { createHash } from 'node:crypto';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { telechargerVers } from './download';

const contenu = new TextEncoder().encode('0123456789');
const fichier = async () => join(await mkdtemp(join(tmpdir(), 'notes-dl-')), 'x');
const signal = new AbortController().signal;
const serveur = (corps: Uint8Array | null, status = 200) => () => Promise.resolve(new Response(corps === null ? null : corps.slice(), { status }));
const infos = { adresse: 'https://exemple.test/x', libelle: 'Essai' };

describe('telechargerVers', () => {
  it('rend l’empreinte SHA-256 du fichier reçu', async () => {
    expect(await telechargerVers(await fichier(), { ...infos, taille: 10 }, serveur(contenu), signal)).toBe(createHash('sha256').update(contenu).digest('hex'));
  });

  it('coupe un fichier plus gros que prévu', async () => {
    await expect(telechargerVers(await fichier(), { ...infos, taille: 9 }, serveur(contenu), signal)).rejects.toThrow('plus gros que prévu');
    await expect(telechargerVers(await fichier(), { ...infos, tailleMax: 9 }, serveur(contenu), signal)).rejects.toThrow('plus gros que prévu');
  });

  it('refuse un fichier tronqué et une réponse d’erreur', async () => {
    await expect(telechargerVers(await fichier(), { ...infos, taille: 11 }, serveur(contenu), signal)).rejects.toThrow('avant la fin');
    await expect(telechargerVers(await fichier(), infos, serveur(contenu, 404), signal)).rejects.toThrow('404');
    await expect(telechargerVers(await fichier(), infos, serveur(null), signal)).rejects.toThrow('a échoué');
  });
});

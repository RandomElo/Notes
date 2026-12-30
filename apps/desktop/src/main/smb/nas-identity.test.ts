import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { CompanionProcess } from './companion-process';
import type { CompanionChild } from './companion-process';
import { CompanionRemoteFs } from './companion-remote-fs';
import { NasIdentity } from './nas-identity';

/** Faux compagnon : annonce `serveur` à la connexion, et refuse si l'identité attendue en diffère. */
function connexion(identites: NasIdentity, serveur: string, attendues: (string | undefined)[]): CompanionRemoteFs {
  const lancer = (): CompanionChild => {
    const stdin = new PassThrough();
    const stdout = new PassThrough();
    stdin.setEncoding('utf8');
    stdin.on('data', (ligne: string) => {
      const requete = JSON.parse(ligne) as { id: number; op: string; identite?: string };
      attendues.push(requete.identite);
      const refus = requete.identite !== undefined && requete.identite !== serveur;
      const reponse = refus ? { id: requete.id, ok: false, erreur: { code: 'identite_inconnue', message: 'Autre machine.' } } : { id: requete.id, ok: true, resultat: { identite: serveur } };
      stdout.write(`${JSON.stringify(reponse)}\n`);
    });
    return { stdin, stdout, on: () => undefined, kill: () => undefined } as unknown as CompanionChild;
  };
  return new CompanionRemoteFs(new CompanionProcess(lancer), { hote: 'nas.home', partage: 'partage', utilisateur: 'utilisateur', motDePasse: 'x' }, identites);
}

describe('identité du NAS', () => {
  it('est notée à la première connexion, exigée ensuite, et un changement refusé jusqu’à l’oubli', async () => {
    const identites = new NasIdentity(join(await mkdtemp(join(tmpdir(), 'notes-identite-')), 'nas-identity.json'));
    const attendues: (string | undefined)[] = [];

    await connexion(identites, 'aa', attendues).ouvrir();
    expect(await identites.lire('NAS.home')).toBe('aa');
    await connexion(identites, 'aa', attendues).ouvrir();
    await expect(connexion(identites, 'bb', attendues).ouvrir()).rejects.toMatchObject({ code: 'identite_inconnue' });
    expect(await identites.lire('nas.home')).toBe('aa');

    await identites.oublier();
    await connexion(identites, 'bb', attendues).ouvrir();
    expect(await identites.lire('nas.home')).toBe('bb');
    expect(attendues).toEqual([undefined, 'aa', 'aa', undefined]);
  });
});

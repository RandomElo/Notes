import { PassThrough } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { CompanionProcess } from './companion-process';
import type { CompanionChild } from './companion-process';
import { CompanionRemoteFs } from './companion-remote-fs';
import type { CompanionRequest } from './protocol';

interface Faux {
  fs: CompanionRemoteFs;
  requetes: (CompanionRequest & { id: number })[];
  arreter: () => void;
}

/** Faux compagnon : répond à chaque requête, la réponse découpée en morceaux de la taille demandée. */
function monter(repondre: (requete: CompanionRequest) => unknown, tailleDeMorceau = Number.MAX_SAFE_INTEGER, couperApres?: number): Faux {
  const requetes: (CompanionRequest & { id: number })[] = [];
  let sortie = new PassThrough();
  let surSortie: () => void = () => undefined;
  const lancer = (): CompanionChild => {
    const stdin = new PassThrough();
    sortie = new PassThrough();
    let reste = '';
    stdin.setEncoding('utf8');
    stdin.on('data', (morceau: string) => {
      const lignes = (reste + morceau).split('\n');
      reste = lignes.pop() ?? '';
      for (const ligne of lignes) {
        const requete = JSON.parse(ligne) as CompanionRequest & { id: number };
        requetes.push(requete);
        const resultat = requete.op === 'connecter' ? null : repondre(requete);
        const reponse = `${JSON.stringify({ id: requete.id, ok: true, resultat })}\n`;
        if (requete.op !== 'connecter' && couperApres !== undefined) {
          sortie.write(reponse.slice(0, couperApres));
          setImmediate(surSortie);
          return;
        }
        for (let debut = 0; debut < reponse.length; debut += tailleDeMorceau) {
          sortie.write(reponse.slice(debut, debut + tailleDeMorceau));
        }
      }
    });
    return {
      stdin,
      stdout: sortie,
      on: (evenement: string, ecouteur: () => void) => {
        if (evenement === 'exit') {
          surSortie = ecouteur;
        }
      },
      kill: () => undefined,
    } as unknown as CompanionChild;
  };
  const processus = new CompanionProcess(lancer);
  const fs = new CompanionRemoteFs(processus, { hote: '192.0.2.10', partage: 'partage', utilisateur: 'utilisateur', motDePasse: 'x' });
  return { fs, requetes, arreter: () => processus.arreter() };
}

const octetsDe = (taille: number): Uint8Array => Uint8Array.from({ length: taille }, (_, i) => (i * 131 + (i >>> 8)) & 0xff);

describe('CompanionRemoteFs : contenu des fichiers', () => {
  it.each([0, 1, 2, 3, 4, 65_535, 65_536, 65_537, 1024 * 1024 + 1])('réassemble %i octets à l’identique', async (taille) => {
    const contenu = octetsDe(taille);
    const faux = monter(() => ({ contenu: Buffer.from(contenu).toString('base64') }), 4093);
    expect(Buffer.from(await faux.fs.lire('a.bin')).equals(Buffer.from(contenu))).toBe(true);
    faux.arreter();
  });

  it('réassemble une réponse reçue caractère par caractère, et deux réponses collées', async () => {
    const faux = monter((requete) => ({ contenu: Buffer.from(requete.op === 'lire' ? requete.chemin : '').toString('base64') }), 1);
    const [a, b] = await Promise.all([faux.fs.lire('premier'), faux.fs.lire('second')]);
    expect(Buffer.from(a).toString()).toBe('premier');
    expect(Buffer.from(b).toString()).toBe('second');
    faux.arreter();
  });

  it('envoie le contenu écrit à l’octet près', async () => {
    const contenu = octetsDe(300_001);
    const faux = monter(() => null);
    await faux.fs.ecrire('a.bin', contenu);
    const envoi = faux.requetes.find((requete) => requete.op === 'ecrire');
    expect(envoi?.op === 'ecrire' && Buffer.from(envoi.contenu, 'base64').equals(Buffer.from(contenu))).toBe(true);
    faux.arreter();
  });

  it('échoue, sans rendre de contenu tronqué, si le compagnon meurt au milieu de la réponse', async () => {
    const faux = monter(() => ({ contenu: Buffer.from(octetsDe(10_000)).toString('base64') }), 100, 500);
    await expect(faux.fs.lire('a.bin')).rejects.toMatchObject({ code: 'interne' });
    faux.arreter();
  });
});

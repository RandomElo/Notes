import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { nomDuPid, nomDuScript } from './launcher';
import { LanguageToolServer, estLanguageTool } from './server';

let fermer: () => void = () => undefined;
afterEach(() => fermer());

async function repondre(corps: string, status = 200): Promise<number> {
  const serveur = createServer((requete, reponse) => {
    reponse.statusCode = status;
    reponse.end(requete.url?.startsWith('/v2/languages') ? corps : '{"matches":[]}');
  });
  await new Promise<void>((resoudre) => serveur.listen(0, '127.0.0.1', resoudre));
  fermer = () => serveur.close();
  return (serveur.address() as AddressInfo).port;
}

async function monter(port: number) {
  const base = await mkdtemp(join(tmpdir(), 'notes-lt-'));
  const demarrageDeSession = join(base, 'autostart', 'lt.desktop');
  const lancerScript = vi.fn();
  const surEtat = vi.fn();
  const serveur = new LanguageToolServer({ dossier: base, demarrageDeSession, surEtat, lancerScript, port });
  return { base, demarrageDeSession, lancerScript, surEtat, serveur };
}

describe('serveur LanguageTool', () => {
  it('ne prend pas un autre programme du même port pour LanguageTool', async () => {
    const port = await repondre('[{"code":"en"}]');
    expect(await estLanguageTool(`http://127.0.0.1:${port}`)).toBe(false);
    fermer();
    expect(await estLanguageTool(`http://127.0.0.1:${await repondre('pas du json')}`)).toBe(false);
  });

  it('écrit script et démarrage de session, sans relancer un serveur déjà là', async () => {
    const { serveur, base, demarrageDeSession, lancerScript } = await monter(await repondre('[{"code":"fr"}]'));
    expect(serveur.adresse()).toBeNull();
    await serveur.demarrer();
    expect(serveur.lireEtat()).toBe('pret');
    expect(serveur.adresse()).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    expect(lancerScript).not.toHaveBeenCalled();
    expect(await readFile(join(base, nomDuScript), 'utf8')).not.toBe('');
    expect(await readFile(demarrageDeSession, 'utf8')).toContain('[Desktop Entry]');
    await serveur.retirerDuDemarrage();
    await expect(readFile(demarrageDeSession)).rejects.toThrow();
  });

  it('n’arrête jamais un processus qui n’est pas son serveur, même si le fichier de pid le désigne', async () => {
    const { serveur, base } = await monter(1);
    await writeFile(join(base, nomDuPid), `${process.pid}\n`);
    const tuer = vi.spyOn(process, 'kill');
    await serveur.arreter();
    expect(tuer).not.toHaveBeenCalled();
    expect(serveur.lireEtat()).toBe('arrete');
    await expect(readFile(join(base, nomDuPid))).rejects.toThrow();
    tuer.mockRestore();
  });
});

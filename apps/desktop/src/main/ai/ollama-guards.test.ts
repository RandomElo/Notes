import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { discuterAvecOllama } from './ollama-client';

let fermer: () => void = () => undefined;
afterEach(() => fermer());

async function ollama(corps: string): Promise<string> {
  const serveur = createServer((_requete, reponse) => reponse.end(corps));
  await new Promise<void>((resoudre) => serveur.listen(0, '127.0.0.1', resoudre));
  fermer = () => serveur.close();
  return `http://127.0.0.1:${(serveur.address() as AddressInfo).port}`;
}

const demande = () => ({ modele: 'm', systeme: 's', texte: 't', signal: new AbortController().signal });
const fin = '{"message":{"content":"ok"},"done":true}\n';

describe('flux Ollama : lignes douteuses', () => {
  it('ignore une ligne qui n’est pas du JSON', async () => {
    expect((await discuterAvecOllama(await ollama(`pas du json\n${fin}`), demande())).texte).toBe('ok');
  });

  // BUG (audit m3 / NO-D6, V19) : une ligne « null » est signalée comme « Ollama injoignable ».
  it.skip('BUG : ignore une ligne « null »', async () => {
    expect((await discuterAvecOllama(await ollama(`null\n${fin}`), demande())).texte).toBe('ok');
  });
});

import { mkdtemp, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { zipSync, strToU8 } from 'fflate';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DesignatedFiles } from '../security/designated-files';
import { SettingsStore } from '../settings/settings-store';
import { VaultService } from '../vault/vault-service';
import { creerHandlersNotion } from './notion';
import { creerHandlersVault } from './vault';

let vault: VaultService | null = null;
afterEach(() => vault?.arreter());

async function monter() {
  const base = await mkdtemp(join(tmpdir(), 'notes-ipc-notion-'));
  const temporaire = await mkdtemp(join(base, 'tmp-'));
  vault = new VaultService(new SettingsStore(join(base, 'settings.json')), () => undefined, join(base, 'propose'));
  const vaultHandlers = creerHandlersVault({ vault, choisirDossier: async () => join(base, 'vault') });
  await vaultHandlers.choisirDossier();
  const signaler = vi.fn();
  const autorises = new DesignatedFiles();
  const handlers = creerHandlersNotion({ vault, enSerie: vaultHandlers.enSerie, dossierTemporaire: () => temporaire, choisirArchives: async () => [], signalerAvancement: signaler, autorises });
  const archive = async (nom: string, fichiers: Record<string, string>): Promise<string> => {
    const chemin = join(base, nom);
    await writeFile(chemin, zipSync(Object.fromEntries(Object.entries(fichiers).map(([cle, texte]) => [cle, strToU8(texte)]))));
    autorises.designer([chemin]);
    return chemin;
  };
  return { handlers, temporaire, racine: join(base, 'vault'), archive, signaler };
}

const html = '<html><body><article class="page sans"><header><h1 class="page-title">Accueil</h1></header><div class="page-body"><p>Bonjour</p></div></article></body></html>';
const nomDePage = `Accueil ${'a'.repeat(32)}.html`;

describe('handlers Notion', () => {
  it.each([undefined, [], ['relatif.zip'], ['/tmp/x.tar'], [3], Array(51).fill('/tmp/x.zip')])('refuse les archives %j', async (archives) => {
    const { handlers, temporaire } = await monter();
    expect(await handlers.analyser({ archives })).toMatchObject({ ok: false });
    expect(await readdir(temporaire)).toEqual([]);
  });

  it('ne laisse rien dans le dossier temporaire après un échec de lecture ou un export sans page', async () => {
    const { handlers, temporaire, archive } = await monter();
    expect(await handlers.analyser({ archives: ['/nulle/part.zip'] })).toMatchObject({ ok: false });
    expect(await handlers.analyser({ archives: [await archive('vide.zip', { 'notes.txt': 'x' })] })).toMatchObject({ ok: false });
    expect(await readdir(temporaire)).toEqual([]);
  });

  it('analyse, montre l’aperçu, importe puis nettoie', async () => {
    const { handlers, temporaire, racine, archive, signaler } = await monter();
    expect(await handlers.importer({ choix: {} })).toMatchObject({ ok: false });
    const analyse = await handlers.analyser({ archives: [await archive('export.zip', { [nomDePage]: html })] });
    expect(analyse.ok && analyse.analyse.pages).toBe(1);
    const fichier = analyse.ok ? analyse.analyse.arbre[0]!.fichier : '';
    expect(await handlers.apercu({ fichier: '../autre' })).toMatchObject({ ok: false });
    expect(await handlers.apercu({ fichier })).toMatchObject({ ok: true });
    expect(await handlers.importer({ choix: null })).toMatchObject({ ok: false });
    expect(await handlers.importer({ choix: {}, exclues: ['inconnue'] })).toMatchObject({ ok: false });
    expect(await handlers.importer({ choix: {} })).toMatchObject({ ok: true, arrete: false });
    expect(await readdir(racine)).toContain('Accueil');
    expect(await readdir(temporaire)).toEqual([]);
    expect(signaler).toHaveBeenCalled();
    expect(await handlers.apercu({ fichier })).toMatchObject({ ok: false });
  });

  it('abandonner ou arrêter supprime l’export analysé', async () => {
    const { handlers, temporaire, archive } = await monter();
    const chemin = await archive('export.zip', { [nomDePage]: html });
    for (const fin of [handlers.abandonner, handlers.arreter]) {
      await handlers.analyser({ archives: [chemin] });
      expect(await readdir(temporaire)).toHaveLength(1);
      await fin();
      expect(await readdir(temporaire)).toEqual([]);
    }
  });
});

import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { coteDuModele } from '../images/background-removal-model';
import { SettingsStore } from '../settings/settings-store';
import { VaultService } from '../vault/vault-service';
import { creerHandlersImages } from './images';
import { creerHandlersVault } from './vault';

const png = new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64'));
const refusee = { ok: false, erreur: { code: 'requete_invalide' } };

let vault: VaultService | null = null;
afterEach(() => vault?.arreter());

async function monter() {
  const base = await mkdtemp(join(tmpdir(), 'notes-ipc-images-'));
  const racine = join(base, 'vault');
  vault = new VaultService(new SettingsStore(join(base, 'settings.json')), () => undefined, join(base, 'propose'));
  const vaultHandlers = creerHandlersVault({ vault, choisirDossier: async () => racine });
  await vaultHandlers.choisirDossier();
  await vaultHandlers.creerPage({ parent: '', titre: 'A' });
  await vaultHandlers.creerPage({ parent: '', titre: 'B' });
  const ouvrirFichier = vi.fn(async () => '');
  const telecharger = vi.fn(async () => ({ ok: true as const, nom: 'x.png', octets: png }));
  const masque = vi.fn(async () => ({ ok: true as const, masque: new Uint8Array() }));
  const handlers = creerHandlersImages({
    vault,
    enSerie: vaultHandlers.enSerie,
    choisirFichiers: async () => [],
    telecharger: telecharger as never,
    detourage: { masque } as never,
    ouvrirFichier,
  });
  return { handlers, racine, ouvrirFichier, telecharger, masque };
}

describe('handlers images', () => {
  it('ajoute une image à une page, la relit, la copie dans une autre page', async () => {
    const { handlers, racine } = await monter();
    const ajout = await handlers.ajouter({ chemin: 'A', nom: 'chat.png', octets: png });
    expect(ajout.ok).toBe(true);
    const adresse = ajout.ok ? ajout.adresses[0]! : '';
    const nom = adresse.split('/').pop()!;
    expect(await handlers.lire({ page: 'A', nom })).toMatchObject({ ok: true });
    expect(await handlers.copier({ source: `A/assets/${nom}`, page: 'B' })).toMatchObject({ ok: true });
    expect(await readFile(join(racine, 'B', 'assets', nom))).toEqual(Buffer.from(png));
  });

  it.each(['../page.md', 'a/b.png', '.order', '', 'a\\b', 'x'.repeat(256)])('ne lit pas « %s » dans les assets', async (nom) => {
    const { handlers } = await monter();
    expect(await handlers.lire({ page: 'A', nom })).toMatchObject(refusee);
    expect(await handlers.convertir({ page: 'A', ancien: nom, octets: png })).toMatchObject(refusee);
  });

  it('ne lit ni ne copie un fichier qui n’est pas une image, ni hors d’un dossier assets', async () => {
    const { handlers, racine } = await monter();
    await mkdir(join(racine, 'A', 'assets'), { recursive: true });
    await writeFile(join(racine, 'A', 'assets', 'secret.png'), 'du texte');
    expect(await handlers.lire({ page: 'A', nom: 'secret.png' })).toMatchObject(refusee);
    expect(await handlers.copier({ source: 'A/assets/secret.png', page: 'B' })).toMatchObject(refusee);
    expect(await handlers.copier({ source: 'A/page.md', page: 'B' })).toMatchObject(refusee);
  });

  it('n’ouvre qu’un PDF existant du dossier assets de la page', async () => {
    const { handlers, racine, ouvrirFichier } = await monter();
    await mkdir(join(racine, 'A', 'assets'), { recursive: true });
    await writeFile(join(racine, 'A', 'assets', 'doc.pdf'), '%PDF-1.7');
    for (const adresse of ['assets/../page.md', 'assets/absent.pdf', 'assets/doc.sh', '/etc/passwd', 42]) {
      expect(await handlers.ouvrirPdf({ page: 'A', adresse })).toBe(false);
    }
    expect(ouvrirFichier).not.toHaveBeenCalled();
    expect(await handlers.ouvrirPdf({ page: 'A', adresse: 'assets/doc.pdf' })).toBe(true);
    expect(ouvrirFichier).toHaveBeenCalledWith(join(racine, 'A', 'assets', 'doc.pdf'));
  });

  it('refuse les demandes mal formées sans télécharger ni détourer', async () => {
    const { handlers, telecharger, masque } = await monter();
    expect(await handlers.ajouter({ chemin: '../x', nom: null, octets: png })).toMatchObject(refusee);
    expect(await handlers.ajouter({ chemin: 'A', nom: null, octets: [1, 2] })).toMatchObject(refusee);
    expect(await handlers.telecharger({ adresse: 'x'.repeat(4097) })).toMatchObject(refusee);
    expect(await handlers.telecharger({ adresse: 4 })).toMatchObject(refusee);
    expect(await handlers.retirerLeFond({ pixels: new Uint8Array(4), cote: coteDuModele })).toMatchObject({ ok: false });
    expect(await handlers.retirerLeFond({ pixels: new Uint8Array(coteDuModele * coteDuModele * 4), cote: 10 })).toMatchObject({ ok: false });
    expect(telecharger).not.toHaveBeenCalled();
    expect(masque).not.toHaveBeenCalled();
  });
});

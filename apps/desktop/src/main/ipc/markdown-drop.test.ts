import { mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { SettingsStore } from '../settings/settings-store';
import { VaultService } from '../vault/vault-service';
import { creerHandlersDepotMarkdown } from './markdown-drop';
import { creerHandlersVault } from './vault';

let vault: VaultService | null = null;
afterEach(() => vault?.arreter());

async function monter() {
  const base = await mkdtemp(join(tmpdir(), 'notes-ipc-depot-'));
  const racine = join(base, 'vault');
  vault = new VaultService(new SettingsStore(join(base, 'settings.json')), () => undefined, join(base, 'propose'));
  const vaultHandlers = creerHandlersVault({ vault, choisirDossier: async () => racine });
  await vaultHandlers.choisirDossier();
  await vaultHandlers.creerPage({ parent: '', titre: 'Accueil' });
  const handlers = creerHandlersDepotMarkdown({ vault, enSerie: vaultHandlers.enSerie });
  const depot = join(base, 'depot.md');
  await writeFile(depot, '---\nautre: outil\n---\n# Titre déposé\r\n\r\nTexte\r\n');
  return { handlers, racine, depot, base };
}

const refusee = { ok: false, erreur: { code: 'requete_invalide' } };

describe('handlers dépôt Markdown', () => {
  it('crée une sous-page par fichier', async () => {
    const { handlers, racine, depot } = await monter();
    const resultat = await handlers.creerPages({ fichiers: [depot, depot], parent: 'Accueil' });
    expect(resultat.ok && resultat.pages).toHaveLength(2);
    expect((await readdir(join(racine, 'Accueil'))).filter((nom) => nom.startsWith('Titre'))).toHaveLength(2);
  });

  it('rend le texte à ajouter sans front-matter ni retours chariot, sans écrire la page', async () => {
    const { handlers, racine, depot } = await monter();
    const avant = await readFile(join(racine, 'Accueil', 'page.md'), 'utf8');
    const resultat = await handlers.texteAAjouter({ fichiers: [depot], page: 'Accueil' });
    expect(resultat.ok && resultat.markdown).toBe('# Titre déposé\n\nTexte\n');
    expect(await readFile(join(racine, 'Accueil', 'page.md'), 'utf8')).toBe(avant);
  });

  it('refuse les demandes mal formées : mauvaise extension, liste vide ou trop longue, parent hors vault', async () => {
    const { handlers, depot } = await monter();
    for (const fichiers of [[], 'x.md', ['/etc/passwd'], Array(101).fill(depot), [depot, 3]]) {
      expect(await handlers.creerPages({ fichiers, parent: '' })).toMatchObject(refusee);
    }
    expect(await handlers.creerPages({ fichiers: [depot], parent: '../x' })).toMatchObject(refusee);
    expect(await handlers.texteAAjouter({ fichiers: [depot], page: '' })).toMatchObject(refusee);
  });

  it('refuse un chemin relatif ou un fichier absent avec une erreur lisible', async () => {
    const { handlers, base } = await monter();
    expect(await handlers.creerPages({ fichiers: ['relatif.md'], parent: '' })).toMatchObject({ ok: false, erreur: { code: 'chemin_invalide' } });
    expect(await handlers.creerPages({ fichiers: [join(base, 'absent.md')], parent: '' })).toMatchObject({ ok: false, erreur: { code: 'introuvable' } });
  });
});

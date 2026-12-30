import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { SettingsStore } from '../settings/settings-store';
import { VaultService } from '../vault/vault-service';
import { creerHandlersBase } from './database';
import { creerHandlersVault } from './vault';

let vault: VaultService | null = null;
afterEach(() => vault?.arreter());

async function monter() {
  const base = await mkdtemp(join(tmpdir(), 'notes-ipc-base-'));
  const racine = join(base, 'vault');
  vault = new VaultService(new SettingsStore(join(base, 'settings.json')), () => undefined, join(base, 'propose'));
  const vaultHandlers = creerHandlersVault({ vault, choisirDossier: async () => racine });
  await vaultHandlers.choisirDossier();
  await vaultHandlers.creerPage({ parent: '', titre: 'Suivi' });
  await vaultHandlers.creerPage({ parent: 'Suivi', titre: 'Ligne' });
  await vaultHandlers.changerMode({ chemin: 'Suivi', mode: 'base' });
  const handlers = creerHandlersBase({ vault, enSerie: vaultHandlers.enSerie });
  const fichier = (chemin: string) => readFile(join(racine, chemin, 'page.md'), 'utf8');
  return { handlers, fichier };
}

const config = { champs: [{ nom: ' Prio ', type: 'nombre' }, { nom: 'Genre', type: 'choix', choix: [{ nom: 'A', couleur: null }] }], tri: null, largeurs: {} };

const refusee = { ok: false, erreur: { code: 'requete_invalide' } };

describe('handlers base', () => {
  it('écrit la configuration, une valeur, puis renomme un champ et un choix, et retire un choix', async () => {
    const { handlers, fichier } = await monter();
    expect(await handlers.changerConfig({ chemin: 'Suivi', config })).toEqual({ ok: true });
    expect(await handlers.changerValeur({ base: 'Suivi', ligne: 'Suivi/Ligne', champ: 'Genre', valeur: 'A' })).toEqual({ ok: true });
    expect(await fichier('Suivi/Ligne')).toContain('Genre: A');
    expect(await handlers.renommerChoix({ chemin: 'Suivi', champ: 'Genre', ancien: 'A', nouveau: 'B' })).toEqual({ ok: true });
    expect(await fichier('Suivi/Ligne')).toContain('Genre: B');
    expect(await handlers.renommerChamp({ chemin: 'Suivi', ancien: 'Genre', nouveau: 'Type' })).toEqual({ ok: true });
    expect(await fichier('Suivi/Ligne')).toContain('Type: B');
    expect(await handlers.retirerChoix({ chemin: 'Suivi', champ: 'Type', nom: 'B' })).toEqual({ ok: true });
    expect(await fichier('Suivi/Ligne')).not.toContain('Type: B');
    const lue = await handlers.lire({ chemin: 'Suivi' });
    expect(lue.ok && lue.config.champs.map((champ) => champ.nom)).toEqual(['Prio', 'Type']);
    expect(lue.ok && lue.lignes.map((ligne) => ligne.titre)).toEqual(['Ligne']);
  });

  it.each([
    null,
    {},
    { champs: 'x', tri: null, largeurs: {} },
    { champs: [{ nom: 'a', type: 'date' }], tri: null, largeurs: {} },
    { champs: [{ nom: 1, type: 'texte' }], tri: null, largeurs: {} },
    { champs: [{ nom: 'a', type: 'choix', choix: [{ nom: 'x', couleur: 'rose' }] }], tri: null, largeurs: {} },
    { champs: Array.from({ length: 31 }, (_, i) => ({ nom: `c${i}`, type: 'texte' })), tri: null, largeurs: {} },
    { champs: [], tri: { champ: 'a', sens: 'haut' }, largeurs: {} },
    { champs: [], tri: null, largeurs: [] },
    { champs: [], tri: null, largeurs: { a: '10' } },
    { champs: [], tri: null, largeurs: {}, lignes: 'autre' },
    { champs: [], tri: null, largeurs: {}, vue: 'grille' },
    { champs: [], tri: null, largeurs: {}, repliees: [1] },
  ])('refuse la configuration %j sans toucher au fichier', async (recue) => {
    const { handlers, fichier } = await monter();
    const avant = await fichier('Suivi');
    expect(await handlers.changerConfig({ chemin: 'Suivi', config: recue })).toMatchObject(refusee);
    expect(await fichier('Suivi')).toBe(avant);
  });

  it('refuse les chemins hors du vault et les valeurs démesurées', async () => {
    const { handlers } = await monter();
    expect(await handlers.lire({ chemin: '../x' })).toMatchObject(refusee);
    expect(await handlers.changerConfig({ chemin: '/tmp', config })).toMatchObject(refusee);
    expect(await handlers.changerValeur({ base: 'Suivi', ligne: '../x', champ: 'a', valeur: 'b' })).toMatchObject(refusee);
    expect(await handlers.changerValeur({ base: 'Suivi', ligne: 'Suivi/Ligne', champ: 'a', valeur: 'x'.repeat(1001) })).toMatchObject(refusee);
    expect(await handlers.renommerChamp({ chemin: 'Suivi', ancien: 'a' })).toMatchObject(refusee);
    expect(await handlers.renommerChoix({ chemin: 'Suivi', champ: 'a', ancien: 'b', nouveau: 2 })).toMatchObject(refusee);
    expect(await handlers.retirerChoix({ chemin: 'Suivi', champ: 'a' })).toMatchObject(refusee);
  });
});

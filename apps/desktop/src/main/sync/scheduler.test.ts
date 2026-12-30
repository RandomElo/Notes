import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RemoteFsError, reglagesIaParDefaut } from '@notes/core';
import type { SyncStatus } from '@notes/core';
import { MemoryIndexStore, MemoryLocalFs, MemoryRemoteFs } from '@notes/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { SettingsStore } from '../settings/settings-store';
import type { CompanionCredentials } from '../smb/protocol';
import { identiteDuPoste } from './device';
import { SyncScheduler } from './scheduler';

const nas = { hote: '192.0.2.10', partage: 'partage', utilisateur: 'utilisateur', dossierVault: 'Notes' };

/** Le NAS en mémoire, avec ce qu'une connexion du compagnon offre en plus. */
class FausseConnexion extends MemoryRemoteFs {
  fermetures = 0;
  /** Tant qu'elle n'est pas résolue, lister ne répond pas : un NAS qui ne répond plus. */
  silence: Promise<void> | null = null;
  /** Appelé à chaque liste du dossier des notes, une fois par relevé. */
  auReleve: () => void = () => undefined;
  fermer(): void {
    this.fermetures++;
  }
  override async lister(chemin: string) {
    await this.silence;
    if (chemin === 'Notes') {
      this.auReleve();
    }
    return super.lister(chemin);
  }
}

async function monter(options: { reglagesNas?: boolean; motDePasse?: string | null; maintenant?: () => number; intervalleMs?: number } = {}) {
  const dossier = await mkdtemp(join(tmpdir(), 'notes-sync-'));
  const reglages = new SettingsStore(join(dossier, 'settings.json'));
  await reglages.ecrire({ nas: options.reglagesNas === false ? null : nas, vaultLocal: '/srv/notes', appareil: null, ia: reglagesIaParDefaut, memosMasques: null });
  const local = MemoryLocalFs.depuis({ 'Alpha/page.md': 'alpha\n' });
  const partage = new FausseConnexion();
  const connexions: CompanionCredentials[] = [];
  const etats: SyncStatus[] = [];
  const sync = new SyncScheduler({
    reglages,
    lireMotDePasse: async () => (options.motDePasse === undefined ? 'mot de passe' : options.motDePasse),
    localFs: () => local,
    creerConnexion: (identifiants) => {
      connexions.push(identifiants);
      return partage;
    },
    index: new MemoryIndexStore(),
    appareil: identiteDuPoste(reglages),
    surEtat: (etat) => etats.push(etat),
    delaiApresModificationMs: 20,
    ...(options.maintenant === undefined ? {} : { maintenant: options.maintenant }),
    ...(options.intervalleMs === undefined ? {} : { intervalleMs: options.intervalleMs }),
  });
  return { dossier, reglages, local, partage, connexions, etats, sync };
}

describe('SyncScheduler', () => {
  it('reste désactivé tant que le NAS n’est pas réglé, sans ouvrir de connexion', async () => {
    const { sync, connexions } = await monter({ reglagesNas: false });
    await sync.synchroniser();
    expect(sync.etat()).toMatchObject({ etat: 'desactivee', message: 'Connexion au NAS pas réglée' });
    expect(connexions).toEqual([]);
  });

  it('reste désactivé sans mot de passe', async () => {
    const { sync, connexions } = await monter({ motDePasse: null });
    await sync.synchroniser();
    expect(sync.etat().message).toBe('Mot de passe du NAS à saisir dans les réglages');
    expect(connexions).toEqual([]);
  });

  it('synchronise dans le dossier du vault sur le partage et garde la connexion', async () => {
    const { sync, partage, connexions, etats } = await monter();
    await sync.synchroniser();
    expect(partage.contenu()).toEqual({ 'Notes/Alpha/page.md': 'alpha\n' });
    expect(etats.map((etat) => etat.etat)).toEqual(['en_cours', 'synchronise']);
    expect(sync.etat().derniereSync).not.toBeNull();

    await sync.synchroniser();
    expect(connexions).toHaveLength(1);
  });

  it('n’ouvre qu’une connexion quand un cycle et une lecture de verrou arrivent ensemble', async () => {
    const { sync, connexions } = await monter();
    await Promise.all([sync.synchroniser(), sync.etatVerrou('Alpha'), sync.prendreVerrou('Alpha', false)]);
    expect(connexions).toHaveLength(1);
  });

  it('garde sur le poste une entrée de corbeille que le NAS refuse, le dit et finit le cycle', async () => {
    const { sync, partage, local } = await monter();
    const entree = async (nom: string) => {
      const dossier = `.trash/2026-10-03T12-00-00-000Z ${nom}`;
      await local.creerDossier(`${dossier}/${nom}`);
      await local.ecrireTexte(`${dossier}/${nom}/page.md`, `${nom}\n`);
      await local.ecrireTexte(`${dossier}/.trashmeta.yaml`, `kind: page\nname: ${nom}\npath: ${nom}\ndeleted: "${new Date().toISOString()}"\n`);
    };
    await entree('Refusee');
    await entree('Bonne');
    await sync.prendreVerrou('Alpha', false);
    partage.echouerSur = (operation, chemin) => operation === 'ecrire' && chemin.endsWith('/Refusee/page.md');
    await sync.quitterPage('Alpha');

    expect(sync.etat().etat).toBe('en_attente');
    expect(sync.etat().erreurs).toEqual([{ chemin: '.trash/2026-10-03T12-00-00-000Z Refusee', message: expect.any(String) }]);
    expect(Object.keys(local.contenu()).filter((chemin) => chemin.startsWith('.trash/'))).toHaveLength(2);
    expect(partage.contenu()['Notes/.trash/2026-10-03T12-00-00-000Z Bonne/Bonne/page.md']).toBe('Bonne\n');
    // L'entretien des verrous a eu lieu : la page est sur le NAS, son verrou est rendu.
    expect(partage.contenu()['Notes/Alpha/.lock']).toBeUndefined();
    expect(partage.fermetures).toBe(0);
  });

  it('ferme la session quand le NAS tombe pendant le transfert de la corbeille', async () => {
    const { sync, partage, local } = await monter();
    await local.creerDossier('.trash/2026-10-03T12-00-00-000Z X/X');
    await local.ecrireTexte('.trash/2026-10-03T12-00-00-000Z X/.trashmeta.yaml', 'kind: page\nname: X\npath: X\ndeleted: "2026-10-03T12:00:00.000Z"\n');
    partage.echouerSur = (_operation, chemin) => {
      if (chemin.includes('.trash/')) {
        throw new RemoteFsError('injoignable', 'coupé');
      }
      return false;
    };
    await sync.synchroniser();
    expect(sync.etat().etat).toBe('injoignable');
    expect(partage.fermetures).toBe(1);
  });

  it('montre le NAS injoignable, puis reprend', async () => {
    const { sync, partage } = await monter();
    partage.panne = true;
    await sync.synchroniser();
    expect(sync.etat()).toMatchObject({ etat: 'injoignable', message: 'NAS injoignable' });
    partage.panne = false;
    await sync.synchroniser();
    expect(sync.etat().etat).toBe('synchronise');
  });

  it('garde l’heure du premier échec tant que le NAS reste injoignable', async () => {
    const { sync, partage } = await monter();
    partage.panne = true;
    await sync.synchroniser();
    const depuis = sync.etat().injoignableDepuis;
    expect(depuis).not.toBeNull();
    await new Promise((resoudre) => setTimeout(resoudre, 5));
    await sync.synchroniser();
    expect(sync.etat().injoignableDepuis).toBe(depuis);
    partage.panne = false;
    await sync.synchroniser();
    expect(sync.etat().injoignableDepuis).toBeNull();
  });

  it('montre le NAS injoignable dès la perte du réseau, coupe le cycle en cours et reprend au retour', async () => {
    const { sync, partage, local, etats } = await monter();
    await sync.synchroniser();
    // Le NAS ne répond plus : sans la perte du réseau signalée, le cycle attendrait la fin du délai.
    let debloquer = (): void => undefined;
    partage.silence = new Promise<void>((resoudre) => (debloquer = resoudre));
    const cycle = sync.synchroniser();
    await vi.waitFor(() => expect(sync.etat().etat).toBe('en_cours'));
    sync.signalerReseau(false);
    expect(sync.etat()).toMatchObject({ etat: 'injoignable', message: 'NAS injoignable' });
    expect(partage.fermetures).toBe(1);
    debloquer();
    await cycle;
    expect(sync.etat().etat).toBe('injoignable');
    expect(etats.at(-1)?.etat).toBe('injoignable');

    // Pas de cycle tant que le réseau manque.
    partage.silence = null;
    await local.ecrireTexte('Alpha/page.md', 'hors ligne\n');
    await sync.synchroniser();
    expect(partage.contenu()['Notes/Alpha/page.md']).toBe('alpha\n');

    sync.signalerReseau(true);
    await vi.waitFor(() => expect(partage.contenu()['Notes/Alpha/page.md']).toBe('hors ligne\n'));
    expect(sync.etat().etat).toBe('synchronise');
  });

  it('ne réessaie pas avec des identifiants refusés avant un changement de réglages', async () => {
    const { sync, partage, connexions } = await monter();
    partage.echouerSur = () => {
      throw new RemoteFsError('identifiants_refuses', 'refusé');
    };
    await sync.synchroniser();
    expect(sync.etat().etat).toBe('injoignable');
    await sync.synchroniser();
    await sync.prendreVerrou('Alpha', false);
    expect(connexions).toHaveLength(1);

    partage.echouerSur = null;
    await sync.reconfigurer();
    expect(connexions).toHaveLength(2);
    expect(sync.etat().etat).toBe('synchronise');
  });

  it('pose le verrou d’une page et signale celui d’un autre appareil', async () => {
    const { sync, partage, reglages } = await monter();
    expect(await sync.prendreVerrou('Alpha', false)).toEqual({ ok: true });
    expect(partage.contenu()['Notes/Alpha/.lock']).toContain((await reglages.lire()).appareil!);
    partage.poser('Notes/Beta/.lock', JSON.stringify({ holder: 'autre', nom: 'portable', pid: 1, heartbeat: new Date().toISOString() }));
    expect(await sync.etatVerrou('Beta')).toMatchObject({ etat: 'autre', nom: 'portable' });
    expect(await sync.prendreVerrou('Beta', false)).toEqual({ ok: false, nom: 'portable' });
  });

  it('laisse écrire hors ligne', async () => {
    const { sync, partage } = await monter();
    partage.panne = true;
    expect(await sync.prendreVerrou('Alpha', false)).toEqual({ ok: true });
    expect(await sync.etatVerrou('Alpha')).toEqual({ etat: 'inconnu' });
  });

  it('fait un dernier cycle à la fermeture, rend ses verrous et ferme la connexion', async () => {
    const { sync, partage, local } = await monter();
    await sync.prendreVerrou('Alpha', false);
    await local.ecrireTexte('Alpha/page.md', 'dernière frappe\n');
    await sync.arreter();
    expect(partage.contenu()).toEqual({ 'Notes/Alpha/page.md': 'dernière frappe\n' });
    expect(partage.fermetures).toBe(1);
    await sync.synchroniser();
    expect(partage.contenu()).toEqual({ 'Notes/Alpha/page.md': 'dernière frappe\n' });
  });

  it('envoie une modification du poste peu après, sans attendre l’intervalle', async () => {
    const { sync, partage, local } = await monter();
    await sync.synchroniser();
    await local.ecrireTexte('Alpha/page.md', 'modifiée\n');
    sync.signalerModificationLocale();
    sync.signalerModificationLocale();
    await vi.waitFor(() => expect(partage.contenu()['Notes/Alpha/page.md']).toBe('modifiée\n'));
  });

  it.each([
    { releveMs: 2_000, attenteMs: 10_000 },
    { releveMs: 10_000, attenteMs: 30_000 },
  ])('espace le cycle périodique quand le relevé du NAS prend $releveMs ms', async ({ releveMs, attenteMs }) => {
    const depart = Date.parse('2026-12-20T12:00:00Z');
    let horloge = depart;
    const { sync, partage, local, etats } = await monter({ maintenant: () => horloge, intervalleMs: 5 });
    partage.auReleve = () => (horloge += releveMs);
    const cycles = () => etats.filter((etat) => etat.etat === 'en_cours').length;
    const patienter = () => new Promise((resoudre) => setTimeout(resoudre, 40));
    sync.demarrer();
    await vi.waitFor(() => expect(sync.etat().etat).toBe('synchronise'));

    horloge = Math.max(horloge, depart + attenteMs - 1);
    await patienter();
    expect(cycles()).toBe(1);

    horloge = Math.max(horloge, depart + attenteMs);
    await vi.waitFor(() => expect(cycles()).toBeGreaterThan(1));

    // Une modification du poste n'attend pas.
    await local.ecrireTexte('Alpha/page.md', 'sans attendre\n');
    sync.signalerModificationLocale();
    await vi.waitFor(() => expect(partage.contenu()['Notes/Alpha/page.md']).toBe('sans attendre\n'));
    await sync.arreter();
  });

  it('n’espace pas les cycles tant qu’un verrou est tenu', async () => {
    let horloge = Date.parse('2026-12-20T12:00:00Z');
    const { sync, partage, etats } = await monter({ maintenant: () => horloge, intervalleMs: 5 });
    await sync.prendreVerrou('Alpha', false);
    partage.auReleve = () => (horloge += 6_000);
    sync.demarrer();
    // L'horloge n'avance qu'avec les relevés : avec l'espacement, il n'y aurait qu'un cycle.
    await vi.waitFor(() => expect(etats.filter((etat) => etat.etat === 'en_cours').length).toBeGreaterThan(1));
    await sync.arreter();
  });

  it('relance un cycle demandé pendant qu’un autre tourne', async () => {
    const { sync, partage, local } = await monter();
    const premier = sync.synchroniser();
    await local.ecrireTexte('Alpha/page.md', 'pendant le cycle\n');
    await sync.quitterPage('Alpha');
    sync.signalerModificationLocale();
    await premier;
    await vi.waitFor(() => expect(partage.contenu()['Notes/Alpha/page.md']).toBe('pendant le cycle\n'));
  });

  it('relève en entier après un bouton « Synchroniser » pressé pendant un cycle', async () => {
    const { sync, partage } = await monter();
    await sync.synchroniser();
    await sync.synchroniser();
    let feuillesRelevees = 0;
    partage.avantOperation = (operation, chemin) => void (operation === 'lister' && chemin === 'Notes/Alpha' && feuillesRelevees++);
    await sync.synchroniser();
    expect(feuillesRelevees).toBe(0);
    const enCours = sync.synchroniser();
    void sync.synchroniserEnEntier();
    await enCours;
    await sync.synchroniser();
    expect(feuillesRelevees).toBe(1);
  });

  it('rend le verrou d’une page quittée dès qu’elle est sur le NAS', async () => {
    const { sync, partage, local } = await monter();
    await sync.synchroniser();
    await sync.prendreVerrou('Alpha', false);
    await local.ecrireTexte('Alpha/page.md', 'dernière frappe\n');
    expect(partage.contenu()['Notes/Alpha/.lock']).toBeDefined();
    await sync.quitterPage('Alpha');
    expect(partage.contenu()['Notes/Alpha/page.md']).toBe('dernière frappe\n');
    expect(partage.contenu()['Notes/Alpha/.lock']).toBeUndefined();
  });

  it('dit quelles pages le NAS n’a pas encore, sans le contacter', async () => {
    const { sync, local, partage } = await monter();
    expect(await sync.pagesEnAttente(['Alpha', 'Absente'])).toEqual(['Alpha']);
    await sync.synchroniser();
    expect(await sync.pagesEnAttente(['Alpha'])).toEqual([]);
    partage.panne = true;
    await local.ecrireTexte('Alpha/page.md', 'hors ligne\n');
    expect(await sync.pagesEnAttente(['Alpha'])).toEqual(['Alpha']);
  });

  it('ne signale aucune page en attente quand la sync n’est pas réglée', async () => {
    const { sync } = await monter({ reglagesNas: false });
    expect(await sync.pagesEnAttente(['Alpha'])).toEqual([]);
  });

  it('tire un identifiant d’appareil une seule fois et le garde dans les réglages', async () => {
    const { reglages, dossier } = await monter();
    const identite = identiteDuPoste(reglages);
    const premiere = await identite();
    expect(premiere.appareil).toMatch(/^[0-9a-f-]{36}$/);
    expect(JSON.parse(await readFile(join(dossier, 'settings.json'), 'utf8')).appareil).toBe(premiere.appareil);
    expect((await identiteDuPoste(reglages)()).appareil).toBe(premiere.appareil);
  });
});

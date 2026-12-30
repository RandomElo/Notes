import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { SpellcheckService } from './spellcheck-service';

async function monter(extra: { adresseExterne?: string; memoire?: number } = {}) {
  const base = await mkdtemp(join(tmpdir(), 'notes-service-'));
  const telecharger = vi.fn(() => Promise.reject(new Error('aucun réseau dans les tests')));
  const surEtat = vi.fn();
  const service = new SpellcheckService({
    dossier: join(base, 'LanguageTool'),
    demarrageDeSession: join(base, 'lt.desktop'),
    telecharger,
    surEtat,
    capacite: async () => ({ memoire: extra.memoire ?? 64 * 1024 ** 3, processeurs: 16, libre: 500 * 1024 ** 3 }),
    ...(extra.adresseExterne === undefined ? {} : { adresseExterne: extra.adresseExterne }),
  });
  return { service, telecharger, surEtat };
}

describe('SpellcheckService', () => {
  it('absent : pas d’adresse, et les actions d’installé ne font rien', async () => {
    const { service, telecharger } = await monter();
    await service.demarrer();
    expect(service.etat()).toMatchObject({ installation: 'absente', serveur: 'arrete', versions: null, refus: null });
    expect(service.adresse()).toBeNull();
    service.relancer();
    service.signalerEchec();
    service.chercherMiseAJour();
    expect((await service.desinstaller()).installation).toBe('absente');
    expect(telecharger).not.toHaveBeenCalled();
  });

  it('poste trop faible : dit pourquoi et n’installe pas', async () => {
    const { service, telecharger } = await monter({ memoire: 1024 ** 3 });
    await service.demarrer();
    expect(service.etat().refus).toContain('mémoire vive');
    expect(service.installer().installation).toBe('absente');
    expect(telecharger).not.toHaveBeenCalled();
  });

  it('serveur externe : prêt sans rien installer, lancer ni désinstaller', async () => {
    const { service, telecharger } = await monter({ adresseExterne: 'http://127.0.0.1:9' });
    await service.demarrer();
    expect(service.etat()).toMatchObject({ installation: 'installee', serveur: 'pret' });
    expect(service.adresse()).toBe('http://127.0.0.1:9');
    service.installer();
    service.relancer();
    service.chercherMiseAJour();
    expect((await service.desinstaller()).installation).toBe('installee');
    expect(telecharger).not.toHaveBeenCalled();
  });
});

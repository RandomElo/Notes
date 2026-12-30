import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SettingsStore } from '../settings/settings-store';
import { identiteDuPoste } from './device';

describe('identiteDuPoste', () => {
  it('tire un identifiant une seule fois et le retrouve au redémarrage', async () => {
    const reglages = new SettingsStore(join(await mkdtemp(join(tmpdir(), 'notes-device-')), 'settings.json'));
    const identite = identiteDuPoste(reglages);
    const [a, b] = await Promise.all([identite(), identite()]);
    expect(a.appareil).toBe(b.appareil);
    expect((await identiteDuPoste(reglages)()).appareil).toBe(a.appareil);
    expect((await reglages.lire()).appareil).toBe(a.appareil);
  });
});

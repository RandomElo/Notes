import { describe, expect, it } from 'vitest';
import { adresseInterdite, protegerSession } from './blocked-hosts';
import type { GuardedSession } from './blocked-hosts';

describe('adresses interdites', () => {
  it.each(['http://localhost:11434/', 'http://a.localhost/', 'http://127.0.0.1/', 'http://127.8.9.1/', 'http://2130706433/', 'http://0.0.0.0/', 'http://[::1]/', 'http://[::]/', 'http://[fe80::1]/', 'http://[::ffff:127.0.0.1]/', 'http://[::ffff:169.254.0.1]/', 'http://169.254.169.254/', 'http://LOCALHOST./', 'pas une adresse'])('refuse %s', (adresse) =>
    expect(adresseInterdite(adresse)).toBe(true),
  );
  it.each(['https://exemple.fr/', 'http://service.home/', 'http://192.0.2.10/', 'http://[2001:db8::1]/', 'http://localhost.exemple.fr/', 'http://127.exemple.fr/'])('permet %s', (adresse) =>
    expect(adresseInterdite(adresse)).toBe(false),
  );

  it('coupe la requête d’une redirection, et un nom public qui désigne le poste', async () => {
    let ecouteur: Parameters<GuardedSession['webRequest']['onBeforeRequest']>[0] = () => undefined;
    protegerSession({
      webRequest: { onBeforeRequest: (recu) => void (ecouteur = recu) },
      resolveHost: async (hote) => ({ endpoints: [{ address: hote === 'piege.exemple' ? '127.0.0.1' : '192.0.2.10' }] }),
    });
    const demander = (url: string) => new Promise<boolean>((resoudre) => ecouteur({ url }, ({ cancel }) => resoudre(cancel)));
    expect(await demander('http://127.0.0.1/')).toBe(true);
    expect(await demander('https://piege.exemple/x')).toBe(true);
    expect(await demander('https://exemple.fr/')).toBe(false);
  });
});

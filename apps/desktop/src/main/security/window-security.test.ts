import { describe, expect, it, vi } from 'vitest';
import { estLienExterneSur, memeOrigine, politiqueDeContenu } from './window-security';

// Hors d'Electron, le module `electron` n'a rien à exporter : les fonctions essayées ici ne s'en servent pas.
vi.mock('electron', () => ({ shell: {} }));

describe('estLienExterneSur', () => {
  it('laisse partir les liens web et de courriel', () => {
    for (const adresse of ['https://exemple.fr/page', 'http://exemple.fr', 'mailto:quelquun@exemple.fr']) {
      expect(estLienExterneSur(adresse), adresse).toBe(true);
    }
  });

  it('refuse les autres schémas et ce qui n’est pas une adresse', () => {
    for (const adresse of ['file:///etc/passwd', 'javascript:alert(1)', 'JavaScript:alert(1)', 'smb://192.0.2.10/partage', 'data:text/html,x', '/etc/passwd', '']) {
      expect(estLienExterneSur(adresse), adresse).toBe(false);
    }
  });
});

describe('politiqueDeContenu', () => {
  it('n’autorise dans l’application construite ni script étranger ni appel réseau', () => {
    const regles = politiqueDeContenu(false).split('; ');
    expect(regles).toContain("default-src 'none'");
    expect(regles).toContain("script-src 'self'");
    expect(regles).toContain("connect-src 'none'");
  });
});

describe('memeOrigine', () => {
  const dev = 'http://localhost:5173';
  const construite = 'file:///tmp/app/out/renderer/index.html';

  it('reconnaît la page de l’application, avec ou sans ancre', () => {
    expect(memeOrigine('http://localhost:5173/', dev)).toBe(true);
    expect(memeOrigine(`${construite}#page`, construite)).toBe(true);
  });

  it('refuse un préfixe trompeur et un autre fichier', () => {
    for (const url of ['http://localhost:5173.exemple.fr/', 'http://localhost:51730/', 'http://localhost:5173@exemple.fr/', 'pas une adresse']) {
      expect(memeOrigine(url, dev), url).toBe(false);
    }
    for (const url of [`${construite}x`, 'file:///etc/passwd', 'http://exemple.fr/tmp/app/out/renderer/index.html']) {
      expect(memeOrigine(url, construite), url).toBe(false);
    }
  });
});

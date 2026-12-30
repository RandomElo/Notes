import { describe, expect, it, vi } from 'vitest';
import { estLienExterneSur, politiqueDeContenu } from './window-security';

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

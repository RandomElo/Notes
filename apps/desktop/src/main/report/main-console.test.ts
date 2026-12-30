import { describe, expect, it, vi } from 'vitest';
import { capturerLaConsole, consoleDepuis } from './main-console';

describe('console du main', () => {
  it('garde les 300 dernières lignes, bornées à 500 caractères, sans changer la console', () => {
    const origine = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    capturerLaConsole();
    const debut = Date.now();
    console.warn('alerte', new Error('boum'));
    expect(origine).toHaveBeenCalledTimes(1);
    expect(consoleDepuis(debut)).toEqual([expect.stringMatching(/^\d{4}-.* warn alerte boum$/)]);
    console.log('x'.repeat(2_000));
    expect(consoleDepuis(debut)[1]!.length).toBeLessThan(550);
    for (let i = 0; i < 400; i++) {
      console.log(`ligne ${i}`);
    }
    const lignes = consoleDepuis(debut);
    expect(lignes).toHaveLength(300);
    expect(lignes.at(-1)).toContain('ligne 399');
    expect(consoleDepuis(Date.now() + 1_000)).toEqual([]);
    vi.restoreAllMocks();
  });
});

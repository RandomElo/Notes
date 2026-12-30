import { describe, expect, it, vi } from 'vitest';
import { texteDePageNeuve } from '../page/page-file';
import { MemoryLocalFs } from '../testing/memory-fs';
import { lireArbre } from './tree';

const page = (titre: string) => texteDePageNeuve({ id: '01890000-0000-7000-8000-000000000001', titre, creeLe: '2026-10-01T12:00:00Z', modifieLe: '2026-10-01T12:00:00Z' });

describe('en-têtes retenus par la lecture de l’arbre', () => {
  it('ne relit pas une page inchangée', async () => {
    const fs = MemoryLocalFs.depuis({ 'Alpha/page.md': page('Alpha') });
    const lecture = vi.spyOn(fs, 'lireTexte');
    await lireArbre(fs);
    expect((await lireArbre(fs))[0]?.titre).toBe('Alpha');
    expect(lecture.mock.calls.filter(([chemin]) => chemin === 'Alpha/page.md')).toHaveLength(1);
  });

  it('relit une page dont la date a changé, même à taille égale', async () => {
    const fs = MemoryLocalFs.depuis({ 'Alpha/page.md': page('Alpha') });
    await lireArbre(fs);
    await fs.ecrireTexte('Alpha/page.md', page('Gamma'));
    expect((await lireArbre(fs))[0]?.titre).toBe('Gamma');
  });

  it('ne retient pas une page tout juste écrite : même date et même taille peuvent cacher une écriture', async () => {
    const fs = MemoryLocalFs.depuis({ 'Alpha/page.md': page('Alpha') });
    const maintenant = Date.now();
    fs.toucher('Alpha/page.md', maintenant);
    await lireArbre(fs);
    await fs.ecrireTexte('Alpha/page.md', page('Gamma'));
    fs.toucher('Alpha/page.md', maintenant);
    expect((await lireArbre(fs))[0]?.titre).toBe('Gamma');
  });
});

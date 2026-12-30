import { describe, expect, it } from 'vitest';
import { analyserVerrou, dureeDeVieDuVerrouMs, ecrireVerrou, etatDuVerrou } from './lock';
import { versOctets } from '../fs/utf8';

const verrou = { appareil: 'b', nom: 'portable', pid: 3, heartbeat: Date.UTC(2026, 9, 3) };

describe('verrou : bornes', () => {
  it('relit ce qu’il écrit', () => {
    expect(analyserVerrou(ecrireVerrou(verrou))).toEqual(verrou);
  });

  it('reste à l’autre à 90 s exactement, périmé une milliseconde après', () => {
    expect(etatDuVerrou(verrou, 'a', verrou.heartbeat + dureeDeVieDuVerrouMs).etat).toBe('autre');
    expect(etatDuVerrou(verrou, 'a', verrou.heartbeat + dureeDeVieDuVerrouMs + 1).etat).toBe('perime');
  });

  it.each(['', 'pas du JSON', 'null', '{}', '{"holder":"","heartbeat":"2026-10-03"}', '{"holder":"a","heartbeat":"hier"}'])('juge illisible « %s »', (texte) => {
    expect(analyserVerrou(versOctets(texte))).toBeNull();
  });

  it('un heartbeat très en avance sur notre horloge est périmé', () => {
    expect(etatDuVerrou({ ...verrou, heartbeat: verrou.heartbeat + 3_600_000 }, 'a', verrou.heartbeat).etat).toBe('perime');
    // Une petite avance d'horloge ne vole pas le verrou d'un appareil qui écrit.
    expect(etatDuVerrou({ ...verrou, heartbeat: verrou.heartbeat + 60_000 }, 'a', verrou.heartbeat).etat).toBe('autre');
  });
});

import { Transform } from '@tiptap/pm/transform';
import { describe, expect, it } from 'vitest';
import { documentDuCorps } from './apply';
import { ecrireMarkdown } from '../markdown/serialize';
import { remplacerMarque, retirerMarque } from './memo-marker';

const marque = '🎤 Mémo vocal du 25/11/2026 à 10:12:33';

function appliquer(corps: string, operation: (tr: Transform) => unknown): string {
  const tr = new Transform(documentDuCorps(corps));
  operation(tr);
  return ecrireMarkdown(tr.doc);
}

describe('marque d’un mémo vocal dans une tâche', () => {
  it('est remplacée par la transcription, sur une seule ligne, sans toucher aux autres tâches', () => {
    const avant = `- [ ] a\n  - [ ] ${marque}\n- [ ] b\n`;
    expect(appliquer(avant, (tr) => remplacerMarque(tr, marque, '- Appeler le médecin.\n\n- Demain matin.'))).toBe('- [ ] a\n  - [ ] Appeler le médecin. Demain matin.\n- [ ] b\n');
    expect(appliquer(`- [ ] courses ${marque}\n`, (tr) => remplacerMarque(tr, marque, 'du lait'))).toBe('- [ ] courses du lait\n');
  });

  it('ne fait rien si la marque n’y est plus', () => {
    const corps = '- [ ] a\n';
    expect(appliquer(corps, (tr) => remplacerMarque(tr, marque, 'x'))).toBe(corps);
  });

  it('se retire quand le mémo est jeté', () => {
    expect(appliquer(`- [ ] courses ${marque}\n`, (tr) => retirerMarque(tr, marque))).toBe('- [ ] courses\n');
    expect(appliquer(`- [ ] a\n- [ ] ${marque}\n`, (tr) => retirerMarque(tr, marque))).toBe('- [ ] a\n');
  });
});

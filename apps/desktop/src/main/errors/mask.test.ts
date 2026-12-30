import { describe, expect, it } from 'vitest';
import { masquer } from './mask';

describe('masquer', () => {
  it('retire le dossier personnel et les secrets', () => {
    const texte = masquer('ENOENT /home/personne/x.md motDePasse=abcd1234 "password": "efgh" Authorization: Bearer ijkl smb://qui:mnop@nas/partage');
    for (const fuite of ['personne', 'abcd1234', 'efgh', 'ijkl', 'mnop']) {
      expect(texte, fuite).not.toContain(fuite);
    }
    expect(texte).toContain('/home/****/x.md');
  });

  it('laisse un message ordinaire tel quel', () => {
    expect(masquer('Le mot de passe du NAS est à saisir. Sync : 12 ms')).toBe('Le mot de passe du NAS est à saisir. Sync : 12 ms');
  });
});

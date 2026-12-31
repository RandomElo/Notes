import { describe, expect, it } from 'vitest';
import { aSauvegarder, depuisSauvegarde, erreurDePhrase, hoteParDefaut } from './settings-backup';

const nas = { hote: hoteParDefaut, partage: 'home', dossierVault: 'Notes', utilisateur: 'demo' };

describe('sauvegarde des réglages', () => {
  it('refuse une phrase courte ou mal confirmée', () => {
    expect(erreurDePhrase('court', 'court')).not.toBeNull();
    expect(erreurDePhrase('a'.repeat(12), 'b'.repeat(12))).not.toBeNull();
    expect(erreurDePhrase('a'.repeat(12), 'a'.repeat(12))).toBeNull();
  });

  it('relit ce qui a été sauvegardé, sans mot de passe côté interface', () => {
    const sauvegardes = aSauvegarder(nas, '');
    expect(Object.keys(sauvegardes)).not.toContain('motDePasse');
    expect(depuisSauvegarde(sauvegardes)).toEqual({ nas, hoteTailscale: '' });
  });

  it('refuse une adresse invalide', () => {
    expect(depuisSauvegarde(aSauvegarder({ ...nas, hote: 'a/b' }, ''))).toBeNull();
    expect(depuisSauvegarde(aSauvegarder(nas, 'a\\b'))).toBeNull();
  });
});

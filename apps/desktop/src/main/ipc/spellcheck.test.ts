import { describe, expect, it, vi } from 'vitest';
import { creerHandlersCorrection } from './spellcheck';

function monter(adresse: string | null = 'http://serveur', fautes: unknown = []) {
  const correction = {
    etat: vi.fn(),
    installer: vi.fn(),
    annulerInstallation: vi.fn(),
    desinstaller: vi.fn(),
    relancer: vi.fn(),
    chercherMiseAJour: vi.fn(),
    adresse: () => adresse,
    signalerEchec: vi.fn(),
  };
  const contexte = vi.fn(() => {
    throw new Error('aucun vault');
  });
  const verifier = vi.fn(async () => fautes);
  const handlers = creerHandlersCorrection({ correction: correction as never, vault: { contexte } as never, enSerie: (tache) => tache(), verifier: verifier as never });
  return { handlers, correction, verifier };
}

describe('handlers correction', () => {
  it('ne vérifie rien si la demande est mal formée ou si la correction n’est pas prête', async () => {
    const pret = monter();
    expect(await pret.handlers.verifier({ texte: 1, exclus: [] })).toBeNull();
    expect(await pret.handlers.verifier({ texte: 'abc', exclus: [[2, 1]] })).toBeNull();
    expect(pret.verifier).not.toHaveBeenCalled();
    const absent = monter(null);
    expect(await absent.handlers.verifier({ texte: 'abc', exclus: [] })).toBeNull();
    expect(absent.correction.signalerEchec).not.toHaveBeenCalled();
  });

  it('signale l’échec quand le serveur ne répond pas, et seulement alors', async () => {
    const muet = monter('http://serveur', null);
    expect(await muet.handlers.verifier({ texte: 'abc', exclus: [] })).toBeNull();
    expect(muet.correction.signalerEchec).toHaveBeenCalledOnce();
    const sain = monter();
    expect(await sain.handlers.verifier({ texte: 'abc', exclus: [] })).toEqual([]);
    expect(sain.correction.signalerEchec).not.toHaveBeenCalled();
  });

  it('reste silencieux sans dossier des notes : listes vides', async () => {
    const { handlers } = monter();
    expect(await handlers.lireDictionnaire()).toEqual([]);
    expect(await handlers.ajouterAuDictionnaire({ mot: 'x' })).toEqual([]);
    expect(await handlers.ajouterAuDictionnaire({ mot: 4 })).toEqual([]);
    expect(await handlers.lireIgnores()).toEqual([]);
    expect(await handlers.ignorer({ regle: 'R', mot: 'x' })).toEqual([]);
    expect(await handlers.ignorer(null)).toEqual([]);
  });
});

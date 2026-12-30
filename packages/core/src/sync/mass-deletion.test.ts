import { describe, expect, it } from 'vitest';
import { MemoryLocalFs } from '../testing/memory-fs';
import { MemoryRemoteFs } from '../testing/memory-remote-fs';
import { versOctets } from '../fs/utf8';
import type { SyncAction } from './delta';
import { sha256 } from './hash';
import type { SyncIndex } from './index-store';
import { chercherSuppressionsEnMasse, videParLaCorbeille } from './mass-deletion';
import { releverDistant, releverLocal } from './scan';

const nomsDeFichiers = (nombre: number): string[] => Array.from({ length: nombre }, (_, i) => `f${String(i).padStart(2, '0')}.md`);

/** Un index de « connus » fichiers, dont les « manquants » premiers ont disparu du poste. */
async function monter(connus: number, manquants: number, cote: 'local' | 'distant' = 'local') {
  const noms = nomsDeFichiers(connus);
  const contenus = Object.fromEntries(noms.map((nom) => [nom, `contenu ${nom}\n`]));
  const local = MemoryLocalFs.depuis(contenus);
  const distant = MemoryRemoteFs.depuis(contenus);
  const index: SyncIndex = { fichiers: {}, dossiers: [] } as unknown as SyncIndex;
  for (const nom of noms) {
    const l = (await local.infos(nom))!;
    const d = (await distant.infos(nom))!;
    index.fichiers[nom] = {
      local: { modifieLe: l.modifieLe, taille: l.taille },
      distant: { modifieLe: d.modifieLe, taille: d.taille },
      hash: sha256(versOctets(contenus[nom]!)),
    };
  }
  const disparus = noms.slice(0, manquants);
  for (const nom of disparus) {
    if (cote === 'local') {
      await local.supprimer(nom);
    } else {
      distant.retirer(nom);
    }
  }
  const actions: SyncAction[] = disparus.map((chemin) => ({ type: cote === 'local' ? 'supprimerDistant' : 'supprimerLocal', chemin }));
  const chercher = async () => chercherSuppressionsEnMasse({ local, distant }, actions, index, (await releverLocal(local)).releve, await releverDistant(distant));
  return { local, distant, index, contenus, disparus, actions, chercher };
}

describe('chercherSuppressionsEnMasse : bornes', () => {
  it('laisse passer 9 suppressions, même si elles vident le dossier', async () => {
    expect(await (await monter(9, 9)).chercher()).toBeNull();
  });

  it('retient 10 suppressions sur 10', async () => {
    expect(await (await monter(10, 10)).chercher()).toEqual({ cote: 'local', manquants: 10, connus: 10 });
  });

  it('laisse passer exactement la moitié (10 sur 20), retient un de plus', async () => {
    expect(await (await monter(20, 10)).chercher()).toBeNull();
    expect(await (await monter(20, 11)).chercher()).toEqual({ cote: 'local', manquants: 11, connus: 20 });
  });

  it('désigne le NAS quand c’est lui qui a perdu les fichiers', async () => {
    expect(await (await monter(12, 11, 'distant')).chercher()).toEqual({ cote: 'distant', manquants: 11, connus: 12 });
  });

  it('ne compte pas les fichiers renommés : leur contenu existe toujours', async () => {
    const essai = await monter(12, 12);
    for (const nom of essai.disparus) {
      await essai.local.ecrireTexte(`renomme-${nom}`, essai.contenus[nom]!);
    }
    expect(await essai.chercher()).toBeNull();
  });

  it('compte encore les fichiers dont seule la taille se retrouve', async () => {
    const essai = await monter(12, 12);
    for (const nom of essai.disparus) {
      await essai.local.ecrireTexte(`autre-${nom}`, 'x'.repeat(essai.contenus[nom]!.length));
    }
    expect(await essai.chercher()).toMatchObject({ manquants: 12 });
  });
});

describe('videParLaCorbeille', () => {
  it('est faux avec un index vide, et faux quand les fichiers ne sont pas à la corbeille', async () => {
    const vide = await monter(0, 0);
    expect(await videParLaCorbeille(vide, vide.index)).toBe(false);
    const perdu = await monter(3, 3);
    expect(await videParLaCorbeille(perdu, perdu.index)).toBe(false);
  });
});

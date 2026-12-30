import type { Base, BaseConfig, BaseField } from '@notes/core';
import { corpsDuTexte } from '@notes/document';
import type { TableRow } from '@notes/document';
import type { Editor } from '@tiptap/react';
import { api } from '../../lib/ipc';
import type { ConversionPreview } from './BaseSettingsDialog';
import { analyserVersTableau, avecDescription, champDeDescription, compterLignes, nomDeDescription } from './database-conversion';

interface ModeSwitch {
  chemin: string;
  base: Base | null;
  sansPages: boolean;
  editeur: Editor | null;
  lignesDuTableau: readonly TableRow[];
  ecrireLignes: (nouvelles: readonly TableRow[], champs?: BaseField[]) => void;
  changerConfig: (config: BaseConfig) => Promise<boolean>;
  surCorbeille: (chemin: string) => Promise<boolean>;
  surArbreModifie: () => void;
}

/** Passage d'une base à l'autre mode : une page par ligne, ou toutes les lignes dans le tableau de sa page. */
export function changementDeMode({ chemin, base, sansPages, editeur, lignesDuTableau, ecrireLignes, changerConfig, surCorbeille, surArbreModifie }: ModeSwitch) {
  /** Ce que donnerait le passage à l'autre mode (fenêtre des paramètres). */
  const analyserConversion = async (): Promise<ConversionPreview | string> => {
    if (base === null) {
      return 'La base n’est pas lue.';
    }
    if (sansPages) {
      return { versTableau: false, lignes: compterLignes(lignesDuTableau) };
    }
    const resultat = await analyserVersTableau(base.lignes, champDeDescription(base.config), async (cheminDeLaLigne) => {
      const lu = await api.lirePage({ chemin: cheminDeLaLigne });
      return lu.ok ? lu.corps : null;
    });
    return {
      versTableau: true,
      lignes: compterLignes(resultat.converties.map(({ ligne }) => ligne)),
      restent: resultat.restent,
    };
  };

  /**
   * Passe la base dans l'autre mode. Vers « sans pages » : le tableau est écrit, puis la configuration, puis les
   * sous-pages converties vont à la corbeille. Vers « une page par ligne » : chaque ligne devient une sous-page avec
   * ses valeurs et sa Description pour texte, puis la configuration change. Rend le message d'erreur, ou null.
   */
  const convertir = async (): Promise<string | null> => {
    if (base === null || editeur === null || editeur.isDestroyed) {
      return 'La page n’est pas prête.';
    }
    const { config } = base;
    if (!sansPages) {
      const description = champDeDescription(config);
      const resultat = await analyserVersTableau(base.lignes, description, async (cheminDeLaLigne) => {
        const lu = await api.lirePage({ chemin: cheminDeLaLigne });
        return lu.ok ? lu.corps : null;
      });
      const nouvelle: BaseConfig = {
        ...avecDescription(config, description),
        repliees: [],
        lignes: 'tableau',
      };
      ecrireLignes(
        resultat.converties.map(({ ligne }) => ligne),
        nouvelle.champs,
      );
      if (!(await changerConfig(nouvelle))) {
        return 'La base n’a pas pu passer sans pages.';
      }
      for (const { chemin: cheminDeLaLigne } of resultat.converties) {
        await surCorbeille(cheminDeLaLigne);
      }
      surArbreModifie();
      return null;
    }
    const description = config.champs.find((champ) => champ.nom === nomDeDescription && champ.type === 'texte')?.nom ?? null;
    const creer = async (lignesACreer: readonly TableRow[], parent: string): Promise<void> => {
      for (const ligne of lignesACreer) {
        const creee = await api.creerPage({
          parent,
          titre: ligne.titre === '' ? 'Sans titre' : ligne.titre,
        });
        if (!creee.ok) {
          throw new Error(creee.erreur.message);
        }
        const page = creee.page.chemin;
        for (const [champ, valeur] of Object.entries(ligne.valeurs)) {
          if (champ !== description) {
            const ecrite = await api.changerValeurDeBase({
              base: chemin,
              ligne: page,
              champ,
              valeur,
            });
            if (!ecrite.ok) {
              throw new Error(ecrite.erreur.message);
            }
          }
        }
        const texte = description === null ? '' : (ligne.valeurs[description] ?? '');
        if (texte !== '') {
          const lu = await api.lirePage({ chemin: page });
          if (!lu.ok) {
            throw new Error(lu.erreur.message);
          }
          const enregistree = await api.enregistrerPage({
            chemin: page,
            corps: corpsDuTexte(texte),
            corpsDeBase: lu.corps,
          });
          if (!enregistree.ok) {
            throw new Error(enregistree.erreur.message);
          }
        }
        await creer(ligne.enfants, page);
      }
    };
    try {
      await creer(lignesDuTableau, chemin);
    } catch (probleme) {
      surArbreModifie();
      return `Conversion interrompue : ${probleme instanceof Error ? probleme.message : String(probleme)} Les pages déjà créées restent ; la base est toujours sans pages.`;
    }
    const { lignes: _lignes, ...sansMode } = config;
    const changee = await changerConfig({
      ...sansMode,
      champs: config.champs.filter((champ) => champ.nom !== description),
      repliees: [],
    });
    surArbreModifie();
    return changee ? null : 'Les pages sont créées, mais la base n’a pas changé de mode.';
  };

  return { analyserConversion, convertir };
}

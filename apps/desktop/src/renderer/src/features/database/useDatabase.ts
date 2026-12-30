import type { Base, BaseConfig, BaseField, BaseRow } from '@notes/core';
import { colonneDesPages, nomDeChampValide, nomDeChoixValide, separateurDeLigne, valeurPourLeChamp } from '@notes/core';
import { aplatirLignes, changerLigne, changerToutesLesValeurs, lireLignesDuTableau, tableauDeBase, tableauDesLignes } from '@notes/document';
import type { TableRow } from '@notes/document';
import type { DatabaseState } from '@notes/ui';
import type { Editor } from '@tiptap/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../lib/ipc';
import { mettreAJourLeTableau } from './database-extension';
import { avecChampRenomme, avecChoix, avecNouveauChoix, sansChamp } from './database-model';

/**
 * Les lignes d'une base sans pages, sous la forme des lignes d'une base à pages : « chemin » est la place de la
 * ligne dans l'arbre (« 0/2 »), « id » le chemin de ses titres, qui sert de clé à son repli.
 */
function versLignesDeBase(lignes: readonly TableRow[], parent = '', titres = ''): BaseRow[] {
  return lignes.map((ligne, rang) => {
    const chemin = parent === '' ? String(rang) : `${parent}/${rang}`;
    const cle = titres === '' ? ligne.titre : `${titres}${separateurDeLigne}${ligne.titre}`;
    return {
      id: cle,
      chemin,
      titre: ligne.titre,
      icone: null,
      valeurs: ligne.valeurs,
      enfants: versLignesDeBase(ligne.enfants, chemin, cle),
    };
  });
}

interface DatabaseSource {
  chemin: string;
  signatureDesLignes: string;
  etats: readonly DatabaseState[];
  lectureSeule: boolean;
  editeur: Editor | null;
}

/** La base d'une page : ses lignes, et tout ce qui l'écrit (sous-pages, ou tableau d'une base sans pages). */
export function useDatabase({ chemin, signatureDesLignes, etats, lectureSeule, editeur }: DatabaseSource) {
  const [base, definirBase] = useState<Base | null>(null);
  const [erreur, definirErreur] = useState<string | null>(null);
  // La dernière configuration demandée ou lue : deux clics rapprochés sur un en-tête partent bien l'un de l'autre.
  const derniereConfig = useRef<BaseConfig | null>(null);

  const recharger = useCallback(async (): Promise<void> => {
    const lue = await api.lireBase({ chemin });
    if (lue.ok) {
      derniereConfig.current = lue.config;
      definirBase({ config: lue.config, lignes: lue.lignes });
    } else {
      definirErreur(lue.erreur.message);
    }
  }, [chemin]);

  useEffect(() => {
    void recharger();
  }, [recharger, signatureDesLignes]);

  // Une valeur changée sur le téléphone arrive par la sync : la base se relit quand on revient à la fenêtre.
  useEffect(() => {
    const auRetour = (): void => void recharger();
    window.addEventListener('focus', auRetour);
    return () => window.removeEventListener('focus', auRetour);
  }, [recharger]);

  // Base sans pages : les lignes sont celles du tableau de la page, relues dans l'éditeur à chaque changement du document.
  const sansPages = base?.config.lignes === 'tableau';
  const [versionDuDocument, definirVersionDuDocument] = useState(0);
  useEffect(() => {
    if (!sansPages || editeur === null || editeur.isDestroyed) {
      return;
    }
    const suivre = (): void => definirVersionDuDocument((version) => version + 1);
    editeur.on('update', suivre);
    return () => {
      editeur.off('update', suivre);
    };
  }, [sansPages, editeur]);
  const lignesDuTableau = useMemo(
    () => (!sansPages || base === null || editeur === null || editeur.isDestroyed ? [] : lireLignesDuTableau(editeur.state.doc, base.config.champs)),
    // La version du document dit quand le relire.
    [sansPages, base, editeur, versionDuDocument],
  );
  const lignes = useMemo(() => (base === null ? [] : sansPages ? versLignesDeBase(lignesDuTableau) : base.lignes), [base, sansPages, lignesDuTableau]);

  // Lignes dont les sous-lignes sont repliées, par identifiant, gardées dans l'en-tête de la base. Dépliées sinon.
  const repliees = useMemo(() => new Set(base?.config.repliees ?? []), [base]);
  const nomsDEtats = useMemo(() => etats.map((etat) => etat.name), [etats]);
  // Lignes et sous-lignes à plat, chaque niveau trié à part, une sous-ligne juste sous sa ligne.
  const aPlat = useMemo(() => (base === null ? [] : aplatirLignes(lignes, base.config.champs, base.config.vue === 'liste' ? null : base.config.tri, nomsDEtats)), [base, lignes, nomsDEtats]);
  // Ce qui s'affiche : les sous-lignes d'une ligne repliée sont cachées.
  const visibles = useMemo(() => {
    let cachePlusProfondQue: number | null = null;
    return aPlat.filter(({ ligne, profondeur }) => {
      if (cachePlusProfondQue !== null && profondeur > cachePlusProfondQue) {
        return false;
      }
      cachePlusProfondQue = repliees.has(ligne.id) ? profondeur : null;
      return true;
    });
  }, [aPlat, repliees]);

  // Le tableau écrit dans la page suit la base : c'est lui qu'on lit hors de l'application.
  useEffect(() => {
    if (base !== null && !sansPages && editeur !== null && !editeur.isDestroyed && !lectureSeule) {
      mettreAJourLeTableau(
        editeur.view,
        tableauDeBase(
          base.config.champs,
          aPlat.map(({ ligne, profondeur }) => ({ ...ligne, profondeur })),
        ),
      );
    }
  }, [base, sansPages, aPlat, editeur, lectureSeule]);
  // Sans pages, le tableau est la source : il ne se refait que quand les champs changent (colonne ajoutée, retirée,
  // type changé), relu juste avant. Un renommage réécrit le tableau lui-même avant la configuration.
  const signatureDesChamps = JSON.stringify(base?.config.champs ?? []);
  useEffect(() => {
    if (base !== null && sansPages && editeur !== null && !editeur.isDestroyed && !lectureSeule) {
      mettreAJourLeTableau(editeur.view, tableauDesLignes(base.config.champs, lireLignesDuTableau(editeur.state.doc, base.config.champs)));
    }
    // Seuls les champs comptent ici.
  }, [signatureDesChamps, sansPages, editeur, lectureSeule]);

  /** Base sans pages : réécrit le tableau de la page avec ces lignes (et ces champs, pour un renommage). La page s'enregistre comme après une frappe. */
  const ecrireLignes = (nouvelles: readonly TableRow[], champs?: BaseField[]): void => {
    if (base !== null && editeur !== null && !editeur.isDestroyed) {
      definirRetrait(null);
      mettreAJourLeTableau(editeur.view, tableauDesLignes(champs ?? base.config.champs, nouvelles));
    }
  };

  // Base sans pages : une ligne retirée n'a pas de corbeille. Jusqu'au changement suivant, « Annuler » (ou Ctrl+Z
  // hors d'un champ de saisie) remet les lignes d'avant.
  const [retrait, definirRetrait] = useState<{
    titre: string;
    avant: readonly TableRow[];
  } | null>(null);
  const retirerLigne = (ligne: BaseRow): void => {
    const avant = lignesDuTableau;
    ecrireLignes(changerLigne(avant, ligne.chemin, () => null));
    definirRetrait({ titre: ligne.titre, avant });
  };
  const annulerRetrait = useRef<() => void>(() => undefined);
  annulerRetrait.current = () => {
    if (retrait !== null) {
      ecrireLignes(retrait.avant);
    }
  };
  useEffect(() => {
    if (retrait === null) {
      return;
    }
    const surTouche = (evenement: globalThis.KeyboardEvent): void => {
      const cible = evenement.target as HTMLElement | null;
      const enSaisie = cible !== null && (cible.isContentEditable || cible.tagName === 'INPUT' || cible.tagName === 'TEXTAREA');
      if ((evenement.ctrlKey || evenement.metaKey) && !evenement.shiftKey && evenement.key.toLowerCase() === 'z' && !enSaisie) {
        evenement.preventDefault();
        annulerRetrait.current();
      }
    };
    window.addEventListener('keydown', surTouche);
    return () => window.removeEventListener('keydown', surTouche);
  }, [retrait]);

  /** Lance une écriture, montre son refus, puis relit la base. */
  const ecrire = async (tache: () => Promise<{ ok: true } | { ok: false; erreur: { message: string } }>): Promise<boolean> => {
    const resultat = await tache();
    definirErreur(resultat.ok ? null : resultat.erreur.message);
    await recharger();
    return resultat.ok;
  };
  const changerConfig = (config: BaseConfig): Promise<boolean> => {
    derniereConfig.current = config;
    return ecrire(() => api.changerConfigDeBase({ chemin, config }));
  };
  const refuser = (message: string): Promise<boolean> => {
    definirErreur(message);
    return Promise.resolve(false);
  };

  /** Change une valeur : dans l'en-tête de la sous-page, ou, sans pages, dans le tableau (un choix nouveau s'ajoute à la liste du champ). */
  const changerValeur = async (ligne: BaseRow, champ: string, valeur: string): Promise<boolean> => {
    if (!sansPages || base === null) {
      return ecrire(() =>
        api.changerValeurDeBase({
          base: chemin,
          ligne: ligne.chemin,
          champ,
          valeur,
        }),
      );
    }
    const definition = base.config.champs.find((candidat) => candidat.nom === champ);
    const resultat = definition === undefined ? null : valeurPourLeChamp(definition.type, valeur);
    if (resultat === null || !resultat.ok) {
      return refuser(resultat?.message ?? `Le champ « ${champ} » n'existe plus.`);
    }
    definirErreur(null);
    ecrireLignes(
      changerLigne(lignesDuTableau, ligne.chemin, (actuelle) => {
        const { [champ]: _ancienne, ...autres } = actuelle.valeurs;
        return {
          ...actuelle,
          valeurs: resultat.valeur === null ? autres : { ...actuelle.valeurs, [champ]: resultat.valeur },
        };
      }),
    );
    if (definition?.type === 'choix' && resultat.valeur !== null && !(definition.choix ?? []).some((choix) => choix.nom === resultat.valeur)) {
      return changerConfig(avecNouveauChoix(base.config, champ, resultat.valeur));
    }
    return true;
  };

  /** Renomme un champ : dans les sous-pages, ou, sans pages, dans le tableau d'abord, puis dans la configuration. */
  const renommerChamp = async (ancien: string, nouveau: string): Promise<boolean> => {
    if (!sansPages || base === null) {
      return ecrire(() => api.renommerChampDeBase({ chemin, ancien, nouveau }));
    }
    const nom = nouveau.trim();
    if (nom === ancien) {
      return true;
    }
    if (!nomDeChampValide(nom) || base.config.champs.some((champ) => champ.nom === nom)) {
      return refuser(`« ${nom} » n'est pas un nom de champ possible (vide, trop long, « ${colonneDesPages} », avec | ou déjà pris).`);
    }
    const config = avecChampRenomme(base.config, ancien, nom);
    ecrireLignes(
      changerToutesLesValeurs(lignesDuTableau, (valeurs) => {
        const { [ancien]: valeur, ...autres } = valeurs;
        return valeur === undefined ? valeurs : { ...autres, [nom]: valeur };
      }),
      config.champs,
    );
    return changerConfig(config);
  };

  /** Renomme un choix d'un champ, partout : sous-pages, ou lignes du tableau. */
  const renommerChoix = async (champ: string, ancien: string, nouveau: string): Promise<boolean> => {
    if (!sansPages || base === null) {
      return ecrire(() => api.renommerChoixDeBase({ chemin, champ, ancien, nouveau }));
    }
    const nom = nouveau.trim();
    const definition = base.config.champs.find((candidat) => candidat.nom === champ);
    if (nom === ancien || definition === undefined) {
      return true;
    }
    if (!nomDeChoixValide(nom) || (definition.choix ?? []).some((choix) => choix.nom === nom)) {
      return refuser(`« ${nom} » n'est pas un choix possible (vide, trop long, avec | ou déjà dans la liste).`);
    }
    ecrireLignes(changerToutesLesValeurs(lignesDuTableau, (valeurs) => (valeurs[champ] === ancien ? { ...valeurs, [champ]: nom } : valeurs)));
    return changerConfig(avecChoix(base.config, champ, (liste) => liste.map((choix) => (choix.nom === ancien ? { ...choix, nom } : choix))));
  };

  /** Retire un choix d'un champ : de la liste, et des lignes qui l'avaient. */
  const retirerChoix = async (champ: string, nom: string): Promise<boolean> => {
    if (!sansPages || base === null) {
      return ecrire(() => api.retirerChoixDeBase({ chemin, champ, nom }));
    }
    ecrireLignes(
      changerToutesLesValeurs(lignesDuTableau, (valeurs) => {
        const { [champ]: valeur, ...autres } = valeurs;
        return valeur === nom ? autres : valeurs;
      }),
    );
    return changerConfig(avecChoix(base.config, champ, (liste) => liste.filter((choix) => choix.nom !== nom)));
  };

  /** Retire un champ. Sans pages, ses valeurs n'ont pas d'autre place que le tableau : on demande avant de les effacer. */
  const retirerChamp = (nom: string): void => {
    if (base === null) {
      return;
    }
    const aDesValeurs = sansPages && aPlat.some(({ ligne }) => (ligne.valeurs[nom] ?? '') !== '');
    if (aDesValeurs && !window.confirm(`Retirer la colonne « ${nom} » efface ses valeurs de toutes les lignes. Continuer ?`)) {
      return;
    }
    void changerConfig(sansChamp(base.config, nom));
  };

  /** Replie ou déplie une ligne : montré tout de suite, puis écrit dans l'en-tête (les lignes disparues en sortent). En lecture seule, montré seulement. */
  const changerRepli = (id: string, replier: boolean): void => {
    if (base === null || repliees.has(id) === replier) {
      return;
    }
    const existantes = new Set(aPlat.map(({ ligne }) => ligne.id));
    const nouvelle = {
      ...base.config,
      repliees: [...[...repliees].filter((autre) => autre !== id && existantes.has(autre)), ...(replier ? [id] : [])],
    };
    definirBase({ ...base, config: nouvelle });
    if (!lectureSeule) {
      void changerConfig(nouvelle);
    }
  };

  return { base, definirErreur, erreur, derniereConfig, recharger, sansPages, lignesDuTableau, repliees, aPlat, visibles, ecrireLignes, retrait, retirerLigne, annulerRetrait, changerConfig, changerValeur, renommerChamp, renommerChoix, retirerChoix, retirerChamp, changerRepli };
}

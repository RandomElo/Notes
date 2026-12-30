import type { BaseField, BaseRow } from '@notes/core';
import { colonneDesPages } from '@notes/core';
import { ajouterLigne, changerLigne } from '@notes/document';
import type { DatabaseState } from '@notes/ui';
import type { Editor } from '@tiptap/react';
import { useState } from 'react';
import type { KeyboardEvent } from 'react';
import { api } from '../../lib/ipc';
import { useDatabase } from './useDatabase';

export interface DatabaseViewProps {
  /** Dossier de la page de la base. */
  chemin: string;
  /** Change quand les sous-pages changent (ajout, renommage, déplacement) : la base se relit. */
  signatureDesLignes: string;
  /** États proposés par un champ « état », pris dans le thème. */
  etats: readonly DatabaseState[];
  lectureSeule: boolean;
  /** L'éditeur de la page : le tableau écrit dans la page y est tenu à jour. */
  editeur: Editor | null;
  surOuvrirPage: (id: string, nouvelOnglet: boolean) => void;
  /** Une ligne a été créée : l'arborescence se relit. */
  surArbreModifie: () => void;
  /** Met la sous-page d'une ligne à la corbeille (elle s'y restaure 30 jours). */
  surCorbeille: (chemin: string) => Promise<boolean>;
  /** La fenêtre « Paramètres de la base » est ouverte (depuis le menu « ⋮ » de la page). */
  parametresOuverts: boolean;
  surFermerParametres: () => void;
}

type Edition = { ligne: string; champ: string; texte: string };
type Menu = { x: number; y: number; genre: 'etat'; ligne: BaseRow; champ: string } | { x: number; y: number; genre: 'champ'; champ: BaseField };
/** Panneau ouvert : la liste d'une cellule « choix », ou les valeurs possibles d'un champ « choix » (relues dans la configuration). */
type Panneau = { x: number; y: number; genre: 'choix'; ligne: BaseRow; champ: string } | { x: number; y: number; genre: 'valeurs'; champ: string };
/** Ligne en cours de création : sous la base (parent null) ou sous une ligne (sous-ligne). */
type NouvelleLigne = { parent: string | null; titre: string };

/** Ce que les morceaux de la vue d'une base partagent : la base, ce qui est en cours de saisie, et les actions. */
export function useDatabaseController(props: DatabaseViewProps) {
  const { chemin, surArbreModifie } = props;
  const donnees = useDatabase(props);
  const { definirErreur, recharger, sansPages, lignesDuTableau, aPlat, ecrireLignes, changerValeur, changerRepli, base } = donnees;
  const [edition, definirEdition] = useState<Edition | null>(null);
  const [menu, definirMenu] = useState<Menu | null>(null);
  const [panneau, definirPanneau] = useState<Panneau | null>(null);
  const [renommage, definirRenommage] = useState<{
    ancien: string;
    texte: string;
  } | null>(null);
  const [nouveauChamp, definirNouveauChamp] = useState<{
    nom: string;
    type: BaseField['type'];
  } | null>(null);
  const [nouvelleLigne, definirNouvelleLigne] = useState<NouvelleLigne | null>(null);
  // Largeur d'une colonne pendant qu'on tire son bord : montrée tout de suite, écrite au lâcher.
  const [largeurEnCours, definirLargeurEnCours] = useState<{
    colonne: string;
    depart: number;
    largeurDeDepart: number;
    largeur: number;
  } | null>(null);

  const validerEdition = async (): Promise<void> => {
    if (edition === null) {
      return;
    }
    const ligne = aPlat.find((candidate) => candidate.ligne.chemin === edition.ligne)?.ligne;
    definirEdition(null);
    // Sans pages, le titre d'une ligne se modifie comme une valeur.
    if (ligne !== undefined && edition.champ === colonneDesPages) {
      if (edition.texte.trim() !== '' && edition.texte.trim() !== ligne.titre) {
        ecrireLignes(
          changerLigne(lignesDuTableau, ligne.chemin, (actuelle) => ({
            ...actuelle,
            titre: edition.texte.trim(),
          })),
        );
      }
      return;
    }
    if (ligne !== undefined && (ligne.valeurs[edition.champ] ?? '') !== edition.texte.trim()) {
      await changerValeur(ligne, edition.champ, edition.texte);
    }
  };
  const toucheDEdition = (evenement: KeyboardEvent<HTMLInputElement>): void => {
    if (evenement.key === 'Enter') {
      evenement.preventDefault();
      void validerEdition();
    } else if (evenement.key === 'Escape') {
      evenement.preventDefault();
      evenement.stopPropagation();
      definirEdition(null);
    }
  };

  const creerLigne = async ({ titre, parent }: NouvelleLigne): Promise<void> => {
    // En liste, Entrée rouvre aussitôt un champ pour la ligne suivante (Entrée sur un champ vide le ferme) : on peut taper sans attendre la création.
    definirNouvelleLigne(titre.trim() !== '' && base?.config.vue === 'liste' ? { parent, titre: '' } : null);
    if (titre.trim() === '') {
      return;
    }
    // La ligne qui reçoit une sous-ligne se déplie.
    const ligneParente = aPlat.find(({ ligne }) => ligne.chemin === parent)?.ligne;
    if (ligneParente !== undefined) {
      changerRepli(ligneParente.id, false);
    }
    if (sansPages) {
      ecrireLignes(ajouterLigne(lignesDuTableau, parent, titre));
      return;
    }
    const resultat = await api.creerPage({
      parent: parent ?? chemin,
      titre: titre.trim(),
    });
    definirErreur(resultat.ok ? null : resultat.erreur.message);
    surArbreModifie();
    await recharger();
  };

  return { ...props, ...donnees, edition, definirEdition, menu, definirMenu, panneau, definirPanneau, renommage, definirRenommage, nouveauChamp, definirNouveauChamp, nouvelleLigne, definirNouvelleLigne, largeurEnCours, definirLargeurEnCours, validerEdition, toucheDEdition, creerLigne };
}

export type DatabaseController = ReturnType<typeof useDatabaseController>;

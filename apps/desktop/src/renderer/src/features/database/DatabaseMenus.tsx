import type { BaseConfig } from '@notes/core';
import { Check, List, Pencil, Plus, Shapes, Trash2 } from 'lucide-react';
import { ContextMenu } from '../sidebar/ContextMenu';
import { ChoiceEditor } from './ChoiceEditor';
import { ChoicePicker } from './ChoicePicker';
import { avecChoixDeplace, avecCouleurDeChoix, avecNouveauChoix, avecType, typesDeChamp } from './database-model';
import type { DatabaseController } from './useDatabaseController';

/** Menu d'une cellule « état » ou d'un champ, et panneaux des champs « choix ». */
export function DatabaseMenus({ vue, config }: { vue: DatabaseController; config: BaseConfig }) {
  const { menu, definirMenu, panneau, definirPanneau, etats, changerValeur, definirRenommage, changerConfig, aPlat, retirerChamp, renommerChoix, retirerChoix } = vue;
  return (
    <>
      {menu !== null && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          elements={
            menu.genre === 'etat'
              ? [
                  ...etats.map((etat) => ({
                    libelle: etat.name,
                    icone: menu.ligne.valeurs[menu.champ] === etat.name ? Check : Plus,
                    action: () => void changerValeur(menu.ligne, menu.champ, etat.name),
                  })),
                  {
                    libelle: 'Aucun',
                    icone: Trash2,
                    action: () => void changerValeur(menu.ligne, menu.champ, ''),
                  },
                ]
              : [
                  {
                    libelle: 'Renommer',
                    icone: Pencil,
                    action: () =>
                      definirRenommage({
                        ancien: menu.champ.nom,
                        texte: menu.champ.nom,
                      }),
                  },
                  ...(menu.champ.type === 'choix'
                    ? [
                        {
                          libelle: 'Valeurs possibles…',
                          icone: List,
                          action: () =>
                            definirPanneau({
                              x: menu.x,
                              y: menu.y,
                              genre: 'valeurs',
                              champ: menu.champ.nom,
                            }),
                        },
                      ]
                    : []),
                  // Changer le type ne touche pas aux valeurs écrites : elles s'affichent selon le nouveau type.
                  ...typesDeChamp
                    .filter(({ type }) => type !== menu.champ.type)
                    .map(({ type, libelle }) => ({
                      libelle: `Type : ${libelle}`,
                      icone: Shapes,
                      action: () =>
                        void changerConfig(
                          avecType(
                            config,
                            menu.champ.nom,
                            type,
                            aPlat.map(({ ligne }) => ligne.valeurs[menu.champ.nom] ?? ''),
                          ),
                        ),
                    })),
                  {
                    libelle: 'Retirer le champ',
                    icone: Trash2,
                    action: () => retirerChamp(menu.champ.nom),
                  },
                ]
          }
          surFermeture={() => definirMenu(null)}
        />
      )}
      {panneau !== null &&
        (() => {
          const champ = config.champs.find((candidat) => candidat.nom === panneau.champ && candidat.type === 'choix');
          if (champ === undefined) {
            return null;
          }
          const fermer = (): void => definirPanneau(null);
          return panneau.genre === 'choix' ? (
            <ChoicePicker
              x={panneau.x}
              y={panneau.y}
              champ={champ}
              ligne={panneau.ligne.titre}
              actuelle={panneau.ligne.valeurs[champ.nom] ?? ''}
              surChoix={(valeur) => void changerValeur(panneau.ligne, champ.nom, valeur)}
              surFermeture={fermer}
            />
          ) : (
            <ChoiceEditor
              x={panneau.x}
              y={panneau.y}
              champ={champ}
              surAjouter={(nom) => void changerConfig(avecNouveauChoix(config, champ.nom, nom))}
              surRenommer={(ancien, nouveau) => void renommerChoix(champ.nom, ancien, nouveau)}
              surRetirer={(nom) => void retirerChoix(champ.nom, nom)}
              surCouleur={(nom, couleur) => void changerConfig(avecCouleurDeChoix(config, champ.nom, nom, couleur))}
              surDeplacer={(nom, pas) => void changerConfig(avecChoixDeplace(config, champ.nom, nom, pas))}
              surFermeture={fermer}
            />
          );
        })()}
    </>
  );
}

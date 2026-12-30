import type { BaseConfig, BaseField } from '@notes/core';
import { ArrowDown, ArrowUp, EllipsisVertical } from 'lucide-react';
import type { PointerEvent } from 'react';
import { avecLargeur, triSuivant } from './database-model';
import { cellule } from './database-styles';
import type { DatabaseController } from './useDatabaseController';

/** En-tête d'une colonne : tri d'un clic, actions du champ, bord à tirer pour la largeur. `champ` est null pour les titres. */
export function ColumnHeader({ vue, config, nom, champ }: { vue: DatabaseController; config: BaseConfig; nom: string; champ: BaseField | null }) {
  const { largeurEnCours, definirLargeurEnCours, changerConfig, lectureSeule, renommage, definirRenommage, renommerChamp, derniereConfig, definirMenu } = vue;
  const tirer = (colonne: string) => ({
    onPointerDown: (evenement: PointerEvent<HTMLDivElement>) => {
      evenement.preventDefault();
      evenement.currentTarget.setPointerCapture(evenement.pointerId);
      const largeur = evenement.currentTarget.parentElement?.getBoundingClientRect().width ?? 120;
      definirLargeurEnCours({
        colonne,
        depart: evenement.clientX,
        largeurDeDepart: largeur,
        largeur,
      });
    },
    onPointerMove: (evenement: PointerEvent<HTMLDivElement>) => {
      if (largeurEnCours?.colonne === colonne) {
        definirLargeurEnCours({
          ...largeurEnCours,
          largeur: avecLargeur(config, colonne, largeurEnCours.largeurDeDepart + evenement.clientX - largeurEnCours.depart).largeurs[colonne]!,
        });
      }
    },
    onPointerUp: () => {
      if (largeurEnCours?.colonne === colonne) {
        definirLargeurEnCours(null);
        void changerConfig(avecLargeur(config, colonne, largeurEnCours.largeur));
      }
    },
    // Double-clic : la colonne reprend la place qui reste.
    onDoubleClick: () => {
      const { [colonne]: _largeur, ...largeurs } = config.largeurs;
      void changerConfig({ ...config, largeurs });
    },
  });

  const trie = config.tri?.champ === nom ? config.tri.sens : null;
  return (
    <th scope="col" className={`${cellule} relative bg-(--tableau-entete) text-left font-semibold`}>
      {!lectureSeule && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label={`Largeur de la colonne ${nom}`}
          title="Tirer pour régler la largeur, double-clic pour la rendre automatique"
          {...tirer(nom)}
          className="hover:bg-accent/40 active:bg-accent/60 absolute inset-y-0 -right-1 z-10 w-2 cursor-col-resize touch-none"
        />
      )}
      {renommage !== null && champ !== null && renommage.ancien === champ.nom ? (
        <input
          autoFocus
          aria-label={`Nouveau nom du champ ${champ.nom}`}
          value={renommage.texte}
          onChange={(evenement) => definirRenommage({ ...renommage, texte: evenement.target.value })}
          onBlur={() => definirRenommage(null)}
          onKeyDown={(evenement) => {
            if (evenement.key === 'Enter') {
              evenement.preventDefault();
              const { ancien, texte } = renommage;
              definirRenommage(null);
              void renommerChamp(ancien, texte);
            } else if (evenement.key === 'Escape') {
              evenement.stopPropagation();
              definirRenommage(null);
            }
          }}
          className="bg-fond w-full rounded px-1 outline-0"
        />
      ) : (
        <span className="flex items-center gap-1">
          <button
            type="button"
            disabled={lectureSeule}
            onClick={() => {
              const actuelle = derniereConfig.current ?? config;
              void changerConfig({ ...actuelle, tri: triSuivant(actuelle.tri, nom) });
            }}
            title={trie === null ? 'Trier' : trie === 'croissant' ? 'Trié, croissant : cliquer pour décroissant' : 'Trié, décroissant : cliquer pour ne plus trier'}
            className="hover:bg-texte/10 focus-visible:bg-texte/20 flex min-w-0 flex-1 items-center gap-1 rounded px-1 text-left outline-0"
          >
            <span className="truncate">{nom}</span>
            {trie === 'croissant' && <ArrowUp className="text-accent size-3.5 shrink-0" aria-label="croissant" />}
            {trie === 'decroissant' && <ArrowDown className="text-accent size-3.5 shrink-0" aria-label="décroissant" />}
          </button>
          {champ !== null && !lectureSeule && (
            <button
              type="button"
              aria-label={`Actions du champ ${champ.nom}`}
              onClick={(evenement) =>
                definirMenu({
                  x: evenement.clientX,
                  y: evenement.clientY,
                  genre: 'champ',
                  champ,
                })
              }
              className="text-discret hover:bg-texte/10 hover:text-texte focus-visible:bg-texte/20 flex size-5 shrink-0 items-center justify-center rounded outline-0"
            >
              <EllipsisVertical className="size-3.5" aria-hidden="true" />
            </button>
          )}
        </span>
      )}
    </th>
  );
}

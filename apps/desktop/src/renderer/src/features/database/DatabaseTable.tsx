import type { BaseConfig } from '@notes/core';
import { colonneDesPages } from '@notes/core';
import { Plus } from 'lucide-react';
import { Fragment } from 'react';
import { ColumnHeader } from './ColumnHeader';
import { DatabaseCell } from './DatabaseCell';
import { largeurParDefaut } from './database-model';
import { cellule, celluleCorps } from './database-styles';
import { NewRowInput } from './NewRowInput';
import { RowTitle } from './RowTitle';
import type { DatabaseController } from './useDatabaseController';

/** La base en tableau : une ligne par sous-page, une colonne par champ. */
export function DatabaseTable({ vue, config }: { vue: DatabaseController; config: BaseConfig }) {
  const { largeurEnCours, lectureSeule, visibles, nouvelleLigne, definirNouveauChamp } = vue;
  const largeurDe = (colonne: string): number | undefined => (largeurEnCours?.colonne === colonne ? largeurEnCours.largeur : config.largeurs[colonne]);
  return (
      <div className="overflow-x-auto">
        {/* Largeurs fixes : un titre très long est rogné au lieu de pousser les autres colonnes hors de la vue. */}
        <table className="w-full table-fixed border-collapse">
          <colgroup>
            {[colonneDesPages, ...config.champs.map((champ) => champ.nom)].map((colonne) => {
              const champ = config.champs.find((candidat) => candidat.nom === colonne);
              const largeur = largeurDe(colonne) ?? (champ === undefined ? undefined : largeurParDefaut(champ.type));
              return <col key={colonne} style={largeur === undefined ? undefined : { width: `${largeur}px` }} />;
            })}
            {!lectureSeule && <col style={{ width: '2rem' }} />}
          </colgroup>
          <thead>
            <tr>
              <ColumnHeader vue={vue} config={config} nom={colonneDesPages} champ={null} />
              {config.champs.map((champ) => (
                <ColumnHeader key={champ.nom} vue={vue} config={config} nom={champ.nom} champ={champ} />
              ))}
              {!lectureSeule && (
                <th scope="col" className="w-8 p-0">
                  <button
                    type="button"
                    aria-label="Nouvelle colonne"
                    title="Nouvelle colonne"
                    onClick={() => definirNouveauChamp({ nom: '', type: 'texte' })}
                    className="text-discret hover:bg-texte/10 hover:text-texte focus-visible:bg-texte/20 mx-auto flex size-7 items-center justify-center rounded outline-0"
                  >
                    <Plus className="size-4" aria-hidden="true" />
                  </button>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {visibles.map(({ ligne, profondeur }) => (
              <Fragment key={ligne.chemin}>
                <tr className="group/ligne">
                  <td className={celluleCorps}><RowTitle vue={vue} ligne={ligne} profondeur={profondeur} /></td>
                  {config.champs.map((champ) => (
                    <td key={champ.nom} className={celluleCorps}>
                      <DatabaseCell vue={vue} ligne={ligne} champ={champ} />
                    </td>
                  ))}
                  {!lectureSeule && <td aria-hidden="true" />}
                </tr>
                {nouvelleLigne !== null && nouvelleLigne.parent === ligne.chemin && (
                  <tr>
                    <td colSpan={config.champs.length + 1} className={cellule}>
                      <div
                        style={{
                          paddingLeft: `${(profondeur + 1) * 1.25 + 1.5}rem`,
                        }}
                      >
                        <NewRowInput vue={vue} saisie={nouvelleLigne} />
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
  );
}

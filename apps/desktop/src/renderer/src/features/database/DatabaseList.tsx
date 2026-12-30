import type { BaseConfig } from '@notes/core';
import { DatabaseListCell } from './DatabaseCell';
import { champDeLaCase, ligneCochee, valeurDeLaCase } from './database-model';
import { NewRowInput } from './NewRowInput';
import { RowTitle } from './RowTitle';
import type { DatabaseController } from './useDatabaseController';

/** La base en liste : une case liée à un champ, les étiquettes à droite, les autres valeurs sous le titre. */
export function DatabaseList({ vue, config }: { vue: DatabaseController; config: BaseConfig }) {
  const { visibles, etats, lectureSeule, changerValeur, nouvelleLigne } = vue;
  return (
      <ul aria-label="Lignes de la base" className="space-y-0.5">
        {visibles.map(({ ligne, profondeur }) => {
          const champDeCase = champDeLaCase(config);
          const restants = config.champs.filter((champ) => champ.nom !== champDeCase?.nom);
          const etiquettes = restants.filter((champ) => champ.type === 'etat' || champ.type === 'choix');
          const autres = restants.filter((champ) => champ.type !== 'etat' && champ.type !== 'choix');
          const cochee = champDeCase !== null && ligneCochee(champDeCase, ligne.valeurs[champDeCase.nom] ?? '', etats);
          return (
            <li key={ligne.chemin}>
              <div className={`group/ligne rounded py-1 ${cochee ? 'opacity-60' : ''}`}>
                <div className="flex items-start gap-3">
                  <div className={`min-w-0 flex-1 ${cochee ? 'line-through' : ''}`}>
                    <RowTitle
                      vue={vue}
                      ligne={ligne}
                      profondeur={profondeur}
                      avant={champDeCase === null ? null : (
                        <input
                          type="checkbox"
                          aria-label={`${ligne.titre} : fait`}
                          checked={cochee}
                          disabled={lectureSeule}
                          onChange={(evenement) => void changerValeur(ligne, champDeCase.nom, valeurDeLaCase(champDeCase, evenement.target.checked, etats))}
                          className="accent-accent mt-0.5 size-4 shrink-0 cursor-pointer"
                        />
                      )}
                    />
                  </div>
                  {/* Les étiquettes (états et choix) sont à droite du titre, sur sa ligne. */}
                  <div className="flex max-w-[45%] shrink-0 flex-wrap items-start justify-end gap-x-1 gap-y-0.5">{etiquettes.map((champ) => <DatabaseListCell key={champ.nom} vue={vue} ligne={ligne} champ={champ} />)}</div>
                </div>
                {autres.length > 0 && (
                  <div className="mt-0.5 flex flex-wrap items-start gap-x-2 gap-y-0.5" style={{ paddingLeft: `${profondeur * 1.25 + (champDeCase === null ? 1.5 : 2.75)}rem` }}>
                    {autres.map((champ) => <DatabaseListCell key={champ.nom} vue={vue} ligne={ligne} champ={champ} />)}
                  </div>
                )}
              </div>
              {nouvelleLigne !== null && nouvelleLigne.parent === ligne.chemin && <div style={{ paddingLeft: `${(profondeur + 1) * 1.25 + 1.5}rem` }}><NewRowInput vue={vue} saisie={nouvelleLigne} /></div>}
            </li>
          );
        })}
      </ul>
  );
}

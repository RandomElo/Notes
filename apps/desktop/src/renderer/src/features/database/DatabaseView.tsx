import { FileText, Undo2 } from 'lucide-react';
import { PageIcon } from '../page-icon/PageIcon';
import { BaseSettingsDialog } from './BaseSettingsDialog';
import { DatabaseFooter } from './DatabaseFooter';
import { DatabaseList } from './DatabaseList';
import { DatabaseMenus } from './DatabaseMenus';
import { DatabaseTable } from './DatabaseTable';
import { changementDeMode } from './database-mode-switch';
import { avecChamp, avecChampDeplace, avecType } from './database-model';
import { useDatabaseController } from './useDatabaseController';
import type { DatabaseViewProps } from './useDatabaseController';

/**
 * Vue d'une base de données (docs/spec/base-de-donnees.md), au-dessus du texte de sa page : une ligne par
 * sous-page, ses sous-pages en sous-lignes repliables, une colonne par champ. Un clic sur l'en-tête trie, un
 * clic dans une cellule la modifie (l'état dans sa liste, la case d'un clic). Chaque changement s'écrit dans
 * l'en-tête de la sous-page, puis le tableau écrit dans la page est refait.
 */
export function DatabaseView(props: DatabaseViewProps) {
  const vue = useDatabaseController(props);
  const { base, erreur, lectureSeule, retrait, annulerRetrait, sansPages, aPlat, changerConfig, renommerChamp, retirerChamp, definirPanneau, parametresOuverts, surFermerParametres, surOuvrirPage } = vue;
  if (base === null) {
    return erreur === null ? null : (
      <p role="alert" className="bg-erreur/10 mb-4 rounded-md p-3 text-sm">
        Cette base n'a pas pu être lue : {erreur}
      </p>
    );
  }
  const { config } = base;
  const { analyserConversion, convertir } = changementDeMode(vue);

  return (
    <section aria-label="Base de données" className="mb-6 text-sm">
      {config.vue === 'liste' ? <DatabaseList vue={vue} config={config} /> : <DatabaseTable vue={vue} config={config} />}
      {!lectureSeule && <DatabaseFooter vue={vue} config={config} />}
      {retrait !== null && (
        <p role="status" className="bg-texte/5 mt-2 flex items-center gap-2 rounded-md px-3 py-1.5">
          <span className="min-w-0 flex-1 truncate">Ligne « {retrait.titre} » retirée.</span>
          <button type="button" title="Annuler (Ctrl+Z)" onClick={() => annulerRetrait.current()} className="hover:bg-texte/10 focus-visible:bg-texte/20 inline-flex items-center gap-1 rounded px-2 py-0.5 outline-0">
            <Undo2 className="size-4" aria-hidden="true" />
            Annuler
          </button>
        </p>
      )}
      {erreur !== null && (
        <p role="alert" className="text-erreur mt-2">
          {erreur}
        </p>
      )}
      <DatabaseMenus vue={vue} config={config} />
      {sansPages && base.lignes.length > 0 && (
        <div className="mt-3">
          <p className="text-discret text-xs">Pages de la base (leur texte ne tient pas dans une ligne) :</p>
          <div className="mt-1 flex flex-wrap gap-1">
            {base.lignes.map((page) => (
              <button
                key={page.id}
                type="button"
                onClick={(evenement) => surOuvrirPage(page.id, evenement.button === 1 || !(evenement.ctrlKey || evenement.metaKey))}
                className="hover:bg-texte/10 focus-visible:bg-texte/20 inline-flex items-center gap-1.5 rounded px-2 py-1 outline-0"
              >
                <PageIcon icone={page.icone} chemin={page.chemin} defaut={<FileText className="size-[1em] shrink-0" />} className="text-discret" />
                {page.titre}
              </button>
            ))}
          </div>
        </div>
      )}
      {parametresOuverts && !lectureSeule && (
        <BaseSettingsDialog
          config={config}
          surRenommerChamp={renommerChamp}
          surType={(nom, type) =>
            void changerConfig(
              avecType(
                config,
                nom,
                type,
                aPlat.map(({ ligne }) => ligne.valeurs[nom] ?? ''),
              ),
            )
          }
          surRetirerChamp={retirerChamp}
          surDeplacerChamp={(nom, pas) => void changerConfig(avecChampDeplace(config, nom, pas))}
          surAjouterChamp={(nom, type) => void changerConfig(avecChamp(config, nom, type))}
          surValeursPossibles={(nom, x, y) => definirPanneau({ x, y, genre: 'valeurs', champ: nom })}
          vue={config.vue === 'liste' ? 'liste' : 'tableau'}
          surVue={(vue) => {
            const { vue: _vue, ...autres } = config;
            void changerConfig(vue === 'liste' ? { ...autres, vue } : autres);
          }}
          analyserConversion={analyserConversion}
          convertir={convertir}
          surFermeture={surFermerParametres}
        />
      )}
    </section>
  );
}

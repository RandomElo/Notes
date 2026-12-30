import type { BaseRow } from '@notes/core';
import { colonneDesPages } from '@notes/core';
import { ChevronRight, FileText, Plus, Trash2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { PageIcon } from '../page-icon/PageIcon';
import { boutonDeLigne } from './database-styles';
import type { DatabaseController } from './useDatabaseController';

interface RowTitleProps {
  vue: DatabaseController;
  ligne: BaseRow;
  profondeur: number;
  /** Se met entre la flèche et le titre. */
  avant?: ReactNode;
}

/** Le titre d'une ligne et ses boutons (déplier, sous-ligne, retirer), décalé selon la profondeur. */
export function RowTitle({ vue, ligne, profondeur, avant = null }: RowTitleProps) {
  const { repliees, changerRepli, sansPages, edition, definirEdition, validerEdition, toucheDEdition, lectureSeule, surOuvrirPage, definirNouvelleLigne, retirerLigne, surCorbeille, recharger } = vue;
  return (
    <div className="flex items-start gap-1" style={{ paddingLeft: `${profondeur * 1.25}rem` }}>
      {ligne.enfants.length > 0 ? (
        <button
          type="button"
          aria-label={`${repliees.has(ligne.id) ? 'Déplier' : 'Replier'} les sous-lignes de ${ligne.titre}`}
          aria-expanded={!repliees.has(ligne.id)}
          onClick={() => changerRepli(ligne.id, !repliees.has(ligne.id))}
          className="text-discret hover:bg-texte/10 hover:text-texte focus-visible:bg-texte/20 flex size-5 shrink-0 items-center justify-center rounded outline-0"
        >
          <ChevronRight className={`size-3.5 transition-transform ${repliees.has(ligne.id) ? '' : 'rotate-90'}`} aria-hidden="true" />
        </button>
      ) : (
        <span className="size-5 shrink-0" aria-hidden="true" />
      )}
      {avant}
      {sansPages && edition?.ligne === ligne.chemin && edition.champ === colonneDesPages ? (
        <input
          autoFocus
          aria-label={`Titre de la ligne ${ligne.titre}`}
          value={edition.texte}
          onChange={(evenement) => definirEdition({ ...edition, texte: evenement.target.value })}
          onBlur={() => void validerEdition()}
          onKeyDown={toucheDEdition}
          className="bg-fond w-full min-w-0 rounded px-1 font-medium outline-0"
        />
      ) : sansPages ? (
        <button
          type="button"
          disabled={lectureSeule}
          title="Modifier le titre"
          onClick={() =>
            definirEdition({
              ligne: ligne.chemin,
              champ: colonneDesPages,
              texte: ligne.titre,
            })
          }
          className="hover:bg-texte/10 focus-visible:bg-texte/20 flex w-full min-w-0 items-start rounded px-1 text-left font-medium outline-0"
        >
          <span className="min-w-0 break-words">{ligne.titre}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={(evenement) => surOuvrirPage(ligne.id, evenement.button === 1 || !(evenement.ctrlKey || evenement.metaKey))}
          className="hover:bg-texte/10 focus-visible:bg-texte/20 flex w-full min-w-0 items-start gap-1.5 rounded px-1 text-left font-medium outline-0"
        >
          <PageIcon icone={ligne.icone} chemin={ligne.chemin} defaut={<FileText className="size-[1em] shrink-0" />} className="text-discret mt-[0.25em]" />
          <span className="min-w-0 break-words">{ligne.titre}</span>
        </button>
      )}
      {!lectureSeule && (
        <button type="button" aria-label={`Ajouter une sous-ligne à ${ligne.titre}`} title="Ajouter une sous-ligne" onClick={() => definirNouvelleLigne({ parent: ligne.chemin, titre: '' })} className={boutonDeLigne}>
          <Plus className="size-3.5" aria-hidden="true" />
        </button>
      )}
      {!lectureSeule && (
        <button
          type="button"
          aria-label={sansPages ? `Retirer la ligne ${ligne.titre}` : `Mettre la ligne ${ligne.titre} à la corbeille`}
          title={sansPages ? 'Retirer la ligne et ses sous-lignes' : "Mettre la ligne à la corbeille (sa page s'y restaure pendant 30 jours)"}
          onClick={() => (sansPages ? retirerLigne(ligne) : void surCorbeille(ligne.chemin).then(() => recharger()))}
          className={boutonDeLigne}
        >
          <Trash2 className="size-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

import type { BaseField, BaseRow } from '@notes/core';
import { valeurAffichee } from '@notes/document';
import { ChoicePill } from './ChoicePicker';
import { couleurDEtat } from './database-model';
import type { DatabaseController } from './useDatabaseController';

interface CellProps {
  vue: DatabaseController;
  ligne: BaseRow;
  champ: BaseField;
}

/** La valeur d'un champ d'une ligne, modifiable selon son type. */
export function DatabaseCell({ vue, ligne, champ }: CellProps) {
  const { edition, definirEdition, validerEdition, toucheDEdition, lectureSeule, changerValeur, definirMenu, definirPanneau, etats } = vue;
  const brute = ligne.valeurs[champ.nom] ?? '';
  const enEdition = edition?.ligne === ligne.chemin && edition.champ === champ.nom;
  if (enEdition) {
    return (
      <input
        autoFocus
        aria-label={`${champ.nom} de ${ligne.titre}`}
        type={champ.type === 'courriel' ? 'email' : 'text'}
        inputMode={champ.type === 'nombre' ? 'decimal' : undefined}
        value={edition.texte}
        onChange={(evenement) => definirEdition({ ...edition, texte: evenement.target.value })}
        onBlur={() => void validerEdition()}
        onKeyDown={toucheDEdition}
        className="bg-fond w-full rounded px-1 outline-0"
      />
    );
  }
  switch (champ.type) {
    case 'case':
      return (
        <input
          type="checkbox"
          aria-label={`${champ.nom} de ${ligne.titre}`}
          checked={brute === 'true'}
          disabled={lectureSeule}
          onChange={(evenement) => void changerValeur(ligne, champ.nom, String(evenement.target.checked))}
          className="accent-accent size-4 cursor-pointer"
        />
      );
    case 'etat':
      return (
        <button
          type="button"
          disabled={lectureSeule}
          aria-label={`${champ.nom} de ${ligne.titre} : ${brute === '' ? 'aucun' : brute}`}
          onClick={(evenement) =>
            definirMenu({
              x: evenement.clientX,
              y: evenement.clientY,
              genre: 'etat',
              ligne,
              champ: champ.nom,
            })
          }
          className="hover:bg-texte/10 focus-visible:bg-texte/20 flex min-h-6 w-full items-center rounded px-1 text-left outline-0"
        >
          {brute !== '' && (
            <span
              className="max-w-full truncate rounded-full px-2 py-0.5 text-xs font-medium"
              style={{
                backgroundColor: `color-mix(in srgb, ${couleurDEtat(etats, brute)} 25%, transparent)`,
                color: couleurDEtat(etats, brute),
              }}
            >
              {brute}
            </span>
          )}
        </button>
      );
    case 'choix':
      return (
        <button
          type="button"
          disabled={lectureSeule}
          aria-label={`${champ.nom} de ${ligne.titre} : ${brute === '' ? 'aucun' : brute}`}
          onClick={(evenement) =>
            definirPanneau({
              x: evenement.clientX,
              y: evenement.clientY,
              genre: 'choix',
              ligne,
              champ: champ.nom,
            })
          }
          className="hover:bg-texte/10 focus-visible:bg-texte/20 flex min-h-6 w-full items-center rounded px-1 text-left outline-0"
        >
          {brute !== '' && <ChoicePill champ={champ} valeur={brute} />}
        </button>
      );
    default:
      return (
        <button
          type="button"
          disabled={lectureSeule}
          aria-label={`${champ.nom} de ${ligne.titre}${brute === '' ? '' : ` : ${brute}`}`}
          onClick={() =>
            definirEdition({
              ligne: ligne.chemin,
              champ: champ.nom,
              texte: brute,
            })
          }
          className={`hover:bg-texte/10 focus-visible:bg-texte/20 block min-h-6 w-full truncate rounded px-1 text-left outline-0 ${champ.type === 'nombre' ? 'text-right tabular-nums' : ''}`}
        >
          {champ.type === 'courriel' && brute !== '' ? <span className="text-accent">{brute}</span> : valeurAffichee(champ.type, brute)}
        </button>
      );
  }
}

/** Un champ d'une ligne en vue liste : sa valeur, ou, s'il est vide, son nom à remplir d'un clic, visible au survol de la ligne seulement. */
export function DatabaseListCell({ vue, ligne, champ }: CellProps) {
  const { edition } = vue;
  const vide = (ligne.valeurs[champ.nom] ?? '') === '' && !(edition?.ligne === ligne.chemin && edition.champ === champ.nom);
  const avecNom = !vide && ['texte', 'nombre', 'courriel'].includes(champ.type) && edition?.ligne !== ligne.chemin;
  return (
    <div className={`relative min-w-0 max-w-full ${avecNom ? 'pt-2' : ''} ${vide ? 'w-24 opacity-0 group-focus-within/ligne:opacity-100 group-hover/ligne:opacity-100' : ''}`}>
      {avecNom && <span className="text-discret pointer-events-none absolute -top-0.5 left-1 text-[10px] leading-none">{champ.nom}</span>}
      <DatabaseCell vue={vue} ligne={ligne} champ={champ} />
      {vide && <span className="text-discret pointer-events-none absolute inset-y-0 left-1 flex items-center truncate text-xs">{champ.nom}</span>}
    </div>
  );
}

import type { DatabaseController } from './useDatabaseController';

/** Le champ où se tape le titre d'une nouvelle ligne ou sous-ligne : Entrée crée, Échap abandonne. */
export function NewRowInput({ vue, saisie }: { vue: DatabaseController; saisie: NonNullable<DatabaseController['nouvelleLigne']> }) {
  const { definirNouvelleLigne, creerLigne } = vue;
  return (
    <input
      autoFocus
      aria-label={saisie.parent === null ? 'Titre de la nouvelle ligne' : 'Titre de la nouvelle sous-ligne'}
      placeholder={saisie.parent === null ? 'Titre de la nouvelle ligne, puis Entrée' : 'Titre de la sous-ligne, puis Entrée'}
      value={saisie.titre}
      onChange={(evenement) => definirNouvelleLigne({ ...saisie, titre: evenement.target.value })}
      onBlur={() => definirNouvelleLigne(null)}
      onKeyDown={(evenement) => {
        if (evenement.key === 'Enter') {
          evenement.preventDefault();
          void creerLigne(saisie);
        } else if (evenement.key === 'Escape') {
          evenement.stopPropagation();
          definirNouvelleLigne(null);
        }
      }}
      className="bg-surface w-72 rounded px-2 py-1 outline-0"
    />
  );
}

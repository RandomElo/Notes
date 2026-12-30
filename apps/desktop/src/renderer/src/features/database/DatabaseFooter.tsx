import type { BaseConfig, BaseField } from '@notes/core';
import { Plus } from 'lucide-react';
import { avecChamp, typesDeChamp } from './database-model';
import { NewRowInput } from './NewRowInput';
import type { DatabaseController } from './useDatabaseController';

/** Sous la base : nouvelle ligne et nouvelle colonne. */
export function DatabaseFooter({ vue, config }: { vue: DatabaseController; config: BaseConfig }) {
  const { nouvelleLigne, definirNouvelleLigne, nouveauChamp, definirNouveauChamp, changerConfig } = vue;
  return (
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {nouvelleLigne === null || nouvelleLigne.parent !== null ? (
          <button
            type="button"
            onClick={() => definirNouvelleLigne({ parent: null, titre: '' })}
            className="text-discret hover:bg-texte/10 hover:text-texte focus-visible:bg-texte/20 inline-flex items-center gap-1 rounded px-2 py-1 outline-0"
          >
            <Plus className="size-4" aria-hidden="true" />
            Nouvelle ligne
          </button>
        ) : (
          <NewRowInput vue={vue} saisie={nouvelleLigne} />
        )}
        {nouveauChamp === null ? (
          <button
            type="button"
            onClick={() => definirNouveauChamp({ nom: '', type: 'texte' })}
            className="text-discret hover:bg-texte/10 hover:text-texte focus-visible:bg-texte/20 inline-flex items-center gap-1 rounded px-2 py-1 outline-0"
          >
            <Plus className="size-4" aria-hidden="true" />
            Nouvelle colonne
          </button>
        ) : (
          <form
            aria-label="Nouvelle colonne"
            onSubmit={(evenement) => {
              evenement.preventDefault();
              const { nom, type } = nouveauChamp;
              definirNouveauChamp(null);
              if (nom.trim() !== '') {
                void changerConfig(avecChamp(config, nom, type));
              }
            }}
            onKeyDown={(evenement) => {
              if (evenement.key === 'Escape') {
                evenement.stopPropagation();
                definirNouveauChamp(null);
              }
            }}
            className="bg-surface flex items-center gap-1 rounded p-1"
          >
            <input
              autoFocus
              aria-label="Nom du champ"
              placeholder="Nom de la colonne"
              value={nouveauChamp.nom}
              onChange={(evenement) =>
                definirNouveauChamp({
                  ...nouveauChamp,
                  nom: evenement.target.value,
                })
              }
              className="bg-fond w-40 rounded px-2 py-0.5 outline-0"
            />
            <select
              aria-label="Type du champ"
              value={nouveauChamp.type}
              onChange={(evenement) =>
                definirNouveauChamp({
                  ...nouveauChamp,
                  type: evenement.target.value as BaseField['type'],
                })
              }
              className="bg-fond rounded px-1 py-0.5 outline-0"
            >
              {typesDeChamp.map(({ type, libelle }) => (
                <option key={type} value={type}>
                  {libelle}
                </option>
              ))}
            </select>
            <button type="submit" className="bg-accent/25 hover:bg-accent/40 focus-visible:bg-accent/50 rounded px-2 py-0.5 outline-0">
              Ajouter
            </button>
          </form>
        )}
      </div>
  );
}

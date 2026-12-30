import { GitMerge, RefreshCw, TriangleAlert } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api } from '../../lib/ipc';
import type { SyncStatus } from '../../../../shared/ipc-contract';
import { libelleDeSync, momentDeSync } from './sync-labels';

interface SyncPanelProps {
  etat: SyncStatus;
  maintenant: number;
  surFermeture: () => void;
  /** Ouvre la fenêtre des conflits sur leur liste. */
  surResolution: (sauvegarde: null) => void;
}

const classeBouton = 'bg-texte/10 hover:bg-texte/20 focus-visible:bg-accent/40 rounded px-2 py-1 outline-0 disabled:opacity-50';

/**
 * Détail de la sync, ouvert depuis la barre de statut : dernière
 * synchronisation, conflits à régler, fichiers en souffrance,
 * et un bouton pour synchroniser tout de suite.
 */
export function SyncPanel({ etat, maintenant, surFermeture, surResolution }: SyncPanelProps) {
  const [lancement, definirLancement] = useState(false);
  const premier = useRef<HTMLButtonElement>(null);
  const fermer = useRef<HTMLButtonElement>(null);
  // « en_cours » ne dure qu'un instant à chaque sync : on affiche les lignes selon le dernier état
  // stable, sinon le panneau grandit et rétrécit à chaque cycle de 5 secondes.
  const dernierKindStable = useRef(etat.etat);
  if (etat.etat !== 'en_cours') {
    dernierKindStable.current = etat.etat;
  }
  const kindAffiche = etat.etat === 'en_cours' ? dernierKindStable.current : etat.etat;
  // Le focus entre dans le panneau, pour qu'il se parcoure au clavier et se ferme par Échap.
  useEffect(() => (premier.current ?? fermer.current)?.focus(), []);

  const synchroniser = (): void => {
    definirLancement(true);
    void api.synchroniserMaintenant().finally(() => definirLancement(false));
  };

  return (
    <div role="dialog" aria-label="Synchronisation avec le NAS" className="bg-surface text-texte absolute bottom-8 left-0 z-40 w-[30rem] max-w-[calc(100vw-1rem)] space-y-3 rounded-lg p-4 text-sm shadow-xl">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-medium">{libelleDeSync(etat, maintenant)}</p>
          {etat.derniereSync !== null && kindAffiche !== 'synchronise' && (
            <p className="text-discret text-xs">Dernière synchronisation réussie {momentDeSync(etat.derniereSync, maintenant)}.</p>
          )}
          {etat.etat !== 'desactivee' && <p className="text-discret text-xs">Synchronisation automatique toutes les 5 secondes, moins souvent si le NAS est lent.</p>}
        </div>
        {etat.etat !== 'desactivee' && (
          <button ref={premier} type="button" onClick={synchroniser} disabled={lancement || etat.etat === 'en_cours'} className={`${classeBouton} flex shrink-0 items-center gap-1.5`}>
            <RefreshCw className={`size-3.5 ${lancement ? 'animate-spin' : ''}`} aria-hidden="true" />
            Synchroniser
          </button>
        )}
      </div>

      {etat.etat === 'desactivee' && (
        <p className="text-discret">
          La connexion au NAS se règle dans les réglages. En attendant, tout reste enregistré sur ce poste.
        </p>
      )}

      {etat.sauvegardes.length > 0 && (
        <section className="bg-alerte/12 flex items-center gap-3 rounded-md p-2">
          <TriangleAlert className="text-alerte size-4 shrink-0" aria-hidden="true" />
          <p className="flex-1">{etat.sauvegardes.length === 1 ? 'Un conflit à régler' : `${etat.sauvegardes.length} conflits à régler`}</p>
          <button type="button" onClick={() => surResolution(null)} className={`${classeBouton} bg-accent/30 hover:bg-accent/45 flex shrink-0 items-center gap-1.5 text-xs`}>
            <GitMerge className="size-3.5" aria-hidden="true" />
            Résoudre
          </button>
        </section>
      )}

      {etat.erreurs.length > 0 && (
        <section className="space-y-1">
          <h2 className="font-medium">Pas encore synchronisés</h2>
          <ul className="text-discret max-h-32 space-y-0.5 overflow-y-auto text-xs">
            {etat.erreurs.map(({ chemin, message }) => (
              <li key={chemin}>
                <span className="font-mono">{chemin}</span> : {message}
              </li>
            ))}
          </ul>
        </section>
      )}

      {etat.refuses.length > 0 && (
        <section className="space-y-1">
          <h2 className="font-medium">Jamais envoyés sur le NAS</h2>
          <p className="text-discret text-xs">Leur nom contient un caractère que le NAS refuse (\ : * ? " &lt; &gt; |). Renomme-les pour qu'ils partent.</p>
          <ul className="text-discret max-h-24 space-y-0.5 overflow-y-auto font-mono text-xs">
            {etat.refuses.map((chemin) => (
              <li key={chemin}>{chemin}</li>
            ))}
          </ul>
        </section>
      )}

      <div className="flex justify-end">
        <button ref={fermer} type="button" onClick={surFermeture} className={`${classeBouton} text-xs`}>
          Fermer
        </button>
      </div>
    </div>
  );
}

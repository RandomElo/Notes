import { ChevronDown, ChevronUp, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { useFermetureParRetour } from '../../state/navigation';
import { plagesTrouvees } from './page-ranges';

/**
 * Recherche dans la page ouverte (docs/spec/android.md) : sans tenir compte des accents ni de la casse, les passages
 * trouvés sont surlignés, celui en cours plus fort, et « 2 sur 5 » dit où l'on est. Les flèches passent au suivant et
 * au précédent, en boucle, la page défilant jusqu'à lui. Rien ne change dans la page.
 */
export function PageFindBar({ racine, surFermeture }: { racine: RefObject<HTMLElement | null>; surFermeture: () => void }) {
  const [requete, definirRequete] = useState('');
  const [plages, definirPlages] = useState<Range[]>([]);
  const [courant, definirCourant] = useState(0);
  const champ = useRef<HTMLInputElement>(null);
  useFermetureParRetour(true, surFermeture);

  useEffect(() => champ.current?.focus(), []);

  // La page change pendant la recherche (modification, relecture) : les passages sont refaits.
  useEffect(() => {
    const element = racine.current;
    if (element === null) {
      return;
    }
    const chercher = (): void => {
      definirPlages(plagesTrouvees(element, requete));
      definirCourant(0);
    };
    chercher();
    let attente: ReturnType<typeof setTimeout> | null = null;
    const observateur = new MutationObserver(() => {
      if (attente !== null) {
        clearTimeout(attente);
      }
      attente = setTimeout(() => definirPlages(plagesTrouvees(element, requete)), 300);
    });
    observateur.observe(element, { childList: true, subtree: true, characterData: true });
    return () => {
      observateur.disconnect();
      if (attente !== null) {
        clearTimeout(attente);
      }
    };
  }, [racine, requete]);

  // Surlignage : tous les passages, et le passage en cours plus fort. La page défile jusqu'à lui.
  useEffect(() => {
    const en = Math.min(courant, plages.length - 1);
    CSS.highlights.set('recherche-page', new Highlight(...plages));
    if (plages[en] === undefined) {
      CSS.highlights.delete('recherche-page-courante');
      return;
    }
    CSS.highlights.set('recherche-page-courante', new Highlight(plages[en]));
    plages[en].startContainer.parentElement?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [plages, courant]);

  useEffect(
    () => () => {
      CSS.highlights.delete('recherche-page');
      CSS.highlights.delete('recherche-page-courante');
    },
    [],
  );

  const aller = (pas: 1 | -1): void => {
    if (plages.length > 0) {
      definirCourant((actuel) => (Math.min(actuel, plages.length - 1) + pas + plages.length) % plages.length);
    }
  };
  const bouton = 'flex size-10 shrink-0 items-center justify-center rounded-full outline-none active:bg-texte/15 focus-visible:bg-texte/20 disabled:text-discret/50';

  return (
    <div role="search" aria-label="Chercher dans la page" className="sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-10 flex items-center gap-1 bg-fond px-2 pb-2">
      <input
        ref={champ}
        type="text"
        enterKeyHint="search"
        aria-label="Chercher dans la page"
        placeholder="Chercher dans la page"
        value={requete}
        onChange={(evenement) => definirRequete(evenement.target.value)}
        onKeyDown={(evenement) => {
          if (evenement.key === 'Enter') {
            evenement.preventDefault();
            aller(evenement.shiftKey ? -1 : 1);
          }
        }}
        className="h-10 min-w-0 flex-1 rounded-lg bg-texte/10 px-3 text-base outline-none"
      />
      <span role="status" className="w-16 shrink-0 text-center text-sm text-discret tabular-nums">
        {requete.trim() === '' ? '' : plages.length === 0 ? 'Aucun' : `${Math.min(courant, plages.length - 1) + 1} sur ${plages.length}`}
      </span>
      <button type="button" aria-label="Passage précédent" disabled={plages.length === 0} onClick={() => aller(-1)} className={bouton}>
        <ChevronUp className="size-5" />
      </button>
      <button type="button" aria-label="Passage suivant" disabled={plages.length === 0} onClick={() => aller(1)} className={bouton}>
        <ChevronDown className="size-5" />
      </button>
      <button type="button" aria-label="Fermer la recherche" onClick={surFermeture} className={bouton}>
        <X className="size-5" />
      </button>
    </div>
  );
}

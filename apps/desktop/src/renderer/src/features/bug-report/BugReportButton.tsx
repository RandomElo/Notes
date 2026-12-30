import { Lightbulb } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { annuler, demarrer, terminer, useRapport } from './recorder';

const durees: { libelle: string; ms: number | null }[] = [
  { libelle: '1 min', ms: 60_000 },
  { libelle: '2 min', ms: 120_000 },
  { libelle: '5 min', ms: 300_000 },
  { libelle: '10 min', ms: 600_000 },
  { libelle: 'Jusqu’à l’arrêt', ms: null },
];

/** Minutes et secondes : 1:05. */
export function minutes(ms: number): string {
  const secondes = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(secondes / 60)}:${String(secondes % 60).padStart(2, '0')}`;
}

/**
 * Ampoule de la barre de statut (docs/spec/rapport.md) : un clic demande combien de temps enregistrer, puis lance
 * l'enregistrement. Pendant l'enregistrement, le temps écoulé s'affiche à côté ; un clic propose de terminer.
 */
export function BugReportButton() {
  const rapport = useRapport();
  const [ouvert, definirOuvert] = useState(false);
  const [duree, definirDuree] = useState<number | null>(120_000);
  const conteneur = useRef<HTMLDivElement>(null);
  const bouton = useRef<HTMLButtonElement>(null);
  const enregistre = rapport.etat === 'enregistre';

  useEffect(() => {
    if (!ouvert) {
      return;
    }
    const fermerSiDehors = (evenement: MouseEvent): void => {
      if (conteneur.current !== null && !conteneur.current.contains(evenement.target as Node)) {
        definirOuvert(false);
      }
    };
    document.addEventListener('mousedown', fermerSiDehors);
    return () => document.removeEventListener('mousedown', fermerSiDehors);
  }, [ouvert]);

  const fermer = (): void => {
    definirOuvert(false);
    bouton.current?.focus();
  };
  const choix = 'flex w-full items-center rounded px-2 py-1 text-left outline-0';

  return (
    <div
      ref={conteneur}
      className="relative"
      onKeyDown={(evenement) => {
        if (evenement.key === 'Escape' && ouvert) {
          evenement.stopPropagation();
          fermer();
        }
      }}
    >
      <button
        ref={bouton}
        type="button"
        title={enregistre ? 'Enregistrement du problème en cours' : 'Enregistrer un problème'}
        aria-label={enregistre ? 'Enregistrement du problème en cours' : 'Enregistrer un problème'}
        aria-expanded={ouvert}
        aria-haspopup="dialog"
        onClick={() => definirOuvert((actuel) => !actuel)}
        className={`hover:bg-texte/10 focus-visible:bg-texte/20 flex items-center gap-1.5 rounded px-1.5 py-0.5 outline-0 ${ouvert ? 'bg-texte/10' : ''}`}
      >
        <Lightbulb className={`size-3.5 ${enregistre ? 'text-erreur animate-pulse' : ''}`} aria-hidden="true" />
        {enregistre && <span className="text-erreur tabular-nums">{minutes(rapport.duree === null ? rapport.ecoule : rapport.duree - rapport.ecoule)}</span>}
      </button>
      {ouvert && (
        <div role="dialog" aria-label="Enregistrer un problème" className="border-bordure bg-surface absolute right-0 bottom-full z-40 mb-1 w-64 space-y-2 rounded-md border p-3 text-sm shadow-xl shadow-black/40">
          {enregistre ? (
            <>
              <p>Enregistrement en cours. Refais ce qui pose problème.</p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    annuler();
                    fermer();
                  }}
                  className="hover:bg-texte/10 focus-visible:bg-texte/20 rounded px-2 py-1 outline-0"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  autoFocus
                  onClick={() => {
                    definirOuvert(false);
                    void terminer();
                  }}
                  className="bg-accent/25 hover:bg-accent/40 focus-visible:bg-accent/50 rounded px-2 py-1 outline-0"
                >
                  Terminer
                </button>
              </div>
            </>
          ) : (
            <>
              <p>Combien de temps enregistrer ?</p>
              <div role="radiogroup" aria-label="Durée de l’enregistrement" className="space-y-0.5">
                {durees.map(({ libelle, ms }) => (
                  <button
                    key={libelle}
                    type="button"
                    role="radio"
                    aria-checked={duree === ms}
                    onClick={() => definirDuree(ms)}
                    className={`${choix} ${duree === ms ? 'bg-accent/25' : 'hover:bg-texte/10 focus-visible:bg-texte/20'}`}
                  >
                    {libelle}
                  </button>
                ))}
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  autoFocus
                  onClick={() => {
                    definirOuvert(false);
                    demarrer(duree);
                  }}
                  className="bg-accent/25 hover:bg-accent/40 focus-visible:bg-accent/50 rounded px-2 py-1 outline-0"
                >
                  Démarrer
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

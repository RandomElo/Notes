import { estConflitDOrdre, estFichierDeConflitDePage } from '@notes/core';
import { FileText, FolderOpen, ListOrdered, TriangleAlert, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api } from '../../lib/ipc';
import { ConflictScreen } from './ConflictScreen';
import { OrderChoice } from './OrderChoice';

interface ConflictDialogProps {
  /** Sauvegardes de conflit du dossier des notes, d'après la sync ; null tant que son état n'est pas lu. */
  sauvegardes: readonly string[] | null;
  /** Version ouverte d'emblée (bandeau de la page), ou null pour partir de la liste. */
  depart: string | null;
  /** Titre de la page ou du dossier qui contient cette sauvegarde. */
  titreDe: (sauvegarde: string) => string;
  /** Une page vient d'être enregistrée par la résolution : son éditeur repart du fichier. */
  surPageResolue: () => void;
  /** Un ordre de sous-pages vient de changer : l'arborescence se relit. */
  surOrdreResolu: () => void;
  surFermeture: () => void;
}

const classeBouton = 'bg-texte/10 hover:bg-texte/20 focus-visible:bg-accent/40 flex shrink-0 items-center gap-1.5 rounded px-2 py-1 text-xs outline-0';

/** « 3 octobre à 19:02 », lu dans le nom de la sauvegarde (`….conflit-2026-10-03-190212…`). */
export function dateDeSauvegarde(chemin: string): string | null {
  const trouve = /\.conflit-(\d{4})-(\d{2})-(\d{2})-(\d{2})(\d{2})\d{2}/.exec(chemin);
  if (trouve === null) {
    return null;
  }
  const [, annee, mois, jour, heures, minutes] = trouve.map(Number) as [number, number, number, number, number, number];
  const date = new Date(annee, mois - 1, jour, heures, minutes);
  return `${date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })} à ${String(heures).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

/**
 * Fenêtre des conflits (docs/spec/sync.md) : la liste des versions mises de côté, puis, pour celle
 * qu'on ouvre, l'écran de résolution d'une page ou le choix de l'ordre des sous-pages. Une version
 * réglée sort de la liste ; la fenêtre se ferme quand il n'en reste plus.
 */
export function ConflictDialog({ sauvegardes, depart, titreDe, surPageResolue, surOrdreResolu, surFermeture }: ConflictDialogProps) {
  const [courant, definirCourant] = useState<string | null>(depart);
  // Réglées ici : la liste de la sync ne les oublie qu'au cycle suivant.
  const [reglees, definirReglees] = useState<ReadonlySet<string>>(new Set());
  const fenetre = useRef<HTMLDivElement>(null);
  const liste = (sauvegardes ?? []).filter((chemin) => !reglees.has(chemin));

  useEffect(() => {
    fenetre.current?.focus();
  }, [courant]);

  // Échap ferme la fenêtre, en capture pour passer avant l'éditeur de la page derrière.
  useEffect(() => {
    const surTouche = (evenement: KeyboardEvent): void => {
      if (evenement.key === 'Escape') {
        evenement.preventDefault();
        evenement.stopPropagation();
        surFermeture();
      }
    };
    window.addEventListener('keydown', surTouche, true);
    return () => window.removeEventListener('keydown', surTouche, true);
  }, [surFermeture]);

  /** Fin d'une résolution : retour à la liste s'il reste des conflits, sinon la fenêtre se ferme. */
  const revenir = (sauvegarde: string, resolu: boolean): void => {
    if (resolu) {
      definirReglees((avant) => new Set([...avant, sauvegarde]));
      if (estConflitDOrdre(sauvegarde)) {
        surOrdreResolu();
      } else {
        surPageResolue();
      }
    }
    const restantes = liste.filter((chemin) => chemin !== sauvegarde || !resolu);
    // « Retour » sur la version ouverte depuis la page ramène à la page.
    if (restantes.length === 0 || (!resolu && sauvegarde === depart)) {
      surFermeture();
      return;
    }
    definirCourant(null);
  };

  let contenu;
  if (courant !== null && estFichierDeConflitDePage(courant)) {
    contenu = <ConflictScreen key={courant} sauvegarde={courant} titre={titreDe(courant)} surFermeture={(resolu) => revenir(courant, resolu)} />;
  } else if (courant !== null && estConflitDOrdre(courant)) {
    contenu = <OrderChoice key={courant} sauvegarde={courant} titre={titreDe(courant)} surFermeture={(resolu) => revenir(courant, resolu)} />;
  } else {
    contenu = (
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="border-bordure flex shrink-0 items-center gap-2 border-b px-4 py-2">
          <TriangleAlert className="text-alerte size-4 shrink-0" aria-hidden="true" />
          <h2 className="flex-1 font-semibold">{liste.length <= 1 ? 'Conflit' : `${liste.length} conflits`}</h2>
          <button type="button" onClick={surFermeture} aria-label="Fermer" className="text-discret hover:bg-texte/10 hover:text-texte focus-visible:bg-texte/20 flex size-7 items-center justify-center rounded outline-0">
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          <p className="text-discret mb-3 text-sm">Modifié sur deux appareils en même temps. Rien n'est perdu : l'autre version est gardée à côté.</p>
          {liste.length === 0 && <p className="text-discret text-sm">{sauvegardes === null ? 'Lecture…' : 'Aucun conflit.'}</p>}
          <ul className="space-y-1">
            {liste.map((chemin) => {
              const page = estFichierDeConflitDePage(chemin);
              const ordre = estConflitDOrdre(chemin);
              const Icone = ordre ? ListOrdered : FileText;
              const date = dateDeSauvegarde(chemin);
              return (
                <li key={chemin} className="hover:bg-texte/5 flex items-center gap-3 rounded-md px-2 py-1.5">
                  <Icone className="text-discret size-4 shrink-0" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm">{page || ordre ? (ordre ? `Ordre des sous-pages de « ${titreDe(chemin)} »` : titreDe(chemin)) : chemin.split('/').pop()}</p>
                    {date !== null && <p className="text-discret text-xs">Autre version du {date}</p>}
                  </div>
                  {page || ordre ? (
                    <button type="button" onClick={() => definirCourant(chemin)} className={`${classeBouton} bg-accent/30 hover:bg-accent/45`} aria-label={`Résoudre ${chemin}`}>
                      Résoudre
                    </button>
                  ) : (
                    <button type="button" onClick={() => void api.montrerFichier({ chemin })} className={classeBouton} aria-label={`Montrer ${chemin} dans le dossier`}>
                      <FolderOpen className="size-3.5" aria-hidden="true" />
                      Montrer
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div
        ref={fenetre}
        role="dialog"
        aria-modal="true"
        aria-label="Conflits"
        tabIndex={-1}
        className={`bg-surface text-texte flex max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-lg shadow-xl shadow-black/40 outline-0 ${
          courant !== null && estFichierDeConflitDePage(courant) ? 'h-[90vh] w-[68rem]' : 'max-h-[85vh] w-[44rem]'
        }`}
      >
        {contenu}
      </div>
    </div>
  );
}

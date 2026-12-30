import type { OrderConflict, OrderEntry } from '@notes/core';
import { ArrowLeft, Check } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../../lib/ipc';

const classeBouton = 'bg-texte/10 hover:bg-texte/20 focus-visible:bg-accent/40 flex shrink-0 items-center gap-1.5 rounded px-2 py-1 text-xs outline-0 disabled:opacity-45';

/** Une colonne : l'ordre d'une version, ce qui la distingue de l'autre en couleur de fond et en mot, et le bouton qui la garde. */
function Colonne({ titre, pages, desactive, surChoix }: { titre: string; pages: OrderEntry[]; desactive: boolean; surChoix: () => void }) {
  return (
    <section className="bg-fond flex min-w-0 flex-1 flex-col gap-2 rounded-md p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-medium">{titre}</h3>
        <button type="button" disabled={desactive} onClick={surChoix} className={`${classeBouton} bg-accent/30 hover:bg-accent/45`}>
          <Check className="size-3.5" aria-hidden="true" />
          Garder cet ordre
        </button>
      </div>
      <ol className="space-y-0.5 text-sm">
        {pages.map((page, rang) => (
          <li
            key={page.id}
            className={`flex items-baseline gap-2 rounded px-1.5 py-1 ${page.difference === 'seule' ? 'bg-alerte/20' : page.difference === 'deplacee' ? 'bg-accent/20' : ''}`}
          >
            <span className="text-discret w-5 shrink-0 text-right text-xs tabular-nums">{rang + 1}</span>
            <span className={`min-w-0 flex-1 truncate ${page.titre === null ? 'text-discret italic' : ''}`} title={page.titre ?? page.id}>
              {page.titre ?? 'Page qui n’existe plus'}
            </span>
            {page.difference !== null && <span className="text-discret shrink-0 text-xs">{page.difference === 'seule' ? 'seule ici' : 'déplacée'}</span>}
          </li>
        ))}
        {pages.length === 0 && <li className="text-discret italic">Aucune page</li>}
      </ol>
    </section>
  );
}

interface OrderChoiceProps {
  /** Sauvegarde de l'ordre (`Dossier/.order.conflit-[date]`). */
  sauvegarde: string;
  /** Titre du dossier dont les sous-pages sont ordonnées. */
  titre: string;
  /** `resolu` vaut vrai une fois l'un des deux ordres gardé et la sauvegarde écartée. */
  surFermeture: (resolu: boolean) => void;
}

/**
 * Conflit de l'ordre des sous-pages d'un dossier (docs/spec/sync.md) : les deux ordres côte à côte,
 * en jaune une page qui n'est que d'un côté, en bleu une page qui a changé de rang, et de quoi garder l'un ou l'autre.
 */
export function OrderChoice({ sauvegarde, titre, surFermeture }: OrderChoiceProps) {
  const [conflit, definirConflit] = useState<OrderConflict | string | null>(null);
  const [envoi, definirEnvoi] = useState(false);
  const [erreur, definirErreur] = useState<string | null>(null);
  useEffect(() => {
    void api.lireConflitDOrdre({ sauvegarde }).then((lu) => definirConflit(lu.ok ? { actuel: lu.actuel, ancien: lu.ancien } : lu.erreur.message));
  }, [sauvegarde]);

  const garder = async (cote: 'actuel' | 'ancien'): Promise<void> => {
    definirEnvoi(true);
    definirErreur(null);
    const resultat = cote === 'actuel' ? await api.ecarterConflitDOrdre({ sauvegarde }) : await api.prendreConflitDOrdre({ sauvegarde });
    definirEnvoi(false);
    if (!resultat.ok) {
      definirErreur(`L'ordre n'a pas été enregistré : ${resultat.erreur.message}`);
      return;
    }
    void api.synchroniserMaintenant();
    surFermeture(true);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="border-bordure flex shrink-0 items-center gap-2 border-b px-4 py-2">
        <p className="text-discret min-w-0 flex-1 truncate text-xs">{sauvegarde.split('/').slice(0, -1).join(' / ')}</p>
        <button type="button" onClick={() => surFermeture(false)} title="Revenir sans rien changer" className={classeBouton}>
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          Retour
        </button>
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-6">
        <h2 className="text-xl font-semibold">Ordre des sous-pages de « {titre} »</h2>
        {conflit === null && <p className="text-discret">Lecture…</p>}
        {typeof conflit === 'string' && (
          <p role="alert" className="bg-erreur/10 rounded-md p-3 text-sm">
            {conflit}
          </p>
        )}
        {erreur !== null && (
          <p role="alert" className="bg-erreur/10 rounded-md p-3 text-sm">
            {erreur}
          </p>
        )}
        {conflit !== null && typeof conflit !== 'string' && (
          <div aria-label="Les deux ordres" className="flex gap-4">
            <Colonne titre="Ordre actuel" pages={conflit.actuel} desactive={envoi} surChoix={() => void garder('actuel')} />
            <Colonne titre="Autre version" pages={conflit.ancien} desactive={envoi} surChoix={() => void garder('ancien')} />
          </div>
        )}
      </div>
    </div>
  );
}

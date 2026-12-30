import { EllipsisVertical } from 'lucide-react';
import type { RefObject } from 'react';
import type { SaveState } from './page-saver';
import { SaveIndicator } from './SaveIndicator';

interface PageTopBarProps {
  filDAriane: string;
  cheminCopie: boolean;
  /** null tant que la page n'est pas lue. */
  enregistrement: SaveState | null;
  menu: { x: number; y: number } | null;
  definirMenu: (menu: { x: number; y: number } | null) => void;
  boutonMenu: RefObject<HTMLButtonElement | null>;
}

/** Barre collante du haut de la page : fil d'Ariane, état de l'enregistrement et bouton « ⋮ ». */
export function PageTopBar({ filDAriane, cheminCopie, enregistrement, menu, definirMenu, boutonMenu }: PageTopBarProps) {
  return (
    <>
        {/* Reste visible quand la page défile : c'est là que s'affiche le résultat de l'enregistrement. */}
        <div data-haut-de-page className="bg-fond sticky top-0 z-10 -mx-2 flex items-center justify-between gap-4 px-2 py-2">
          <p className="text-discret min-w-0 truncate text-xs">{filDAriane}</p>
          <div className="flex shrink-0 items-center gap-2">
            {cheminCopie && (
              <p role="status" className="text-discret shrink-0 text-xs">
                Chemin copié
              </p>
            )}
            {enregistrement !== null && <SaveIndicator etat={enregistrement} />}
            <button
              ref={boutonMenu}
              type="button"
              // Menu ouvert : le clic sur ce bouton le referme, sans que le menu se ferme d'abord puis se rouvre.
              onMouseDown={(evenement) => menu !== null && evenement.stopPropagation()}
              onClick={(evenement) => {
                const boite = evenement.currentTarget.getBoundingClientRect();
                // Aligné à droite sous le bouton (le menu fait au moins 12 rem de large).
                definirMenu(menu === null ? { x: boite.right - 224, y: boite.bottom + 4 } : null);
              }}
              aria-label="Actions de la page"
              aria-haspopup="menu"
              aria-expanded={menu !== null}
              title="Sommaire, mode liste, base de données, fonctions IA, export"
              className={`flex size-6 items-center justify-center rounded outline-0 ${menu === null ? 'text-discret hover:bg-texte/10 hover:text-texte focus-visible:bg-texte/20 focus-visible:text-texte' : 'bg-texte/20 text-texte'}`}
            >
              <EllipsisVertical className="size-4" aria-hidden="true" />
            </button>
          </div>
        </div>
    </>
  );
}

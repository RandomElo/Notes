import { useCallback, useLayoutEffect, useState } from 'react';
import type { RefObject } from 'react';

export interface Repere {
  /** Identifiant de la ligne, porté par `data-ligne` dans la zone qui défile. */
  id: number;
  reglee: boolean;
}

interface Place {
  id: number;
  reglee: boolean;
  /** Haut et hauteur de la ligne, en fraction de la hauteur totale de la zone. */
  haut: number;
  hauteur: number;
}

function ligneDe(zone: HTMLElement, id: number): HTMLElement | null {
  return zone.querySelector<HTMLElement>(`[data-ligne="${id}"]`);
}

/** Position d'une ligne dans le contenu de la zone, défilement compris. */
function hautDans(zone: HTMLElement, element: HTMLElement): number {
  return element.getBoundingClientRect().top - zone.getBoundingClientRect().top + zone.scrollTop;
}

/**
 * Fait défiler la zone jusqu'à la première de ces lignes placée sous le haut visible (un peu de marge
 * pour ne pas rester sur celle qu'on vient de régler), ou à la première de toutes s'il n'y en a plus dessous.
 */
export function allerAuRepere(zone: HTMLElement, ids: readonly number[]): void {
  const lignes = ids.map((id) => ligneDe(zone, id)).filter((ligne) => ligne !== null);
  const seuil = zone.scrollTop + 24;
  const cible = lignes.find((ligne) => hautDans(zone, ligne) > seuil) ?? lignes[0];
  cible?.scrollIntoView({ block: 'center', behavior: 'smooth' });
}

/**
 * Bande collée à la barre de défilement de l'écran des conflits (docs/spec/sync.md) : chaque
 * différence y a un repère à sa hauteur dans la page, jaune tant qu'elle est à régler, vert
 * une fois réglée. Un clic sur un repère y amène.
 */
export function ScrollMarks({ zone, reperes }: { zone: RefObject<HTMLElement | null>; reperes: readonly Repere[] }) {
  const [places, definirPlaces] = useState<Place[]>([]);

  const mesurer = useCallback(() => {
    const element = zone.current;
    if (element === null || element.scrollHeight === 0) {
      return;
    }
    const total = element.scrollHeight;
    definirPlaces(
      reperes.flatMap((repere) => {
        const ligne = ligneDe(element, repere.id);
        return ligne === null ? [] : [{ ...repere, haut: hautDans(element, ligne) / total, hauteur: ligne.offsetHeight / total }];
      }),
    );
  }, [zone, reperes]);

  useLayoutEffect(() => {
    mesurer();
    const element = zone.current;
    if (element === null) {
      return;
    }
    // Les images qui se chargent et la largeur de la fenêtre changent la hauteur des lignes.
    const observateur = new ResizeObserver(mesurer);
    observateur.observe(element);
    for (const enfant of Array.from(element.children)) {
      observateur.observe(enfant);
    }
    return () => observateur.disconnect();
  }, [zone, mesurer]);

  if (places.length === 0) {
    return null;
  }
  return (
    <div aria-hidden="true" data-reperes className="relative my-1 w-2.5 shrink-0">
      {places.map((place) => (
        <button
          key={place.id}
          type="button"
          tabIndex={-1}
          title={place.reglee ? 'Différence réglée' : 'Différence à régler'}
          onClick={() => ligneDe(zone.current ?? document.body, place.id)?.scrollIntoView({ block: 'center', behavior: 'smooth' })}
          data-reglee={place.reglee}
          className={`absolute inset-x-0 min-h-1.5 rounded-sm ${place.reglee ? 'bg-succes/55 hover:bg-succes' : 'bg-alerte hover:bg-alerte/70'}`}
          style={{ top: `${place.haut * 100}%`, height: `${place.hauteur * 100}%` }}
        />
      ))}
    </div>
  );
}

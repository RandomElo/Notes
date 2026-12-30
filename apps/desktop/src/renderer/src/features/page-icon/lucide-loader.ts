import type { LucideIcon } from 'lucide-react';
import { useEffect, useState } from 'react';

/** Toutes les icônes Lucide pèsent lourd : elles ne sont chargées qu'à la première page qui en porte une. */
let parNom: ReadonlyMap<string, LucideIcon> | null = null;
let chargement: Promise<void> | null = null;

export function chargerLesIcones(): Promise<void> {
  chargement ??= import('./lucide-by-name').then((module) => {
    parNom = module.iconesParNom;
  });
  return chargement;
}

/** Le composant de l'icône Lucide écrite `book-open` dans le front-matter ; null s'il n'existe pas ou avant `chargerLesIcones`. */
export function composantLucide(nom: string): LucideIcon | null {
  return parNom?.get(nom.replace(/-/g, '').toLowerCase()) ?? null;
}

/** Comme `composantLucide`, en chargeant les icônes au besoin : le composant arrive au rendu suivant. */
export function useIconeLucide(nom: string | null): LucideIcon | null {
  const [, definirCharge] = useState(parNom !== null);
  useEffect(() => {
    if (nom !== null && parNom === null) {
      void chargerLesIcones().then(() => definirCharge(true));
    }
  }, [nom]);
  return nom === null ? null : composantLucide(nom);
}

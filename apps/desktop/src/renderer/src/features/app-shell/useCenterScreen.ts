import { useCallback, useEffect, useState } from 'react';

/**
 * Ce qui occupe le centre : la page, ou un écran qui la remplace (docs/spec/corbeille.md, docs/spec/ia.md).
 * L'éditeur de thème est un écran à part, auquel on arrive depuis les réglages.
 */
export function useCenterScreen() {
  const [ecran, definirEcran] = useState<'page' | 'reglages' | 'theme' | 'corbeille' | 'historique-ia'>('page');
  const reglagesOuverts = ecran === 'reglages' || ecran === 'theme';
  const corbeilleOuverte = ecran === 'corbeille';
  const ouvrirHistoriqueIa = useCallback(() => definirEcran('historique-ia'), []);

  // Échap : l'écran du thème revient aux réglages, les autres écrans reviennent à la page.
  // Un menu, une liste ou une fenêtre de confirmation qui traite Échap l'empêche d'aller plus loin.
  useEffect(() => {
    if (ecran === 'page') {
      return;
    }
    const surTouche = (evenement: KeyboardEvent) => {
      if (evenement.key === 'Escape' && !evenement.defaultPrevented) {
        evenement.preventDefault();
        definirEcran(ecran === 'theme' ? 'reglages' : 'page');
      }
    };
    window.addEventListener('keydown', surTouche);
    return () => window.removeEventListener('keydown', surTouche);
  }, [ecran]);

  return { ecran, definirEcran, reglagesOuverts, corbeilleOuverte, ouvrirHistoriqueIa };
}

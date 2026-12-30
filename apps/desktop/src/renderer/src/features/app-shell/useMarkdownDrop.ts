import { useEffect, useState } from 'react';
import { api } from '../../lib/ipc';
import { peutAjouter } from '../markdown-drop/append-target';

/** Fichiers Markdown déposés dans la fenêtre, en attente de la réponse : pages ou ajout à la page ouverte. */
export function useMarkdownDrop() {
  const [depot, definirDepot] = useState<{ fichiers: string[]; noms: string[]; ajoutPossible: boolean } | null>(null);

  // Un fichier Markdown déposé n'importe où dans la fenêtre : la question s'ouvre (docs/spec/interface.md).
  // Les images déposées dans la page restent à l'éditeur, qui les copie lui-même.
  useEffect(() => {
    const survol = (evenement: DragEvent): void => {
      if (evenement.dataTransfer?.types.includes('Files') === true) {
        evenement.preventDefault();
      }
    };
    const depose = (evenement: DragEvent): void => {
      const fichiers = [...(evenement.dataTransfer?.files ?? [])].filter((fichier) => /\.(md|markdown)$/i.test(fichier.name));
      if (fichiers.length === 0) {
        return;
      }
      evenement.preventDefault();
      evenement.stopPropagation();
      const chemins = fichiers.map((fichier) => api.cheminDuFichier(fichier)).filter((chemin) => chemin !== '');
      if (chemins.length > 0) {
        definirDepot({ fichiers: chemins, noms: fichiers.map((fichier) => fichier.name), ajoutPossible: peutAjouter() });
      }
    };
    window.addEventListener('dragover', survol, true);
    window.addEventListener('drop', depose, true);
    return () => {
      window.removeEventListener('dragover', survol, true);
      window.removeEventListener('drop', depose, true);
    };
  }, []);

  return [depot, definirDepot] as const;
}

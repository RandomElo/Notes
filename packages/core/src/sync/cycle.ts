import { purgerCorbeille, stockageDistant, transfererCorbeille } from '../trash/trash';
import { etatLocalDePage, synchroniser } from './engine';
import type { CycleReport, SyncContext } from './engine';
import type { LockManager } from './lock';

/** Ce qu'il faut à un cycle complet, en plus de la synchronisation des fichiers. */
export interface FullCycleContext extends SyncContext {
  verrous: LockManager;
  /** Faut-il purger la corbeille du NAS de ses entrées trop vieilles (une fois par lancement). */
  purger: boolean;
  /** Appelé dès la fin de la synchronisation des fichiers, avant la corbeille. */
  apresReleve?: (rapport: CycleReport) => void;
}

/**
 * Un cycle complet, dans l'ordre : synchronisation des fichiers, dépôt de la
 * corbeille du poste sur le NAS, purge, entretien des verrous. Ce que la
 * corbeille refuse figure dans les erreurs du rapport.
 */
export async function cycleComplet({ verrous, purger, apresReleve, ...contexte }: FullCycleContext): Promise<CycleReport> {
  const { local, distant, index, cle, maintenant } = contexte;
  const rapport = await synchroniser(contexte);
  apresReleve?.(rapport);
  // Les pages mises à la corbeille depuis le dernier cycle partent dans celle du NAS. Sous la file
  // d'attente du vault : une restauration ou une suppression ne tombe pas au milieu.
  const exclusion = contexte.exclusion ?? (<T>(tache: () => Promise<T>) => tache());
  // Une entrée refusée reste sur le poste et se voit dans le détail : le reste du cycle continue.
  await exclusion(() =>
    transfererCorbeille(local, distant, (entree, erreur) => {
      const cause = erreur instanceof Error ? erreur.message : 'Erreur inattendue.';
      rapport.erreurs.push({ chemin: `.trash/${entree}`, message: `Reste sur ce poste, pas dans la corbeille du NAS : ${cause}` });
    }),
  );
  if (purger) {
    await purgerCorbeille(stockageDistant(distant), maintenant());
  }
  // L'entretien des verrous ne doit pas changer l'état affiché : un verrou non rafraîchi périme tout seul.
  await verrous.entretenir((page) => etatLocalDePage(local, index, cle, page)).catch(() => undefined);
  return rapport;
}

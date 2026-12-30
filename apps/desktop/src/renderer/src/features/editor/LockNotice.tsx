import { Lock } from 'lucide-react';
import { useState } from 'react';

interface LockNoticeProps {
  /** Nom de l'appareil qui tient le verrou. */
  nom: string;
  surForcage: () => Promise<void>;
}

/** La page est éditée sur un autre appareil : elle reste lisible, et se met à jour à chaque synchronisation. */
export function LockNotice({ nom, surForcage }: LockNoticeProps) {
  const [enCours, definirEnCours] = useState(false);
  return (
    <div role="status" className="bg-alerte/15 mb-4 flex items-start gap-3 rounded-md p-3 text-sm">
      <Lock className="text-alerte mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <p className="flex-1">Cette page est en cours de modification sur {nom === '' ? 'un autre appareil' : `« ${nom} »`}. Elle est en lecture seule ici et se met à jour à chaque synchronisation.</p>
      <button
        type="button"
        disabled={enCours}
        onClick={() => {
          definirEnCours(true);
          void surForcage().finally(() => definirEnCours(false));
        }}
        title="L'autre appareil passera en lecture seule. S'il avait des modifications pas encore synchronisées, elles seront gardées à côté de la page."
        className="bg-texte/10 hover:bg-texte/20 focus-visible:bg-accent/40 shrink-0 rounded px-2 py-1 outline-0 disabled:opacity-50"
      >
        Forcer l'édition
      </button>
    </div>
  );
}

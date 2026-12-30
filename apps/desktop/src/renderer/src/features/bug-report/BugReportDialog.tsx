import { Copy, FolderOpen } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { minutes } from './BugReportButton';
import { annuler, enregistrerLeRapport, fermer, lireContexteDuRapport, useRapport } from './recorder';

/**
 * Fenêtre qui suit l'enregistrement d'un rapport de problème (docs/spec/rapport.md) : le problème se décrit, puis le
 * rapport s'écrit dans le profil et la fenêtre en donne l'emplacement. Elle garde la même taille d'une étape à l'autre.
 */
export function BugReportDialog() {
  const rapport = useRapport();
  const [description, definirDescription] = useState('');
  const [joindre, definirJoindre] = useState(true);
  const [enCours, definirEnCours] = useState(false);
  const [copie, definirCopie] = useState(false);
  const champ = useRef<HTMLTextAreaElement>(null);
  const visible = rapport.etat === 'description' || rapport.etat === 'fait';

  useEffect(() => {
    if (rapport.etat === 'description') {
      champ.current?.focus();
    }
    if (rapport.etat === 'repos') {
      definirDescription('');
      definirCopie(false);
    }
  }, [rapport.etat]);

  if (!visible) {
    return null;
  }
  const { chemin } = lireContexteDuRapport();
  const boutonSecondaire = 'hover:bg-texte/10 focus-visible:bg-texte/20 rounded px-3 py-1.5 outline-0 disabled:opacity-50';
  const boutonPrincipal = 'bg-accent/25 hover:bg-accent/40 focus-visible:bg-accent/50 rounded px-3 py-1.5 outline-0 disabled:opacity-50';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Rapport de problème"
        onKeyDown={(evenement) => {
          if (evenement.key === 'Escape' && rapport.etat === 'fait') {
            evenement.stopPropagation();
            fermer();
          }
        }}
        className="border-bordure bg-surface flex h-[22rem] w-[30rem] max-w-[calc(100vw-2rem)] flex-col gap-3 rounded-lg border p-4 text-sm shadow-xl shadow-black/40"
      >
        <h2 className="text-base font-semibold">Rapport de problème</h2>
        {rapport.etat === 'description' ? (
          <>
            <p className="text-discret">Enregistré : {minutes(rapport.ecoule)}. Décris le problème.</p>
            <textarea
              ref={champ}
              aria-label="Le problème"
              placeholder="Ce que j’ai fait, ce que j’attendais, ce qui s’est passé"
              value={description}
              disabled={enCours}
              onChange={(evenement) => definirDescription(evenement.target.value)}
              className="bg-fond min-h-0 flex-1 resize-none rounded p-2 outline-0"
            />
            {chemin !== null && (
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={joindre} disabled={enCours} onChange={(evenement) => definirJoindre(evenement.target.checked)} className="accent-accent size-4" />
                Joindre la page ouverte
              </label>
            )}
            {rapport.resultat?.ok === false && (
              <p role="alert" className="text-erreur">
                {rapport.resultat.message}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" disabled={enCours} onClick={annuler} className={boutonSecondaire}>
                Annuler
              </button>
              <button
                type="button"
                disabled={enCours || description.trim() === ''}
                onClick={() => {
                  definirEnCours(true);
                  void enregistrerLeRapport(description, joindre && chemin !== null).finally(() => definirEnCours(false));
                }}
                className={boutonPrincipal}
              >
                {enCours ? 'Enregistrement…' : 'Enregistrer'}
              </button>
            </div>
          </>
        ) : (
          <>
            <p>Rapport enregistré.</p>
            <p className="text-discret min-h-0 flex-1 font-mono text-xs break-all">{rapport.resultat?.ok === true ? rapport.resultat.dossier : ''}</p>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  if (rapport.resultat?.ok === true) {
                    void navigator.clipboard.writeText(rapport.resultat.dossier).then(() => definirCopie(true));
                  }
                }}
                className={`${boutonSecondaire} inline-flex items-center gap-2`}
              >
                <Copy className="size-4" aria-hidden="true" />
                {copie ? 'Chemin copié' : 'Copier le chemin'}
              </button>
              <button type="button" onClick={() => void window.notes.montrerRapport()} className={`${boutonSecondaire} inline-flex items-center gap-2`}>
                <FolderOpen className="size-4" aria-hidden="true" />
                Montrer le dossier
              </button>
              <button type="button" autoFocus onClick={fermer} className={boutonPrincipal}>
                Fermer
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

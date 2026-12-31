import { useState } from 'react';
import type { FormEvent } from 'react';
import { Sheet } from '../../components/Sheet';
import { useNotes } from '../../state/NotesContext';
import { erreurDePhrase } from '../../state/settings-backup';

/** Phrase de passe, puis le sélecteur de fichier du système. */
export function BackupSheet({ mode, fermer }: { mode: 'sauvegarder' | 'restaurer'; fermer: () => void }) {
  const { sauvegarderReglages, restaurerReglages } = useNotes();
  const [phrase, definirPhrase] = useState('');
  const [confirmation, definirConfirmation] = useState('');
  const [envoi, definirEnvoi] = useState(false);
  const [erreur, definirErreur] = useState<string | null>(null);
  const [fait, definirFait] = useState(false);
  const sauvegarde = mode === 'sauvegarder';

  const envoyer = async (evenement: FormEvent): Promise<void> => {
    evenement.preventDefault();
    const refus = sauvegarde ? erreurDePhrase(phrase, confirmation) : null;
    definirErreur(refus);
    if (refus !== null) {
      return;
    }
    definirEnvoi(true);
    try {
      if (await (sauvegarde ? sauvegarderReglages(phrase) : restaurerReglages(phrase))) {
        definirPhrase('');
        definirConfirmation('');
        definirFait(true);
      }
    } catch (raison) {
      definirErreur(raison instanceof Error ? raison.message : 'Échec.');
    } finally {
      definirEnvoi(false);
    }
  };

  const champ = (libelle: string, valeur: string, changer: (valeur: string) => void) => (
    <label className="block">
      <span className="text-sm font-medium">{libelle}</span>
      <input
        type="password"
        value={valeur}
        onChange={(evenement) => changer(evenement.target.value)}
        required
        autoComplete="off"
        className="mt-1 h-12 w-full rounded-lg bg-texte/10 px-3 text-base outline-none focus:bg-texte/15 focus-visible:ring-2 focus-visible:ring-accent"
      />
    </label>
  );

  return (
    <Sheet titre={sauvegarde ? 'Sauvegarder mes réglages' : 'Restaurer'} fermer={fermer}>
      {fait ? (
        <p role="status" className="px-5 pb-4">
          {sauvegarde ? 'Réglages sauvegardés.' : 'Réglages restaurés.'}
        </p>
      ) : (
        <form onSubmit={(evenement) => void envoyer(evenement)} className="space-y-4 px-5 pb-2">
          {champ('Phrase de passe', phrase, definirPhrase)}
          {sauvegarde && champ('Encore une fois', confirmation, definirConfirmation)}
          {sauvegarde && <p className="text-xs text-discret">Sans elle, le fichier est illisible.</p>}
          {erreur !== null && <p className="rounded-lg bg-erreur/15 px-3 py-2 text-sm text-erreur">{erreur}</p>}
          <button
            type="submit"
            disabled={envoi}
            className="h-12 w-full rounded-lg bg-accent font-medium text-fond outline-none active:bg-accent/80 focus-visible:bg-accent/85 disabled:bg-accent/50"
          >
            {envoi ? 'Patiente…' : 'Choisir le fichier'}
          </button>
        </form>
      )}
    </Sheet>
  );
}

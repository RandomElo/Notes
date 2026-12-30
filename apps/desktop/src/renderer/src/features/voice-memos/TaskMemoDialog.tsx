import { marqueDeMemo } from '@notes/core';
import { Lock } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { MemosState, MemoView } from '../../../../shared/memos-contract';
import { api } from '../../lib/ipc';
import { MemoPlayer, typeAudio } from './MemoPlayer';
import { ecouterMemosDeTaches, signalerLecture, type TaskMemoRequest } from './memo-marker-extension';

/**
 * Lecture d'un mémo de tâche sur place, par le bouton « Écouter » qui suit sa marque.
 * Un second clic le met en pause ; un format que Chromium ne lit pas se rejoue en WAV.
 */
function useLectureSurPlace() {
  const lecture = useRef<{ marque: string; audio: HTMLAudioElement; adresse: string } | null>(null);

  const arreter = (): void => {
    const enCours = lecture.current;
    if (enCours !== null) {
      enCours.audio.pause();
      URL.revokeObjectURL(enCours.adresse);
      lecture.current = null;
    }
    signalerLecture(null);
  };

  useEffect(() => arreter, []);

  const jouer = async (marque: string, memo: MemoView): Promise<void> => {
    if (lecture.current?.marque === marque) {
      arreter();
      return;
    }
    arreter();
    const lancer = async (octets: Uint8Array, type: string): Promise<boolean> => {
      const adresse = URL.createObjectURL(new Blob([octets as Uint8Array<ArrayBuffer>], { type }));
      const audio = new Audio(adresse);
      audio.addEventListener('ended', arreter);
      lecture.current = { marque, audio, adresse };
      signalerLecture(marque);
      try {
        await audio.play();
        return true;
      } catch {
        if (lecture.current?.audio === audio) {
          arreter();
        }
        return false;
      }
    };
    const octets = await api.lireMemo({ chemin: memo.chemin });
    if (octets === null || (await lancer(octets, typeAudio(memo.nom)))) {
      return;
    }
    const decode = await api.convertirMemo({ chemin: memo.chemin });
    if (decode.ok) {
      await lancer(decode.wav, 'audio/wav');
    }
  };

  return { jouer, arreter };
}

/**
 * Fenêtre d'un mémo vocal de tâche (docs/spec/memos.md) : le mémo en haut, à écouter, et un
 * champ où Eloi écrit ce qu'il dit. Son texte prend la place de la marque dans la tâche,
 * puis l'audio part à la corbeille. Ouverte par le bouton « Écrire » qui suit la marque.
 */
export function TaskMemoDialog({ etat, surFin }: { etat: MemosState | null; surFin: () => void }) {
  const [demande, definirDemande] = useState<TaskMemoRequest | null>(null);
  const [texte, definirTexte] = useState('');
  const [octets, definirOctets] = useState<Uint8Array | null>(null);
  const [envoi, definirEnvoi] = useState(false);
  // Nom de l'appareil qui édite la page, relu tant que la fenêtre est ouverte.
  const [verrou, definirVerrou] = useState<string | null>(null);
  const [erreur, definirErreur] = useState<string | null>(null);
  const [forcage, definirForcage] = useState(false);
  const champ = useRef<HTMLTextAreaElement>(null);
  const lecture = useLectureSurPlace();
  const memos = useRef(etat);
  useEffect(() => {
    memos.current = etat;
  }, [etat]);

  useEffect(
    () =>
      ecouterMemosDeTaches((nouvelle) => {
        const trouve = memos.current?.memos.find((candidat) => marqueDeMemo(candidat.date) === nouvelle.marque);
        if (nouvelle.genre === 'ecouter' && trouve !== undefined) {
          void lecture.jouer(nouvelle.marque, trouve);
          return;
        }
        lecture.arreter();
        definirDemande(nouvelle);
        definirVerrou(nouvelle.verrou());
        definirErreur(null);
        definirTexte('');
        definirOctets(null);
      }),
    [],
  );

  useEffect(() => {
    if (demande === null) {
      return;
    }
    const minuterie = window.setInterval(() => definirVerrou(demande.verrou()), 400);
    return () => window.clearInterval(minuterie);
  }, [demande]);

  const memo = demande === null ? undefined : etat?.memos.find((candidat) => marqueDeMemo(candidat.date) === demande.marque);
  const chemin = memo?.chemin ?? null;

  useEffect(() => {
    if (chemin === null) {
      return;
    }
    let actif = true;
    void api.lireMemo({ chemin }).then((lus) => actif && definirOctets(lus));
    return () => {
      actif = false;
    };
  }, [chemin]);

  if (demande === null) {
    return null;
  }
  const fermer = (): void => definirDemande(null);
  const valider = async (): Promise<void> => {
    if (texte.trim() === '' || envoi || verrou !== null) {
      return;
    }
    definirEnvoi(true);
    try {
      const resultat = demande.remplacer(texte);
      if (resultat === 'verrou') {
        definirVerrou(demande.verrou() ?? '');
        return;
      }
      if (resultat === 'absente') {
        definirErreur('La marque du mémo n’est plus dans la page affichée.');
        return;
      }
      if (memo !== undefined) {
        await api.ecarterMemo({ chemin: memo.chemin });
      }
      fermer();
      surFin();
    } finally {
      definirEnvoi(false);
    }
  };
  const forcer = async (): Promise<void> => {
    definirForcage(true);
    try {
      await demande.forcer();
      // L'éditeur redevient modifiable au rendu suivant.
      for (let essai = 0; essai < 20 && demande.verrou() !== null; essai += 1) {
        await new Promise((fin) => window.setTimeout(fin, 50));
      }
      definirVerrou(demande.verrou());
    } finally {
      definirForcage(false);
      // Le bouton disparaît avec l'alerte : le curseur revient dans le champ.
      champ.current?.focus();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 px-4 pt-[14vh]" onMouseDown={fermer}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Mémo de la tâche"
        className="bg-fond flex w-full max-w-lg flex-col gap-3 rounded-2xl p-4 shadow-2xl shadow-black/50"
        onMouseDown={(evenement) => evenement.stopPropagation()}
        onKeyDown={(evenement) => {
          if (evenement.key === 'Escape') {
            evenement.preventDefault();
            fermer();
          } else if (evenement.key === 'Enter' && (evenement.ctrlKey || evenement.metaKey)) {
            evenement.preventDefault();
            void valider();
          }
        }}
      >
        <h2 className="text-sm font-medium">{memo?.titre ?? demande.marque.replace('🎤 ', '')}</h2>
        {memo === undefined ? (
          <p className="text-discret text-sm">L’audio n’est pas encore arrivé sur ce poste.</p>
        ) : octets === null ? (
          <div className="h-8" />
        ) : (
          <MemoPlayer octets={octets} nom={memo.nom} libelle="Écouter le mémo" enWav={() => api.convertirMemo({ chemin: memo.chemin }).then((decode) => (decode.ok ? decode.wav : null))} />
        )}
        {verrou !== null && (
          <div role="alert" className="bg-alerte/15 flex items-start gap-3 rounded-lg p-3 text-sm">
            <Lock className="text-alerte mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <p className="flex-1">Page en cours de modification sur {verrou === '' ? 'un autre appareil' : `«\u00a0${verrou}\u00a0»`}.</p>
            <button
              type="button"
              disabled={forcage}
              onClick={() => void forcer()}
              title="L'autre appareil passera en lecture seule. S'il avait des modifications pas encore synchronisées, elles seront gardées à côté de la page."
              className="bg-texte/10 hover:bg-texte/20 focus-visible:bg-accent/40 shrink-0 rounded px-2 py-1 outline-0 disabled:opacity-50"
            >
              Forcer l'édition
            </button>
          </div>
        )}
        {erreur !== null && (
          <p role="alert" className="bg-erreur/10 rounded-lg p-3 text-sm">
            {erreur}
          </p>
        )}
        <textarea
          ref={champ}
          autoFocus
          aria-label="Ce que dit le mémo"
          placeholder="Ce que dit le mémo"
          value={texte}
          rows={4}
          onChange={(evenement) => definirTexte(evenement.target.value)}
          className="bg-surface w-full resize-none rounded-lg px-3 py-2 outline-none focus:bg-texte/10"
        />
        <div className="flex justify-end gap-2">
          <button type="button" onClick={fermer} className="text-discret rounded-lg px-3 py-1.5 text-sm outline-none hover:bg-texte/10 focus-visible:bg-texte/15">
            Annuler
          </button>
          <button
            type="button"
            disabled={texte.trim() === '' || envoi || verrou !== null}
            onClick={() => void valider()}
            className="bg-accent text-fond rounded-lg px-3 py-1.5 text-sm outline-none hover:opacity-90 focus-visible:opacity-90 disabled:opacity-40"
          >
            Écrire dans la tâche
          </button>
        </div>
      </div>
    </div>
  );
}

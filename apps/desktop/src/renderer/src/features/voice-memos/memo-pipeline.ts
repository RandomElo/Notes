import type { MemoView } from '../../../../shared/memos-contract';
import { api } from '../../lib/ipc';
import { versWav16k } from './audio-convert';
import type { MemoStep } from './memo-timing';

export type EtapeEnCours = MemoStep;
export type Etat =
  | {
      genre: 'encours';
      etape: EtapeEnCours;
      transcription: number | null;
      /** Début de l'étape, pour le temps restant. */
      depuis: number;
      /** Mise en forme estimée sur le texte réellement transcrit ; undefined avant la transcription. */
      miseEnFormeMs?: number | null;
    }
  | {
      genre: 'comparaison';
      brut: string;
      propre: string;
      /** Durées : audio, transcription. */
      duree: number;
      transcription: number;
      avertissements: string[];
      /** La mise en forme n'a pas pu se faire : on propose le texte brut. */
      sansMiseEnForme: string | null;
    }
  | { genre: 'erreur'; message: string };

/** Le travail d'un mémo : audio converti, transcrit, mis en forme. */
export async function traiter(memo: MemoView, surEtape: (etape: EtapeEnCours, transcription: number | null, miseEnFormeMs?: number | null) => void): Promise<Etat> {
  surEtape('lecture', null);
  const octets = await api.lireMemo({ chemin: memo.chemin });
  if (octets === null) {
    return { genre: 'erreur', message: 'Ce mémo n’est plus là.' };
  }
  let converti;
  try {
    converti = await versWav16k(octets);
  } catch {
    // Un format que Chromium ne lit pas (AMR, WMA, AIFF…) : le ffmpeg livré avec Notes le décode.
    const decode = await api.convertirMemo({ chemin: memo.chemin });
    if (!decode.ok) {
      return { genre: 'erreur', message: decode.message };
    }
    converti = decode;
  }
  surEtape('transcription', null);
  const transcription = await api.transcrireMemo({ wav: converti.wav });
  if (!transcription.ok) {
    return { genre: 'erreur', message: transcription.message };
  }
  if (transcription.texte.trim() === '') {
    return { genre: 'erreur', message: 'Rien n’a été entendu dans ce mémo.' };
  }
  // Le texte est là : la mise en forme s'estime maintenant sur sa vraie longueur.
  surEtape('mise-en-forme', transcription.dureeMs, await api.estimerMiseEnFormeMemo({ caracteres: transcription.texte.trim().length }).catch(() => null));
  const base = { genre: 'comparaison' as const, brut: transcription.texte, duree: converti.duree * 1000, transcription: transcription.dureeMs };
  const mise = await api.lancerIa({ fonction: 'memo', markdown: transcription.texte, titre: memo.titre });
  if (!mise.ok) {
    return { ...base, propre: transcription.texte, avertissements: [], sansMiseEnForme: mise.message };
  }
  return { ...base, propre: mise.markdown, avertissements: mise.avertissements, sansMiseEnForme: null };
}


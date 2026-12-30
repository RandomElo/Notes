import type { NotesApi } from '../../../shared/ipc-contract';
import { instrumenter } from '../features/bug-report/recorder';

declare global {
  interface Window {
    /** API exposée par le preload. Seul point de contact avec le main. */
    readonly notes: NotesApi;
  }
}

/** Chaque appel est noté pendant un enregistrement de rapport de problème (docs/spec/rapport.md), sans les contenus. */
export const api: NotesApi = instrumenter(window.notes);

import { describe, expect, it } from 'vitest';
import { lireMarkdown } from '../markdown/parse';
import { markdownDuBloc, retrouverBloc } from './find-block';

const page = (corps: string) => lireMarkdown(corps).document;

/** Markdown du bloc retrouvé et son début, ou null. */
function retrouve(corps: string, markdown: string, rang: number) {
  const document = page(corps);
  const place = retrouverBloc(document, markdown, rang);
  if (place === null) {
    return null;
  }
  const bloc = document.nodeAt(place.debut)!;
  expect(place.fin).toBe(place.debut + bloc.nodeSize);
  return { markdown: markdownDuBloc(bloc), debut: place.debut };
}

describe('retrouverBloc', () => {
  it('garde le bloc resté à sa place', () => {
    expect(retrouve('Un\n\nDeux\n', 'Deux', 1)).toEqual({ markdown: 'Deux', debut: 4 });
  });

  it('suit le bloc déplacé par un ajout venu d’ailleurs', () => {
    expect(retrouve('Nouveau\n\nUn\n\nDeux\n', 'Deux', 1)).toEqual({ markdown: 'Deux', debut: 13 });
  });

  it('prend le plus proche quand le même texte revient plusieurs fois', () => {
    expect(retrouve('Idem\n\nUn\n\nDeux\n\nIdem\n', 'Idem', 2)?.debut).toBe(16);
  });

  it('ne trouve rien quand le bloc a changé ou disparu', () => {
    expect(retrouve('Un\n\nDeux, revu sur le PC\n', 'Deux', 1)).toBeNull();
    expect(retrouve('Un\n', 'Deux', 1)).toBeNull();
  });
});

import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { ecrireMarkdown } from '../markdown/serialize';

/** Le Markdown d'un seul bloc de premier niveau, sans la fin de ligne. */
export function markdownDuBloc(bloc: ProseMirrorNode): string {
  return ecrireMarkdown(bloc.type.schema.topNodeType.create(null, bloc)).replace(/\r?\n+$/, '');
}

/**
 * Où est passé un bloc relevé plus tôt, la page ayant pu changer depuis : le
 * bloc dont le Markdown est celui d'alors, au même rang, sinon le plus proche.
 * Null s'il n'y est plus : il ne faut alors rien remplacer.
 */
export function retrouverBloc(page: ProseMirrorNode, markdown: string, rang: number): { debut: number; fin: number } | null {
  let trouve: { debut: number; fin: number } | null = null;
  let ecart = Infinity;
  page.forEach((bloc, debut, autre) => {
    if (Math.abs(autre - rang) < ecart && markdownDuBloc(bloc) === markdown) {
      trouve = { debut, fin: debut + bloc.nodeSize };
      ecart = Math.abs(autre - rang);
    }
  });
  return trouve;
}

import { natureDIcone } from '@notes/core';
import type { PageMode, TreeNode } from '@notes/core';
import { estTableauDeBase, ecrireMarkdown, lireMarkdown } from '@notes/document';
import type { OutlineEntry } from '@notes/document';
import { SubpagesBlock, variablesDeSurcharge } from '@notes/ui';
import type { Theme } from '@notes/ui';
import type { Editor } from '@tiptap/react';
import { Copy, Download, FileText, List, ListChecks, Settings2, Sparkles, Table2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { MemosState } from '../../../../shared/memos-contract';
import { api } from '../../lib/ipc';
import { AiDialog } from '../ai/AiDialog';
import { blocsSelectionnes } from '../ai/selected-blocks';
import type { BlockRange } from '../ai/selected-blocks';
import { MemoList } from '../voice-memos/MemoList';
import { ConflictNotice, useConflits } from '../conflicts/ConflictNotice';
import { PageHeaderIcon } from '../page-icon/PageHeaderIcon';
import { PageIcon } from '../page-icon/PageIcon';
import { ContextMenu } from '../sidebar/ContextMenu';
import type { MenuItem } from '../sidebar/ContextMenu';
import { OutlineDialog } from '../outline/OutlineDialog';
import { OutlineRail } from '../outline/OutlineRail';
import { allerAuTitre, useOutline } from '../outline/useOutline';
import { BaseModeDialog } from '../database/BaseModeDialog';
import { DatabaseView } from '../database/DatabaseView';
import type { SaveState } from './page-saver';
import { PageTitle } from './PageTitle';
import { usePageLock } from './usePageLock';
import { EditorSurface } from './EditorSurface';
import { LockNotice } from './LockNotice';
import { PageTopBar } from './PageTopBar';
import { usePageModes } from './usePageModes';

type Chargement = { etat: 'lecture' } | { etat: 'pret'; corps: string; surcharges: Record<string, string>; largeurs: number[][] } | { etat: 'erreur'; message: string };

interface PageEditorProps {
  /** La page ouverte. Le composant est recréé quand on change de page (clé = identifiant). */
  noeud: TreeNode;
  /** Renomme la page ouverte. Rend le message d'erreur en cas d'échec, null sinon. */
  surRenommage: (titre: string) => Promise<string | null>;
  /** Crée une sous-page de la page ouverte (commande « Page enfant » du menu « / »). */
  surSousPage: () => void;
  /** Vrai quand le curseur doit aller dans le contenu (page qui vient d'être créée et nommée). */
  entrer: boolean;
  surEntree: () => void;
  /** Le thème appliqué : les couleurs propres à la page s'y ajoutent. */
  theme: Theme;
  /** Ouvre l'écran de résolution d'une version en conflit de cette page. */
  surConflit: (sauvegarde: string) => void;
  /** Ouvre une page depuis un lien ou une mention. « nouvelOnglet » : Ctrl+clic ou clic du milieu. */
  surOuvrirPage: (id: string, nouvelOnglet: boolean) => void;
  /** Ouvre le choix de l'icône de la page sous ce point. */
  surIcone: (x: number, y: number) => void;
  /** Ouvre la fenêtre d'export de la page. */
  surExport: () => void;
  /** Passe la page en mode liste de tâches, ou l'en sort. Rend le message d'erreur, null sinon. */
  surMode: (mode: PageMode | null) => Promise<string | null>;
  /** Mémos en attente, pour la page « Mémos vocaux » seulement (docs/spec/memos.md) ; null pour toute autre page. */
  memos: MemosState | null;
  surMemos: (etat: MemosState) => void;
  /** Les sous-pages ont changé hors de l'arborescence (ligne ajoutée à une base) : elle se relit. */
  surArbreModifie: () => void;
  /** Met des pages à la corbeille (une ligne d'une base), leurs onglets se fermant. */
  surCorbeille: (noeuds: TreeNode[]) => Promise<boolean>;
}

/** Page ouverte : fil d'Ariane, titre, puis l'éditeur de son contenu. */
export function PageEditor({
  noeud,
  surRenommage,
  surSousPage,
  entrer,
  surEntree,
  theme,
  surConflit,
  surOuvrirPage,
  surIcone,
  surExport,
  surMode,
  memos,
  surMemos,
  surArbreModifie,
  surCorbeille,
}: PageEditorProps) {
  // Entrée ou flèche bas dans le titre : le curseur passe au début du contenu.
  const [descentes, descendre] = useState(0);
  const [chargement, definirChargement] = useState<Chargement>({ etat: 'lecture' });
  const [enregistrement, definirEnregistrement] = useState<SaveState>({ genre: 'enregistre' });
  const cheminDeDepart = useRef(noeud.chemin);
  const verrou = usePageLock(noeud.chemin);
  const lectureSeule = verrou.verrou.etat === 'autre';
  const conflits = useConflits(noeud.chemin);
  const [editeur, definirEditeur] = useState<Editor | null>(null);
  const sommaire = useOutline(editeur);
  const [sommaireOuvert, definirSommaireOuvert] = useState(false);
  const [iaOuverte, definirIaOuverte] = useState(false);
  // Blocs sélectionnés à l'ouverture des fonctions IA : elles ne portent que sur eux. null : toute la page.
  const [zoneIa, definirZoneIa] = useState<BlockRange | null>(null);
  // Menu « ⋮ » du haut de la page, ouvert sous son bouton.
  const [menu, definirMenu] = useState<{ x: number; y: number } | null>(null);
  const boutonMenu = useRef<HTMLButtonElement>(null);
  // Le fil d'Ariane de la page : titres séparés par « / ». « Copier le chemin » en copie exactement ce texte.
  const filDAriane = noeud.chemin.split('/').join(' / ');
  const [cheminCopie, definirCheminCopie] = useState(false);
  useEffect(() => {
    if (!cheminCopie) {
      return;
    }
    const attente = window.setTimeout(() => definirCheminCopie(false), 1500);
    return () => window.clearTimeout(attente);
  }, [cheminCopie]);
  const { modeListe, modeBase, erreurDeMode, basculerModeListe, basculerBase, passerEnBase, choixDuModeDeBase, definirChoixDuModeDeBase, parametresDeBase, definirParametresDeBase } = usePageModes(noeud, editeur, surMode);
  // Corps de la page tel qu'il est dans l'éditeur, en Markdown (fourni par la surface d'édition).
  const lireCorps = useRef<(() => string) | null>(null);
  const lireLeCorps = useMemo(() => () => lireCorps.current?.() ?? '', []);
  const allerA = (entree: OutlineEntry): void => {
    definirSommaireOuvert(false);
    if (editeur !== null && !editeur.isDestroyed) {
      allerAuTitre(editeur, entree);
    }
  };

  useEffect(() => {
    let actif = true;
    void api.lirePage({ chemin: cheminDeDepart.current }).then((lu) => {
      if (actif) {
        definirChargement(lu.ok ? { etat: 'pret', corps: lu.corps, surcharges: lu.surcharges, largeurs: lu.largeursDesTableaux } : { etat: 'erreur', message: lu.erreur.message });
      }
    });
    return () => {
      actif = false;
    };
  }, []);

  // Couleurs propres à cette page (`theme_overrides` du front-matter) : posées sur son conteneur, elles ne
  // débordent pas sur l'arborescence. Ce qui n'est pas une couleur de la palette est ignoré.
  const surcharges = chargement.etat === 'pret' ? chargement.surcharges : null;
  const couleurs = useMemo(() => (surcharges === null ? {} : variablesDeSurcharge(surcharges, theme).variables), [surcharges, theme]);
  const surSurcharges = useMemo(
    () => (recues: Record<string, string>) =>
      definirChargement((actuel) => (actuel.etat === 'pret' && JSON.stringify(actuel.surcharges) !== JSON.stringify(recues) ? { ...actuel, surcharges: recues } : actuel)),
    [],
  );

  return (
    <div data-zone-page style={couleurs as CSSProperties} className="bg-fond text-texte -mr-6 -ml-12 flex min-h-full pr-6 pl-12">
      <article className="mx-auto max-w-(--ui-largeur-contenu) min-w-0 flex-1 pb-[40vh]">
        <PageTopBar filDAriane={filDAriane} cheminCopie={cheminCopie} enregistrement={chargement.etat === 'pret' ? enregistrement : null} menu={menu} definirMenu={definirMenu} boutonMenu={boutonMenu} />
        {/* Le titre de la page est le niveau 1 : dans le contenu, `#` est le premier niveau en dessous. */}
        <div className={`group/entete ${natureDIcone(noeud.icone) === null ? 'pt-3.5' : 'pt-6'}`}>
          <PageHeaderIcon icone={noeud.icone} chemin={noeud.chemin} lectureSeule={lectureSeule} surOuverture={surIcone} />
          <PageTitle titre={noeud.titre} surRenommage={surRenommage} surDescente={() => descendre((compte) => compte + 1)} lectureSeule={lectureSeule} />
        </div>

        {modeBase ? (
          <DatabaseView
            chemin={noeud.chemin}
            signatureDesLignes={noeud.enfants.map((enfant) => `${enfant.id ?? ''}:${enfant.titre}:${enfant.icone ?? ''}`).join('|')}
            etats={theme.database.states}
            lectureSeule={lectureSeule}
            editeur={editeur}
            surOuvrirPage={surOuvrirPage}
            surArbreModifie={surArbreModifie}
            surCorbeille={async (cheminDeLaLigne) => {
              const enfant = noeud.enfants.find((autre) => autre.chemin === cheminDeLaLigne);
              return enfant === undefined ? false : surCorbeille([enfant]);
            }}
            parametresOuverts={parametresDeBase}
            surFermerParametres={() => definirParametresDeBase(false)}
          />
        ) : (
          <SubpagesBlock
            pages={noeud.enfants.filter((enfant) => enfant.id !== null).map((enfant) => ({ cle: enfant.id!, titre: enfant.titre }))}
            icone={(page) => {
              const enfant = noeud.enfants.find((autre) => autre.id === page.cle);
              return enfant === undefined ? null : (
                <PageIcon
                  icone={enfant.icone}
                  chemin={enfant.chemin}
                  defaut={enfant.mode === 'todo' ? <ListChecks className="size-[1em]" /> : <FileText className="size-[1em]" />}
                  className="text-discret"
                />
              );
            }}
            ouvrir={(page, evenement) => surOuvrirPage(page.cle, evenement.button === 1 || !(evenement.ctrlKey || evenement.metaKey))}
            {...(lectureSeule ? {} : { creer: surSousPage })}
          />
        )}
        {verrou.verrou.etat === 'autre' && <LockNotice nom={verrou.verrou.nom} surForcage={verrou.forcer} />}
        <ConflictNotice conflits={conflits} surResolution={surConflit} />
        {memos !== null && <MemoList etat={memos} surEtat={surMemos} />}
        {erreurDeMode !== null && (
          <p role="alert" className="bg-erreur/10 mb-4 rounded-md p-3 text-sm">
            Le mode de la page n'a pas pu être changé : {erreurDeMode}
          </p>
        )}

        {chargement.etat === 'erreur' && (
          <p role="alert" className="bg-erreur/10 rounded-md p-3 text-sm">
            Cette page n'a pas pu être lue : {chargement.message}
          </p>
        )}
        {chargement.etat === 'pret' && (
          <EditorSurface
            corps={chargement.corps}
            largeurs={chargement.largeurs}
            id={noeud.id ?? ''}
            chemin={noeud.chemin}
            surOuvrirPage={surOuvrirPage}
            surEtat={definirEnregistrement}
            surSousPage={surSousPage}
            descentes={descentes}
            entrer={entrer}
            surEntree={surEntree}
            surSurcharges={surSurcharges}
            lectureSeule={lectureSeule}
            nomDuVerrou={verrou.verrou.etat === 'autre' ? verrou.verrou.nom : null}
            surForcage={verrou.forcer}
            surFrappe={verrou.signalerFrappe}
            surEditeur={definirEditeur}
            surLecteurDeCorps={(lecteur) => {
              lireCorps.current = lecteur;
            }}
            modeListe={modeListe}
            surModeListe={() => void basculerModeListe()}
          />
        )}
      </article>
      {choixDuModeDeBase && (
        <BaseModeDialog aDesSousPages={noeud.enfants.some((enfant) => enfant.id !== null)} remplaceUnTableau={editeur?.state.doc.content.content.some(estTableauDeBase) === true} surChoix={(lignes) => void passerEnBase(lignes)} surAnnulation={() => definirChoixDuModeDeBase(false)} />
      )}
      {menu !== null && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          elements={[
            { libelle: 'Sommaire de la page', icone: List, action: () => definirSommaireOuvert(true) },
            // Ce qui modifie la page n'est pas proposé en lecture seule ni avant qu'elle soit chargée.
            ...(lectureSeule || chargement.etat !== 'pret'
              ? []
              : ([
                  { libelle: modeListe ? 'Quitter le mode liste' : 'Passer en liste de tâches', icone: ListChecks, action: () => void basculerModeListe() },
                  ...(modeBase ? [{ libelle: 'Paramètres de la base', icone: Settings2, action: () => definirParametresDeBase(true) }] : []),
                  { libelle: modeBase ? 'Quitter la base de données' : 'Passer en base de données', icone: Table2, action: () => void basculerBase() },
                  {
                    libelle: 'Fonctions IA',
                    icone: Sparkles,
                    action: () => {
                      definirZoneIa(editeur === null ? null : blocsSelectionnes(editeur.state));
                      definirIaOuverte(true);
                    },
                  },
                ] satisfies MenuItem[])),
            { libelle: 'Copier le chemin', icone: Copy, action: () => void navigator.clipboard.writeText(filDAriane).then(() => definirCheminCopie(true)) },
            { libelle: 'Exporter la page', icone: Download, action: surExport },
          ]}
          surFermeture={() => definirMenu(null)}
          // Après un choix, le focus va à ce que l'action ouvre (fenêtre, contenu) : seul Échap le rend au bouton.
          surAnnulation={() => boutonMenu.current?.focus()}
        />
      )}
      <OutlineRail entrees={sommaire.entrees} courant={sommaire.courant} surChoix={allerA} />
      {iaOuverte && editeur !== null && (
        <AiDialog
          titre={noeud.titre}
          lireCorps={zoneIa === null ? lireLeCorps : () => ecrireMarkdown(editeur.state.doc.cut(zoneIa.from, zoneIa.to))}
          surLaSelection={zoneIa !== null}
          surAcceptation={(markdown) => {
            if (editeur.isDestroyed) {
              return;
            }
            // Une seule transaction, gardée dans l'historique : Ctrl+Z rend la page d'avant. L'enregistrement suit comme pour une frappe.
            if (zoneIa === null) {
              editeur.commands.setContent(lireMarkdown(markdown).document.toJSON() as object, { emitUpdate: true });
            } else {
              // Seuls les blocs sélectionnés sont remplacés ; la fenêtre, modale, a empêché toute frappe entre-temps.
              const contenu = editeur.schema.nodeFromJSON(lireMarkdown(markdown).document.toJSON()).content;
              editeur.view.dispatch(editeur.state.tr.replaceWith(zoneIa.from, zoneIa.to, contenu));
            }
          }}
          surFermeture={() => {
            definirIaOuverte(false);
            editeur.view.focus();
          }}
        />
      )}
      {sommaireOuvert && (
        <OutlineDialog
          titre={noeud.titre}
          entrees={sommaire.entrees}
          courant={sommaire.courant}
          surChoix={allerA}
          surFermeture={() => {
            definirSommaireOuvert(false);
            editeur?.commands.focus(undefined, { scrollIntoView: false });
          }}
        />
      )}
    </div>
  );
}

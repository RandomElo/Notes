import type { TreeNode } from '@notes/core';
import { dossierParent, trouverNoeud } from '@notes/core';
import { ChevronRight } from 'lucide-react';
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { AiUsageScreen, ConflictDialog, ExportDialog, MarkdownDropDialog, NotionImportPanel, ThemePanel, TrashScreen } from './lazy-screens';
import { oublierBrouillonsSauf } from './features/conflicts/conflict-draft';
import { useSyncStatus } from './features/status-bar/useSyncStatus';
import { PageEditor } from './features/editor/PageEditor';
import { PageErrorBoundary } from './features/error-log/PageErrorBoundary';
import { BrokenMentions } from './features/mentions/BrokenMentions';
import { IconPicker } from './features/page-icon/IconPicker';
import { annuaireDesPages } from './features/mentions/pages-directory';
import { renommerEnSuivantLesMentions } from './features/mentions/rename-follow';
import { toutEnregistrer } from './features/editor/pending-saves';
import { PageSummary } from './features/page/PageSummary';
import { UnusedFiles } from './features/unused-files/UnusedFiles';
import { WebpConversion } from './features/images/WebpConversion';
import { SettingsScreen } from './features/settings/SettingsScreen';
import { NasConnectionPanel } from './features/settings/NasConnectionPanel';
import { Sidebar } from './features/sidebar/Sidebar';
import { ThemeNotice } from './features/theme/ThemeNotice';
import { ThemeSummary } from './features/theme/ThemeSummary';
import { useTheme } from './features/theme/useTheme';
import { TitleBar } from './features/title-bar/TitleBar';
import { cleDeNoeud, clesDesAncetres, trouverParCle } from './features/sidebar/tree-model';
import { definirContexteDuRapport } from './features/bug-report/recorder';
import { StatusBar } from './features/status-bar/StatusBar';
import { AiPanel } from './features/ai/AiPanel';
import { useMemos } from './features/voice-memos/useMemos';
import { TaskMemoDialog } from './features/voice-memos/TaskMemoDialog';
import { ajouterALaPageOuverte } from './features/markdown-drop/append-target';
import { SpellcheckPanel } from './features/spellcheck/SpellcheckPanel';
import { useSpellcheck } from './features/spellcheck/useSpellcheck';
import { PageSearch } from './features/page-search/PageSearch';
import { PageSearchDialog } from './features/page-search/PageSearchDialog';
import { TabBar } from './features/tabs/TabBar';
import { ajouter, deplacer, estEtatDOnglets, etatInitial, fermer, fermerLesPages, ongletActif, ouvrir } from './features/tabs/tabs-model';
import type { TabsState } from './features/tabs/tabs-model';
import { usePendingPages } from './features/tabs/usePendingPages';
import { VaultChooser } from './features/welcome/VaultChooser';
import { useAppShortcuts } from './features/app-shell/useAppShortcuts';
import { useCenterScreen } from './features/app-shell/useCenterScreen';
import { useMarkdownDrop } from './features/app-shell/useMarkdownDrop';
import { usePageCreation } from './features/app-shell/usePageCreation';
import { useRecentPages } from './features/app-shell/useRecentPages';
import { api } from './lib/ipc';
import { estBooleen, estListeDeTextes, estNombreOuNull, useStoredState } from './state/useStoredState';
import { useVault } from './state/useVault';

/**
 * Onglets du premier lancement de cette version : la page ouverte jusqu'ici
 * (`notes.selection`, d'avant les onglets) devient le premier onglet.
 */
function ongletsDeDepart(): TabsState {
  try {
    const ancienne: unknown = JSON.parse(window.localStorage.getItem('notes.selection') ?? 'null');
    return etatInitial(typeof ancienne === 'string' ? ancienne : null);
  } catch {
    return etatInitial(null);
  }
}

/** Disposition générale : arborescence à gauche, éditeur de la page ouverte ou réglages au centre. */
export function App() {
  const vault = useVault();
  // Mémos vocaux (docs/spec/memos.md) : la page « Mémos vocaux » peut être masquée de l'arborescence sur ce poste.
  const memos = useMemos();
  const memosMasques = memos.etat?.masquee === true;
  const vaultAffiche = useMemo(() => (memosMasques ? { ...vault, arbre: vault.arbre.filter((noeud) => noeud.role !== 'memos') } : vault), [vault, memosMasques]);
  // undefined tant que l'état du vault n'est pas connu : le thème attend de savoir quel dossier lire.
  const theme = useTheme(vault.etat === null ? undefined : vault.etat.dossier);
  useSpellcheck();
  const { ecran, definirEcran, reglagesOuverts, corbeilleOuverte, ouvrirHistoriqueIa } = useCenterScreen();
  const [onglets, definirOnglets] = useStoredState<TabsState>('notes.onglets', ongletsDeDepart(), estEtatDOnglets);
  const selection = ongletActif(onglets)?.cle ?? null;
  const { recentes, ouvertures } = useRecentPages(selection, vault.arbre);
  // Fenêtre de recherche de Notes, quand la barre de recherche du poste n'est pas installée.
  const [rechercheOuverte, definirRechercheOuverte] = useState(false);
  /** La barre de recherche du poste (`../BarreRecherche`), sinon la recherche de Notes (docs/spec/interface.md). */
  const ouvrirLaRecherche = useCallback(() => {
    void api.ouvrirBarreDeRecherche().then((ouverte) => {
      if (!ouverte) {
        definirRechercheOuverte(true);
      }
    });
  }, []);
  const [depot, definirDepot] = useMarkdownDrop();
  const [barreVisible, definirBarreVisible] = useStoredState<boolean>('notes.barre-laterale', true, estBooleen);
  const [largeurDeBarre, definirLargeurDeBarre] = useStoredState<number | null>('notes.largeur-barre-laterale', null, estNombreOuNull);
  const [listeDeplies, definirListeDeplies] = useStoredState<string[]>('notes.deplies', [], estListeDeTextes);
  const [renommage, definirRenommage] = useState<string | null>(null);
  // Choix de l'icône d'une page ouvert, depuis le haut de la page ou le menu de l'arborescence.
  // Page dont la fenêtre d'export est ouverte, par son chemin : le nœud est relu dans l'arbre à jour.
  const [exportDe, definirExportDe] = useState<string | null>(null);
  const noeudAExporter = exportDe === null ? null : trouverNoeud(vault.arbre, exportDe);
  const [choixDIcone, definirChoixDIcone] = useState<{ chemin: string; icone: string | null; x: number; y: number } | null>(null);
  // Fenêtre des conflits ouverte, sur une version précise (bandeau de la page) ou sur la liste (null).
  const [conflits, definirConflits] = useState<{ depart: string | null } | null>(null);
  // État de la sync, partagé par la barre du bas et la fenêtre des conflits.
  const etatSync = useSyncStatus();
  // Les choix gardés d'une version qui n'est plus là (réglée ailleurs, supprimée) sont oubliés.
  // Seulement après un cycle complet : désactivée ou au démarrage, la liste est vide sans rien dire.
  const sauvegardesConnues = etatSync !== null && etatSync.derniereSync !== null && etatSync.etat !== 'injoignable' ? etatSync.sauvegardes : undefined;
  useEffect(() => {
    if (sauvegardesConnues !== undefined) {
      oublierBrouillonsSauf(sauvegardesConnues);
    }
  }, [sauvegardesConnues]);
  // Augmente après une résolution : l'éditeur de la page repart du fichier enregistré.
  const [rechargements, definirRechargements] = useState(0);
  const deplies = useMemo(() => new Set(listeDeplies), [listeDeplies]);
  const fermerChoixDIcone = useCallback(() => definirChoixDIcone(null), []);

  const deplier = useCallback(
    (cles: string[], deplie = true) => {
      definirListeDeplies((precedente) => {
        const suivante = new Set(precedente);
        for (const cle of cles) {
          if (deplie) {
            suivante.add(cle);
          } else {
            suivante.delete(cle);
          }
        }
        return [...suivante];
      });
    },
    [definirListeDeplies],
  );

  /** Ouvre une page : dans son onglet s'il y en a un, sinon dans l'onglet affiché ou un nouveau. */
  const selectionner = useCallback(
    (cle: string, nouvelOnglet = false) => {
      definirOnglets((etat) => ouvrir(etat, cle, nouvelOnglet));
      definirEcran('page');
    },
    [definirOnglets, definirEcran],
  );

  /** Change d'onglet, ou en ferme un : les réglages et l'écran des conflits laissent la place à la page. */
  const changerDOnglets = useCallback(
    (changement: (etat: TabsState) => TabsState) => {
      definirOnglets(changement);
      definirEcran('page');
    },
    [definirOnglets, definirEcran],
  );

  /** Ouvre la fenêtre des conflits, sur une version (bandeau de la page) ou sur leur liste (détail de la sync). */
  const ouvrirConflit = useCallback((sauvegarde: string | null) => definirConflits({ depart: sauvegarde }), []);
  const fermerConflits = useCallback(() => definirConflits(null), []);
  /** Titre de la page ou du dossier d'une sauvegarde de conflit, posée dans son dossier. */
  const titreDeConflit = useCallback(
    (sauvegarde: string) => {
      const dossier = dossierParent(sauvegarde);
      return trouverNoeud(vault.arbre, dossier)?.titre ?? (dossier === '' ? 'Dossier des notes' : (dossier.split('/').pop() ?? dossier));
    },
    [vault.arbre],
  );

  const { creer, abandonnerPage, finDeRenommage, aEcrire, definirAEcrire, contenuRejoint } = usePageCreation({ vault, selection, selectionner, deplier, definirOnglets, definirRenommage });

  /**
   * Met des pages à la corbeille. La page ouverte est d'abord enregistrée : sa dernière frappe part
   * avec elle. Les onglets de ces pages et de leurs sous-pages se ferment.
   */
  const mettreALaCorbeille = useCallback(
    async (noeuds: TreeNode[]): Promise<boolean> => {
      await toutEnregistrer();
      const retirees = new Set<string>();
      const relever = (noeud: TreeNode): void => {
        retirees.add(cleDeNoeud(noeud));
        noeud.enfants.forEach(relever);
      };
      noeuds.forEach(relever);
      const fait = await vault.mettreALaCorbeille(noeuds.map((noeud) => noeud.chemin));
      if (fait) {
        definirOnglets((etat) => fermerLesPages(etat, retirees));
      }
      return fait;
    },
    [vault, definirOnglets],
  );

  // Les mentions lisent titres et icônes dans l'annuaire des pages, tenu à jour depuis l'arborescence.
  useEffect(() => {
    annuaireDesPages.definirArbre(vault.arbre);
  }, [vault.arbre]);
  useEffect(() => {
    annuaireDesPages.recentes = recentes;
  }, [recentes]);

  const noeudSelectionne = trouverParCle(vault.arbre, selection);

  const pageDeReference = ecran === 'page' && noeudSelectionne?.importe === true ? noeudSelectionne : null;
  useAppShortcuts({ ouvrirLaRecherche, creer, vault, pageDeReference });

  // Page demandée par la barre de recherche du poste (`--page=<id>`), au lancement ou Notes déjà ouverte.
  useEffect(() => {
    const prendre = (): void => {
      void api.prendrePageDemandee().then((id) => {
        if (id !== null) {
          selectionner(id);
          definirAEcrire(id);
        }
      });
    };
    prendre();
    return api.surPageDemandee(prendre);
  }, [selectionner, definirAEcrire]);

  // La page ouverte doit rester visible dans l'arborescence, même après un déplacement.
  const cheminSelectionne = noeudSelectionne?.chemin;
  useEffect(() => {
    if (cheminSelectionne !== undefined) {
      const ancetres = clesDesAncetres(vault.arbre, cheminSelectionne);
      if (ancetres.some((cle) => !deplies.has(cle))) {
        deplier(ancetres);
      }
    }
    // Dépendance volontairement réduite : seul un changement d'emplacement de la page ouverte
    // doit rouvrir ses ancêtres, pas un repli fait à la main.
  }, [cheminSelectionne]);

  // Fermeture de la fenêtre : la page ouverte est enregistrée avant que le main ne ferme pour de bon.
  useEffect(() => api.surFermetureDemandee(() => void toutEnregistrer().then(() => api.confirmerFermeture())), []);

  const sansVault = vault.etat !== null && vault.etat.dossier === null;

  // Titre et chemin de la page de chaque onglet ; un onglet dont la page n'existe plus reste, vide.
  const pagesDesOnglets = onglets.onglets.map((onglet) => ({ onglet, noeud: trouverParCle(vault.arbre, onglet.cle) }));
  const enAttente = usePendingPages(pagesDesOnglets.flatMap(({ noeud }) => (noeud?.importe === true ? [noeud.chemin] : [])));
  // Le rapport de problème sait quelle page est ouverte.
  definirContexteDuRapport(() => ({ chemin: noeudSelectionne?.chemin ?? null, titre: noeudSelectionne?.titre ?? null, onglets: onglets.onglets.length }));
  const barreDOnglets =
    vault.etat?.dossier == null ? null : (
      <TabBar
        onglets={pagesDesOnglets.map(({ onglet, noeud }) => ({
          ...onglet,
          titre: noeud?.titre ?? 'Nouvel onglet',
          icone: noeud?.icone ?? null,
          chemin: noeud?.chemin ?? '',
          enAttente: noeud?.importe === true && enAttente.has(noeud.chemin),
        }))}
        actif={onglets.actif}
        surActivation={(id) => changerDOnglets((etat) => ({ ...etat, actif: id }))}
        surFermeture={(id) => changerDOnglets((etat) => fermer(etat, id))}
        surNouveau={() => changerDOnglets((etat) => ajouter(etat))}
        surDeplacement={(id, rang) => definirOnglets((etat) => deplacer(etat, id, rang))}
      />
    );

  return (
    <div className="flex h-full flex-col">
      <TitleBar dossier={vault.etat?.dossier ?? null}>{barreDOnglets}</TitleBar>

      <div className="relative flex min-h-0 flex-1">
        {vault.etat?.dossier != null && barreVisible && (
          <Sidebar
            vault={vaultAffiche}
            memosMasques={memosMasques}
            surMasquageDesMemos={(masquer) => void api.masquerMemos({ masquer }).then(memos.definir)}
            selection={ecran !== 'page' ? null : selection}
            surSelection={selectionner}
            deplies={deplies}
            surDepliage={(cle, deplie) => deplier([cle], deplie)}
            renommage={renommage}
            surRenommage={finDeRenommage}
            surCreation={(parent) => void creer(parent)}
            surAbandon={abandonnerPage}
            surIcone={(noeud, x, y) => definirChoixDIcone({ chemin: noeud.chemin, icone: noeud.icone, x, y })}
            surCorbeille={mettreALaCorbeille}
            largeur={largeurDeBarre}
            surLargeur={definirLargeurDeBarre}
            surMasquage={() => definirBarreVisible(false)}
            surRecherche={ouvrirLaRecherche}
            reglagesOuverts={reglagesOuverts}
            surReglages={() => {
              definirEcran((avant) => (avant === 'reglages' || avant === 'theme' ? 'page' : 'reglages'));
            }}
            corbeilleOuverte={corbeilleOuverte}
            surCorbeilleOuverte={() => {
              definirEcran((avant) => (avant === 'corbeille' ? 'page' : 'corbeille'));
            }}
          />
        )}

        {vault.etat?.dossier != null && !barreVisible && (
          // Panneau des pages fermé : de quoi le rouvrir, à sa place.
          <button
            type="button"
            onClick={() => definirBarreVisible(true)}
            title="Ouvrir le panneau des pages"
            aria-label="Ouvrir le panneau des pages"
            className="text-discret hover:bg-texte/10 hover:text-texte focus-visible:bg-texte/20 focus-visible:text-texte absolute top-1.5 left-2 z-20 flex size-7 items-center justify-center rounded outline-0"
          >
            <ChevronRight className="size-4" aria-hidden="true" />
          </button>
        )}

        {/* Marge gauche plus large que la droite : les poignées des blocs y tiennent sans toucher le panneau latéral. */}
        <main className="min-w-0 flex-1 overflow-y-auto pr-6 pb-4 pl-12">
          {vault.etat === null ? null : sansVault ? (
            <VaultChooser vault={vault} dossierPropose={vault.etat.dossierPropose} />
          ) : ecran === 'historique-ia' ? (
            <Suspense fallback={null}><AiUsageScreen /></Suspense>
          ) : corbeilleOuverte ? (
            <Suspense fallback={null}>
              <TrashScreen
                surRestauration={(arbre) => vault.definirArbre(arbre)}
                surOuverture={(id) => {
                  const page = trouverParCle(vault.arbre, id);
                  if (page !== null) {
                    selectionner(cleDeNoeud(page));
                  }
                }}
              />
            </Suspense>
          ) : reglagesOuverts ? (
            ecran === 'theme' ? (
              <div className="mx-auto max-w-5xl py-4">
                <Suspense fallback={null}><ThemePanel theme={theme} surRetour={() => definirEcran('reglages')} /></Suspense>
              </div>
            ) : (
              <SettingsScreen
                rubriques={[
                  { id: 'apparence', libelle: 'Apparence', contenu: <ThemeSummary theme={theme} surOuverture={() => definirEcran('theme')} /> },
                  { id: 'nas', libelle: 'NAS', contenu: <NasConnectionPanel /> },
                  { id: 'correction', libelle: 'Correction', contenu: <SpellcheckPanel /> },
                  { id: 'ia', libelle: 'Fonctions IA', contenu: <AiPanel surHistorique={ouvrirHistoriqueIa} /> },
                  {
                    id: 'images',
                    libelle: 'Images et fichiers',
                    contenu: (
                      <>
                        <WebpConversion />
                        <UnusedFiles />
                      </>
                    ),
                  },
                  {
                    id: 'mentions',
                    libelle: 'Mentions',
                    contenu: (
                      <BrokenMentions
                        surOuverture={(chemin) => {
                          const page = trouverNoeud(vault.arbre, chemin);
                          if (page !== null) {
                            selectionner(cleDeNoeud(page));
                          }
                        }}
                      />
                    ),
                  },
                  { id: 'notion', libelle: 'Import Notion', contenu: <Suspense fallback={null}><NotionImportPanel surImport={(arbre) => vault.definirArbre(arbre)} /></Suspense> },
                ]}
              />
            )
          ) : noeudSelectionne?.importe === true ? (
            <PageErrorBoundary key={noeudSelectionne.id} surReouverture={() => definirRechargements((nombre) => nombre + 1)}>
              <PageEditor
                key={`${noeudSelectionne.id}:${rechargements}`}
                noeud={noeudSelectionne}
                surRenommage={(titre) =>
                  renommerEnSuivantLesMentions(noeudSelectionne.chemin, titre).then((resultat) => {
                    if (!resultat.ok) {
                      return resultat.erreur.message;
                    }
                    void vault.recharger();
                    return null;
                  })
                }
                surSousPage={() => void creer(noeudSelectionne)}
                entrer={aEcrire === noeudSelectionne.id}
                surEntree={contenuRejoint}
                theme={theme.theme}
                surConflit={ouvrirConflit}
                surOuvrirPage={selectionner}
                surIcone={(x, y) => definirChoixDIcone({ chemin: noeudSelectionne.chemin, icone: noeudSelectionne.icone, x, y })}
                surExport={() => definirExportDe(noeudSelectionne.chemin)}
                surMode={(mode) => vault.changerMode(noeudSelectionne.chemin, mode)}
                memos={noeudSelectionne.role === 'memos' ? memos.etat : null}
                surMemos={memos.definir}
                surArbreModifie={() => void vault.recharger()}
                surCorbeille={mettreALaCorbeille}
              />
            </PageErrorBoundary>
          ) : noeudSelectionne === null ? (
            <PageSearch arbre={vault.arbre} recentes={recentes} ouvertures={ouvertures} surOuverture={(cle) => selectionner(cle)} surCreation={() => void creer(null)} />
          ) : (
            <PageSummary
              noeud={noeudSelectionne}
              surImport={(noeud) => {
                void vault.importer(noeud.chemin).then((page) => page !== null && selectionner(page.id));
              }}
            />
          )}
        </main>
      </div>
      <StatusBar etat={etatSync} surResolution={ouvrirConflit} />
      <TaskMemoDialog etat={memos.etat} surFin={memos.recharger} />
      {rechercheOuverte && (
        <PageSearchDialog arbre={vault.arbre} recentes={recentes} ouvertures={ouvertures} surOuverture={(cle) => selectionner(cle, true)} surFermeture={() => definirRechercheOuverte(false)} />
      )}
      {conflits !== null && (
        <Suspense fallback={null}>
          <ConflictDialog
            sauvegardes={etatSync?.sauvegardes ?? null}
            depart={conflits.depart}
            titreDe={titreDeConflit}
            surPageResolue={() => definirRechargements((nombre) => nombre + 1)}
            surOrdreResolu={() => void vault.recharger()}
            surFermeture={fermerConflits}
          />
        </Suspense>
      )}
      {noeudAExporter !== null && <Suspense fallback={null}><ExportDialog noeud={noeudAExporter} theme={theme.theme} surFermeture={() => definirExportDe(null)} /></Suspense>}
      {choixDIcone !== null && (
        <IconPicker
          icone={choixDIcone.icone}
          x={choixDIcone.x}
          y={choixDIcone.y}
          surChoix={(choix) => vault.changerIcone(choixDIcone.chemin, choix.genre === 'image' ? { octets: choix.octets } : { icone: choix.icone })}
          surFermeture={fermerChoixDIcone}
        />
      )}
      {depot !== null && vault.etat?.dossier != null && (
        <Suspense fallback={null}>
          <MarkdownDropDialog
            noms={depot.noms}
            pageOuverte={!reglagesOuverts && noeudSelectionne?.importe === true ? noeudSelectionne.titre : null}
            ajoutPossible={depot.ajoutPossible && !reglagesOuverts}
            surCreation={async () => {
              const parent = !reglagesOuverts && noeudSelectionne?.importe === true ? noeudSelectionne.chemin : '';
              const resultat = await api.creerPagesDepuisMarkdown({ fichiers: depot.fichiers, parent });
              if (!resultat.ok) {
                return resultat.erreur.message;
              }
              await vault.recharger();
              definirDepot(null);
              const premiere = resultat.pages[0];
              if (premiere !== undefined) {
                selectionner(premiere.id, true);
              }
              return null;
            }}
            surAjout={async () => {
              if (noeudSelectionne === null) {
                return 'Aucune page n’est ouverte.';
              }
              const resultat = await api.markdownAAjouter({ fichiers: depot.fichiers, page: noeudSelectionne.chemin });
              if (!resultat.ok) {
                return resultat.erreur.message;
              }
              if (!ajouterALaPageOuverte(resultat.markdown)) {
                return 'La page ouverte ne peut pas recevoir ce texte (lecture seule ou mode liste).';
              }
              definirDepot(null);
              return null;
            }}
            surAnnulation={() => definirDepot(null)}
          />
        </Suspense>
      )}
      {!reglagesOuverts && (
        <ThemeNotice
          avertissements={theme.avertissements}
          surDetail={() => {
            definirEcran('theme');
          }}
        />
      )}
    </div>
  );
}

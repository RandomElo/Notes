import { marqueDeMemo } from '@notes/core';
import { basculerTache, decalerADroite, decalerAGauche, deplacerItem, documentDuCorps, retirerMarque, supprimerItem } from '@notes/document';
import type { Transform } from '@tiptap/pm/transform';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Check, ChevronDown, Mic, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent as PointerEventReact, ReactNode } from 'react';
import { brancherFermeture } from '../quick-edit/auto-pairs';
import { useNotes } from '../../state/NotesContext';
import { useMemos } from '../voice-memos/MemosContext';
import { ecrireTache, insererTache, lignesDeTaches, trouverLigne } from './todo-rows';
import type { LigneDeTache, Repere, Saisie } from './todo-rows';

interface TodoListProps {
  /** Dossier de la page sur le NAS. */
  page: string;
  /** Corps affiché, modifications pas encore confirmées comprises : les opérations sont préparées dessus. */
  corps: string;
  /** Applique une opération à l'écran tout de suite, puis l'écrit sur le NAS (usePageWrites). */
  appliquer: (operation: (tr: Transform) => unknown) => boolean;
  /** Faux sans NAS : la liste se lit, rien ne s'écrit. Une page créée sans NAS s'écrit toujours. */
  modifiable: boolean;
  /** Rendu en lecture seule des blocs posés sous une tâche ou hors de la liste. */
  rendreBlocs: (markdown: string) => ReactNode;
}

/** Où se tape une nouvelle tâche : après la ligne « apres », ou en tête (liste vide, ou ligne disparue). */
type Brouillon = {
  apres: Repere | null;
  texte: string;
};

/** Durée d'un appui long avant que la tâche se mette à glisser. */
const dureeDAppuiLongMs = 500;
/** Un glissement plus large que ce seuil vers la droite ou la gauche décale la tâche d'un niveau. */
const seuilDeDecalagePx = 40;
/** Retrait d'un niveau de sous-tâche, et course horizontale montrée pendant le glissement. */
const largeurDeNiveauPx = 28;

/** Une tâche sœur de celle qu'on glisse, avec ses sous-tâches : lignes `debut` à `fin` (exclue). */
interface GroupeSoeur {
  debut: number;
  fin: number;
  milieu: number;
  hauteur: number;
}

interface Glissement {
  /** Première et dernière (exclue) lignes du groupe tenu, et sa hauteur. */
  index: number;
  fin: number;
  hauteur: number;
  dx: number;
  dy: number;
  rangActuel: number;
  /** Place visée parmi les sœurs (sans la tâche tenue), et décalage de niveau visé : -1, 0 ou +1. */
  cible: number;
  niveau: number;
  autres: GroupeSoeur[];
}

/** Position de l'item de rang « rang » dans la liste qui commence à « debut ». */
function positionDuRang(document: ProseMirrorNode, debut: number, rang: number): number {
  const liste = document.nodeAt(debut);
  let position = debut + 1;
  for (let index = 0; index < rang && liste !== null && index < liste.childCount; index += 1) {
    position += liste.child(index).nodeSize;
  }
  return position;
}

/** Le verrou est relâché un peu après la fin d'une saisie, pour ne pas le rendre puis le reprendre en passant d'une ligne à l'autre. */
const delaiDeRelacheMs = 1500;
/** Sans frappe pendant ce temps, la ligne en cours est validée et le verrou rendu. */
const inactiviteDeSaisieMs = 60_000;

/**
 * Page en mode liste sur le téléphone, façon Keep (docs/spec/liste-de-taches.md, docs/spec/android.md, choix
 * d'Eloi du 2026-10-10) : toucher le texte d'une tâche l'édite sur place,
 * Entrée crée la tâche suivante, × la supprime, l'enregistrement se fait en
 * quittant la ligne ; un appui long fait glisser une tâche, en hauteur pour
 * la ranger, de côté pour la décaler d'un niveau. Chaque
 * modification va directement sur le NAS, sous le verrou de la page.
 */
export function TodoList({ page, corps, appliquer, modifiable, rendreBlocs }: TodoListProps) {
  const { commencerSaisie, finirSaisie, montrerAvis } = useNotes();
  const { demarrer, enregistrement } = useMemos();
  const { lignes, horsListe } = useMemo(() => lignesDeTaches(documentDuCorps(corps)), [corps]);
  const [edition, definirEdition] = useState<Saisie | null>(null);
  const [brouillon, definirBrouillon] = useState<Brouillon | null>(null);
  const [termineReplie, definirTermineReplie] = useState(false);
  const [glisse, definirGlisse] = useState<Glissement | null>(null);
  const relache = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Marque du mémo qu'on enregistre depuis cette liste : à la fin de l'enregistrement, une tâche vide s'ouvre après elle. */
  const marqueEnCours = useRef<string | null>(null);
  const lignesDom = useRef(new Map<number, HTMLDivElement>());
  const conteneur = useRef<HTMLDivElement>(null);
  /** Le corps sur lequel la saisie en cours a été écrite en quittant : les événements se doublent, elle ne part qu'une fois. */
  const quitteSur = useRef<string | null>(null);
  const ecrireEnQuittant = useRef<() => void>(() => undefined);
  // La liste peut changer pendant la saisie (PC) : la tâche saisie et la place de la nouvelle se retrouvent par leur texte.
  const rangEnSaisie = edition === null ? -1 : trouverLigne(lignes, edition.origine);
  const rangDuBrouillon = brouillon === null || brouillon.apres === null ? -1 : trouverLigne(lignes, brouillon.apres);

  // En quittant la page, le verrou est rendu, qu'une saisie soit en cours ou non.
  useEffect(
    () => () => {
      if (relache.current !== null) {
        clearTimeout(relache.current);
      }
      void finirSaisie(page);
    },
    [finirSaisie, page],
  );

  // Sur Android, toucher une zone vide ne retire pas le focus du champ : la saisie se termine à tout toucher hors de la ligne en cours.
  const enSaisie = edition !== null || brouillon !== null;
  useEffect(() => {
    if (!enSaisie) {
      return;
    }
    const toucher = (evenement: PointerEvent): void => {
      const actif = document.activeElement;
      const cible = evenement.target as Node;
      if (actif instanceof HTMLTextAreaElement && !actif.parentElement?.parentElement?.contains(cible)) {
        actif.blur();
      }
    };
    document.addEventListener('pointerdown', toucher, true);
    return () => document.removeEventListener('pointerdown', toucher, true);
  }, [enSaisie]);

  // Une saisie abandonnée (téléphone posé, clavier ouvert) ne garde pas la page : au bout d'une minute sans frappe, la ligne est validée.
  useEffect(() => {
    if (!enSaisie) {
      return;
    }
    const minuterie = setTimeout(() => {
      if (document.activeElement instanceof HTMLTextAreaElement) {
        document.activeElement.blur();
      }
    }, inactiviteDeSaisieMs);
    return () => clearTimeout(minuterie);
  }, [enSaisie, edition, brouillon]);

  const saisir = useCallback(async () => {
    if (relache.current !== null) {
      clearTimeout(relache.current);
      relache.current = null;
    }
    return commencerSaisie(page);
  }, [commencerSaisie, page]);

  const finirPlusTard = useCallback(() => {
    if (relache.current !== null) {
      clearTimeout(relache.current);
    }
    relache.current = setTimeout(() => {
      relache.current = null;
      void finirSaisie(page);
    }, delaiDeRelacheMs);
  }, [finirSaisie, page]);

  const refuserHorsLigne = (): boolean => {
    if (!modifiable) {
      montrerAvis('Le NAS ne répond pas : la liste est en lecture seule.');
      return true;
    }
    return false;
  };

  /** Prend le verrou de la page en arrière-plan : la saisie s'ouvre sans attendre ; si le PC édite la page, elle se referme avec un message. */
  const saisirEnFond = (): void => {
    void saisir().then((pris) => {
      if (!pris) {
        definirEdition(null);
        definirBrouillon(null);
      }
    });
  };

  const cocher = (ligne: LigneDeTache): void => {
    if (refuserHorsLigne()) {
      return;
    }
    appliquer((tr) => basculerTache(tr, ligne.position, !ligne.coche, true));
  };

  const commencerEdition = (index: number): void => {
    if (refuserHorsLigne()) {
      return;
    }
    definirBrouillon(null);
    const { texte } = lignes[index]!;
    definirEdition({ origine: { index, texte }, depart: texte, texte });
    saisirEnFond();
  };

  /** Rang dans `lignes` de ce qui suit la ligne « index » et ses sous-tâches : là où arrive une tâche ajoutée après elle. */
  const rangApres = (index: number): number => {
    let suivant = index + 1;
    while (suivant < lignes.length && lignes[suivant]!.profondeur > lignes[index]!.profondeur) {
      suivant += 1;
    }
    return suivant;
  };

  const validerEdition = (continuer: boolean, saisi?: string): void => {
    if (edition === null) {
      return;
    }
    const texte = saisi ?? edition.texte;
    const termine = lignes[rangEnSaisie]?.termine === true;
    definirEdition(null);
    let suite: Repere | null = null;
    appliquer((tr) => {
      suite = ecrireTache(tr, { ...edition, texte });
    });
    // Entrée sur une tâche vidée la supprime et s'arrête là, comme Keep.
    if (continuer && suite !== null && !termine && texte.trim() !== '') {
      definirBrouillon({ apres: suite, texte: '' });
    } else {
      finirPlusTard();
    }
  };

  const validerBrouillon = (continuer: boolean, saisi?: string): void => {
    if (brouillon === null) {
      return;
    }
    const texte = saisi ?? brouillon.texte;
    if (texte.trim() === '') {
      definirBrouillon(null);
      finirPlusTard();
      return;
    }
    let suite: Repere | null = null;
    const fait = appliquer((tr) => {
      suite = insererTache(tr, brouillon.apres, texte);
    });
    if (!fait) {
      return;
    }
    // La suivante se tape après la tâche ajoutée.
    if (continuer) {
      definirBrouillon({ apres: suite, texte: '' });
    } else {
      definirBrouillon(null);
      finirPlusTard();
    }
  };

  /**
   * Micro d'une nouvelle tâche (docs/spec/memos.md) : la tâche est créée avec le texte provisoire
   * du mémo, puis l'enregistrement commence. Sur le PC, Eloi écrit ce que dit le mémo.
   */
  const memoVocal = (): void => {
    if (brouillon === null || refuserHorsLigne()) {
      return;
    }
    const date = Date.now();
    const marque = marqueDeMemo(date);
    if (!appliquer((tr) => insererTache(tr, brouillon.apres, marque))) {
      return;
    }
    definirBrouillon(null);
    marqueEnCours.current = marque;
    void demarrer({ date, retirer: () => void appliquer((tr) => retirerMarque(tr, marque)) });
  };

  // Le mémo fini, une tâche vide s'ouvre juste après celle du mémo (docs/spec/memos.md). Annulé, sa marque a disparu : rien.
  useEffect(() => {
    const marque = marqueEnCours.current;
    if (enregistrement !== null || marque === null) {
      return;
    }
    marqueEnCours.current = null;
    const index = lignes.findIndex((ligne) => ligne.texteBrut.includes(marque));
    if (index !== -1) {
      definirEdition(null);
      definirBrouillon({ apres: { index, texte: lignes[index]!.texte }, texte: '' });
      saisirEnFond();
    }
  }, [enregistrement]);

  const supprimer = (repere: Repere): void => {
    definirEdition(null);
    appliquer((tr) => {
      const actuelles = lignesDeTaches(tr.doc).lignes;
      const ligne = actuelles[trouverLigne(actuelles, repere)];
      if (ligne !== undefined) {
        supprimerItem(tr, ligne.position);
      }
    });
    finirPlusTard();
  };

  /*
   * Glisser (choix d'Eloi, 2026-10-11) : appui long sur une tâche à faire, à
   * tout niveau, puis le doigt bouge. Vers le haut ou le bas, elle change de
   * place parmi ses sœurs, sous-tâches comprises ; vers la droite ou la gauche,
   * comme dans Keep, elle se range sous la tâche du dessus ou remonte d'un
   * niveau. Les tâches de « Terminé » ne glissent pas.
   */
  const appui = useRef<{ index: number; x: number; y: number; minuterie: ReturnType<typeof setTimeout> } | null>(null);
  const clicAbsorbe = useRef(false);

  /** Fin (exclue) du groupe d'une ligne : elle et ses sous-tâches, qui glissent avec elle. */
  const finDuGroupe = (index: number): number => {
    let fin = index + 1;
    while (fin < lignes.length && lignes[fin]!.profondeur > lignes[index]!.profondeur) {
      fin += 1;
    }
    return fin;
  };

  const commencerAppui = (index: number, evenement: PointerEventReact): void => {
    const ligne = lignes[index]!;
    if (evenement.button !== 0 || edition !== null || ligne.enTermine) {
      return;
    }
    const { clientX: x, clientY: y } = evenement;
    appui.current = {
      index,
      x,
      y,
      minuterie: setTimeout(() => {
        appui.current = null;
        if (refuserHorsLigne()) {
          return;
        }
        navigator.vibrate?.(15);
        clicAbsorbe.current = true;
        suivreLeDoigt(index, x, y);
      }, dureeDAppuiLongMs),
    };
  };

  const annulerAppui = (evenement?: PointerEventReact): void => {
    if (appui.current !== null && (evenement === undefined || Math.hypot(evenement.clientX - appui.current.x, evenement.clientY - appui.current.y) > 10)) {
      clearTimeout(appui.current.minuterie);
      appui.current = null;
    }
  };

  /** Pendant le glissement : le groupe suit le doigt, la page ne défile pas, la place visée se calcule sur les milieux des groupes sœurs. */
  const suivreLeDoigt = (index: number, departX: number, departY: number): void => {
    const ligne = lignes[index]!;
    const groupes: GroupeSoeur[] = lignes.flatMap((autre, i) => {
      if (autre.liste !== ligne.liste || autre.enTermine) {
        return [];
      }
      const fin = finDuGroupe(i);
      const haut = lignesDom.current.get(i)?.getBoundingClientRect().top ?? 0;
      const bas = lignesDom.current.get(fin - 1)?.getBoundingClientRect().bottom ?? haut;
      return [{ debut: i, fin, milieu: (haut + bas) / 2, hauteur: bas - haut }];
    });
    const rangActuel = groupes.findIndex((groupe) => groupe.debut === index);
    const moi = groupes[rangActuel]!;
    const autres = groupes.filter((groupe) => groupe !== moi);
    let cible = rangActuel;
    let niveau = 0;
    definirGlisse({ index, fin: moi.fin, hauteur: moi.hauteur, dx: 0, dy: 0, rangActuel, cible, niveau, autres });
    const bloquerDefilement = (evenement: TouchEvent): void => evenement.preventDefault();
    const deplacer = (evenement: PointerEvent): void => {
      const dx = evenement.clientX - departX;
      const dy = evenement.clientY - departY;
      cible = autres.filter((groupe) => groupe.milieu < moi.milieu + dy).length;
      niveau = dx > seuilDeDecalagePx ? 1 : dx < -seuilDeDecalagePx ? -1 : 0;
      definirGlisse({ index, fin: moi.fin, hauteur: moi.hauteur, dx, dy, rangActuel, cible, niveau, autres });
    };
    const lacher = (): void => {
      window.removeEventListener('pointermove', deplacer);
      window.removeEventListener('pointerup', lacher);
      window.removeEventListener('pointercancel', lacher);
      window.removeEventListener('touchmove', bloquerDefilement);
      definirGlisse(null);
      if (cible === rangActuel && niveau === 0) {
        return;
      }
      const rang = cible;
      const decalage = niveau;
      appliquer((tr) => {
        let position = ligne.position;
        if (rang !== rangActuel && deplacerItem(tr, position, rang)) {
          position = positionDuRang(tr.doc, ligne.liste, rang);
        }
        if (decalage === 1) {
          decalerADroite(tr, position);
        } else if (decalage === -1) {
          decalerAGauche(tr, position);
        }
      });
    };
    window.addEventListener('pointermove', deplacer);
    window.addEventListener('pointerup', lacher);
    window.addEventListener('pointercancel', lacher);
    window.addEventListener('touchmove', bloquerDefilement, { passive: false });
  };

  /** Décalage visuel pendant le glissement : le groupe tenu suit le doigt, les groupes sœurs s'écartent pour ouvrir la place visée. */
  const decalageDe = (index: number): { x: number; y: number } => {
    if (glisse === null) {
      return { x: 0, y: 0 };
    }
    if (index >= glisse.index && index < glisse.fin) {
      return { x: Math.max(-largeurDeNiveauPx, Math.min(largeurDeNiveauPx, glisse.dx)), y: glisse.dy };
    }
    const rang = glisse.autres.findIndex((groupe) => index >= groupe.debut && index < groupe.fin);
    if (rang === -1) {
      return { x: 0, y: 0 };
    }
    const dessous = glisse.autres[rang]!.debut > glisse.index;
    if (dessous && rang < glisse.cible) {
      return { x: 0, y: -glisse.hauteur };
    }
    if (!dessous && rang >= glisse.cible) {
      return { x: 0, y: glisse.hauteur };
    }
    return { x: 0, y: 0 };
  };

  /*
   * L'application passe en arrière-plan (docs/spec/android.md) : la tâche ou la ligne neuve en cours est
   * validée comme par un toucher ailleurs, mais reste en saisie. Une ligne neuve vide n'est pas écrite.
   */
  ecrireEnQuittant.current = () => {
    if (quitteSur.current === corps) {
      return;
    }
    const ecrire = (texte: string, operation: (tr: Transform) => Repere | null): void => {
      let suite: Repere | null = null;
      const fait = appliquer((tr) => {
        suite = operation(tr);
      });
      if (fait) {
        quitteSur.current = corps;
        definirBrouillon(null);
        definirEdition(suite === null ? null : { origine: suite, depart: texte, texte });
      }
    };
    if (edition !== null) {
      if (edition.texte === edition.depart) {
        return;
      }
      if (edition.texte.trim() === '') {
        quitteSur.current = corps;
        validerEdition(false);
      } else {
        ecrire(edition.texte, (tr) => ecrireTache(tr, edition));
      }
    } else if (brouillon !== null && brouillon.texte.trim() !== '') {
      ecrire(brouillon.texte, (tr) => insererTache(tr, brouillon.apres, brouillon.texte));
    }
  };

  useEffect(() => {
    const surVisibilite = (): void => {
      if (document.visibilityState === 'hidden') {
        ecrireEnQuittant.current();
      } else {
        // De retour : la saisie reprend là où elle était.
        quitteSur.current = null;
        conteneur.current?.querySelector('textarea')?.focus();
      }
    };
    const surDepart = (): void => ecrireEnQuittant.current();
    document.addEventListener('visibilitychange', surVisibilite);
    window.addEventListener('pagehide', surDepart);
    return () => {
      document.removeEventListener('visibilitychange', surVisibilite);
      window.removeEventListener('pagehide', surDepart);
    };
  }, []);

  // La tâche saisie n'existe plus (PC) : rien de tapé, la saisie se ferme ; sinon le texte devient une nouvelle tâche.
  useEffect(() => {
    if (edition === null || rangEnSaisie !== -1) {
      return;
    }
    definirEdition(null);
    if (edition.texte === edition.depart || edition.texte.trim() === '') {
      finirPlusTard();
    } else {
      definirBrouillon({ apres: null, texte: edition.texte });
    }
  }, [lignes]);

  const touche = (evenement: KeyboardEvent, valider: (continuer: boolean, saisi?: string) => void): void => {
    if (evenement.key === 'Enter' && !evenement.shiftKey) {
      evenement.preventDefault();
      valider(true);
    } else if (evenement.key === 'Escape') {
      evenement.preventDefault();
      (evenement.target as HTMLElement).blur();
    }
  };

  /** Champ d'une ligne. Le clavier d'Android n'envoie pas toujours Entrée en touche : un saut de ligne tapé vaut Entrée. */
  const champ = (valeur: string, changer: (texte: string) => void, valider: (continuer: boolean, saisi?: string) => void, libelle: string) => (
    <textarea
      ref={brancherFermeture}
      autoFocus
      aria-label={libelle}
      value={valeur}
      rows={1}
      enterKeyHint="next"
      onChange={(evenement) => {
        const saisi = evenement.target.value;
        if (saisi.includes('\n')) {
          const ligne = saisi.replace(/\n/g, ' ').trimEnd();
          changer(ligne);
          valider(true, ligne);
        } else {
          changer(saisi);
        }
      }}
      onKeyDown={(evenement) => touche(evenement, valider)}
      onBlur={(evenement) => {
        // C'est la fenêtre qui perd le focus (application quittée) : le champ le garde et la saisie continue.
        if (document.activeElement === evenement.currentTarget) {
          ecrireEnQuittant.current();
        } else {
          valider(false);
        }
      }}
      onFocus={(evenement) => {
        const zone = evenement.currentTarget;
        // Le curseur à la fin du texte, comme Keep.
        zone.setSelectionRange(zone.value.length, zone.value.length);
        // S'ajuste à la hauteur du texte dès l'ouverture (sans ça, un texte sur plusieurs lignes
        // s'affiche sur une seule et le fond ne couvre pas toute sa hauteur).
        zone.style.height = 'auto';
        zone.style.height = `${zone.scrollHeight}px`;
      }}
      onInput={(evenement) => {
        const zone = evenement.currentTarget;
        zone.style.height = 'auto';
        zone.style.height = `${zone.scrollHeight}px`;
      }}
      className="ligne-de-tache block w-full resize-none overflow-hidden bg-transparent outline-none"
    />
  );

  /**
   * La ligne où se tape une nouvelle tâche, à la profondeur de la ligne d'avant. Pas de bouton de
   * décalage, trop encombrant : une fois écrite, la tâche se décale en la glissant de côté.
   */
  const ligneBrouillon = (profondeurDAvant: number) => {
    if (brouillon === null) {
      return false;
    }
    return (
      <div className="flex items-start gap-1 rounded-lg bg-texte/5" style={{ paddingLeft: profondeurDAvant * largeurDeNiveauPx }}>
        <span className="flex size-11 shrink-0 items-center justify-center">
          <span className="size-6 rounded-md bg-texte/15" />
        </span>
        <div className="min-w-0 flex-1">{champ(brouillon.texte, (texte) => definirBrouillon({ ...brouillon, texte }), validerBrouillon, 'Nouvelle tâche')}</div>
        {brouillon.texte.trim() === '' && modifiable && enregistrement === null && (
          <button
            type="button"
            aria-label="Dicter la tâche"
            // Garde le focus dans le champ : sinon il se fermerait, vide, avant l'enregistrement.
            onPointerDown={(evenement) => evenement.preventDefault()}
            onClick={memoVocal}
            className="flex size-11 shrink-0 items-center justify-center rounded-full text-discret outline-none active:bg-texte/15"
          >
            <Mic className="size-5" />
          </button>
        )}
      </div>
    );
  };

  // « Terminé » commence au rappel d'une tâche à faire dont une sous-tâche est cochée, s'il y en a un.
  const premierTermine = lignes.findIndex((ligne) => ligne.termine || ligne.copie);
  const nombreTermine = lignes.filter((ligne) => ligne.termine).length;

  return (
    <div ref={conteneur} className="select-none" onClickCapture={(evenement) => {
      if (clicAbsorbe.current) {
        clicAbsorbe.current = false;
        evenement.stopPropagation();
        evenement.preventDefault();
      }
    }}>
      {brouillon !== null && rangDuBrouillon === -1 && ligneBrouillon(0)}
      {lignes.every((ligne) => ligne.termine) && brouillon === null && (
        // Une liste vide (ou toute cochée) montre sa case (docs/spec/liste-de-taches.md) : la toucher ouvre une tâche, en tête.
        <button
          type="button"
          onClick={() => {
            if (!refuserHorsLigne()) {
              definirBrouillon({ apres: null, texte: '' });
              saisirEnFond();
            }
          }}
          className="flex w-full items-center gap-1 rounded-lg text-left text-discret outline-none active:bg-texte/10"
        >
          <span className="flex size-11 shrink-0 items-center justify-center">
            <span className="size-6 rounded-md bg-texte/15" />
          </span>
          <span className="ligne-de-tache">{lignes.length === 0 ? 'Liste vide' : 'Tout est coché'}</span>
        </button>
      )}
      {lignes.map((ligne, index) => {
        const enEdition = rangEnSaisie === index;
        // La ligne en cours de saisie reste montrée, même passée dans « Terminé » replié.
        const repliee = termineReplie && ligne.enTermine && !enEdition;
        if (repliee && index !== premierTermine) {
          return null;
        }
        const tenue = glisse !== null && index >= glisse.index && index < glisse.fin;
        return (
          <div key={index}>
            {index === premierTermine && (
              <button
                type="button"
                onClick={() => definirTermineReplie(!termineReplie)}
                className="mt-4 mb-1 flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm text-discret outline-none active:bg-texte/10"
              >
                <ChevronDown className={`size-4 transition-transform ${termineReplie ? '-rotate-90' : ''}`} />
                Terminé ({nombreTermine})
              </button>
            )}
            {!repliee && (
              <div
                ref={(element) => {
                  if (element === null) {
                    lignesDom.current.delete(index);
                  } else {
                    lignesDom.current.set(index, element);
                  }
                }}
                data-tache={ligne.texteBrut}
                onPointerDown={(evenement) => commencerAppui(index, evenement)}
                onPointerMove={annulerAppui}
                onPointerUp={() => annulerAppui()}
                onPointerCancel={() => annulerAppui()}
                onContextMenu={(evenement) => evenement.preventDefault()}
                style={{
                  paddingLeft: ligne.profondeur * largeurDeNiveauPx,
                  transform: `translate(${decalageDe(index).x}px, ${decalageDe(index).y}px)`,
                }}
                className={`relative flex items-start gap-1 rounded-lg ${tenue ? 'z-10 bg-surface shadow-lg' : glisse !== null ? 'transition-transform' : ''} ${enEdition ? 'bg-texte/5' : ''}`}
              >
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={ligne.coche}
                  aria-label={ligne.coche ? `Décocher « ${ligne.texteBrut} »` : `Cocher « ${ligne.texteBrut} »`}
                  onClick={() => cocher(ligne)}
                  className="flex size-11 shrink-0 items-center justify-center rounded-full outline-none active:bg-texte/15"
                >
                  <span className={`flex size-6 items-center justify-center rounded-md ${ligne.coche ? 'bg-accent text-fond' : 'bg-texte/15'} ${modifiable ? '' : 'opacity-50'}`}>
                    {ligne.coche && <Check className="size-[18px]" strokeWidth={3} />}
                  </span>
                </button>
                <div className="min-w-0 flex-1">
                  {enEdition && edition !== null ? (
                    champ(edition.texte, (texte) => definirEdition({ ...edition, texte }), validerEdition, 'Texte de la tâche')
                  ) : (
                    <div
                      // Le rappel d'une tâche se modifie à sa vraie place, plus haut.
                      onClick={() => !ligne.copie && commencerEdition(index)}
                      className={`ligne-de-tache break-words ${ligne.coche || ligne.copie ? 'text-discret' : ''} ${ligne.coche ? 'line-through' : ''} ${ligne.texteBrut === '' ? 'text-discret italic' : ''}`}
                    >
                      {ligne.texteBrut === '' ? 'Tâche vide' : ligne.texteBrut}
                    </div>
                  )}
                </div>
                {enEdition && edition !== null && (
                  <button
                    type="button"
                    aria-label="Supprimer la tâche"
                    // Garde le focus dans le champ : sinon sa validation passerait avant la suppression.
                    onPointerDown={(evenement) => evenement.preventDefault()}
                    onClick={() => supprimer(edition.origine)}
                    className="flex size-11 shrink-0 items-center justify-center rounded-full text-discret outline-none active:bg-texte/15"
                  >
                    <X className="size-5" />
                  </button>
                )}
              </div>
            )}
            {ligne.blocsSous !== '' && !(termineReplie && ligne.termine) && <div style={{ paddingLeft: ligne.profondeur * largeurDeNiveauPx + 48 }}>{rendreBlocs(ligne.blocsSous)}</div>}
            {rangDuBrouillon !== -1 && rangApres(rangDuBrouillon) - 1 === index && ligneBrouillon(lignes[rangDuBrouillon]!.profondeur)}
          </div>
        );
      })}
      {horsListe !== '' && <div className="mt-4">{rendreBlocs(horsListe)}</div>}
    </div>
  );
}

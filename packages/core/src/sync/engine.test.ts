import { describe, expect, it, vi } from 'vitest';
import { RemoteFsError } from '../fs/remote-fs';
import { versTexte } from '../fs/utf8';
import { MemoryIndexStore, MemoryLocalFs, contexteDeTest } from '../testing/memory-fs';
import { enregistrerCorps } from '../vault/content';
import { MemoryRemoteFs } from '../testing/memory-remote-fs';
import { transfererCorbeille } from '../trash/trash';
import { etatLocalDePage, pagesNonPoussees, synchroniser } from './engine';
import { ecrireVerrou } from './lock';

const instant = Date.UTC(2026, 9, 3, 12, 0, 0);

/** Un appareil : son vault local et son index de sync. Le NAS est partagé. */
class Appareil {
  readonly index = new MemoryIndexStore();
  constructor(
    readonly fs: MemoryLocalFs,
    readonly nas: MemoryRemoteFs,
    readonly nom = 'a',
  ) {}

  cycle() {
    return synchroniser({ local: this.fs, distant: this.nas, index: this.index, cle: 'vault', maintenant: () => instant, appareil: this.nom });
  }
}

function deuxAppareils(fichiersA: Record<string, string> = {}, fichiersB: Record<string, string> = {}) {
  const nas = new MemoryRemoteFs();
  return { nas, a: new Appareil(MemoryLocalFs.depuis(fichiersA), nas, 'a'), b: new Appareil(MemoryLocalFs.depuis(fichiersB), nas, 'b') };
}

describe('synchroniser', () => {
  it('pousse un vault neuf, puis ne fait plus rien', async () => {
    const { nas, a } = deuxAppareils({ 'Alpha/page.md': 'alpha\n', 'Alpha/Beta/page.md': 'beta\n', '.order': 'x\n' });
    const premier = await a.cycle();
    expect(premier.pousses.sort()).toEqual(['.order', 'Alpha/Beta/page.md', 'Alpha/page.md']);
    expect(nas.contenu()).toEqual(a.fs.contenu());

    const ecrituresNas = nas.ecritures;
    const ecrituresLocales = a.fs.ecritures;
    const second = await a.cycle();
    expect(second.pousses).toEqual([]);
    expect(second.tires).toEqual([]);
    expect(nas.ecritures).toBe(ecrituresNas);
    expect(a.fs.ecritures).toBe(ecrituresLocales);
  });

  it('fait passer une page d’un appareil à l’autre, dans les deux sens', async () => {
    const { a, b } = deuxAppareils({ 'Alpha/page.md': 'v1\n' });
    await a.cycle();
    await b.cycle();
    expect(b.fs.contenu()).toEqual({ 'Alpha/page.md': 'v1\n' });

    await b.fs.ecrireTexte('Alpha/page.md', 'v2 écrite sur b\n');
    await b.cycle();
    const recu = await a.cycle();
    expect(recu.tires).toEqual(['Alpha/page.md']);
    expect(a.fs.contenu()).toEqual({ 'Alpha/page.md': 'v2 écrite sur b\n' });
  });

  it('garde la version du NAS à côté quand les deux côtés ont modifié la même page', async () => {
    const { nas, a, b } = deuxAppareils({ 'Alpha/page.md': 'départ\n' });
    await a.cycle();
    await b.cycle();
    await a.fs.ecrireTexte('Alpha/page.md', 'version de a\n');
    await b.fs.ecrireTexte('Alpha/page.md', 'version de b\n');
    await a.cycle();

    const rapport = await b.cycle();
    expect(rapport.conflits).toHaveLength(1);
    const sauvegarde = rapport.conflits[0]!;
    expect(sauvegarde).toMatch(/^Alpha\/page\.conflit-\d{4}-\d{2}-\d{2}-\d{6}\.md$/);
    expect(b.fs.contenu()).toEqual({ 'Alpha/page.md': 'version de b\n', [sauvegarde]: 'version de a\n' });
    expect(nas.contenu()['Alpha/page.md']).toBe('version de b\n');
    expect(rapport.sauvegardes).toEqual([sauvegarde]);

    // Au cycle suivant, chacun a les deux versions.
    await b.cycle();
    await a.cycle();
    expect(a.fs.contenu()).toEqual(b.fs.contenu());
  });

  it('ne voit pas de conflit quand les deux côtés ont le même contenu', async () => {
    const { nas, a } = deuxAppareils({ 'Alpha/page.md': 'pareil\n' });
    nas.poser('Alpha/page.md', 'pareil\n');
    const rapport = await a.cycle();
    expect(rapport.conflits).toEqual([]);
    expect(rapport.pousses).toEqual([]);
    expect(a.fs.contenu()).toEqual({ 'Alpha/page.md': 'pareil\n' });
  });

  it('fusionne deux vaults jamais synchronisés sans rien perdre', async () => {
    const { nas, a } = deuxAppareils({ 'Alpha/page.md': 'poste\n', 'Local/page.md': 'seulement ici\n' });
    nas.poser('Alpha/page.md', 'nas\n');
    nas.poser('Distant/page.md', 'seulement là-bas\n');
    const rapport = await a.cycle();
    expect(rapport.conflits).toHaveLength(1);
    expect(Object.values(a.fs.contenu()).sort()).toEqual(['nas\n', 'poste\n', 'seulement ici\n', 'seulement là-bas\n']);
  });

  it('ne pousse rien quand seule la date a changé', async () => {
    const { nas, a } = deuxAppareils({ 'Alpha/page.md': 'texte\n' });
    await a.cycle();
    a.fs.toucher('Alpha/page.md');
    const ecritures = nas.ecritures;
    await a.cycle();
    expect(nas.ecritures).toBe(ecritures);
    // L'index a retenu la nouvelle date : la page compte comme poussée.
    expect(await etatLocalDePage(a.fs, a.index, 'vault', 'Alpha')).toBe('poussee');
  });

  it('propage un renommage de page et supprime l’ancien dossier', async () => {
    const { nas, a, b } = deuxAppareils({ 'Alpha/page.md': 'alpha\n', 'Alpha/assets/x.txt': 'x' });
    await a.cycle();
    await b.cycle();
    await a.fs.renommer('Alpha', 'Gamma');
    await a.cycle();
    expect(nas.contenu()).toEqual({ 'Gamma/assets/x.txt': 'x', 'Gamma/page.md': 'alpha\n' });
    expect(nas.listeDesDossiers()).toEqual(['Gamma', 'Gamma/assets']);

    await b.cycle();
    expect(b.fs.contenu()).toEqual({ 'Gamma/assets/x.txt': 'x', 'Gamma/page.md': 'alpha\n' });
    expect(await b.fs.infos('Alpha')).toBeNull();
  });

  it('récupère un fichier supprimé sur le poste mais modifié sur le NAS', async () => {
    const { nas, a, b } = deuxAppareils({ 'Alpha/page.md': 'v1\n' });
    await a.cycle();
    await b.cycle();
    await a.fs.supprimer('Alpha');
    await b.fs.ecrireTexte('Alpha/page.md', 'v2\n');
    await b.cycle();
    const rapport = await a.cycle();
    expect(rapport.tires).toEqual(['Alpha/page.md']);
    expect(a.fs.contenu()).toEqual({ 'Alpha/page.md': 'v2\n' });
    expect(nas.contenu()).toEqual({ 'Alpha/page.md': 'v2\n' });
  });

  it('repousse un fichier supprimé sur le NAS mais modifié sur le poste', async () => {
    const { nas, a } = deuxAppareils({ 'Alpha/page.md': 'v1\n', 'Beta/page.md': 'b\n' });
    await a.cycle();
    nas.retirer('Alpha');
    await a.fs.ecrireTexte('Alpha/page.md', 'v2\n');
    await a.cycle();
    expect(nas.contenu()['Alpha/page.md']).toBe('v2\n');
  });

  it('ne supprime rien quand un côté est entièrement vide', async () => {
    const { nas, a } = deuxAppareils({ 'Alpha/page.md': 'a\n', 'Beta/page.md': 'b\n' });
    await a.cycle();
    // Disque démonté ou dossier vidé : ce n'est pas une suppression voulue.
    await a.fs.supprimer('Alpha');
    await a.fs.supprimer('Beta');
    const rapport = await a.cycle();
    expect(rapport.indexIgnore).toBe(true);
    expect(rapport.supprimesDistant).toEqual([]);
    expect(nas.contenu()).toEqual({ 'Alpha/page.md': 'a\n', 'Beta/page.md': 'b\n' });
    expect(a.fs.contenu()).toEqual(nas.contenu());
  });

  it('ne supprime pas sur le NAS un fichier qui y est modifié pendant le cycle', async () => {
    const { nas, a } = deuxAppareils({ 'Alpha/page.md': 'v1\n', 'Beta/page.md': 'b\n' });
    await a.cycle();
    await a.fs.supprimer('Alpha/page.md');
    nas.avantOperation = (operation, chemin) => {
      if (operation === 'infos' && chemin === 'Alpha/page.md') {
        nas.avantOperation = null;
        nas.poser('Alpha/page.md', 'modifié entre-temps\n');
      }
    };
    const rapport = await a.cycle();
    expect(rapport.reportes).toEqual(['Alpha/page.md']);
    expect(rapport.supprimesDistant).toEqual([]);
    expect(nas.contenu()['Alpha/page.md']).toBe('modifié entre-temps\n');
  });

  it('ne supprime pas sur le poste un fichier qui y est modifié pendant le cycle', async () => {
    const { nas, a } = deuxAppareils({ 'Alpha/page.md': 'v1\n', 'Beta/page.md': 'b\n' });
    await a.cycle();
    nas.retirer('Alpha/page.md');
    nas.avantOperation = (operation, chemin) => {
      if (operation === 'infos' && chemin === 'Alpha/page.md') {
        nas.avantOperation = null;
        void a.fs.ecrireTexte('Alpha/page.md', 'frappe entre-temps\n');
      }
    };
    const rapport = await a.cycle();
    expect(rapport.reportes).toEqual(['Alpha/page.md']);
    expect(rapport.supprimesLocal).toEqual([]);
    expect(a.fs.contenu()['Alpha/page.md']).toBe('frappe entre-temps\n');
  });

  it('ne transporte ni les verrous, ni les fichiers temporaires, ni la corbeille du NAS', async () => {
    const { nas, a } = deuxAppareils({ 'Alpha/page.md': 'a\n', 'Alpha/.page.md.1a2b.tmp': 'moitié' });
    nas.poser('Beta/page.md', 'b\n');
    nas.poser('Beta/.lock', '{}');
    nas.poser('.trash/Vieux/page.md', 'jeté\n');
    await a.cycle();
    expect(a.fs.contenu()).toEqual({ 'Alpha/.page.md.1a2b.tmp': 'moitié', 'Alpha/page.md': 'a\n', 'Beta/page.md': 'b\n' });
    expect(Object.keys(nas.contenu()).sort()).toEqual(['.trash/Vieux/page.md', 'Alpha/page.md', 'Beta/.lock', 'Beta/page.md']);
  });

  it('met de côté les fichiers dont le nom est refusé par SMB', async () => {
    const { nas, a } = deuxAppareils({ 'Alpha/page.md': 'a\n', 'note: brouillon.md': 'x' });
    const rapport = await a.cycle();
    expect(rapport.refuses).toEqual(['note: brouillon.md']);
    expect(Object.keys(nas.contenu())).toEqual(['Alpha/page.md']);
  });

  it('laisse pour le cycle suivant un fichier modifié pendant le transfert', async () => {
    const { nas, a, b } = deuxAppareils({ 'Alpha/page.md': 'v1\n' });
    await a.cycle();
    await b.cycle();
    nas.poser('Alpha/page.md', 'v2 du NAS\n');
    // Au moment où b va lire la version du NAS, l'éditeur de b enregistre une frappe.
    nas.avantOperation = (operation, chemin) => {
      if (operation === 'lire' && chemin === 'Alpha/page.md') {
        nas.avantOperation = null;
        void b.fs.ecrireTexte('Alpha/page.md', 'frappe de b\n');
      }
    };
    const rapport = await b.cycle();
    expect(rapport.reportes).toEqual(['Alpha/page.md']);
    expect(b.fs.contenu()['Alpha/page.md']).toBe('frappe de b\n');

    // Le cycle suivant voit les deux modifications : rien n'est perdu.
    const suite = await b.cycle();
    expect(suite.conflits).toHaveLength(1);
    expect(Object.values(b.fs.contenu()).sort()).toEqual(['frappe de b\n', 'v2 du NAS\n']);
  });

  it('s’arrête sur une panne réseau en gardant ce qui est fait', async () => {
    const { nas, a } = deuxAppareils({ 'A/page.md': 'a\n', 'B/page.md': 'b\n', 'C/page.md': 'c\n' });
    let envois = 0;
    nas.avantOperation = (operation) => {
      if (operation === 'ecrire' && ++envois === 2) {
        nas.panne = true;
      }
    };
    // La panne arrive juste après le deuxième envoi, avant sa vérification.
    await expect(a.cycle()).rejects.toThrow(RemoteFsError);
    expect(Object.keys(nas.contenu())).toEqual(['A/page.md', 'B/page.md']);

    nas.panne = false;
    nas.avantOperation = null;
    const reprise = await a.cycle();
    // B est arrivé mais n'est pas dans l'index : les contenus sont comparés, identiques, rien ne repart.
    expect(reprise.pousses).toEqual(['C/page.md']);
    expect(reprise.conflits).toEqual([]);
    expect(nas.contenu()).toEqual(a.fs.contenu());
  });

  it('signale une erreur sur un fichier sans arrêter le cycle', async () => {
    const { nas, a } = deuxAppareils({ 'A/page.md': 'a\n', 'B/page.md': 'b\n' });
    nas.echouerSur = (operation, chemin) => operation === 'ecrire' && chemin === 'A/page.md';
    const rapport = await a.cycle();
    expect(rapport.erreurs.map((erreur) => erreur.chemin)).toEqual(['A/page.md']);
    expect(Object.keys(nas.contenu())).toEqual(['B/page.md']);
  });

  it('supprime le dossier d’une page renommée malgré le verrou laissé par cet appareil', async () => {
    const { nas, a } = deuxAppareils({ 'Alpha/page.md': 'a\n' });
    await a.cycle();
    nas.poser('Alpha/.lock', ecrireVerrou({ appareil: 'a', nom: 'poste', pid: 1, heartbeat: instant }));
    await a.fs.renommer('Alpha', 'Beta');
    await a.cycle();
    expect(nas.listeDesDossiers()).toEqual(['Beta']);
  });

  it('garde le dossier quand un autre appareil y tient un verrou vivant', async () => {
    const { nas, a } = deuxAppareils({ 'Alpha/page.md': 'a\n' });
    await a.cycle();
    nas.poser('Alpha/.lock', ecrireVerrou({ appareil: 'telephone', nom: 'téléphone', pid: 1, heartbeat: instant - 10_000 }));
    await a.fs.renommer('Alpha', 'Beta');
    await a.cycle();
    expect(nas.listeDesDossiers()).toEqual(['Alpha', 'Beta']);
    // Le dossier reste vide sur le poste tant que le verrou est là : il ne revient pas dans l'arborescence.
    expect(await a.fs.infos('Alpha')).toBeNull();
  });

  it('crée et supprime les dossiers vides', async () => {
    const { nas, a, b } = deuxAppareils();
    await a.fs.creerDossier('Vide/Sous');
    await a.cycle();
    expect(nas.listeDesDossiers()).toEqual(['Vide', 'Vide/Sous']);
    await b.cycle();
    expect(await b.fs.infos('Vide/Sous')).not.toBeNull();
    await a.fs.creerDossier('Garde');
    await a.fs.ecrireTexte('Garde/page.md', 'g\n');
    await a.cycle();
    await a.fs.supprimer('Vide');
    await a.cycle();
    expect(nas.listeDesDossiers()).toEqual(['Garde']);
  });

  it('change la casse d’une page par un renommage sur le NAS, sans rien supprimer', async () => {
    const nas = new MemoryRemoteFs(true);
    const a = new Appareil(MemoryLocalFs.depuis({ 'courses/page.md': 'lait\n', 'courses/assets/x.txt': 'x' }), nas, 'a');
    const b = new Appareil(new MemoryLocalFs(), nas, 'b');
    await a.cycle();
    await b.cycle();

    await a.fs.renommer('courses', 'Courses');
    const rapport = await a.cycle();
    expect(rapport.supprimesDistant).toEqual([]);
    expect(nas.contenu()).toEqual({ 'Courses/assets/x.txt': 'x', 'Courses/page.md': 'lait\n' });
    // Rien ne bouge au cycle suivant : l'index suit le nouveau nom.
    const suivant = await a.cycle();
    expect([...suivant.pousses, ...suivant.tires, ...suivant.supprimesLocal, ...suivant.supprimesDistant]).toEqual([]);

    // L'autre appareil renomme sa copie au lieu de la supprimer puis de la recevoir.
    const recu = await b.cycle();
    expect(recu.supprimesLocal).toEqual([]);
    expect(b.fs.contenu()).toEqual({ 'Courses/assets/x.txt': 'x', 'Courses/page.md': 'lait\n' });
    expect(await b.fs.infos('courses')).toBeNull();
  });

  it('laisse de côté deux noms qui ne diffèrent que par la casse', async () => {
    const nas = new MemoryRemoteFs(true);
    const a = new Appareil(MemoryLocalFs.depuis({ 'Note/page.md': 'a\n', 'note/page.md': 'b\n', 'Autre/page.md': 'c\n' }), nas, 'a');
    const rapport = await a.cycle();
    expect(rapport.erreurs.map((erreur) => erreur.chemin)).toEqual(['Note', 'note']);
    expect(nas.contenu()).toEqual({ 'Autre/page.md': 'c\n' });
  });

  it('dit si une page est poussée, en attente ou absente', async () => {
    const { a } = deuxAppareils({ 'Alpha/page.md': 'a\n' });
    expect(await etatLocalDePage(a.fs, a.index, 'vault', 'Alpha')).toBe('en_attente');
    await a.cycle();
    expect(await etatLocalDePage(a.fs, a.index, 'vault', 'Alpha')).toBe('poussee');
    await a.fs.ecrireTexte('Alpha/page.md', 'b\n');
    expect(await etatLocalDePage(a.fs, a.index, 'vault', 'Alpha')).toBe('en_attente');
    expect(await etatLocalDePage(a.fs, a.index, 'vault', 'Beta')).toBe('absente');
  });

  it('lit l’index une seule fois pour toutes les pages demandées', async () => {
    const { a } = deuxAppareils({ 'Alpha/page.md': 'a\n', 'Beta/page.md': 'b\n', 'Gamma/page.md': 'c\n' });
    await a.cycle();
    await a.fs.ecrireTexte('Beta/page.md', 'nouveau\n');
    const lecture = vi.spyOn(a.index, 'lire');
    expect(await pagesNonPoussees(a.fs, a.index, 'vault', ['Alpha', 'Beta', 'Gamma', 'Absente'])).toEqual(['Beta']);
    expect(lecture).toHaveBeenCalledTimes(1);
  });

  it('repart d’un index vide quand le couple de dossiers change', async () => {
    const { nas, a } = deuxAppareils({ 'Alpha/page.md': 'a\n' });
    await a.cycle();
    const autre = await synchroniser({ local: a.fs, distant: nas, index: a.index, cle: 'autre', maintenant: () => instant, appareil: 'a' });
    expect(autre.pousses).toEqual([]);
    expect(autre.conflits).toEqual([]);
  });
});

/** File d'attente comme celle du main : une tâche à la fois, dans l'ordre d'arrivée. */
function fileDAttente() {
  let file: Promise<unknown> = Promise.resolve();
  return <T>(tache: () => Promise<T>): Promise<T> => {
    const resultat = file.then(tache, tache);
    file = resultat.catch(() => undefined);
    return resultat;
  };
}

/** Un vault local où l'enregistrement d'une page arrive juste avant que la sync écrive le même fichier. */
class DisqueAvecEnregistrement extends MemoryLocalFs {
  avantEcriture: (() => void) | null = null;
  override async ecrireOctets(chemin: string, contenu: Uint8Array): Promise<void> {
    const crochet = this.avantEcriture;
    this.avantEcriture = null;
    crochet?.();
    // Laisse tourner ce qui attend, comme le ferait un vrai disque.
    for (let tour = 0; tour < 20; tour++) {
      await Promise.resolve();
    }
    return super.ecrireOctets(chemin, contenu);
  }
}

describe('enregistrement d’une page pendant un cycle (« Forcer l’édition »)', () => {
  const enTete = '---\nid: 0199a0b0-0000-7000-8000-000000000001\ntitle: Alpha\n---\n';

  it('ne perd pas la frappe enregistrée au moment où la version de l’autre appareil arrive', async () => {
    const nas = new MemoryRemoteFs();
    const disqueA = new DisqueAvecEnregistrement();
    await disqueA.creerDossier('Alpha');
    await disqueA.ecrireTexte('Alpha/page.md', `${enTete}départ\n`);
    const enSerie = fileDAttente();
    const a = new Appareil(disqueA, nas, 'a');
    const b = new Appareil(new MemoryLocalFs(), nas, 'b');
    const cycleA = () => synchroniser({ local: disqueA, distant: nas, index: a.index, cle: 'vault', maintenant: () => instant, appareil: 'a', exclusion: enSerie });
    await cycleA();
    await b.cycle();

    // b force l'édition, écrit, et sa version part sur le NAS.
    await b.fs.ecrireTexte('Alpha/page.md', `${enTete}départ\nécrit sur b\n`);
    await b.cycle();

    // Sur a, l'enregistrement de la dernière frappe tombe pendant que la sync tire la version de b.
    let enregistrement: Promise<unknown> = Promise.resolve();
    disqueA.avantEcriture = () => {
      enregistrement = enSerie(() => enregistrerCorps(contexteDeTest(disqueA), 'Alpha', { corps: 'départ\nécrit sur a\n', corpsDeBase: 'départ\n' }));
    };
    await cycleA();
    await enregistrement;
    await cycleA();
    await b.cycle();

    const versions = Object.entries(disqueA.contenu()).map(([, texte]) => texte);
    expect(versions.some((texte) => texte.includes('écrit sur a'))).toBe(true);
    expect(versions.some((texte) => texte.includes('écrit sur b'))).toBe(true);
    // Les deux appareils finissent avec les mêmes fichiers.
    expect(b.fs.contenu()).toEqual(disqueA.contenu());
  });
});

describe('verrou d’un autre appareil', () => {
  const verrou = (appareil: string, heartbeat: number): string => versTexte(ecrireVerrou({ appareil, nom: appareil, pid: 1, heartbeat }));

  async function monter() {
    const { nas, a } = deuxAppareils({ 'Alpha/page.md': 'v1\n', 'Alpha/.order': 'x\n', '.order': 'y\n' });
    await a.cycle();
    await a.fs.ecrireTexte('Alpha/page.md', 'v2\n');
    await a.fs.ecrireTexte('Alpha/.order', 'x2\n');
    await a.fs.ecrireTexte('.order', 'y2\n');
    return { nas, a };
  }

  it('retient la page et l’ordre du dossier verrouillé, puis les pousse une fois le verrou rendu', async () => {
    const { nas, a } = await monter();
    nas.poser('Alpha/.lock', verrou('telephone', instant));
    const rapport = await a.cycle();
    expect(rapport.reportes.sort()).toEqual(['Alpha/.order', 'Alpha/page.md']);
    expect(rapport.pousses).toEqual(['.order']);
    expect(nas.contenu()['Alpha/page.md']).toBe('v1\n');

    nas.retirer('Alpha/.lock');
    expect((await a.cycle()).pousses.sort()).toEqual(['Alpha/.order', 'Alpha/page.md']);
  });

  it('ne supprime du NAS ni la page ni l’ordre d’un dossier verrouillé', async () => {
    const { nas, a } = await monter();
    await a.fs.supprimer('Alpha/page.md');
    await a.fs.supprimer('Alpha/.order');
    nas.poser('Alpha/.lock', verrou('telephone', instant));
    const rapport = await a.cycle();
    expect(rapport.reportes.sort()).toEqual(['Alpha/.order', 'Alpha/page.md']);
    expect(rapport.supprimesDistant).toEqual([]);
    expect(Object.keys(nas.contenu())).toEqual(expect.arrayContaining(['Alpha/.order', 'Alpha/page.md']));

    nas.retirer('Alpha/.lock');
    expect((await a.cycle()).supprimesDistant).toEqual(expect.arrayContaining(['Alpha/.order', 'Alpha/page.md']));
  });

  it('pousse malgré son propre verrou ou un verrou périmé', async () => {
    for (const contenu of [verrou('a', instant), verrou('telephone', instant - 91_000)]) {
      const { nas, a } = await monter();
      nas.poser('Alpha/.lock', contenu);
      expect((await a.cycle()).reportes).toEqual([]);
      expect(nas.contenu()['Alpha/page.md']).toBe('v2\n');
    }
  });

  it('ne crée pas de sauvegarde de conflit tant que la page est verrouillée', async () => {
    const { nas, a } = await monter();
    nas.poser('Alpha/page.md', 'écrit ailleurs\n');
    nas.poser('Alpha/.lock', verrou('telephone', instant));
    const rapport = await a.cycle();
    expect(rapport.conflits).toEqual([]);
    expect(rapport.reportes).toContain('Alpha/page.md');
    expect(nas.contenu()['Alpha/page.md']).toBe('écrit ailleurs\n');
  });
});

describe('suppressions en masse', () => {
  /** Une page « Gros » avec onze sous-pages, à côté de trois petites : 15 fichiers. */
  async function monter() {
    const fichiers: Record<string, string> = { 'Gros/page.md': 'gros\n' };
    for (let numero = 0; numero < 11; numero++) {
      fichiers[`Gros/P${numero}/page.md`] = `page ${numero}\n`;
    }
    for (const nom of ['A', 'B', 'C']) {
      fichiers[`${nom}/page.md`] = `${nom}\n`;
    }
    const { nas, a, b } = deuxAppareils(fichiers);
    await a.cycle();
    await b.cycle();
    return { nas, a, b };
  }

  it('ne supprime rien sur le NAS quand le dossier des notes est presque vidé, et le redit au cycle suivant', async () => {
    const { nas, a } = await monter();
    await a.fs.supprimer('Gros');
    await a.fs.ecrireTexte('A/page.md', 'A modifié\n');
    for (const pousses of [['A/page.md'], []]) {
      const rapport = await a.cycle();
      expect(rapport.pousses).toEqual(pousses);
      expect(rapport.supprimesDistant).toEqual([]);
      expect(rapport.erreurs).toEqual([{ chemin: 'Dossier des notes', message: expect.stringContaining('12 fichiers sur 15') }]);
    }
    expect(nas.contenu()['Gros/P3/page.md']).toBe('page 3\n');
  });

  it('ne supprime rien sur le poste quand le NAS est presque vidé', async () => {
    const { nas, a } = await monter();
    nas.retirer('Gros');
    const rapport = await a.cycle();
    expect(rapport.supprimesLocal).toEqual([]);
    expect(rapport.erreurs.map((erreur) => erreur.chemin)).toEqual(['NAS']);
    expect(a.fs.contenu()['Gros/P3/page.md']).toBe('page 3\n');
  });

  it('reprend une fois les mêmes fichiers supprimés des deux côtés', async () => {
    const { nas, a } = await monter();
    await a.fs.supprimer('Gros');
    nas.retirer('Gros');
    const rapport = await a.cycle();
    expect(rapport.erreurs).toEqual([]);
  });

  it('laisse passer le renommage d’un gros dossier, sur les deux appareils', async () => {
    const { nas, a, b } = await monter();
    await a.fs.renommer('Gros', 'Grand');
    expect((await a.cycle()).erreurs).toEqual([]);
    expect(nas.contenu()['Gros/P3/page.md']).toBeUndefined();
    const recu = await b.cycle();
    expect(recu.erreurs).toEqual([]);
    expect(b.fs.contenu()).toEqual(a.fs.contenu());
  });

  it('laisse passer la mise à la corbeille d’un gros dossier, sur les deux appareils', async () => {
    const { nas, a, b } = await monter();
    const entree = '2026-10-03T12-00-00-000Z Gros';
    await a.fs.creerDossier(`.trash/${entree}`);
    await a.fs.ecrireTexte(`.trash/${entree}/.trashmeta.yaml`, 'kind: page\nname: Gros\npath: Gros\ndeleted: "2026-10-03T12:00:00.000Z"\n');
    await a.fs.renommer('Gros', `.trash/${entree}/Gros`);
    const rapport = await a.cycle();
    expect(rapport.erreurs).toEqual([]);
    expect(rapport.supprimesDistant).toContain('Gros/P3/page.md');

    await transfererCorbeille(a.fs, nas);
    const recu = await b.cycle();
    expect(recu.erreurs).toEqual([]);
    expect(recu.supprimesLocal).toContain('Gros/P3/page.md');
  });
});

describe('dossier des notes vidé par la corbeille', () => {
  async function monter() {
    const { nas, a, b } = deuxAppareils({ '.order': '0199a0b0-0000-7000-8000-000000000001\n', 'Alpha/page.md': 'alpha\n' });
    await a.cycle();
    await b.cycle();
    const entree = '2026-10-03T12-00-00-000Z Alpha';
    await a.fs.creerDossier(`.trash/${entree}`);
    await a.fs.ecrireTexte(`.trash/${entree}/.trashmeta.yaml`, 'kind: page\nname: Alpha\npath: Alpha\ndeleted: "2026-10-03T12:00:00.000Z"\n');
    await a.fs.renommer('Alpha', `.trash/${entree}/Alpha`);
    await a.fs.supprimer('.order');
    return { nas, a, b };
  }

  it('supprime les pages du NAS, puis celles de l’autre appareil, au lieu de les redescendre', async () => {
    const { nas, a, b } = await monter();
    const rapport = await a.cycle();
    expect(rapport.tires).toEqual([]);
    expect(rapport.supprimesDistant).toContain('Alpha/page.md');
    expect(nas.contenu()).toEqual({});

    await transfererCorbeille(a.fs, nas);
    const recu = await b.cycle();
    expect(recu.pousses).toEqual([]);
    expect(recu.supprimesLocal).toContain('Alpha/page.md');
    expect(b.fs.contenu()).toEqual({});
  });

  it('garde le garde-fou quand un fichier manquant n’est dans aucune corbeille', async () => {
    const { nas, a } = await monter();
    await a.fs.supprimer('.trash');
    const rapport = await a.cycle();
    expect(rapport.indexIgnore).toBe(true);
    expect(rapport.tires).toContain('Alpha/page.md');
    expect(nas.contenu()['Alpha/page.md']).toBe('alpha\n');
  });
});

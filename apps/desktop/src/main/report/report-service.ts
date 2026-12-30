import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { texteDuRapport, nomDuDossier } from './report-text';
import type { RapportRecu } from './report-text';

/** Les entrées du journal des erreurs (`erreurs.log`) écrites depuis ce moment : une entrée commence par une date ISO. */
export function erreursDepuis(texte: string, moment: number): string[] {
  const entrees: string[] = [];
  for (const ligne of texte.split('\n')) {
    if (/^\d{4}-\d{2}-\d{2}T/.test(ligne)) {
      entrees.push(ligne);
    } else if (entrees.length > 0 && ligne.startsWith('    ')) {
      entrees[entrees.length - 1] += `\n${ligne}`;
    }
  }
  return entrees.filter((entree) => {
    const date = Date.parse(entree.slice(0, 24));
    return Number.isFinite(date) && date >= moment;
  });
}

export interface ReportServiceDependencies {
  /** Dossier où vont les rapports, dans le profil. */
  dossier: string;
  /** Capture de la fenêtre, en PNG ; null si elle n'est pas disponible. */
  capturer: () => Promise<Uint8Array | null>;
  /** Ce que le poste sait de lui-même : versions, système, mémoire, taille de la fenêtre. */
  environnement: () => Record<string, string>;
  /** Le journal des erreurs du profil, lu en texte ; vide s'il n'existe pas. */
  lireErreurs: () => Promise<string>;
  /** Lignes de la console du processus principal depuis ce moment. */
  consoleDepuis: (moment: number) => string[];
  maintenant?: () => Date;
}

/**
 * Rapport de problème (docs/spec/rapport.md) : captures de la fenêtre au début et à la fin d'un enregistrement, puis
 * écriture du dossier du rapport. Les captures restent en mémoire jusqu'à l'écriture.
 */
export function creerServiceDeRapport({ dossier, capturer, environnement, lireErreurs, consoleDepuis, maintenant = () => new Date() }: ReportServiceDependencies) {
  const captures = new Map<'debut' | 'fin', Uint8Array>();
  let dernier: string | null = null;

  return {
    /** Prend la capture du début ou de la fin ; l'ancienne du même nom est remplacée. */
    async capturer(nom: 'debut' | 'fin'): Promise<void> {
      const image = await capturer().catch(() => null);
      if (image === null) {
        captures.delete(nom);
      } else {
        captures.set(nom, image);
      }
    },

    /** Oublie les captures d'un enregistrement abandonné. */
    abandonner(): void {
      captures.clear();
    },

    async ecrire(rapport: RapportRecu): Promise<{ ok: true; dossier: string } | { ok: false; message: string }> {
      try {
        const nom = nomDuDossier(maintenant());
        // Deux rapports dans la même minute ne s'écrasent pas.
        let cible = join(dossier, nom);
        for (let numero = 2; await existe(cible); numero += 1) {
          cible = join(dossier, `${nom}-${numero}`);
        }
        await mkdir(cible, { recursive: true });
        const fichiers: string[] = [];
        for (const [moment, image] of captures) {
          const fichier = `capture-${moment === 'debut' ? 'debut' : 'fin'}.png`;
          await writeFile(join(cible, fichier), image);
          fichiers.push(fichier);
        }
        if (rapport.page !== null) {
          await writeFile(join(cible, 'page.md'), rapport.page.corps, 'utf8');
          fichiers.push(`page.md (${rapport.page.chemin})`);
        }
        const erreurs = erreursDepuis(await lireErreurs().catch(() => ''), rapport.debut);
        const principal = [...consoleDepuis(rapport.debut), ...erreurs.map((entree) => `erreurs.log ${entree}`)];
        await writeFile(join(cible, 'rapport.md'), texteDuRapport({ rapport, environnement: environnement(), principal, fichiers }), 'utf8');
        captures.clear();
        dernier = cible;
        return { ok: true, dossier: cible };
      } catch (erreur) {
        return { ok: false, message: erreur instanceof Error ? erreur.message : String(erreur) };
      }
    },

    /** Le dernier rapport écrit depuis le lancement, pour le montrer dans le gestionnaire de fichiers. */
    dernierDossier: (): string | null => dernier,
  };
}

async function existe(chemin: string): Promise<boolean> {
  return readFile(join(chemin, 'rapport.md')).then(
    () => true,
    () => false,
  );
}

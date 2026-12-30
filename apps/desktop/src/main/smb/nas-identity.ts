import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

/**
 * Identité (GUID de serveur SMB) du NAS vu à chaque adresse, dans le profil. Ce n'est pas un secret : elle est
 * annoncée avant toute authentification, et sert à ne pas envoyer les identifiants à une autre machine.
 */
export class NasIdentity {
  constructor(private readonly fichier: string) {}

  async lire(hote: string): Promise<string | null> {
    return (await this.toutes())[hote.toLowerCase()] ?? null;
  }

  async noter(hote: string, identite: string): Promise<void> {
    await this.ecrire({ ...(await this.toutes()), [hote.toLowerCase()]: identite });
  }

  /** Avec le mot de passe (« Oublier le mot de passe ») : la prochaine connexion reconnaîtra le NAS à nouveau. */
  async oublier(): Promise<void> {
    await this.ecrire({});
  }

  private async toutes(): Promise<Record<string, string>> {
    try {
      const brut: unknown = JSON.parse(await readFile(this.fichier, 'utf8'));
      if (typeof brut !== 'object' || brut === null) {
        return {};
      }
      return Object.fromEntries(Object.entries(brut).filter((entree): entree is [string, string] => typeof entree[1] === 'string'));
    } catch {
      return {};
    }
  }

  private async ecrire(identites: Record<string, string>): Promise<void> {
    await mkdir(dirname(this.fichier), { recursive: true });
    const temporaire = `${this.fichier}.tmp`;
    await writeFile(temporaire, `${JSON.stringify(identites)}\n`, { mode: 0o600 });
    await rename(temporaire, this.fichier);
  }
}

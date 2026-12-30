/**
 * Fichiers du poste que l'utilisateur a lui-même désignés (glisser-déposer, sélecteur du système). Le main ne
 * lit que ceux-là : un chemin choisi par la page seule est refusé (docs/spec/securite.md).
 */
export class DesignatedFiles {
  private readonly chemins = new Set<string>();

  designer(chemins: readonly string[]): void {
    for (const chemin of chemins) {
      this.chemins.add(chemin);
    }
  }

  contient(chemin: string): boolean {
    return this.chemins.has(chemin);
  }
}

/**
 * Les adresses `blob:` d'un écran, une par fichier. Un fichier relu garde son
 * adresse si son contenu n'a pas changé ; sinon l'ancienne est mise de côté,
 * et libérée par `liberer` une fois la nouvelle affichée.
 */
export class AdressesDuCache {
  private readonly gardees = new Map<string, { adresse: string; octets: Uint8Array }>();
  /** Dernière lecture demandée par fichier : la réponse d'une lecture dépassée est ignorée. */
  private readonly lectures = new Map<string, number>();
  private perimees: string[] = [];

  constructor(
    private readonly creer: (chemin: string, octets: Uint8Array) => string,
    private readonly revoquer: (adresse: string) => void,
  ) {}

  /** L'adresse du fichier, null s'il n'a pas pu être lu, undefined si une lecture plus récente répondra. */
  async lire(chemin: string, lecture: (chemin: string) => Promise<Uint8Array>): Promise<string | null | undefined> {
    const tour = (this.lectures.get(chemin) ?? 0) + 1;
    this.lectures.set(chemin, tour);
    const octets = await lecture(chemin).catch(() => null);
    if (this.lectures.get(chemin) !== tour) {
      return undefined;
    }
    const avant = this.gardees.get(chemin);
    if (avant !== undefined && octets !== null && avant.octets.length === octets.length && avant.octets.every((octet, rang) => octet === octets[rang])) {
      return avant.adresse;
    }
    if (avant !== undefined) {
      this.perimees.push(avant.adresse);
      this.gardees.delete(chemin);
    }
    if (octets === null) {
      return null;
    }
    const adresse = this.creer(chemin, octets);
    this.gardees.set(chemin, { adresse, octets });
    return adresse;
  }

  /** Libère les adresses remplacées. */
  liberer(): void {
    this.perimees.forEach((adresse) => this.revoquer(adresse));
    this.perimees = [];
  }

  /** En quittant l'écran : tout est libéré, les lectures en cours sont abandonnées. */
  vider(): void {
    this.lectures.forEach((tour, chemin) => this.lectures.set(chemin, tour + 1));
    this.perimees.push(...[...this.gardees.values()].map(({ adresse }) => adresse));
    this.gardees.clear();
    this.liberer();
  }
}

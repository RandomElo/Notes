import { readFile } from 'node:fs/promises';

/**
 * Vrai si un programme d'un autre compte écoute sur ce port : Notes ne lui envoie pas le texte des notes.
 * Lu dans /proc/net (colonnes : adresse locale, état 0A pour l'écoute, compte). Illisible : rien n'est conclu.
 */
export async function portTenuParUnAutreCompte(
  port: number,
  compte: number | undefined = process.getuid?.(),
  lire: (fichier: string) => Promise<string> = (fichier) => readFile(fichier, 'utf8'),
): Promise<boolean> {
  if (compte === undefined) {
    return false;
  }
  const fin = `:${port.toString(16).toUpperCase().padStart(4, '0')}`;
  for (const fichier of ['/proc/net/tcp', '/proc/net/tcp6']) {
    const contenu = await lire(fichier).catch(() => '');
    for (const ligne of contenu.split('\n').slice(1)) {
      const colonnes = ligne.trim().split(/\s+/);
      if (colonnes[1]?.endsWith(fin) === true && colonnes[3] === '0A' && Number(colonnes[7]) !== compte) {
        return true;
      }
    }
  }
  return false;
}

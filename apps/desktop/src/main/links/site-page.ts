/**
 * Lecture du début d'une page web pour une mention de site (docs/spec/editeur.md) : son
 * titre et l'adresse de sa favicon. Le HTML n'est jamais interprété ni
 * affiché : on y cherche seulement ces deux informations, en texte.
 */

const entites: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** Entités HTML d'un texte (`&amp;`, `&#233;`, `&eacute;` courants) remplacées par leur caractère. */
function decoderEntites(texte: string): string {
  return texte.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (tout, code: string) => {
    if (code.startsWith('#x') || code.startsWith('#X')) {
      return caractere(Number.parseInt(code.slice(2), 16), tout);
    }
    if (code.startsWith('#')) {
      return caractere(Number.parseInt(code.slice(1), 10), tout);
    }
    return entites[code.toLowerCase()] ?? tout;
  });
}

/** Le caractère de ce point de code, ou le texte d'origine s'il n'en désigne aucun. */
function caractere(point: number, brut: string): string {
  return point > 0 && point <= 0x10ffff && !(point >= 0xd800 && point <= 0xdfff) ? String.fromCodePoint(point) : brut;
}

/** Au-delà, une balise n'est pas lue : ni un titre ni une favicon ne sont aussi longs. */
const longueurMaxDUneBalise = 2_000;
/** Titre brut examiné, avant d'être resserré et coupé à 200 caractères. */
const longueurMaxDUnTitre = 2_000;

/**
 * Les balises ouvrantes de ce nom, en un seul passage : la page vient d'un site quelconque, une expression
 * régulière sur la balise entière se relancerait à chaque « <meta » d'un document mal formé.
 */
function* balises(html: string, nom: string): Generator<{ texte: string; fin: number }> {
  const debut = new RegExp(`<${nom}\\b`, 'gi');
  for (let trouve = debut.exec(html); trouve !== null; trouve = debut.exec(html)) {
    const fin = html.indexOf('>', trouve.index);
    if (fin === -1) {
      return;
    }
    if (fin - trouve.index < longueurMaxDUneBalise) {
      yield { texte: html.slice(trouve.index, fin + 1), fin: fin + 1 };
    }
    debut.lastIndex = fin + 1;
  }
}

function contenuDuTitre(html: string): string | null {
  for (const { fin } of balises(html, 'title')) {
    const fermeture = /<\/title>/gi;
    fermeture.lastIndex = fin;
    const trouve = fermeture.exec(html);
    return trouve === null ? null : html.slice(fin, Math.min(trouve.index, fin + longueurMaxDUnTitre));
  }
  return null;
}

/** Attributs d'une balise ouvrante, noms en minuscules. */
function attributs(balise: string): Record<string, string> {
  const trouves: Record<string, string> = {};
  for (const [, nom = '', guillemets, simples, nu] of balise.matchAll(/(?<![a-zA-Z:-])([a-zA-Z:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
    trouves[nom.toLowerCase()] = decoderEntites(guillemets ?? simples ?? nu ?? '');
  }
  return trouves;
}

/**
 * Titre de la page : `og:title`, sinon `<title>`, espaces resserrés, 200 caractères au plus. null s'il n'y en a pas.
 * Un séparateur laissé en bout de titre est retiré : un site dont le titre se complète en JavaScript
 * envoie souvent « Course | » au lieu de « Course | Nom du site ».
 */
export function titreDeLaPage(html: string): string | null {
  let titre: string | null = null;
  for (const { texte: balise } of balises(html, 'meta')) {
    const attrs = attributs(balise);
    if ((attrs['property'] ?? attrs['name']) === 'og:title' && attrs['content'] !== undefined) {
      titre = attrs['content'].slice(0, longueurMaxDUnTitre);
      break;
    }
  }
  titre ??= contenuDuTitre(html);
  const propre = titre === null ? '' : decoderEntites(titre).replace(/\s+/g, ' ').replace(/^[\s|·•:–—-]+|[\s|·•:–—-]+$/g, '');
  return propre === '' ? null : [...propre].slice(0, 200).join('');
}

/**
 * Adresses possibles de la favicon, de la meilleure à la moins bonne : les
 * `<link rel="icon">` (la plus grande d'abord), l'icône Apple, puis
 * `/favicon.ico`. Seulement http et https.
 */
export function adressesDeFavicon(html: string, adresseDeLaPage: string): string[] {
  const candidates: { adresse: string; rang: number }[] = [];
  for (const { texte: balise } of balises(html, 'link')) {
    const attrs = attributs(balise);
    const rel = (attrs['rel'] ?? '').toLowerCase().split(/\s+/);
    if (attrs['href'] === undefined || !(rel.includes('icon') || rel.includes('apple-touch-icon'))) {
      continue;
    }
    const taille = Number(/(\d+)x\d+/.exec(attrs['sizes'] ?? '')?.[1] ?? 0);
    // Un SVG ne se convertit pas en PNG dans la fenêtre : en dernier recours seulement.
    const svg = /\.svg(\?|$)/i.test(attrs['href']) || attrs['type'] === 'image/svg+xml';
    candidates.push({ adresse: attrs['href'], rang: svg ? -1 : rel.includes('apple-touch-icon') ? 1 : 2 + Math.min(taille, 256) });
  }
  candidates.sort((a, b) => b.rang - a.rang);
  const adresses = [...candidates.map((candidate) => candidate.adresse), '/favicon.ico'].flatMap((adresse) => {
    try {
      const url = new URL(adresse, adresseDeLaPage);
      return url.protocol === 'http:' || url.protocol === 'https:' ? [url.href] : [];
    } catch {
      return [];
    }
  });
  return [...new Set(adresses)];
}

/** Vrai pour les octets d'une icône Windows (`.ico`), que le moteur d'images de la fenêtre sait lire. */
export function estUneIco(octets: Uint8Array): boolean {
  return octets[0] === 0 && octets[1] === 0 && octets[2] === 1 && octets[3] === 0;
}

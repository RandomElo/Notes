/**
 * Adresses qu'un aperçu de site ou un téléchargement d'image ne doit jamais appeler : la boucle locale et le
 * lien-local. Une note venue du NAS pourrait sinon faire interroger un service du poste. Le reste du réseau
 * local (les noms en `.home`) reste permis.
 */

const permisEnEssai = new Set<string>();

/** Les essais de bout en bout servent leurs pages depuis le poste lui-même : jamais appelé par l'application installée. */
export function permettreEnEssai(hote: string): void {
  permisEnEssai.add(hote);
}

/** `hote` tel que rendu par `new URL(...).hostname` (IPv4 normalisée, IPv6 entre crochets). */
export function hoteInterdit(hote: string): boolean {
  const nom = hote.replace(/^\[|\]$/g, '').replace(/\.$/, '').toLowerCase();
  if (permisEnEssai.has(nom)) {
    return false;
  }
  if (nom === 'localhost' || nom.endsWith('.localhost')) {
    return true;
  }
  if (nom.includes(':')) {
    // IPv6 : « :: », « ::1 », lien-local fe80::/10, et les IPv4 déguisées (::ffff:127.0.0.1 s'écrit ::ffff:7f00:1).
    const v4 = /^::ffff:(?:([0-9a-f]{1,4}):[0-9a-f]{1,4}|(\d+\.\d+\.\d+\.\d+))$/.exec(nom);
    if (v4 !== null) {
      const haut = v4[1] === undefined ? null : Number.parseInt(v4[1], 16);
      return haut === null ? hoteInterdit(v4[2]!) : haut >> 8 === 127 || haut >> 8 === 0 || haut === 0xa9fe;
    }
    return nom === '::' || nom === '::1' || /^fe[89ab][0-9a-f]?:/.test(nom);
  }
  return /^(127|0)(\.\d{1,3}){3}$|^169\.254(\.\d{1,3}){2}$/.test(nom);
}

export function adresseInterdite(adresse: string): boolean {
  try {
    return hoteInterdit(new URL(adresse).hostname);
  } catch {
    return true;
  }
}

/** Ce que la garde attend d'une session Electron. */
export interface GuardedSession {
  webRequest: { onBeforeRequest(ecouteur: (details: { url: string }, repondre: (reponse: { cancel: boolean }) => void) => void): void };
  resolveHost(hote: string): Promise<{ endpoints: { address: string }[] }>;
}

/**
 * Coupe toute requête de la session vers un hôte interdit, à chaque étape d'une redirection, y compris quand
 * un nom public désigne le poste. Un nom qui ne se résout pas passe : la requête échouera d'elle-même.
 */
export function protegerSession(session: GuardedSession): void {
  session.webRequest.onBeforeRequest((details, repondre) => {
    if (adresseInterdite(details.url)) {
      repondre({ cancel: true });
      return;
    }
    session
      .resolveHost(new URL(details.url).hostname.replace(/^\[|\]$/g, ''))
      .then((resolu) => resolu.endpoints.some(({ address }) => hoteInterdit(address)))
      .catch(() => false)
      .then((interdit) => repondre({ cancel: interdit }));
  });
}

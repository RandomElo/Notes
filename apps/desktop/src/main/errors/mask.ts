/**
 * Retire d'un texte de journal ou de rapport ce qui désigne l'utilisateur ou ouvre un accès : dossier personnel
 * et valeurs qui suivent un nom de secret (docs/spec/rapport.md).
 */
export function masquer(texte: string): string {
  return texte
    .replace(/\/home\/[^/\s"'`:)]+/g, '/home/****')
    .replace(/\b(mot[ _-]?de[ _-]?passe|motdepasse|password|passwd|token|secret|api[_-]?key|authorization)\b(["']?\s*[=:]\s*["']?)(?:(?:Bearer|Basic)\s+)?[^\s"',;}]+/gi, '$1$2****')
    .replace(/:\/\/[^/\s:@]+:[^/\s@]+@/g, '://****@');
}

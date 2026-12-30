import { icons } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

/** Les icônes Lucide par leur nom sans tirets ni majuscules : `book-open`, `arrow-down-a-z` et `arrow-down-az` s'y retrouvent. */
export const iconesParNom: ReadonlyMap<string, LucideIcon> = new Map(Object.entries(icons as Record<string, LucideIcon>).map(([nom, composant]) => [nom.toLowerCase(), composant]));

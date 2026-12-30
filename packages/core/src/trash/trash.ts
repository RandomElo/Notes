/**
 * Corbeille (docs/spec/corbeille.md). Une page supprimée part avec tout son dossier dans
 * `.trash/<horodatage> <nom>/`, à côté d'un `.trashmeta.yaml` qui dit d'où
 * elle vient. Elle y passe d'abord sur le poste, dans un `.trash/` que la sync
 * ne transporte pas ; le cycle suivant la dépose dans le `.trash/` du NAS et
 * la retire du poste (`transfererCorbeille`). Les deux corbeilles ont la même
 * forme : listage, aperçu, suppression et purge passent par `TrashStorage`.
 */

export { dossierCorbeille, stockageLocal, stockageDistant } from './storage';
export type { TrashStorage } from './storage';
export { fichierMetaCorbeille } from './meta';
export type { TrashKind, TrashEntry, TrashPreview } from './meta';
export { retentionCorbeilleMs, estNomDEntree, listerCorbeille, lireApercu, supprimerEntree, viderCorbeille, purgerCorbeille } from './entries';
export { mettreALaCorbeille, mettreFichierJointALaCorbeille, mettreMemoALaCorbeille } from './put';
export { restaurerEntree, placeDOrigine } from './restore';
export { rapatrierEntree, transfererCorbeille } from './transfer';
export { restaurerDepuisLeNas } from './restore-remote';

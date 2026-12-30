/** Caractères de contrôle ASCII (0 à 31). */
// eslint-disable-next-line no-control-regex
export const controles = /[\u0000-\u001f]/;

/** Les mêmes, plus le caractère d'effacement (127). */
// eslint-disable-next-line no-control-regex
export const controlesOuEffacement = /[\u0000-\u001f\u007f]/;

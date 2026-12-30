# Rapport de problème

Desktop uniquement. Pour garder la trace d'un bug difficile à refaire : on enregistre un moment, on décrit le problème, et Notes écrit un rapport complet qu'on peut donner tel quel.

## Où

À droite de la barre de statut, une petite ampoule. La synchronisation, à gauche, n'est qu'une icône : son état s'affiche au survol, et un clic ouvre son détail ([sync](sync.md)).

## Déroulé

1. Un clic sur l'ampoule demande « Combien de temps enregistrer ? » : 1, 2, 5 ou 10 minutes, ou jusqu'à l'arrêt (2 minutes par défaut). « Démarrer » lance l'enregistrement.
2. Pendant l'enregistrement, l'ampoule est rouge et montre le temps qui reste (ou le temps écoulé, jusqu'à l'arrêt). Un clic propose « Terminer » ou « Annuler » (rien n'est écrit).
3. À la fin du temps, ou sur « Terminer », une fenêtre demande de décrire le problème (obligatoire) et propose de joindre la page ouverte (cochée par défaut). `Échap` n'y ferme rien : seul « Annuler » abandonne, pour ne pas perdre un enregistrement par mégarde.
4. « Enregistrer » écrit le rapport, puis la fenêtre donne son emplacement, avec « Copier le chemin » et « Montrer le dossier ».

## Ce qui est noté

Un événement par ligne, daté en secondes depuis le début :

- les touches (nom, modificateurs, élément visé : `Ctrl+Maj+F  → éditeur (p)`) ;
- les clics (bouton, position, élément touché), le clic droit, le focus, le collage, la copie et la coupe (taille et types, jamais le contenu), le glisser-déposer ;
- ce que fait l'éditeur : transactions du document (nature des étapes, origine, sélection) et changements de sélection (genre, bornes, bloc, jamais le texte) ;
- les appels de l'affichage au processus principal : nom, où (chemin ou identifiant), durée, et leur refus ou leur échec ;
- les changements d'état de la synchronisation, les changements de taille de la fenêtre, le réseau du poste ;
- les erreurs de l'affichage (erreurs non rattrapées, promesses rejetées, `console.error` et `console.warn`).

Les caractères tapés dans un champ de mot de passe ou de clé (`type=password`, ou un nom, une étiquette ou un identifiant qui parle de mot de passe, de clé d'API, de token ou de secret) sont remplacés par `•`. Aucun contenu de page n'est copié dans la chronologie. Au-delà de 20 000 lignes, les plus anciennes sont oubliées, et le rapport le dit.

## Le dossier du rapport

`<profil>/rapports/rapport-AAAA-MM-JJ-HHMM/` (deux rapports de la même minute se suivent : `-2`, `-3`…) :

- `rapport.md` : le problème décrit, le poste (version de Notes, système, versions d'Electron et de Chrome, mémoire, taille de la fenêtre, thème, zoom), ce que le processus principal a noté pendant l'enregistrement (sa console et les entrées de `erreurs.log`), puis la chronologie ;
- `capture-debut.png` et `capture-fin.png` : la fenêtre au début et à la fin ;
- `page.md` : la page ouverte, si on l'a jointe (elle peut contenir des notes privées : le rapport reste sur le poste, rien n'est envoyé).

Pour s'en servir, on donne le chemin du dossier.

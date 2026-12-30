# Application Android

Compagnon pour consulter et retoucher, pas un second éditeur complet. Construite avec Capacitor à partir de `packages/core`, `packages/document` et `packages/ui`, donc même format, même rendu, même thème que le desktop. Icône : la même que sur le PC. Pas de verrouillage par empreinte ou code à l'ouverture : le verrouillage du téléphone suffit.

## Consultation

- Écran d'accueil : l'arborescence des pages, repliable (pas de déplacement de pages). Au-dessus, les 10 pages modifiées le plus récemment sur le NAS, par le PC ou le téléphone, en cartes (icône, titre, page parente, « il y a 2 h ») qui défilent à l'horizontale ; jusqu'à la première réponse du NAS au lancement, des cartes d'attente tiennent la place, pour que rien ne bouge sous le doigt. La date est celle du fichier sur le NAS, relevée par la synchronisation.
- Recherche par titre, floue et insensible aux accents ; vide, elle montre les pages récentes.
- Lecture de toutes les pages avec le rendu complet : titres, code coloré, tableaux (défilement horizontal), images (visionneuse plein écran), callouts, mentions cliquables.
- Recherche dans la page : la loupe de la barre du haut ouvre une barre sous elle. Ce qu'on tape est cherché dans le texte de la page, sans tenir compte des accents ni de la casse (« ete » trouve « Été »), bloc par bloc ; les passages trouvés sont surlignés, celui en cours plus fort, et la barre dit « 2 sur 5 ». Les flèches (ou `Entrée`) passent au suivant et au précédent, en boucle, la page défilant jusqu'à lui. Le bouton Retour ferme la barre. Rien ne change dans la page.
- Sommaire en fenêtre : chaque titre avec ses `#` en petit et en gris, et une taille qui suit son niveau.
- Tout cela fonctionne hors ligne sur le cache local. Une pastille donne l'état du NAS et la date de la dernière synchronisation.

## Cache

- Le cache garde le texte de toutes les pages, l'ordre et le thème, copiés à chaque synchronisation (ouverture, retour dans l'application, toutes les 30 s, en tirant l'accueil).
- Les images (et favicons) ne descendent que lorsqu'une page les affiche, et restent ensuite sur le téléphone. Une image jamais affichée n'est pas lisible hors ligne, mais sa place dans la page le dit (« Image pas encore copiée sur le téléphone »). Une image changée ou retirée sur le NAS est oubliée du cache au cycle suivant.
- Si le NAS ne montre plus aucun fichier alors que le cache en a (mauvais dossier, partage vide), rien n'est retiré du téléphone.
- Un refus du NAS (identifiants, partage, chiffrement) arrête les essais automatiques ; toucher la pastille d'état ou tirer l'accueil réessaie.
- Lancement : l'arborescence et le thème de la dernière fois s'affichent tout de suite (copie dans `arborescence.json`, hors du cache), le cache se relit derrière ; l'éditeur, la liste des emojis et les icônes Lucide ne se chargent qu'à leur premier usage (416 Ko de code au lancement).

## Modifications permises

| Action | Où |
|---|---|
| Enregistrer un mémo vocal ([memos](memos.md)) | Accueil ; micro d'une nouvelle tâche d'une page en liste |
| Cocher, décocher une tâche (ses sous-tâches suivent, à tous les niveaux) | Toutes les pages |
| Écrire, ajouter, supprimer, réordonner, décaler des tâches | Pages en mode liste |
| Trier une base de données, changer les valeurs de ses lignes, en ajouter | Pages en base de données ([base-de-donnees](base-de-donnees.md)) |
| Écrire directement dans la page | Pages classiques |
| Couleur et icône d'un callout, icône de la page (emoji) | Toutes les pages |
| Créer une page (classique ou liste de tâches) | Tiroir |

Toute modification exige une connexion SMB directe au NAS au moment où elle est faite (déroulé en [sync](sync.md)). Trois exceptions : le mémo vocal, la création d'une page, qui attend sur le téléphone et part dès que le NAS répond, et le journal de secours d'une modification déjà faite (plus bas). On ne commence pas de modification hors ligne.

### Écriture sur le NAS

- Une modification s'affiche tout de suite, puis part sur le NAS en arrière-plan, dans l'ordre.
- Journal de secours : avant d'envoyer une modification du corps d'une page, le téléphone l'écrit dans `journal-de-secours.json` (données de l'application, hors du cache) : page (chemin et identifiant), corps vu, nouveau corps, date. Une seule entrée par page, la dernière modification gagne. L'entrée est effacée dès que le NAS a la nouvelle version. En arrière-plan, la dernière frappe y va tout de suite : sans lui, fermer vite l'application la perd.
- Au lancement et au début de chaque synchronisation, chaque entrée est rejouée sous verrou : la page du NAS est celle que le téléphone a vue, la nouvelle version est écrite ; elle l'a déjà, l'entrée est effacée ; elle a changé, la version du téléphone est écrite à côté en `page.conflit-[date].md` ([sync](sync.md)) et la page reste intacte. Une page renommée ou déplacée entre-temps (plus à son chemin, ou une autre à sa place) est retrouvée par son identifiant, et la même règle s'applique à son nouveau chemin, où l'entrée attend désormais. Page introuvable : la version du téléphone devient une note à part, « <nom> (récupéré du téléphone).md » (« … 2.md » si le nom est pris), dans le dossier parent s'il existe, sinon à la racine ; jamais un `page.conflit-`, qui passerait pour un conflit de la page parente. La même règle vaut pour un envoi refusé application ouverte, avec un message.
- Page tenue par un autre appareil ou NAS qui ne répond plus : l'entrée reste, un message le dit.
- Tant qu'une entrée attend, la page affiche la version du journal, avec la bannière « Modification pas encore sur le NAS » après un envoi manqué. Elle n'est modifiable que si le NAS répond, et l'entrée part avant toute nouvelle écriture.
- `journal-de-secours.json` et `pages-en-attente.json` sont le seul exemplaire de ce qui n'est pas sur le NAS. Comme les autres petits fichiers de l'application, ils sont écrits à côté puis renommés : une application tuée en pleine écriture garde l'ancienne version ou la nouvelle. Absent et illisible sont distingués : une lecture ratée est signalée et rien n'est réécrit tant qu'elle n'a pas réussi. Un fichier au contenu abîmé, en tout ou partie, est gardé à côté (`.illisible-[date].json`).
- Les valeurs d'une base et l'icône d'une page n'y passent pas.
- Chaque écriture passe par `core/sync/direct-write.ts` : NAS joignable (session ouverte ou rouverte), verrou de la page (refus si le PC l'édite : « « pc-fixe » modifie cette page en ce moment »), relecture de `page.md` sur le NAS, comparaison avec la version affichée (une valeur de base ou une icône n'est pas concernée), opération de `packages/document` appliquée au corps, date `updated` changée, écriture, copie dans le cache, verrou retiré. Le téléphone tient le verrou sous son propre identifiant, tiré au hasard au premier lancement, et sous le nom « téléphone ».
- Le PC a priorité : quand on commence à écrire sur le téléphone, la page est relue sur le NAS sans faire attendre la frappe ; si le PC l'a changée depuis la dernière synchronisation, sa version s'affiche avant la première écriture. Une modification préparée sur l'ancienne version n'est pas écrite dans la page : elle est mise à côté.
- Sans NAS : bandeau « Le NAS ne répond pas : lecture seule. » en tête de page, cases et champs sans effet avec un message. Les contrôles ne sont grisés que lorsque le NAS est su injoignable ; avant la première synchronisation, on essaie. Un NAS qui ne répond plus au moment d'écrire : la page du NAS n'est pas modifiée, la modification attend dans le journal, message, pastille passée à « injoignable ».

### Page en mode liste, façon Keep

- Toucher le texte d'une tâche l'édite sur place (Markdown de ligne : `**gras**` reste du gras), Entrée l'enregistre et ouvre la tâche suivante juste en dessous, × la supprime, un texte vidé la supprime aussi. Le texte se centre sur la case (24 px, zone de toucher de 44 px) quelle que soit la police du téléphone.
- L'enregistrement se fait en quittant la ligne (toucher ailleurs, Entrée) ; le verrou est tenu pendant la saisie et rendu 1,5 s après, ou après une minute sans frappe. Quitter l'application enregistre aussi la tâche ou la ligne neuve en cours (une ligne neuve vide n'est pas écrite), et la saisie reprend au retour sur la même ligne si elle existe encore.
- La liste peut changer sur le PC pendant la saisie : la tâche saisie, et la ligne après laquelle se tape une nouvelle, se retrouvent par leur texte (entre deux textes identiques, le plus proche de leur place d'origine). Sans frappe, rien n'est écrit. Si la tâche n'existe plus, le texte tapé devient une nouvelle tâche en tête de liste : aucune autre n'est remplacée.
- Un appui long sur une tâche à faire la fait glisser : en hauteur parmi ses sœurs, sous-tâches comprises ; de côté, vers la droite pour la ranger sous la tâche du dessus, vers la gauche pour la remonter d'un niveau. Une tâche en saisie a aussi deux boutons, « Ranger sous la tâche du dessus » et « Remonter d'un niveau », autant de niveaux qu'on veut. Une ligne neuve se décale de la même façon avant d'être écrite, et la suivante se tape au même niveau.
- Les tâches cochées sont dans « Terminé », repliable ; elles et leurs sous-tâches ne glissent pas. Une liste vide, ou toute cochée, montre sa case : la toucher ouvre une tâche en tête. Les blocs posés sous une tâche s'affichent en lecture seule.

### Page classique

- Un éditeur TipTap avec le schéma et les raccourcis de saisie du PC (`- `, `# `, `[] `, `1. `), sans le menu `/`, la gestion des blocs ni la barre flottante ; seuls les blocs modifiés changent dans le fichier.
- Toucher le texte y met le curseur ; toucher sous le dernier bloc le met en fin de page. Une page vide montre « Écrire… » sous son titre.
- Barre au-dessus du clavier : texte, titre (1, 2, 3 en touchant de nouveau), puces, tâches, dans une liste (puces, numéros, tâches) « Remonter d'un niveau » et « Ranger sous l'item du dessus », callout, « Markdown » ; à droite, à part, « Fermer le clavier ». Pas de gras ni d'italique (raccourcis `**` et `*`). « Markdown » ouvre le Markdown du bloc du curseur dans une feuille haute : vidé, le bloc est retiré ; une ligne vide le coupe en plusieurs. Si la page a changé entre l'ouverture de la feuille et « Enregistrer », le bloc est retrouvé par son texte (le plus proche de son ancienne place) ; s'il n'y est plus, le texte tapé est ajouté en fin de page, sans rien remplacer.
- Règles de blocs : Entrée à la fin d'un titre ouvre un paragraphe, jamais un autre titre ; deux listes de même nature qui se touchent (des tâches posées une à une sur des lignes voisines) n'en font qu'une, comme dans le fichier Markdown.
- La page part sur le NAS 0,6 s après la dernière frappe, en quittant le texte, et dès que l'application passe en arrière-plan ou se ferme (la dernière frappe n'est pas perdue) ; le verrou est pris sans faire attendre la saisie, gardé tant que le curseur est dans la page, rendu 1,5 s après. Si la page change pendant qu'une frappe n'est pas encore partie, celle-ci passe quand même par le journal de secours avec le corps sur lequel elle a été tapée : elle est mise à côté en conflit, jamais effacée ni écrite par-dessus la version du NAS. Si le PC édite la page, elle repasse en lecture avec un message.
- Une case se coche d'un toucher sans ouvrir le clavier. Un lien ou une image s'ouvrent d'un toucher. Appui long : la sélection et le copier-coller d'Android.
- Callout : toucher son icône ouvre sa couleur (Info, Succès, Attention, Danger) et son icône, ou le retire, sans ouvrir le clavier.
- Icône de page : toucher l'icône, ou « Ajouter une icône » sous le chemin, ouvre le choix d'un emoji, cherché en français, ou « Retirer ». Pas d'image ni de détourage sur le téléphone.
- Une note `.md` venue d'un autre outil reste en lecture seule.

### Création d'une page

« + » en haut du tiroir (racine) et sur chaque page du tiroir (page enfant). Titre, puis « Page classique » ou « Liste de tâches » ; la page s'ouvre tout de suite et se crée sur le NAS en arrière-plan, avec les mêmes règles que sur le PC (nom du dossier, ordre du parent). Le NAS n'est interrogé que pour le parent, les noms pris et l'ordre ; les pages sœurs se lisent dans le cache.

Sans NAS, elle est gardée sur le téléphone (`pages-en-attente.json`, hors du cache), montrée dans le tiroir avec un nuage, et créée sur le NAS au début de la synchronisation suivante. Quand le NAS répond, elle y est créée aussitôt : l'écran reste sur la page en attente jusqu'à ce que l'arborescence ait relu la page créée, sans passer par « Cette page n'est plus sur le NAS ». Elle s'écrit tout de suite : ce qu'on y tape attend avec elle et part avec la page, sans conflit possible puisqu'elle n'existe pas encore sur le NAS. Si sa page parente a disparu entre-temps, elle va à la racine.

## Hors périmètre

Menu `/`, gestion des blocs au clavier, barre d'outils flottante, édition de tableaux, insertion d'images, renommage, déplacement et suppression de pages, corbeille, export, onglets, correction orthographique, IA, transcription des mémos, réglage du thème, synchronisation en arrière-plan, widget.

## Réseau

L'app connaît deux adresses du NAS : celle du réseau de la maison, essayée d'abord, et, si elle est réglée, son adresse Tailscale (nom MagicDNS ou IP `100.x`). L'adresse locale a 1,5 s pour répondre sur le port 445 ; sinon l'app passe à l'adresse Tailscale (4 s). Si aucune ne répond, la pastille dit « NAS injoignable, même par Tailscale : est-il activé ? ». Quand le réseau du téléphone change, la session est refaite par l'adresse qui répond. L'app ne pilote pas Tailscale, elle constate seulement que le NAS répond ou non. Le chiffrement SMB 3 reste imposé sur les deux chemins.

Hors de la maison, l'adresse locale peut désigner une autre machine d'un autre réseau. Pour ne pas lui envoyer les identifiants, l'app retient l'identité SMB du NAS (GUID de serveur, annoncé avant l'authentification) vue à l'adresse locale : une machine qui répond là avec une autre identité est ignorée et l'app passe à Tailscale. Seule la toute première connexion, faute d'identité connue, ne peut pas faire ce contrôle : la faire à la maison. Si le NAS est réinstallé, son identité change et l'adresse locale est ignorée jusqu'à un effacement des données de l'app.

# Synchronisation SMB

Le vault local est la source de travail. Client SMB intégré, pas de montage système. Le moteur de sync est dans `packages/core` et sert aux deux applications, avec un comportement différent selon l'appareil.

| | Desktop | Android |
|---|---|---|
| Copie locale | Vault complet | Cache des pages (texte complet, assets à la demande) |
| Sens | Bidirectionnel | Descendant, plus écriture directe à chaque modification |
| Déclenchement | Toutes les 5 s (espacées si le NAS est lent), une seconde après chaque modification du dossier des notes, au démarrage, à la fermeture | À l'ouverture, au retour au premier plan, au tirer pour rafraîchir, toutes les 30 s au premier plan |
| Édition hors ligne | Oui, poussée au cycle suivant | Non |

## Cycle

Lister l'état distant, comparer à l'index local (chemin, mtime, hash), calculer le delta (push, pull, suppression), transférer, mettre à jour l'index, rafraîchir l'UI. Cycle sauté si rien n'a changé.

Sur le desktop, quand relever le NAS est lent (par Tailscale, par exemple), le cycle périodique suivant attend cinq fois la durée de ce relevé, compté depuis le début du cycle, 30 s au plus : bien moins que les 90 s de vie d'un verrou, entretenu à chaque cycle. Tant que le PC tient un verrou, les cycles ne sont pas espacés, pour qu'il soit rendu à temps. Les cycles demandés (modification du dossier des notes, page quittée, retour du réseau, bouton « Synchroniser », fermeture) n'attendent pas.

Sur Android, un fichier déjà dans le cache s'affiche sans attendre la fin de la sync en cours ; un fichier absent est téléchargé après elle.

Le relevé du NAS est incrémental : un dossier dont la date n'a pas changé garde sa liste au lieu d'être relu, six dossiers au plus sont lus à la fois. Un relevé complet est refait toutes les 60 s, au bouton « Synchroniser », et avant de croire à l'absence d'un fichier que l'index connaît. Un fichier réécrit sur place par un autre outil, sans que la date de son dossier bouge, est donc vu au bout de 60 s au plus. Une erreur dans un sous-dossier fait échouer tout le relevé. Après un transfert reporté ou en échec, le relevé suivant est complet ; un fichier laissé de côté (trop gros, noms qui ne diffèrent que par la casse) n'en demande pas. Le bouton pressé pendant un cycle vaut pour le cycle qui suit.

Règles précises :

- Un fichier de plus de 48 Mo n'est pas synchronisé : il reste où il est, le détail de la sync le signale, et son absence d'un relevé n'est jamais lue comme une suppression. Il ne suit pas sa page : si elle est renommée, déplacée ou supprimée de l'autre côté, son ancien dossier reste avec lui, et le détail de la sync demande de le déplacer à la main.
- L'index retient, pour chaque fichier, sa date et sa taille des deux côtés au dernier passage, et l'empreinte SHA-256 du contenu. Un fichier n'a changé d'un côté que si sa date ou sa taille diffère ; si seul l'horodatage a bougé (contenu identique), rien n'est transféré.
- Modifié d'un seul côté : il part de l'autre. Supprimé d'un côté et inchangé de l'autre : supprimé de l'autre. Supprimé d'un côté mais modifié de l'autre : la version modifiée revient. Modifié des deux côtés : les contenus sont comparés, et s'ils diffèrent, c'est un conflit (filet de sécurité ci-dessous).
- Juste avant chaque transfert ou suppression, le fichier est revérifié des deux côtés : s'il a bougé depuis le relevé (frappe en cours), il est laissé au cycle suivant.
- Garde-fou : si un des deux côtés n'a plus aucun fichier alors que l'index en connaît (disque démonté, dossier du NAS vidé, mauvais réglage), l'index est ignoré et les deux côtés sont fusionnés sans rien supprimer. Il ne joue pas quand tous les fichiers connus (hors `.order`) sont dans la corbeille, du poste ou du NAS : le dossier a été vidé par elle, les suppressions se font.
- Suppressions en masse : si un cycle devait supprimer plus de la moitié des fichiers connus de l'index, et au moins 10, parce qu'ils manquent d'un côté, il ne supprime rien (ni fichier ni dossier, d'aucun côté). Les autres transferts se font, et le détail de la sync le dit. Ne comptent pas les fichiers dont le contenu existe encore ailleurs du même côté (déplacement, renommage) ni ceux qui sont dans la corbeille, du poste ou du NAS. L'index les garde : l'arrêt dure tant que les fichiers ne sont pas recopiés depuis l'autre côté, ou supprimés aussi de l'autre côté à la main. Le cache du téléphone n'est pas concerné.
- Le NAS ne distingue pas les majuscules des minuscules. Un changement de casse (« courses » devenu « Courses ») est appliqué par un renommage, jamais par une suppression suivie d'un envoi. Deux noms qui ne diffèrent que par la casse sont laissés de côté et signalés.
- Ne sont jamais transportés : les verrous `.lock`, les fichiers temporaires d'une écriture en cours (`.nom.xxxx.tmp`), la corbeille `.trash/` du NAS, et les fichiers du poste dont le nom serait refusé par SMB (signalés dans le détail de la sync).
- Toute écriture sur le NAS passe par un fichier temporaire du même dossier, renommé ensuite : l'autre appareil ne lit jamais un fichier à moitié écrit.
- Le NAS est reconnu par l'identité SMB qu'il annonce avant toute authentification, notée à la première connexion pour chaque adresse. Une autre identité à la même adresse : les identifiants ne sont pas envoyés et un message le dit. « Oublier le mot de passe » oublie aussi l'identité.
- Une erreur réseau arrête le cycle, l'index garde ce qui a été fait. Des identifiants refusés arrêtent les essais automatiques jusqu'à la prochaine modification des réglages, pour ne pas faire verrouiller le compte par le NAS.

## Verrou distant par page

Fichier `.lock` (holder, pid, heartbeat) dans le dossier de la page sur le NAS. Les `.lock` ne sont jamais copiés dans le vault local.

| Situation | Comportement |
|---|---|
| Pas de verrou | Ouverture en écriture |
| Verrou de cet appareil | Reprise normale |
| Verrou d'un autre appareil, heartbeat < 90 s | Lecture seule ; bouton « Forcer l'édition » sur desktop uniquement |
| Verrou périmé (> 90 s) | Reprise automatique |

Le `.lock` est un petit JSON : identifiant de l'appareil (tiré au hasard à l'installation et gardé dans les réglages locaux), nom de la machine, pid, heartbeat en date ISO. Un verrou illisible compte comme périmé, comme un heartbeat daté de plus de 5 min dans le futur (horloge déréglée). Le heartbeat est rafraîchi à chaque cycle.

Après avoir posé son verrou, un appareil le relit aussitôt puis une seconde fois une demi-seconde plus tard : si un autre l'a écrit entre-temps, il renonce. La seconde lecture couvre deux appareils qui posent en même temps et reliraient chacun le leur.

La sync du desktop n'envoie ni ne supprime sur le NAS `page.md` ou `.order` dans un dossier dont le verrou est tenu par un autre appareil vivant : le fichier attend un cycle suivant.

Le desktop ne garde le verrou que pendant l'édition active : posé à la première frappe, relâché une fois la page poussée sur le NAS, dès qu'on quitte la page ou après 10 s sans frappe. La frappe est signalée toutes les 3 s au plus, pour que le verrou reste tant qu'on écrit. Quitter la page lance un cycle tout de suite. L'autre appareil le voit à son cycle suivant, 10 s au plus. Tant que le verrou est tenu, les cycles ne sont pas espacés, même avec un NAS lent. Sans cette règle, une liste de courses laissée ouverte dans un onglet à la maison resterait verrouillée et le téléphone ne pourrait rien cocher. Une page ouverte mais inactive est rechargée si le cycle détecte une version distante plus récente.

## Écriture depuis Android

Le téléphone n'écrit jamais dans son cache en attendant mieux. Chaque modification suit ce déroulé :

1. Vérifier que le NAS est joignable, sinon refuser avec un message clair.
2. Lire le verrou : s'il est tenu par un autre appareil et vivant, refuser.
3. Poser le verrou, relire `page.md` sur le NAS, appliquer l'opération sur cette version fraîche.
4. Écrire sur le NAS, mettre à jour le cache, retirer le verrou.

Pour une retouche de texte, le verrou est tenu avec heartbeat le temps de la saisie. Une modification du corps d'une page est gardée dans un journal de secours tant que le NAS ne l'a pas ([android](android.md)). Rejouée sur une page changée entre-temps, elle devient une version `page.conflit-[date].md` à côté de la page, qui reste intacte : le seul conflit que le téléphone peut créer.

## Filet de sécurité

En cas de divergence détectée, la version distante est sauvegardée en `page.conflit-[date].md`. Jamais d'écrasement silencieux.

Sur le desktop, l'enregistrement d'une page et les écritures de la sync dans le dossier des notes passent par une même file d'attente : la sync vérifie que le fichier n'a pas bougé depuis son relevé et l'écrit sans qu'un enregistrement puisse tomber entre les deux. Une page qui passe en lecture seule (verrou forcé par l'autre appareil) enregistre d'abord sa dernière frappe.

La sauvegarde est posée à côté du fichier sur le poste, puis la version du poste part sur le NAS, sauvegarde comprise : au cycle suivant, l'autre appareil a les deux versions. La même règle vaut pour tout fichier synchronisé (`.order.conflit-[date]`, `theme.conflit-[date].toml`). Quand un conflit reste à régler, un clic sur l'indicateur de la barre de statut ouvre directement la fenêtre des conflits : une fenêtre centrée qui liste les sauvegardes présentes dans le dossier des notes (la page ou le dossier concerné, la date de l'autre version). Une version de page s'y résout (ci-dessous) ; une sauvegarde de l'ordre des sous-pages (`.order.conflit-[date]`, la liste des identifiants des sous-pages d'un dossier) montre côte à côte l'ordre actuel et l'autre version, avec le titre des pages, en jaune une page qui n'est que d'un côté (ou qui n'existe plus), en bleu une page qui a changé de rang, et un bouton « Garder cet ordre » sous chacun. Garder l'ordre actuel écarte la sauvegarde ; garder l'autre version l'écrit comme ordre du dossier, sans les pages qui n'existent plus, puis écarte la sauvegarde. Une sous-page absente de l'ordre gardé s'affiche de toute façon à la fin. On garde l'un des deux ordres tel quel, sans en composer un troisième. Une autre sauvegarde (`theme.conflit-[date].toml`) a un bouton qui la montre dans le gestionnaire de fichiers. Une version réglée sort de la liste ; la fenêtre se ferme quand il n'en reste plus, ou par Échap.

## Résolution d'un conflit

Une page qui a une version mise de côté l'annonce par un bandeau en tête de page. Son bouton « Résoudre » ouvre directement cette version dans la fenêtre des conflits, qui s'agrandit presque à la taille de l'application. La page (A) et la version mise de côté (B) y sont comparées bloc par bloc, dans la typographie de la page :

- bloc identique : affiché tel quel ;
- bloc présent d'un seul côté : « Garder » ou « Retirer » ;
- bloc entièrement différent : « Garder A », « Garder B » ou « Les deux », B placé après A ;
- paragraphe ou titre dont seul un passage diffère : les deux passages dans le texte, B après A, chacun avec une poignée pour le placer entre deux autres mots et un × pour le retirer. Les passages vont d'une ponctuation à l'autre (« 18 km, » face à « 20 km, »), au mot près s'il n'y en a pas.

Chaque version de bloc a aussi une poignée pour la poser ailleurs dans la page (glisser, ou `Ctrl+Shift+↑/↓`). La version restée en place est alors gardée d'office, sauf si elle avait été écartée. Contre la barre de défilement, une bande porte un repère par différence, à sa hauteur dans la page : jaune tant qu'elle est à régler, vert une fois réglée ; un clic sur un repère y amène. « Suivante » va à la prochaine différence à régler. « Tout A » et « Tout B » règlent tout d'un côté, « Aperçu » montre la page qui sortira. « Valider » reste grisé tant qu'une différence n'est pas réglée. Il prend le verrou de la page (refusé si un autre appareil l'édite), enregistre la page, puis supprime la version mise de côté ; si la page a changé entre-temps, sa version du disque est gardée à son tour. « Retour » (ou Échap) revient sans enregistrer la page : à la page si la version a été ouverte depuis son bandeau, sinon à la liste. Les choix faits sont gardés et rouvrir la même version les reprend, tant que ni la page ni l'autre version n'ont changé ; ils sont oubliés à « Valider » ou quand la version n'est plus dans le dossier des notes. Pris en entier d'un côté, le résultat est ce fichier à l'octet près ; sinon chaque bloc garde son Markdown d'origine, séparé du suivant par une ligne vide.

## Hors ligne

Le desktop continue de fonctionner sur le vault local. Indicateur d'état dans la barre de statut : synchronisé, en cours, en attente, injoignable, conflit, plus « désactivée » tant que le NAS ou le mot de passe ne sont pas réglés. Injoignable, la barre dit depuis quand : « NAS injoignable depuis 19:02 », heure du premier échec. Le desktop surveille la connexion du poste (une fois par seconde) : câble débranché ou wifi coupé, le cycle en cours est abandonné et le NAS montré injoignable tout de suite ; au retour du réseau, un cycle part. Un clic ouvre le détail : dernière synchronisation, sauvegardes de conflit, fichiers en souffrance, bouton « Synchroniser ». Sur Android, la consultation continue sur le cache et les contrôles de modification sont désactivés.

## Point de vigilance

Le NAS parle SMB 3, c'est la version visée, avec chiffrement du transport. Les libs SMB en JavaScript pur (`@marsaud/smb2` et dérivées) s'arrêtent à SMB 2.0.2 sans chiffrement : elles sont écartées. Côté desktop, le client SMB est embarqué dans l'application : l'AppImage contient tout ce qu'il faut et ne dépend d'aucun paquet du système. Le `smbclient` installé sur le poste est donc écarté lui aussi. La forme retenue est un binaire compagnon lié statiquement, livré dans l'AppImage, qui parle SMB 3 et que le main pilote par messages JSON sur son entrée et sa sortie standard. Il garde la session ouverte, ce qui évite de repayer connexion et authentification à chaque opération.

Il est écrit en Go avec la lib `go-smb2` (Go pur), ce qui donne un exécutable unique d'environ 5 Mo sans aucune dépendance. Validé par un POC sur le NAS réel : SMB 3.1.1 imposé, signature exigée, chiffrement imposé, et environ une milliseconde par opération une fois la session ouverte.

Le NAS est réglé sur « chiffrement défini par le client » : c'est au client de le demander. `go-smb2` ne sait pas le faire d'origine, il ne chiffre que si le serveur l'exige. Le projet embarque donc une copie de la lib avec un correctif d'une dizaine de lignes qui impose le chiffrement et refuse la connexion s'il n'est pas négocié ou si une réponse arrive en clair, ce que l'application dit comme un chiffrement absent. Vérifié sur le NAS : sans le correctif, aucune réponse chiffrée ; avec, toutes le sont, sans surcoût mesurable. Le correctif est à reporter à chaque mise à jour de la lib.

Un module natif Node lié à `libsmbclient` est écarté : il faudrait embarquer toute la chaîne de bibliothèques Samba et le recompiler à chaque version d'Electron. Dans tous les cas, le client reste derrière l'interface `RemoteFs`, donc remplaçable sans toucher à la sync.

Côté Android, `smbj` gère SMB 3 chiffré, vérifié sur le téléphone avec le NAS réel.

Le compte du NAS a la double authentification activée, mais elle ne s'applique pas à SMB : la connexion se fait par identifiant et mot de passe seulement, vérifié avec le compte réel. La 2FA dépend du mode d'accès au NAS (elle a dû être gérée pour l'outil de sauvegarde, qui passe par un autre accès), pas du compte lui-même. Rien à coder de ce côté.



# Désigner une note précise, y compris dans une reprise

Étude de l’[issue nº 2](https://github.com/Alexmacapple/Pupitro/issues/2), 29 décembre 2026,
depuis `898baeb`. Étude d’abord menée hors interface, puis reprise dans le lecteur.

## Dans le lecteur

« Copier le repère d’une note » ouvre l’accord atteint par la lecture. Une note par bouton
radio, « Accord précédent » et « Accord suivant » pour se déplacer. Le repère part dans le
presse-papiers ; s’il est refusé, son texte reste sélectionné. Une note ambiguë n’est
jamais copiée. La position de lecture ne change pas, une lecture en cours passe en pause.

Pour corriger dans IANN, ouvrir dans Pupitro l’édition `-MuseScore2.mscz` du dossier livré :
le repère est lié à ce fichier exact.

## Conclusion

Faisable en local, sans dépendance nouvelle. Un repère d’une ligne désigne une note
écrite et le passage où elle est jouée. Un second lecteur, écrit en Python sans le
code JavaScript, retrouve la même note. Si deux notes restent possibles, le repère
est refusé.

## Le repère

    pupitro-note/1 partition=<SHA-256 du MSCZ> portee=1 mesure=2 passage=2 joue=4
    voix=1 tick=960 hauteur=67 corde=4 case=0 etat=attaque

Une seule ligne, coupée ici pour la lecture, champs séparés par une espace, tous
obligatoires et dans cet ordre.

- `mesure` : mesure écrite dans le fichier, à partir de 1. `passage` : combien de fois elle
  a été jouée, celle-ci comprise. `joue` : rang de la mesure jouée. Les deux derniers se
  contrôlent l’un l’autre.
- `tick` : place dans la mesure, à partir de 0, 480 par noire.
- `corde` : 1 pour la, 2 mi, 3 do, 4 sol sur un ukulélé. `case` : 0 à vide.
  `inconnu` si le fichier ne les donne pas.
- `etat` : `attaque` ou `tenue`. Une tenue se réécoute depuis son attaque.

Annonce produite : « Mesure 2, passage 2, noire 3, voix 1, sol, corde de sol, à vide. »

## Choix

- **L’ordre de jeu vient du moteur** (`measureEvents`). Les reprises ne sont pas
  recalculées, le repère suit donc ce que l’on entend.
- **La corde identifie la note, pas son rang dans l’accord.** MuseScore 2 et 4 rangent
  les notes d’un même accord dans des ordres différents.
- **Le repère est lié à un fichier exact.** Une autre édition du même morceau est refusée.

## Preuves

- `npm test` : dix tests de repères, dans MuseScore 2.06 et 3.02. Exercice original : accord
  portant deux sol sur deux cordes, liaison par-dessus la barre, reprise, deux voix.
  Neuf défauts introduits un à un font chacun échouer au moins un test.
- `tests/reperes-moteur.cjs`, Chromium et WebKit : tous les départs calculés sont dans le
  MIDI du moteur, et inversement. 19 dates et hauteurs distinctes pour l’exercice, 1 962 pour
  une tablature privée de 56 mesures écrites et 63 jouées.
- Même tablature face au relevé d’IANN : 2 079 attaques sur 2 079 à la même mesure jouée, au
  même tick, sur la même corde et la même case, dans les trois éditions livrées.
- `tests/note-mark.cjs`, Chromium et WebKit : clavier seul, toucher, second passage, refus du
  presse-papiers, unisson sans corde, changement de partition. Six défauts introduits un à un
  dans l’interface sont détectés. axe-core ne relève aucune violation dans le dialogue, à 320
  et 1 100 pixels de large ; il ne juge ni les annonces ni le confort.
- VoiceOver avec Safari, macOS 26.5.2, 29 décembre 2026, exercice de trois mesures, au clavier :
  bouton, note choisie, place de l’accord, changement d’accord, copie et retour au bouton sont
  annoncés. Première version muette à l’ouverture quand le focus allait droit sur un bouton
  radio, avec ou sans `autofocus`. Le titre reçoit maintenant le focus, ouverture annoncée
  cinq fois sur cinq. Traces lues dans la dernière phrase de VoiceOver, sans écoute humaine.
- Hors ligne, 1er janvier 2027 : `tests/note-mark.cjs` avec `PUPITRO_OFFLINE=1`, Chromium et
  WebKit. Une adresse témoin répond, le réseau est coupé, elle ne répond plus ; l’import, la
  copie et la réécoute de l’accord au second passage suivent. Serveur arrêté au même moment.
- Écran [avant](captures/repere-avant.png) et [après](captures/repere-apres.png), sur un
  exercice inventé.
- Coût sur ce fichier : 20 à 33 ms sous Node sur le MacBook Pro. Non mesuré sur iPhone.

## Limites et conséquences

- **L’édition pour Pupitro préparée par la fabrique a ses reprises déjà déroulées** : 63
  mesures écrites, passage toujours égal à 1. Le numéro annoncé n’y est pas celui de la page.
  Pour relier ce repère à IANN, utiliser `joue`, `tick`, `corde` et `case`, communs aux
  éditions, et non `mesure` et `passage`. L’empreinte devra être rapprochée de celle du relevé.
- Notes masquées et ornements : comptés, jamais désignés. Dans cette édition, 112 notes sont
  masquées ; les attaques restent complètes.
- Sans corde dans le fichier, deux notes identiques du même accord sont signalées ambiguës.
- Une tenue dont le départ n’est pas joué juste avant n’a pas de point de réécoute.
- MuseScore 4 : lu par l’étude, mais le moteur du lecteur refuse ce format sur le fichier essayé.
- Les noms de cordes sont ceux du ukulélé. Aucun autre instrument essayé.
- Restent à éprouver : portées multiples, triolets, renvois de type D.C., curseur VoiceOver
  et gestes, focus et réécoute sur iPhone et iPad.

## Relancer

    npm test
    bash scripts/serve-web.sh
    PUPITRO_PLAYWRIGHT=/chemin/playwright npm run test:note-mark
    PUPITRO_PLAYWRIGHT=/chemin/playwright node tests/reperes-moteur.cjs [partition.mscz]

Ajouter `PUPITRO_ENGINE=webkit` pour WebKit. Garder les partitions privées hors du dépôt.

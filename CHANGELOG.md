# Historique

## Tenues et points des fichiers MuseScore 2 — 2027-01-01

- L’arc d’une note tenue s’affiche même quand le fichier cache le chiffre répété. Le
  chiffre reste caché, comme dans MuseScore 2.
- Une blanche pointée garde son point dans les tablatures à hampe barrée. Le fichier
  d’origine et le son ne changent pas.
- Les partitions déjà enregistrées sont à réimporter.

## Silence après la dernière note — 2026-12-30

- Quand la dernière mesure finit par un silence, la lecture, le métronome et la boucle
  vont jusqu’au bout de cette mesure. Ils s’arrêtaient avec la dernière note.
- Une mesure finale volontairement courte ou longue garde sa durée écrite. Les partitions
  déjà enregistrées sont à réimporter.

## Boucle dans une reprise — 2026-12-30

- La boucle reste dans les mesures choisies quand le passage est répété : la mesure 2
  seule se joue seule. Elle repassait par le début de la reprise.
- Au retour de la boucle, les premières notes de la mesure suivante ne s’entendent plus.
- Toucher une note répétée garde la boucle active quand un de ses passages est dedans.
- Nouveau parcours `npm run test:loop`. Le test de suppression attend la liste
  reconstruite : il échouait dans WebKit alors que le focus revenait bien.

## Fichier MuseScore 4 — 2026-12-30

- Le message d’import dit maintenant qu’un fichier vient de MuseScore 4 et qu’il faut
  choisir une édition MuseScore 2 ou 3. Il annonçait à tort un export MIDI invalide.
- Contrôle de l’[issue #5](https://github.com/Alexmacapple/Pupitro/issues/5) : une
  tablature liée à sa portée n’est pas jouée deux fois, hors ligne compris.

## Mesures de silence finales — 2026-12-30

- Une partition qui finit par des mesures de silence se lit jusqu’au bout, métronome
  compris, et sa dernière mesure peut tourner en boucle. La lecture s’arrêtait à la
  dernière note et la boucle était refusée.
- Durée inchangée quand la dernière mesure sonne : 25 partitions comparées. Essai réel
  dans Chromium et WebKit. Les partitions déjà enregistrées sont à réimporter.

## Accord proposé à tempo rapide — 2026-12-29

- « Copier le repère d’une note » propose l’accord touché, et non le précédent, quand
  l’arrondi du moteur à la milliseconde place le curseur un ou deux ticks trop tôt.
  Partition de référence, 188 à la noire : 821 positions justes sur 821, contre 637.
- Exercice de test MuseScore 2 : la tenue par-dessus la barre est réellement contrôlée.

## Repère d’une note — publié le 2026-12-29

- « Copier le repère d’une note » : choix d’une note de l’accord atteint, au clavier ou au
  toucher, puis copie d’une ligne qui la désigne dans ce fichier et à ce passage.
- Une note ambiguë n’est jamais copiée. Copie refusée par le navigateur : texte sélectionné.
- [Issue #2](https://github.com/Alexmacapple/Pupitro/issues/2) ; format, preuves et limites
  dans [l’étude](docs/ETUDE-REPERES-NOTES.md). Publication manuelle de `7952fc1` par le
  [workflow 52504813304](https://github.com/Alexmacapple/Pupitro/actions/runs/52504813304),
  construction `630c40e36a64fead7bef` ; 33 ressources HTTPS vérifiées.

## Raccourci clavier — publié le 2026-10-24

- Espace commande lecture, pause et reprise ; pendant la préparation ou le
  décompte, annulation du départ. Champs, boutons et dialogues gardent leur usage.
- Recette clavier Chromium/WebKit : signal audio, répétitions, états occupés,
  commandes masquées et reprise après une fin réelle. Contrats clic/toucher conservés.
- [Issue #1](https://github.com/Alexmacapple/Pupitro/issues/1) ; preuves et limites
  dans [VALIDATION.md](docs/VALIDATION.md). Publication manuelle de `2ebaefc` par le
  [workflow 40094538213](https://github.com/Alexmacapple/Pupitro/actions/runs/40094538213),
  construction `6a6f747015111dd5e017` ; 32 ressources HTTPS vérifiées.

## Correctifs après recettes — 2026-10-21

- Titres blancs remplacés par un nom de repli ; budget de sauvegarde vérifié
  avant renommage, réglages et repréparation, sans changer les MSCZ d’origine.
- Champ de nom masqué pendant une suppression ; bilans d’ajout, de repréparation
  et d’échec d’ouverture distincts ; état occupé et récupération IndexedDB renforcés.
- Retours de focus et messages accessibles corrigés après renommage, suppression
  et annulation de doublon ; commandes défilantes en petite hauteur et bordure
  du champ de nom contrastée. Étiquettes, rôles et description de page complétés.
- Sauvegarde annulable, téléchargement sans expiration arbitraire de l’URL et
  dernier identifiant exporté seulement s’il appartient au snapshot.
- Constructeur protégé contre l’écrasement de sorties modifiées, avec reçu
  d’empreintes des fichiers générés ; tests de sauvegarde et bibliothèque renforcés.

Les preuves par construction, les limites AY11 et le triage ShipGuard figurent
dans [VALIDATION.md](docs/VALIDATION.md). Publiés depuis `d538720` par le
[workflow 39518250725](https://github.com/Alexmacapple/Pupitro/actions/runs/39518250725),
construction `7385c59dd8c93f227bbd`, avec 32 ressources HTTPS vérifiées.
[INSTALLATION.md](docs/INSTALLATION.md) possède la procédure de mise à jour.

## Gestionnaire de bibliothèque — 2026-10-21

- Ajout multiple de MSCZ, choix explicite sur les doublons, renommage et suppression
  confirmée, y compris pendant la lecture de la partition supprimée.
- Catalogue IndexedDB léger, migration de l’existant sans réimport, aucune limite
  artificielle de nombre ; originaux et réglages conservés lors d’un échec.
- Export local `.pupitro` et restauration additive des originaux, noms et réglages.
  Vérification complète avant écriture, annulation et messages de stockage insuffisant.
- Anciens champs de boucle vides ou fractionnaires sauvegardés ; annulation tardive
  de vérification respectée ; noms de bibliothèque lisibles sur grand écran.
- Originaux restaurés matérialisés en Blobs indépendants pour préserver leurs
  seuls octets MSCZ dans IndexedDB sous WebKit.
- 38 tests Node et 11 tests HTTP passent. Les recettes Mac et les limites physiques
  sont consignées dans [VALIDATION.md](docs/VALIDATION.md). Tags antérieurs inchangés.

Publié le 21 octobre 2026 par le
[workflow 39508075359](https://github.com/Alexmacapple/Pupitro/actions/runs/39508075359),
construction `a211530ec3d09aedecdb`. La mise à jour Chromium conserve deux partitions
existantes ; export et vérification de sauvegarde hors ligne réussissent.
La validation physique de ce gestionnaire sur iPhone et iPad reste ouverte.

## Correctifs après v0.2.0 — 2026-10-20

- Revue ShipGuard : 12 constats corrigés, dont un défaut de journalisation découvert
  pendant la correction, plus le faux lien PDF signalé par le crawl.
- Commande de boucle désactivée avant import ; bornes entières et valides exigées.
- Décompte conforme à la métrique courante, y compris pour les partitions déjà
  enregistrées ; suivi du curseur respectant la réduction des animations.
- Validation commune des répertoires ZIP et des en-têtes locaux : tailles,
  chevauchements, chemins et commentaires contrôlés avant extraction.
  Le MSCZ source et son empreinte restent intacts.
- PDF accessible depuis la partition locale ; aucun lien vers un PDF fictif.
- Serveur Mac historique : origines liées au socket local, échéance absolue
  d’envoi de 30 secondes, verrou libéré et diagnostic local expurgé du jeton.
- 30 tests Node et 11 tests HTTP passent ; recettes complètes Chromium et WebKit
  sur la construction `baefded0afd663fc5988`. Voir [VALIDATION.md](docs/VALIDATION.md).

Le tag `v0.2.0` reste inchangé comme point de retour.

## v0.2.0 — 2026-10-20 — lecteur autonome, fonctionnement iPhone confirmé

- Import MSCZ traité sur l’appareil par webmscore 0.22.0, sans serveur de conversion.
- Rendu web différent accepté par l’utilisateur ; exemple de 13 pages contre 7.
- Conservation des parties MuseScore 2 sans ajout automatique des harmonies.
- Bibliothèque et réglages dans IndexedDB ; export du MSCZ d’origine.
- Installation PWA, ressources en cache, import et lecture hors ligne.
- Conservation des instruments, du curseur, du métronome et des commandes de lecture.
- Construction statique par liste explicite et publication HTTPS manuelle préparée.
- Essais Chrome et WebKit Mac ; fonctionnement iPhone confirmé par l’utilisateur.
- Annulation contrôlée après le calcul d’empreinte ; ouvertures de partitions sérialisées.
- Partitions de silences consultables, avec durée du métronome issue du moteur.
- Barrés MuseScore 2 : numéro de case et cordes conservés ; images incluses dans la copie MSCZ.
- Lecture/pause par clic ou toucher sur une note : en lecture ou décompte, pause
  sans déplacement ; au clic suivant, départ depuis la note visée.
- Guide Safari pour les deux appareils, distinction entre mise à jour de l’app
  et réimport nécessaire après une correction de gravure.

Première publication HTTPS autorisée et réalisée le 20 octobre 2026 sur
[Pupitro](https://alexmacapple.github.io/Pupitro/). Les 30 ressources publiques
correspondent à la construction testée ; réouverture et nouvel import sans réseau
contrôlés sur Chrome Mac. Le tag `v0.2.0` repère cette version autonome.
L’utilisateur confirme son fonctionnement sur iPhone ; les scénarios détaillés,
dont le mode avion, ne sont pas précisés. La vérification iPad reste ouverte.

## v0.1.0 — 2026-10-20 — premier prototype

- Lecture de MSCZ MuseScore 2 avec préparation native sur Mac.
- Rendu PDF, MIDI, curseur, métronome, décompte et boucle.
- Six choix d’instruments, volumes, coupure, solo et commandes escamotables.
- Ouverture et son sur iPhone confirmés par l’utilisateur.
- Installation locale durable, documentation et dépôt GitHub dédié.
- Tag conservé comme point de retour avant la version autonome.

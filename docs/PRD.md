---
type: Concept
title: Besoin et périmètre de Pupitro
description: Import autonome des MSCZ et lecture hors ligne sur iPhone et iPad.
sources:
  - resource: ../reader/index.html
  - resource: ../reader/app.js
  - resource: ../reader/import-score.js
  - resource: ../reader/import-worker.js
---

# Besoin et périmètre

## Intention

Lire et écouter ses fichiers MuseScore sur iPhone et iPad sans App Store,
sans abonnement et sans dépendre d’un Mac allumé.

## Contraintes acquises

- Importer directement des `.mscz` natifs depuis Fichiers, même hors ligne.
- Conserver les fichiers et la bibliothèque sur l’appareil ; aucun envoi externe.
- Gérer plusieurs MSCZ : ajout multiple, nom personnalisé et suppression confirmée.
- Sauvegarder et restaurer toute la bibliothèque, noms et réglages compris,
  sans écrasement silencieux des partitions présentes (accord explicite utilisateur).
- Aucun plafond applicatif sur le nombre de partitions ; préserver les protections
  par fichier et les données existantes en cas de stockage insuffisant.
- Garder tempo, métronome, décompte, boucle, curseur, zoom et commandes escamotables.
- Démarrer depuis une note cliquée ou touchée ; pendant la lecture ou le décompte,
  le même geste met en pause, puis un nouveau clic démarre depuis la note visée.
- Six instruments : percussion, guitare, ukulélé, mandoline, flûte et accordéon.
- Désigner une note d’un accord, à un passage donné, et copier son repère au clavier ou au toucher.
- Installer l’app depuis Safari ; pas d’achat sans accord explicite.
- iPhone 12 Pro Max présumé et iPad M4 ; versions système encore inconnues.
- Accord utilisateur : un rendu web différent est accepté si tout s’affiche bien.

Cette dernière contrainte remplace l’exigence initiale de rendu strictement identique
à MuseScore 2. L’exemple compte 13 pages dans le moteur retenu, contre 7 auparavant.

## Critères d’acceptation

| Critère | Preuve attendue |
|---|---|
| Import autonome | Nouveau MSCZ préparé avec réseau coupé et Mac éteint |
| Affichage | Notes, portées, tablatures et textes présents sur chaque appareil |
| Lecture | Son entendu, instruments, clic, décompte et boucle utilisables |
| Curseur | Alignement et suivi des pages pendant la lecture |
| Lecture/pause au pointeur | Clic ou toucher sur une note pour lire, clic suivant pour mettre en pause ; espaces vides sans effet |
| Persistance | Bibliothèque et réglages retrouvés après fermeture et redémarrage |
| Gestionnaire | Ajout, doublon explicite, renommage et suppression active ou inactive ; annulations sans effet indu |
| Sauvegarde | Aller-retour local complet des originaux, noms et réglages ; restauration additive, corruption refusée avant écriture |
| Installation | Icône Safari ouvrant l’app hors ligne sur chacun des deux appareils |
| Confidentialité | Aucun envoi des partitions ; aucune partition dans l’artefact public |

Les vérifications de navigateur et les essais physiques restent distincts dans
[VALIDATION.md](VALIDATION.md). La procédure et les conditions de publication sont
dans [INSTALLATION.md](INSTALLATION.md). La publication HTTPS a été réalisée le
20 octobre 2026. L’utilisateur confirme le fonctionnement de `v0.2.0` sur iPhone ;
la recette détaillée et la vérification iPad restent à mener.

## Limites

Pas d’édition, d’annotation Pencil ni de synchronisation entre appareils.
La bibliothèque utilise IndexedDB ; les ressources utilisent Cache Storage.
Le terme « local » ne promet pas une sauvegarde permanente : garder les originaux
dans Fichiers. La première installation et les mises à jour nécessitent Internet,
puis import, rendu et lecture doivent fonctionner sans Mac ni réseau.
Le moteur est épinglé : les fichiers MuseScore 4 sont refusés, avec un message qui
invite à choisir une édition MuseScore 2 ou 3.
Les fichiers trop lourds ou certains éléments de notation peuvent rester incompatibles.

Capacités contrôlées par fichier : MSCZ de 50 Mio, archive décompressée de 200 Mio,
300 pages et SVG cumulés de 100 Mio. La préparation par le moteur est limitée à
deux minutes. Un canal MIDI libre est nécessaire au métronome ; la piste ajoutée
est bornée à 500 000 événements sur mobile.

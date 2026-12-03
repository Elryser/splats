# SPLATS : tracker Splatoon 3, document de conception

*Version 2, 3 décembre 2026. « SPLATS » est un nom de travail, modifiable. Feu vert de Damien le 3 décembre 2026 (« tu peux y aller »).*

*Nouveautés de la v2 : la direction visuelle reprend le concept « SPLATS » de Damien, et les idées de ce concept sont intégrées ou écartées en section 4 bis.*

---

## Partie A : ce qu'on construit (à lire en entier)

### 1. L'intention

Aujourd'hui, un joueur compétitif qui veut suivre sa progression jongle entre trois sites : **sendou.ink** (SendouQ, tournois), **Splatelo** (rapports de matchs de la ligue EBTV) et **Inksight** (MMR via les replays). Les infos sont éparpillées et les interfaces sont brouillonnes.

L'appli réunit tout ce qui sert à progresser dans **un seul outil, sur son PC, avec une interface propre**. Elle s'adresse :
- d'abord à Damien, qui joue en X sur le serveur JP au .52 Gal, vise une XP élevée et est capitaine d'un roster ;
- ensuite à **n'importe quel joueur**, qui doit pouvoir l'installer sans rien connaître à l'informatique.

**On aura réussi si :**
- un joueur l'installe et voit ses premiers matchs en moins de 5 minutes, sans aide ;
- elle répond en un coup d'œil à « où je perds, pourquoi, et quand je dois arrêter de jouer » ;
- elle ne perd jamais un match en silence.

### 2. Ce qu'on fait, ce qu'on ne fait pas

**Ce qu'on fait**
- Récupérer automatiquement **tous les matchs JcJ** : Guerre de territoire, Anarchie Series et Open, Match X, Défis, parties privées (scrims, ligue, SendouQ, tournois) et Festivals.
- Les **analyses de coach** (section 4).
- Une installation et un usage **100 % graphiques**, en français et en anglais.

**Ce qu'on ne fait pas (pour l'instant)**
- Salmon Run (retiré à la demande de Damien).
- Le classement SendouQ (SP), les paliers et les placements en tournoi : ce sera une V2, il faut une clé d'API demandée à Sendou.
- L'import automatique du MMR Inksight : pas d'API publique, donc saisie assistée (section 4.2).
- Une appli Android, un serveur en ligne, Mac et Linux.
- Les fonctions sociales du concept (publications, discussions, messagerie, recrutement public) : elles demandent un serveur et de la modération.
- Le calendrier des tournois par région : ce sera une V2, via l'API sendou.

**Ce qui ferait échouer le projet même si « ça marche »**
- Une interface chargée et brouillonne, le défaut même qu'on reproche aux trois sites.
- Devoir taper des commandes ou voir une fenêtre noire.
- Des conclusions tirées de trop peu de matchs. Chaque pourcentage affiche son nombre de matchs, et les petits échantillons sont signalés.
- Perdre des matchs sans prévenir.
- Des identifiants Nintendo qui quittent le PC de l'utilisateur, à part l'étape obligatoire chez nxapi (section 3).
- Interroger Nintendo si souvent qu'on risque des ennuis avec le compte.

### 3. Les contraintes à connaître

- **Une seule source automatique : SplatNet 3**, l'API cachée derrière l'app Nintendo Switch Online. Elle ne garde que **les 50 derniers matchs par catégorie**. L'appli tourne donc en fond et se synchronise toutes les quelques minutes.
- **La connexion Nintendo casse régulièrement** (fin 2024, mai 2025, octobre 2026). On s'appuie sur **s3si.ts**, un outil maintenu, et l'appli se met à jour quand il est corrigé. Entre la casse et le correctif, rien n'est récupéré : un témoin rouge prévient l'utilisateur et lui rappelle de ne pas dépasser 50 matchs.
- **Un service tiers, nxapi**, reçoit un jeton Nintendo à chaque connexion (comme pour Splatelo, s3s et tous les outils du genre). L'appli l'explique et demande l'accord au premier lancement.
- **Ce que SplatNet ne donne pas :** positions, dégâts, précision, utilisation de l'arme secondaire, moment exact des morts, XP et MMR des autres joueurs. L'ouverture de match ne peut donc pas être analysée automatiquement.
- **Licence GPL-3.0**, imposée par s3si.ts : l'appli est libre, gratuite et son code est public.
- **Windows 10/11 64 bits**, sans droits administrateur. L'exe n'est pas signé, donc Windows affiche un avertissement au premier lancement, et la page de téléchargement explique comment le passer.
- **Aucun test possible avec un vrai compte depuis l'environnement de développement.** Damien est le testeur, et l'appli génère un fichier de diagnostic à renvoyer, sans aucun jeton dedans.

### 4. Les fonctionnalités

#### 4.1 Installation et quotidien
- **Téléchargement d'un zip**, puis double-clic sur `Tracker.exe`. Rien d'autre à installer.
- **L'assistant du premier lancement :**
  1. choix de la langue ;
  2. accord nxapi ;
  3. connexion Nintendo (on ouvre le lien, on se connecte, on fait un clic droit sur « Sélectionner ce compte », on copie et on colle) ;
  4. première récupération, avec une barre de progression ;
  5. option « lancer avec Windows ».
- **Une icône près de l'horloge.** Elle ouvre l'interface, force une synchro, met en pause et affiche l'état de la connexion Nintendo.
- **L'interface s'ouvre dans le navigateur par défaut** et fonctionne aussi sur le téléphone, en Wi-Fi à la maison, protégée par un code à 4 chiffres.
- **Plusieurs comptes Nintendo**, avec un sélecteur de compte.
- **Les mises à jour se font en un clic**, et l'appli prévient quand un correctif Nintendo est disponible.

#### 4.2 Les écrans

1. **Vue d'ensemble**
   - Une carte par règle : XP, évolution sur 7 jours, MMR et courbe miniature.
   - Le résumé de la dernière session.
   - Les alertes (connexion, matchs à revoir, objectif atteint).
2. **XP et MMR**
   - Les courbes par règle, avec le gain ou la perte à chaque match, plus le rang et la puissance en Anarchie.
   - Le **MMR assisté** :
     1. l'appli détecte les replays publiés depuis le Terminal et les rattache au bon match ;
     2. un bouton ouvre Inksight ;
     3. un champ permet de saisir le MMR en 10 secondes.
   - L'écart entre MMR et XP, par règle.
3. **Sessions**
   - **Le panneau « session en cours »**, mis à jour toutes les quelques minutes : bilan, XP et **alertes stop-loss**. Les règles sont réglables, par exemple 3 défaites d'affilée ou −40 XP, et l'alerte passe par une notification Windows.
   - **Le rapport de session à la Splatelo** : un bilan cumulé, puis le détail de chaque match.
   - **La courbe de fatigue et de tilt** : win% selon le rang du match dans la session, après 1, 2 ou 3 défaites, selon l'heure et le jour, et selon le nombre de jours sans jouer. On en tire une durée de session idéale.
4. **Maps et modes**
   - Le tableau de win% par map, règle et mode, avec le nombre de matchs, la marge d'erreur et les petits échantillons signalés.
   - **La préparation de rotation** : la rotation actuelle et la suivante (X, Anarchie), et tes stats sur ces maps.
5. **Performance**
   - Les stats **ramenées à la minute** : éliminations, assists, morts, spéciaux, encrage.
   - **Ta part dans l'équipe** : la part de toi dans les morts, les éliminations et l'encrage de ton équipe.
   - **Les facteurs de victoire** : quelles stats pèsent vraiment sur tes victoires. C'est recalculé chaque semaine, avec la marge d'erreur, et masqué tant qu'il y a moins de 60 matchs.
   - **Le découpage par patch d'équilibrage** (avant/après une version).
6. **Matchups**
   - Ton win% selon les armes adverses et alliées.
   - **Les compos** : le nombre de lignes arrière et d'ancres de chaque côté, et les spéciaux adverses.
   - **Les adversaires récurrents** : ton bilan contre chaque joueur recroisé (par pseudo et tag) et ses armes.
7. **Labo**
   - Tu **étiquettes un build ou une technique** et l'appli compare les deux.
   - Elle indique quand l'échantillon suffit pour conclure.
   - Les builds sont détectés automatiquement grâce à l'équipement enregistré à chaque match.
8. **À revoir**
   - Après chaque session, 3 matchs sont proposés pour une analyse vidéo (défaite serrée, match avec le plus de morts, KO subi), avec leur code de replay.
   - Tu peux marquer un match comme « revu », avec une note.
9. **Journal**
   - Après un match ou une session, deux touches : ressenti (fluide, normal ou lourd) et un tag libre.
   - Le tout est croisé avec les résultats.
10. **Équipe (mode capitaine)**
    - Les parties privées sont **regroupées automatiquement en sets** (BO3, BO5, BO7) selon le temps qui les sépare et les joueurs présents.
    - Un rapport par set : stats des 8 joueurs, maps et modes joués, résultat.
    - Les stats du roster sur la durée, par joueur, par map et par mode, et l'historique contre chaque équipe adverse.
    - Tes coéquipiers n'ont rien à installer.
11. **Objectifs** : une XP cible par règle et la projection au rythme actuel.
12. **Historique**
    - La liste filtrable de tous les matchs.
    - La fiche d'un match : les 8 joueurs avec leur arme, leur kit, leur équipement et leurs stats, plus le score, le KO, la durée et les médailles.
13. **Partage et réglages**
    - **Une image récap** de session ou de saison, avec l'option de masquer les pseudos des autres.
    - **Un webhook Discord** qui poste le récap à la fin de chaque session.
    - **Un overlay pour OBS** (une adresse locale à ajouter comme « source navigateur »).
    - **La sauvegarde et la restauration** des données, et l'export en CSV.
    - La langue, les comptes, les règles stop-loss et l'accès depuis le téléphone.

**Les filtres communs à tous les écrans :** compte, saison, mode, règle, arme, période et patch.

#### 4.3 La direction visuelle : le concept SPLATS de Damien, adapté au PC
- **Le style :** un fond noir violacé avec un halo violet, une typo blanche très grasse et arrondie (Montserrat 900), des boutons en pilule à contour lumineux, des grandes tuiles de couleur vive (rose, vert, violet), des cartes très arrondies, et le niveau du joueur en vert néon.
- **Le bandeau LED défilant** (police à points DotGothic16, jaune-vert) affiche l'info en direct : session, rotation, état de la connexion.
- **Les droits :** aucune illustration, aucun personnage ni aucune police de Nintendo dans l'appli distribuée. Les images du jeu (armes, bonus) sont chargées depuis SplatNet au moment de l'affichage, jamais fournies avec l'appli.
- **Les maquettes de référence** sont sur le canevas : l'écran d'accueil PC et l'écran de bienvenue.
- **Les principes :**
  - un fond sombre, peu de couleurs, des repères constants (une couleur pour la victoire, une pour la défaite, une pour le MMR) qui se distinguent aussi par leur luminosité ;
  - une seule info importante par carte ;
  - le nombre de matchs toujours visible ;
  - pensé pour le 27 pouces, puis adapté au téléphone.

### 4 bis. Ce qu'on reprend du concept SPLATS

| Idée du concept | Dans SPLATS PC |
|---|---|
| Écran Connexion / Inscription | Écran de bienvenue : « Connecter mon compte Nintendo » ou « Restaurer une sauvegarde » |
| Niveau, avatar et pseudo en haut | Gardé : niveau, pseudo et tag lus sur SplatNet |
| Recherche de profil | **Recherche parmi les joueurs croisés** : ton historique avec ou contre chacun |
| Cloche de notifications | Les alertes : stop-loss, connexion, matchs à revoir, objectif, patch |
| Messagerie | Écartée (il faudrait un serveur) |
| Bandeau LED | Gardé, pour l'info en direct |
| Bannière Festival avec vote | **La rotation en cours en grandes tuiles**, avec ton win% sur chaque map. Un panneau Festival apparaît quand un Festival est en cours, en lecture seule |
| Boutons Turf / Classés / Salmon Run | Boutons lumineux Match X / Anarchie / Territoire / Privées, qui filtrent tout l'écran |
| Calendrier des tournois | V2, via l'API sendou |
| Recrutements | **Scouting** : tes meilleurs coéquipiers, et les joueurs que tu recroises le plus |
| Planificateur | **Les meilleurs créneaux** : les prochaines rotations, notées selon ton historique |
| Ligues | Le mode capitaine : sets, rapports, stats du roster |
| Replay | **À revoir** : les codes de replay détectés, la sélection des matchs à revoir, Inksight |
| Communauté / publications | Remplacé par **tes builds**, détectés automatiquement avec leurs stats ; les cartes « Compétitions » et « Recrutement » renvoient vers l'équipe et le scouting |
| « Aller sur SplatNet 3 » et la mention « non affiliée » | Gardés |

### 5. Les approches étudiées

| Approche | Avantages | Inconvénients | Décision |
|---|---|---|---|
| **A. Appli locale sur le PC** | Gratuite, données chez soi, connexion Nintendo sur le PC uniquement, livrable fini | Le PC doit tourner, accès hors de chez soi limité | **Retenue** |
| B. Serveur en ligne (façon Splatelo) | Accessible de partout, aucun match perdu | Serveur payant, jetons stockés en ligne, maintenance par un non-codeur | Écartée, mais A est conçue pour pouvoir y migrer |
| C. Appli de bureau lourde (Electron, Tauri) | Fenêtre native | Plus lourde à construire et à mettre à jour, sans bénéfice réel | Écartée |
| D. APK Android | Sur le téléphone | Il faudrait recoder la connexion Nintendo, la partie qui casse | Écartée |

Pour la récupération des données, on réutilise s3si.ts. Recoder la connexion Nintendo casserait à chaque mise à jour de Nintendo, et passer par stat.ink rendrait l'appli dépendante d'un site tiers.

### 6. Les livraisons par étapes

Chaque étape donne une version installable que Damien teste.

1. **Les fondations :** l'exe, l'icône près de l'horloge, l'assistant, la connexion Nintendo, la synchro en fond, le stockage, l'historique, la fiche de match, la vue d'ensemble, XP et MMR (MMR assisté compris), et Maps et modes. **C'est l'étape la plus risquée** à cause de la connexion Nintendo : on la valide sur le PC de Damien avant d'aller plus loin.
2. **Le coaching de session :** la session en direct avec le stop-loss, le rapport de session, la courbe de fatigue et de tilt, À revoir, le journal et la préparation de rotation.
3. **L'analyse avancée :** les stats à la minute, la part dans l'équipe, les facteurs de victoire, les matchups, les compos, les adversaires récurrents, le labo, les patchs et les objectifs.
4. **L'équipe et le partage :** le mode capitaine, l'image récap, Discord, l'overlay OBS, plusieurs comptes, la sauvegarde et l'export.
5. **V2 :** sendou (avec une clé d'API) et Inksight automatique si son développeur ouvre un accès.

Les ajouts du concept SPLATS se répartissent ainsi : l'écran de bienvenue, l'en-tête profil, le bandeau LED, les tuiles de rotation et les boutons de mode à l'étape 1 ; le planificateur et les alertes à l'étape 2 ; la recherche de joueurs croisés, le scouting et les builds à l'étape 3 ; le panneau Festival à l'étape 4.

---

## Partie B : notes techniques (pour le développement)

### 7. Architecture

```
Tracker/
  Tracker.exe        lanceur natif (C, compilé avec zig) : icône, menu, démarrage auto, lance le moteur sans console
  runtime/deno.exe   runtime Deno portable (paquet npm @deno/win32-x64)
  app/               code TypeScript de l'appli (moteur + interface)
  vendor/s3si/       s3si.ts (GPL-3.0), mis à jour indépendamment
données : %LOCALAPPDATA%\Tracker\  (base, archives JSON brutes, profils, journaux)
```

- **Le lanceur :** un seul exemplaire à la fois (mutex), une icône avec un menu (Ouvrir, Synchroniser, Pause, État, Quitter). Il lance `deno.exe run` sans fenêtre, le relance s'il plante (avec un délai croissant), et gère le démarrage automatique via la clé `HKCU\...\Run`.
- **Le moteur (Deno) :**
  - un **serveur HTTP local** (127.0.0.1, port fixe avec repli), et un accès réseau local en option avec un code PIN ;
  - un **collecteur** qui utilise s3si.ts comme bibliothèque : `loginSteps` pour la connexion pilotée par l'interface, la classe `Splatnet3` pour les listes et les détails, et un appel GraphQL direct pour `ReplayQuery` (vérifier que son empreinte est à jour). La synchro tourne toutes les 5 minutes, en ajustable, et ne retélécharge pas les matchs déjà connus ;
  - le **stockage** : une base SQLite (`node:sqlite`) avec des tables normalisées (matchs, joueurs, équipements, sessions, sets, MMR, tags, journal), plus l'**archive JSON brute de chaque match conservée à vie**. Toute nouvelle analyse doit pouvoir se recalculer depuis cette archive ;
  - le **module d'analyse**, qui précalcule les agrégats à chaque synchro.
- **L'interface :** une seule page en TypeScript, sans framework lourd. Les graphiques sont en SVG maison ou avec une bibliothèque légère embarquée. Aucune requête vers Internet depuis l'interface, en dehors des liens Inksight.
- **Les mises à jour :** l'appli vérifie un fichier de version publié avec les « releases » GitHub. Elle télécharge la nouvelle version et la remplace au redémarrage. Le composant s3si.ts peut être mis à jour séparément.
- **La rotation :** les horaires publics de splatoon3.ink, avec une copie locale, en limitant le nombre de requêtes.

### 8. Définitions des calculs

- **Win%** : toujours accompagné de n et d'un intervalle de Wilson à 95 %, signalé si n < 10.
- **Stats à la minute** : stat / (durée en secondes / 60). Les matchs de moins de 60 secondes (déconnexions) sont exclus.
- **Part dans l'équipe** : ta stat / somme des stats de ton équipe (morts, éliminations, encrage).
- **Facteurs de victoire** : une régression logistique sur les stats à la minute centrées-réduites. Coefficients et intervalle par bootstrap, n ≥ 60, par règle quand n le permet.
- **Session** : une suite de matchs séparés de moins de 20 minutes (réglable).
- **Set** (parties privées) : des matchs de moins de 15 minutes d'écart avec au moins 3 joueurs adverses communs.
- **Compos** : la classe de chaque arme se déduit de sa plage d'identifiant SplatNet (lanceurs, rouleaux, chargeurs, etc.), et un tableau manuel attribue les rôles (ancre, soutien, ligne avant). Il est fourni avec l'appli et facile à mettre à jour.
- **Adversaires récurrents** : la clé est l'identifiant de compte présent dans l'identifiant du joueur s'il est fiable, sinon le pseudo et le tag.
- **XP par match** : `lastXPower` avant le match. L'XP après est la valeur d'avant du match suivant dans la même règle, ou `xPowerAfter` de la série de mesure.
- **Patchs** : un tableau des versions du jeu et de leurs dates.
- **Match X en duo** (depuis la 12.0) : le détecter dans les données si SplatNet l'indique, sinon un tag manuel. Les stats solo et duo sont séparées.

### 9. Questions à trancher par Damien

1. ~~Le nom~~ : SPLATS pour l'instant, modifiable.
2. ~~La maquette~~ : on adapte le concept SPLATS de Damien.
3. ~~L'hébergement~~ : un dépôt GitHub `splats` sur le compte de Damien.
4. ~~Public ou privé~~ : **privé pour l'instant**, en test avec le roster. Pendant cette phase, les mises à jour se font avec un zip partagé sur le Discord du roster, et la mise à jour automatique est désactivée (elle obligerait à mettre un jeton GitHub dans l'appli). Elle s'activera quand le dépôt passera en public.

### 10. Décisions prises pendant la relecture (à vérifier par Damien)

- Synchro toutes les 5 minutes par défaut, réglable entre 3 et 15.
- Accès depuis le téléphone désactivé par défaut, à activer avec un PIN.
- Seuil « petit échantillon » : 10 matchs, et 60 pour les facteurs de victoire.
- Données dans `%LOCALAPPDATA%\Tracker` ; le diagnostic retire tous les jetons et identifiants.
- La copie automatique dans Google Drive est remplacée par l'export d'un rapport HTML autonome, qu'on peut déposer où on veut.
- Import de l'historique stat.ink : à étudier à l'étape 4, si stat.ink le permet.

### 11. Laissé à l'appréciation du développeur

Le schéma exact de la base, le choix de la bibliothèque de graphiques, la méthode de bootstrap, le port, le format interne du cache, et le découpage des modules.

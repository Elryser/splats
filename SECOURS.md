# Si SPLATS casse un jour

SPLATS tourne tout seul : il n'a besoin ni de son auteur, ni d'une IA, ni d'un serveur à lui. Ce fichier sert quand quelque chose
s'arrête, et pour reprendre le projet avec une autre personne ou une autre IA.

## 1. Les matchs n'arrivent plus

Le bandeau en haut de SPLATS dit ce qui ne va pas. Son bouton « Comprendre » ouvre une page qui dit qui répond, combien de temps il
reste avant de perdre des matchs, et prépare un message à envoyer pour demander de l'aide (aussi : Réglages, « Connexion à Nintendo »).

| Le bandeau dit | Ce que ça veut dire | Quoi faire |
| --- | --- | --- |
| Impossible de joindre Nintendo | Pas de réseau, ou Nintendo est en panne | Attendre. SPLATS réessaie tout seul |
| Nintendo ne répond pas | Une maintenance ou une panne chez Nintendo | Attendre |
| nxapi est en panne | Le service qui signe les connexions ne marche plus. Le compte n'a rien | Attendre, sans se reconnecter. État du service : https://nxapi-status.fancy.org.uk |
| Ta connexion Nintendo a expiré | Nintendo a coupé la connexion | Se reconnecter |
| SplatNet a changé | Nintendo a mis SplatNet à jour | Attendre un jour : SPLATS relit SplatNet toutes les heures et s'adapte si c'est possible. Si ça dure, le bouton « réparer » |

SplatNet garde les 50 derniers matchs de chaque mode : une panne courte ne fait rien perdre.

**Quand le jeu a une mise à jour :** SPLATS ne demande rien. Les nouvelles maps, armes, spéciales, badges et effets d'équipement arrivent avec les
matchs et avec les tables publiées par [Leanny/splat3](https://github.com/Leanny/splat3), que SPLATS regarde une fois par jour. Les noms et
les images dans ta langue suivent dès que ces tables sont à jour, en général un peu après le jeu. Un nouveau **mode** ou une nouvelle **règle** de
match est rangé à part, sous le nom que le jeu lui donne, sans fausser les autres stats ; rien n'en paraît tant que le jeu n'en a pas. Il
faut du code pour lui donner ses propres pages et filtres (`GAME_RULES` dans `app/types.ts`, `app/collect/normalize.ts`).

**Ce que SPLATS répare seul :** les identifiants des demandes et la version de SplatNet (`app/collect/web_app.ts`), les noms des
armes, des maps et des badges, les saisons, la version de l'appli Nintendo annoncée par nxapi.

### Le bouton « réparer »

Quand Nintendo change le contenu de ses réponses ou sa façon de se connecter, tous les outils du même genre tombent en panne le même
jour. SPLATS embarque une copie de l'un d'eux, [s3si.ts](https://github.com/spacemeowx2/s3si.ts), dans `vendor/s3si`. Quand son auteur a
corrigé (il n'y a pas de délai garanti), le bouton reprend sa correction, sans rien coder :

1. Sur GitHub, dépôt `splats` : **Actions**, **réparer**, **Run workflow**.
2. Au bout de quelques minutes, ouvre cette exécution : son résumé dit ce qui a été fait, et quoi faire ensuite.

Il ne publie rien : il teste tout, puis fait compiler un installateur à essayer. Il s'arrête de lui-même, sans rien modifier, si s3si.ts n'a
pas encore de correction, si la même ligne a changé des deux côtés, ou si la correction parle à un nouveau site. Dans ces deux derniers
cas, il faut quelqu'un qui code, ou une IA (partie 3).

**Pour cette personne :** `scripts/repair.ts` fait la fusion, `vendor/s3si/BASE` dit de quelle version vient la copie, et les modifications propres
à SPLATS y sont marquées `SPLATS:`.

## 2. Essayer avant de publier, et quand la publication échoue

Chaque envoi sur GitHub fabrique l'installateur sans rien publier : Actions, la dernière compilation verte, puis tout en bas
« Artifacts », `SPLATS-x-Setup`. Il s'installe par-dessus la version en place et garde les matchs. Si elle convient, Actions, build, Run
workflow, en cochant « Publier ».


- **« Bad credentials » ou erreur 401 :** le jeton `RELEASES_TOKEN` a expiré. Sur GitHub, Settings, Developer settings, Personal
  access tokens, Fine-grained tokens : en créer un pour le seul dépôt `splats-releases`, avec « Contents : Read and write ». Puis, dans
  le dépôt `splats`, Settings, Secrets and variables, Actions : remplacer `RELEASES_TOKEN`.
- **« is already published » :** monter `APP_VERSION` dans `app/config.ts` et dans `tests/config_test.ts`, puis ajouter le bloc
  « NOUVEAU DANS LA x » dans `scripts/package.ts`.
- **Un test échoue :** la publication s'arrête, et c'est voulu. La version déjà en ligne continue de marcher.

## 3. Reprendre le projet

Donne à la personne ou à l'IA : le lien du dépôt, ce fichier, et le fichier de diagnostic (le lien en bas de chaque page de SPLATS :
il ne contient ni jeton ni pseudo d'autres joueurs). Message prêt à coller :

> Voici SPLATS, un logiciel Windows de statistiques pour Splatoon 3. Lis d'abord SECOURS.md et README.md. Le problème : [décris ce que tu
> vois, et colle le texte du bandeau]. Trouve la cause avant de proposer une correction, ne change que le nécessaire, ajoute un test qui
> échoue sans la correction, et lance toute la suite de tests. Je ne sais pas coder : explique-moi simplement ce que tu fais.

### Où est quoi

| Dossier | Contenu |
| --- | --- |
| `app/collect` | Récupère les matchs. `s3si_source.ts` parle à Nintendo, `web_app.ts` suit les changements de SplatNet, `sync.ts` décide quand |
| `app/analyze` | Tous les calculs, sans réseau ni écran |
| `app/ui/js/reliability.js` | Les couleurs des win % et la règle de « sûr », pour toutes les pages |
| `app/ui` | Les pages, en JavaScript sans framework. Les textes sont dans `app/ui/i18n`, un fichier par langue |
| `app/db` | La base SQLite et ses évolutions (`MIGRATIONS`, qu'on complète sans jamais modifier les anciennes) |
| `app/bot` | Le bot Discord du joueur : `bot.ts` décide quoi envoyer et quand, `rest.ts` et `gateway.ts` parlent à Discord. Si Discord refuse le jeton, la page Discord le dit et en redemande un |
| `app/diag/health.ts`, `app/collect/classify.ts` | D'où vient une panne, et ce que SPLATS en dit |
| `voice` | L'assistant. Ce qu'il comprend et ce qu'il dit sont dans `voice/lang`, un fichier par langue, à modifier directement |
| `voice/chat.ts`, `app/ui/js/bubble.js` | La bulle de conversation : ce que l'IA peut demander à SPLATS (`voice/table.ts` compte les matchs), et ce que la fenêtre affiche |
| `scripts/controle` | Les calculs refaits sans SPLATS (`calculs.py`), et le taux de « sûr » dus au hasard (`hasard.ts`) |
| `launcher` | `SPLATS.exe` et le programme du micro, en C |
| `scripts/package.ts` | Fabrique le paquet, et contient les notes de chaque version |
| `.github/workflows/build.yml` | Compile, teste sous Windows et publie |

Les données d'un joueur sont dans `%LOCALAPPDATA%\SPLATS`, jamais dans le dossier du programme. Les secrets y sont chiffrés avec
une clé liée à sa session Windows (`app/vault.ts`, `key.bin`) : copiés sur un autre PC, ils ne s'ouvrent pas.

La branche `atelier` garde les scripts qui ont servi à écrire et à essayer l'assistant. Rien dans SPLATS n'en dépend.

### Ce qui prouve quoi

| Ce qui est promis | Où c'est vérifié |
| --- | --- |
| Les calculs sont justes | `scripts/controle`, `tests/stats_test.ts`, `tests/ui_sure_test.ts` |
| Un site web ouvert à côté ne peut pas commander SPLATS | `tests/security_test.ts`, et une fausse demande à chaque compilation |
| Après une erreur, SPLATS attend 5, 10, 20, 40 puis 60 minutes | `tests/sync_test.ts` (« backoff doubles ») |
| La réparation ne relit SplatNet qu'une fois par heure | `tests/web_app_test.ts` |
| Chaque panne est dite par son nom, et nxapi en panne ne demande pas de se reconnecter | `tests/classify_test.ts`, `tests/health_test.ts` |
| Une map, une arme ou un badge jamais vus ne cassent aucune page | `tests/new_content_test.ts` |
| Le bouton « réparer » garde les modifications de SPLATS et s'arrête au moindre doute | `tests/repair_test.ts` |
| Les dossiers avec espaces et accents marchent | `tests/archive_test.ts`, et la compilation lance tout depuis « SPLATS test é » |
| Le bot Discord publie, répond, et ajoute les codes replay après coup | `tests/bot_test.ts` et `tests/bot_line_test.ts`, contre un faux Discord |
| L'IA ne reçoit aucun pseudo, et un chiffre inventé n'est pas affiché | `tests/chat_test.ts` et `tests/voice_ai_test.ts` |
| Les secrets sont chiffrés, clé d'IA comprise | `tests/vault_test.ts`, et une recherche en clair sous Windows |

### Commandes

- `deno task demo` : SPLATS avec de faux matchs, sans compte Nintendo.
- `deno task test` : tous les tests, environ 3 minutes.
- `deno task check:full` et `deno task lint` : ce que la compilation vérifie aussi.

### Ce qu'il ne faut pas casser

- Aucune clé ni aucun jeton dans le programme, le dépôt, les journaux ou les sauvegardes.
- Aucune image ni aucun texte de Nintendo dans le dépôt : SPLATS les télécharge chez le joueur.
- Les 11 langues restent complètes : un test échoue si un texte manque.
- Le noir reste le thème de départ, et rien ne s'ajoute à l'accueil.
- Le projet ne coûte rien à faire tourner : pas de serveur, pas de service payant.

## 4. Ce qui n'a jamais été vérifié pour de vrai

- La réparation automatique, face à un vrai changement de Nintendo. Elle est testée contre un faux SplatNet (`app/selfcheck.ts`).
- Le bouton « réparer », jusqu'au bout sur GitHub. Sa fusion a été essayée le 24 décembre 2026 avec le vrai s3si.ts du 22 : tous les tests passaient.
- Le bot Discord, sur un vrai serveur : tout est testé contre un faux Discord (`app/demo/discord.ts`), les sondages et les commandes des capitaines aussi.
- Le micro dans une pièce bruyante, une vraie clé d'IA, la vibration d'un téléphone.
- Les traductions, par des personnes dont c'est la langue.

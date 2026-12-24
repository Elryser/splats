# Si SPLATS casse un jour

SPLATS tourne tout seul : il n'a besoin ni de son auteur, ni d'une IA, ni d'un serveur à lui. Ce fichier sert quand quelque chose
s'arrête, et pour reprendre le projet avec une autre personne ou une autre IA.

## 1. Les matchs n'arrivent plus

Regarde le bandeau en haut de SPLATS.

| Le bandeau dit | Ce que ça veut dire | Quoi faire |
| --- | --- | --- |
| Impossible de joindre Nintendo | Pas de réseau, ou Nintendo est en panne | Attendre. SPLATS réessaie tout seul |
| Nintendo répond, mais refuse la demande | Une maintenance, ou SplatNet a été mis à jour | Attendre un jour. SPLATS relit SplatNet toutes les heures et s'adapte si c'est possible |
| Connexion Nintendo coupée | La connexion a expiré, ou nxapi est en panne | Se reconnecter. Si ça échoue, regarder https://nxapi-status.fancy.org.uk |

SplatNet garde les 50 derniers matchs de chaque mode : une panne courte ne fait rien perdre.

**Ce que SPLATS répare seul :** les identifiants des demandes et la version de SplatNet (`app/collect/web_app.ts`), les noms des
armes, des maps et des badges, les saisons, la version de l'appli Nintendo annoncée par nxapi.

**Ce qui demande du code :** Nintendo change le contenu de ses réponses, ou sa façon de se connecter. Dans ce cas, le projet
[s3si.ts](https://github.com/spacemeowx2/s3si.ts), dont SPLATS embarque une copie dans `vendor/s3si`, a le même problème au même moment :
c'est là qu'il faut regarder en premier si une correction existe. Les modifications propres à SPLATS y sont marquées `SPLATS:`.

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
- Le bot Discord, sur un vrai serveur : tout est testé contre un faux Discord (`app/demo/discord.ts`), les sondages et les commandes des capitaines aussi.
- Le micro dans une pièce bruyante, une vraie clé d'IA, la vibration d'un téléphone.
- Les traductions, par des personnes dont c'est la langue.

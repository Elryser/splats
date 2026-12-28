# SPLATS

Tracker de stats Splatoon 3 pour PC (Windows) : XP, win% par map et par mode, sessions, analyse, mode capitaine.
Les matchs sont récupérés automatiquement depuis SplatNet 3 et restent sur le PC du joueur.

Application non affiliée à Nintendo. Licence GPL-3.0 (elle embarque [s3si.ts](https://github.com/spacemeowx2/s3si.ts), GPL-3.0, et qrcode-generator de Kazuhiko Arase, MIT, dans `app/ui/js/vendor/`).
Les plans des maps (`app/ui/plans/`) sont de [Sunfish (まんぼう)](https://note.com/sunfish3), sous licence CC BY-NC-SA 4.0 : son nom reste sous chaque plan et sur chaque image partagée (`app/ui/plans/LICENSE.txt`).

Si quelque chose casse, ou pour reprendre le projet : [SECOURS.md](SECOURS.md).

## Développement

- Runtime : Deno 2.9.6. Tests : `deno task test`. Démo sans compte Nintendo : `deno task demo`.
- Conception : `docs/superpowers/specs/`. Plans : `docs/superpowers/plans/`.
- `launcher/` : `SPLATS.exe` (l'icône près de l'horloge) et `SPLATS-micro.exe` (ce qui écoute quand on parle à SPLATS, depuis la 1.9.1). Le second n'est pas livré avec l'appli : elle le télécharge avec [Vosk](https://github.com/alphacep/vosk-api) (Apache 2.0) et le modèle de la langue quand le joueur l'installe, en vérifiant leurs SHA-256 (`app/micro/pack.ts`). Tout se passe hors ligne, le son ne quitte pas le PC.
- Secrets (depuis la 1.9.3) : la connexion Nintendo, la clé d'IA, le mot de passe OBS, le webhook Discord et la clé du téléphone sont chiffrés (AES-256-GCM, `app/vault.ts`) avec une clé que `SPLATS.exe` garde sous la protection de Windows (DPAPI, `key.bin` dans le dossier de données). Lancé sans `SPLATS.exe`, le moteur ne chiffre rien.
- Images de l'installateur : `installer/art/art.html`, rendues en PNG par `python3 scripts/installer_art.py` (Playwright + Chrome).

## Publier une version

1. Monter `APP_VERSION` dans `app/config.ts` (et `tests/config_test.ts`), écrire son bloc « NOUVEAU DANS LA x » dans `scripts/package.ts` : c'est le texte que l'appli affiche dans sa mise à jour.
2. Pousser sur `main`, puis Actions > build > Run workflow > main, case « Publier » cochée.
3. La compilation publie l'installateur (`SPLATS-x.y.z-Setup.exe`, Inno Setup 7, source dans `installer/`), le zip et son `.sha256` sur [Elryser/splats-releases](https://github.com/Elryser/splats-releases) (secret `RELEASES_TOKEN`), avec `SPLATS-micro.exe`, à laisser dans la release : les appli l'y prennent ; les appli installées la proposent dans les 6 heures. Une version déjà publiée est refusée.

## Avant de rendre le dépôt public

- [x] Identifiant client nxapi propre à SPLATS (`NXAPI_CLIENT_ID` dans `app/config.ts`).
- [x] Mise à jour automatique.
- [ ] Réécrire l'adresse e-mail de l'auteur du tout premier commit (elle contient un nom réel).

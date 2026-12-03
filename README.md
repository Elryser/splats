# SPLATS

Tracker de stats Splatoon 3 pour PC (Windows) : XP, MMR, win% par map et par mode, sessions, matchups.
Les matchs sont récupérés automatiquement depuis SplatNet 3 et restent sur le PC du joueur.

Application non affiliée à Nintendo. Licence GPL-3.0 (elle embarque [s3si.ts](https://github.com/spacemeowx2/s3si.ts), GPL-3.0).

## Développement

- Runtime : Deno 2.9.6. Tests : `deno task test`. Démo sans compte Nintendo : `deno task demo`.
- Conception : `docs/superpowers/specs/`. Plans : `docs/superpowers/plans/`.

## Avant de rendre le dépôt public

- [ ] Enregistrer un identifiant client nxapi propre à SPLATS (https://nxapi-auth.fancy.org.uk/oauth/clients) et remplacer celui de s3si.ts.
- [ ] Activer la mise à jour automatique (désactivée pendant la phase privée).

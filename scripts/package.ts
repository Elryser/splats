// Assembles the Windows app folder:
//   deno run -A scripts/package.ts --out dist/SPLATS --deno <deno.exe> --launcher <SPLATS.exe> [--notes <file>]
// --notes writes this version's "what's new" (the release text the updater shows).
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { APP_VERSION } from "../app/config.ts";

function arg(name: string): string {
  const i = Deno.args.indexOf(`--${name}`);
  if (i < 0 || !Deno.args[i + 1]) throw new Error(`missing --${name}`);
  return Deno.args[i + 1];
}
const optArg = (name: string) => (Deno.args.includes(`--${name}`) ? arg(name) : null);

async function copyDir(from: string, to: string) {
  await Deno.mkdir(to, { recursive: true });
  for await (const e of Deno.readDir(from)) {
    const a = join(from, e.name), b = join(to, e.name);
    if (e.isDirectory) await copyDir(a, b);
    else if (e.isFile) await Deno.copyFile(a, b);
  }
}

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const out = resolve(arg("out"));
await Deno.remove(out, { recursive: true }).catch(() => {});
await Deno.mkdir(join(out, "runtime"), { recursive: true });

await copyDir(join(root, "app"), join(out, "app"));
await copyDir(join(root, "vendor"), join(out, "vendor"));
for (const f of ["deno.json", "LICENSE", "README.md"]) await Deno.copyFile(join(root, f), join(out, f));
await Deno.copyFile(resolve(arg("deno")), join(out, "runtime", "deno.exe"));
await Deno.copyFile(resolve(arg("launcher")), join(out, "SPLATS.exe"));
// GPL-3.0: the app's TypeScript is already its source; the launcher's C source and the build scripts go with it.
await Deno.mkdir(join(out, "source", "launcher"), { recursive: true });
await Deno.mkdir(join(out, "source", "scripts"), { recursive: true });
for (const f of ["launcher.c", "launcher.rc", "build.sh", "make_icon.py"]) {
  await Deno.copyFile(join(root, "launcher", f), join(out, "source", "launcher", f));
}
await Deno.copyFile(join(root, "scripts", "package.ts"), join(out, "source", "scripts", "package.ts"));

// Pre-fill the module cache so the app starts offline with --cached-only.
const cache = await new Deno.Command(Deno.execPath(), {
  args: ["cache", "app/main.ts", "app/collect/s3si_source.ts", "app/selfcheck.ts"],
  cwd: out,
  env: { DENO_DIR: join(out, "deno_dir"), NO_COLOR: "1" },
  stdout: "inherit",
  stderr: "inherit",
}).output();
if (!cache.success) throw new Error("deno cache failed");

const readme = `SPLATS ${APP_VERSION} — tracker de stats Splatoon 3 (application non affiliée à Nintendo)

MISE À JOUR DEPUIS UNE VERSION PRÉCÉDENTE
Quitte SPLATS (clic droit sur l'icône près de l'horloge > Quitter), remplace l'ancien dossier SPLATS
par celui-ci, puis relance SPLATS.exe. Tes matchs et ta connexion sont gardés (ils sont dans
%LOCALAPPDATA%\\SPLATS, pas dans ce dossier).
À partir de la 0.9, c'est la dernière fois : SPLATS se met ensuite à jour tout seul.

NOUVEAU DANS LA 0.9.1
- SPLATS a maintenant son propre identifiant auprès de nxapi, le service qui sert à se connecter à SplatNet
  (il empruntait celui de s3si.ts). Rien à refaire : ta connexion Nintendo est gardée.
- Première version installée depuis l'appli, avec la mise à jour automatique de la 0.9.0.

NOUVEAU DANS LA 0.9.0
- Mises à jour automatiques : SPLATS regarde s'il existe une nouvelle version (au lancement, puis toutes les
  6 heures) et te la propose dans un bandeau. Un clic : téléchargement, vérification de l'empreinte du fichier,
  redémarrage sur la nouvelle version, et la page se recharge toute seule. Rien ne s'installe sans ton clic.
- Réglages > Mises à jour : vérifier à la main, voir les nouveautés, couper la vérification automatique.
- Si un fichier est bloqué pendant le remplacement, SPLATS remet tout en place et reste dans sa version.
- Les versions sont publiées sur github.com/Elryser/splats-releases.

NOUVEAU DANS LA 0.8.2
- Bandeau sans coupure : il défile en continu, les nouvelles infos arrivent à la suite au lieu de le relancer,
  même quand tu changes de page.
- Les Tridenfers se répondent : trois dialogues qui tournent à chaque rotation (plus le Challenge et le Festival),
  avec leurs noms dans chaque langue. Leurs icônes sont téléchargées dès le lancement.

NOUVEAU DANS LA 0.8.1
- Bandeau : toutes les rotations en cours (X, Série, Ouvert, Territoire, Challenge, Festival) et l'heure des suivantes.
- Les Tridenfers dans le bandeau, avec leurs icônes du jeu : au lancement et à chaque nouvelle rotation, une seule
  fois. Ils annoncent les maps, et disent leurs vraies répliques du jeu pendant un Challenge, en début et en fin de saison.
- Corrigé : la sauvegarde (bouton et sauvegarde auto de la semaine) échouait depuis la 0.7.
- Corrigé : « Tes armes » (SplatNet refusait la requête) ; le message exact de Nintendo est noté au journal si ça recoince.

NOUVEAU DANS LA 0.8
- Profil : les vrais trophées (Anarchie ouvert et Challenge : or, argent, bronze, participations), le total
  de victoires à part, tes badges, l'Arsenal Power (série) et le classement X par division (Tentatek ou
  Takoroka, au choix) avec le top 500 de chaque mode et tes rangs des saisons passées.
- Profil : « Tes armes », le tableau de toutes tes armes (étoiles, victoires, surface encrée, Arsenal Power)
  à trier et filtrer ; clic sur une arme = sa fiche avec ce que SPLATS mesure (win %, stats par minute,
  meilleures et pires maps).
- Maps & modes : bouton « Historique Nintendo » pour ton win % par map depuis le début du jeu, séparé
  de ce que SPLATS a mesuré.
- Toutes les langues du jeu (Réglages > Langue) : noms des armes, bonus, maps, secondaires, spéciaux et
  titres des bannières dans la langue choisie ; interface traduite.

NOUVEAU DANS LA 0.7
- Festival : une carte sur l'accueil quand un Festival est en cours ou commence dans la semaine (équipes,
  temps restant, ton bilan, la bataille tricolore).
- Filtre par patch aussi sur Maps & modes et Historique.
- Nouveau patch : SPLATS le repère (une fois par jour), l'ajoute aux patchs d'équilibrage et te prévient.

NOUVEAU DANS LA 0.6 : PARTAGE ET SAUVEGARDE (Réglages, en bas)
- Discord : le récap de chaque session posté dans ton salon par un webhook (bouton « Envoyer un test »).
- Image récap : bouton « Image récap » sur une session et sur la page XP (saison), à télécharger ou copier.
- Overlay OBS : une adresse à mettre en source navigateur, fond transparent.
- Sauvegarde : un fichier .splats (matchs, réglages, équipes, journal ; jamais tes identifiants Nintendo),
  restauration depuis les Réglages ou l'écran de bienvenue, et une copie automatique chaque semaine.
- Export CSV de tes matchs, lisible directement dans Excel.
- Téléphone : SPLATS sur ton téléphone, sur le même wifi, en lecture seule (lien avec une clé).

NOUVEAU DANS LA 0.5 : LE MODE CAPITAINE (page Équipe)
(0.5.1 : tu crées tes équipes, une par tournoi ou ligue, avec les joueurs de ton roster ; les rotations
suivantes sous les tuiles de l'accueil pour chaque mode ; les vrais noms de saison)
- Tes parties privées regroupées en sets (BO3, BO5, BO7) selon les pauses et les joueurs présents.
- Rapport de set : chaque match, et les stats des 8 joueurs sur tout le set.
- Roster : tous les joueurs de ton équipe en privé, avec leur win %, leurs stats à la minute et leurs armes.
- Adversaires : les équipes reconnues d'un set à l'autre par leurs joueurs, ton bilan contre chacune ;
  tu peux les renommer (et ton équipe aussi, crayon à côté du titre).
- Maps & modes en privé. Tes coéquipiers n'ont rien à installer.

NOUVEAU DANS LA 0.4 : L'ANALYSE AVANCÉE (page Analyse, onglets Performance, Matchups, Labo)
(0.4.1 : noms des armes, secondaires, spéciaux, bonus et équipements en français ; rotation X et
Territoire en 4 tuiles comme l'Anarchie)
- Stats à la minute (élim., assists, morts, spéciaux, encrage) et ta part dans l'équipe.
- Facteurs de victoire : ce qui pèse vraiment sur tes victoires, avec la marge d'erreur (dès 60 matchs).
- Win % par patch, et filtre par patch. Les versions se règlent dans Réglages > Patchs d'équilibrage.
- Matchups : ton win % contre et avec chaque arme, tes pires et meilleurs matchups.
- Compos : lignes arrière et ancres de chaque côté, spéciaux adverses.
- Adversaires récurrents : ton bilan contre les joueurs recroisés au moins 3 fois.
- Labo : tes builds détectés depuis ton équipement, comparaison A/B qui dit quand l'échantillon
  suffit ; tes étiquettes du journal comparées aux autres matchs.
- Objectifs : une XP cible par règle sur la page XP, la projection au rythme actuel, et une
  notification quand c'est atteint.

NOUVEAU DANS LA 0.3 : LE COACHING DE SESSION (0.3.1 : saisons, accueil par mode, rangs Anarchie, sans MMR Inksight)
- Session en cours sur l'accueil, avec stop-loss (défaites d'affilée, XP perdue) et notification Windows.
- Page Sessions : chaque session (bilan, XP, matchs), courbe de fatigue et de tilt, durée de session idéale.
- À revoir : 3 matchs proposés par session (défaite serrée, plus de morts, KO subi), à cocher avec une note.
- Journal : ressenti (fluide, normal, lourd) et tag sur un match ou une session, croisés avec ton win %.
- Alertes de rotation : prévenu quand ta règle commence en Match X ou en Anarchie Series.
- Page Réglages (menu de ton avatar).

NOUVEAU DANS LA 0.2 (0.2.1 : icônes des modes, photo Switch, voyant « en jeu », codes replay)
- Images des maps, des armes, des bonus et plaques de tous les joueurs (gardées sur ton PC).
- Noms des maps, armes et bonus dans la langue choisie.
- Page Profil (niveau, rang, trophées, XP max), recherche de joueurs croisés, fiche joueur.
- Filtre d'arme (tape le nom) dans Maps & modes et Historique.
- Plusieurs comptes : changer de compte, en ajouter, se déconnecter (les matchs restent).
- Page Rotations : tous les modes, en cours et à venir, avec ton win % par map.
- Bouton Resynchroniser dans l'en-tête.
- Codes replay : détection par identifiant ou par heure du match ; le fichier de diagnostic
  dit combien de replays ont été vus et pourquoi un code n'a pas pu être rattaché.

INSTALLATION
1. Décompresse tout le dossier SPLATS où tu veux (par exemple dans Documents).
2. Double-clique sur SPLATS.exe.
   Windows peut afficher « Windows a protégé votre ordinateur » : clique sur
   « Informations complémentaires », puis « Exécuter quand même ».
   (L'application n'est pas signée numériquement ; c'est normal pendant la phase de test.)
3. Ton navigateur s'ouvre sur l'assistant : langue, accord nxapi, connexion Nintendo, première synchro.

AU QUOTIDIEN
- L'icône SPLATS est près de l'horloge (clic : ouvrir ; clic droit : menu).
- Coche « Lancer avec Windows » pour ne jamais perdre de match (SplatNet n'en garde que 50 par mode).
- Tes données sont dans %LOCALAPPDATA%\\SPLATS.

UN PROBLÈME ?
En bas de chaque page : « Fichier de diagnostic ». Il ne contient ni jeton ni pseudo d'autres joueurs.

Licence GPL-3.0. Embarque s3si.ts (GPL-3.0), Deno (MIT), Montserrat et DotGothic16 (SIL OFL 1.1).
Le code source est dans ce dossier (app, vendor, et source pour le lanceur SPLATS.exe).
`;
await Deno.writeTextFile(join(out, "LISEZMOI.txt"), readme);

const notesFile = optArg("notes");
if (notesFile) {
  // This version's block: from its "NOUVEAU DANS LA <version>" line to the next blank line ("0.9.0" may be written "0.9").
  const heads = [APP_VERSION, APP_VERSION.replace(/\.0$/, "")].map((v) => `NOUVEAU DANS LA ${v}`);
  const lines = readme.split("\n");
  const start = lines.findIndex((l) => heads.some((hd) => l === hd || l.startsWith(`${hd} `)));
  if (start < 0) throw new Error(`no "NOUVEAU DANS LA ${APP_VERSION}" section in LISEZMOI.txt`);
  const end = lines.findIndex((l, i) => i > start && l.trim() === "");
  const block = lines.slice(start, end < 0 ? undefined : end).join("\n");
  await Deno.writeTextFile(
    resolve(notesFile),
    `${block}\n\nMise à jour : depuis la 0.9, SPLATS propose la nouvelle version tout seul (bandeau, ou Réglages > Mises à jour).\n` +
      `Sinon : quitte SPLATS, télécharge le zip ci-dessous et remplace l'ancien dossier SPLATS (tes données restent dans %LOCALAPPDATA%\\SPLATS).\n`,
  );
}
console.log(`packaged SPLATS ${APP_VERSION} in ${out}`);

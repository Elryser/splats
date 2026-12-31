// Assembles the Windows app folder:
//   deno run -A scripts/package.ts --out dist/SPLATS --deno <deno.exe> --launcher <SPLATS.exe> [--micro <SPLATS-micro.exe>] [--notes <file>]
// --micro: the program that listens (1.9.1). It is not in the folder: SPLATS downloads it from the release when the player
// asks for it, and only takes the file whose SHA-256 is written here. So is the assistant (1.9.2): the folder voice/, packed
// next to that program as SPLATS-voix.zip.
// --notes writes this version's "what's new" (the release text the updater shows).
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateRawSync } from "node:zlib";
import { APP_VERSION, DISCORD_APP_ID } from "../app/config.ts";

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
for (const f of ["launcher.c", "micro.c", "launcher.rc", "micro.rc", "build.sh", "requirements.txt", "make_icon.py"]) {
  await Deno.copyFile(join(root, "launcher", f), join(out, "source", "launcher", f));
}
await Deno.copyFile(join(root, "scripts", "package.ts"), join(out, "source", "scripts", "package.ts"));

/** A folder as a zip; the .json files without their line breaks. */
async function zipOf(dir: string): Promise<Uint8Array<ArrayBuffer>> {
  const enc = new TextEncoder(), parts: Uint8Array[] = [], list: Uint8Array[] = [];
  const crcTable = Uint32Array.from({ length: 256 }, (_, n) => Array.from({ length: 8 }).reduce<number>((c) => (c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1), n) >>> 0);
  let at = 0;
  const walk = async (d: string, rel: string): Promise<void> => {
    for (const e of (await Array.fromAsync(Deno.readDir(d))).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const path = join(d, e.name), name = `${rel}${e.name}`;
      if (e.isDirectory) {
        await walk(path, `${name}/`);
        continue;
      }
      const raw = name.endsWith(".json") ? enc.encode(JSON.stringify(JSON.parse(await Deno.readTextFile(path)))) : await Deno.readFile(path), body = new Uint8Array(deflateRawSync(raw, { level: 9 })), id = enc.encode(name);
      const crc = (raw.reduce((c, b) => crcTable[(c ^ b) & 255] ^ (c >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0;
      const head = new DataView(new ArrayBuffer(30)), entry = new DataView(new ArrayBuffer(46));
      // The same fields in both, 2 bytes further in the list at the end.
      for (const [v, sig, o] of [[head, 0x04034b50, 0], [entry, 0x02014b50, 2]] as const) {
        v.setUint32(0, sig, true);
        v.setUint16(4, 20, true);
        v.setUint16(4 + o, 20, true);
        v.setUint16(6 + o, 0x800, true); // names in UTF-8
        v.setUint16(8 + o, 8, true);
        v.setUint32(10 + o, 0x5a210000, true); // 1 January 2025: the same content, the same file
        v.setUint32(14 + o, crc, true);
        v.setUint32(18 + o, body.length, true);
        v.setUint32(22 + o, raw.length, true);
        v.setUint16(26 + o, id.length, true);
      }
      entry.setUint32(42, at, true);
      parts.push(new Uint8Array(head.buffer), id, body);
      list.push(new Uint8Array(entry.buffer), id);
      at += 30 + id.length + body.length;
    }
  };
  await walk(dir, "");
  const end = new DataView(new ArrayBuffer(22)), size = list.reduce((a, x) => a + x.length, 0);
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, list.length / 2, true);
  end.setUint16(10, list.length / 2, true);
  end.setUint32(12, size, true);
  end.setUint32(16, at, true);
  return new Uint8Array(await new Blob([...parts, ...list, new Uint8Array(end.buffer)] as BlobPart[]).arrayBuffer());
}

const micro = optArg("micro");
if (micro) {
  const sealed = async (bytes: Uint8Array<ArrayBuffer>) => ({ sha256: [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((b) => b.toString(16).padStart(2, "0")).join(""), size: bytes.length });
  const voice = await zipOf(join(root, "voice"));
  await Deno.writeFile(join(dirname(resolve(micro)), "SPLATS-voix.zip"), voice);
  await Deno.writeTextFile(join(out, "app", "micro", "program.json"), JSON.stringify({ ...await sealed(await Deno.readFile(resolve(micro))), voice: await sealed(voice) }));
}

// Pre-fill the module cache so the app starts offline with --cached-only.
const cache = await new Deno.Command(Deno.execPath(), {
  args: ["cache", "app/main.ts", "app/collect/s3si_source.ts", "app/selfcheck.ts"],
  cwd: out,
  env: { DENO_DIR: join(out, "deno_dir"), NO_COLOR: "1" },
  stdout: "inherit",
  stderr: "inherit",
}).output();
if (!cache.success) throw new Error("deno cache failed");

const readme = `SPLATS ${APP_VERSION} — tracker de stats Splatoon 3 pour PC (application non affiliée à Nintendo)

SPLATS récupère tes matchs sur SplatNet 3 tout seul et les garde sur ton PC (SplatNet n'en garde que 50
par mode), puis t'aide à comprendre ce qui te fait gagner ou perdre.

CE QUE FAIT SPLATS
- Accueil : rotations en cours et à venir, ta session en cours avec stop-loss, carte Festival, et un bandeau
  qui défile avec toutes les rotations et les Tridenfers.
- XP et rangs : ton XP par règle et par saison, objectifs, rangs Anarchie, classement X par division.
- Maps & modes : win % par map et par mode (mesuré par SPLATS, et ton historique Nintendo à part),
  filtres par arme et par patch.
- Sessions : bilan de chaque session, fatigue et tilt, durée idéale, matchs à revoir, journal.
- Analyse : À retenir (ce qui compte en ce moment), stats à la minute, facteurs de victoire, matchups, compos,
  adversaires récurrents, Builds (ce que ton stuff change, essai de build en cours, A contre B, arme contre arme).
- Équipe (mode capitaine) : parties privées regroupées en sets, rapports de set, roster, adversaires.
- Profil : trophées, badges, Arsenal Power, toutes tes armes avec leur fiche, joueurs croisés.
- Partage : récap Discord, image récap, overlay OBS, accès depuis ton téléphone, export CSV.
- Sauvegarde : fichier .splats et copie automatique chaque semaine (jamais tes identifiants Nintendo).
- Forme : chaque match noté par rapport à ton niveau habituel avec l'arme (même quand tu gagnes), malchance
  ou vraie baisse de niveau, échauffement et meilleures heures.
- Séries X et Série comme en jeu (victoires, vies, match décisif) et ton win % dans les matchs décisifs.
- Top 500 : l'écart avec le 500e de ta division au fil de la saison, et la méta du top 500.
- Bilan de la semaine, records personnels, fiche adversaire en mode Équipe, mode concentration.
- Toi contre les joueurs de ton niveau qui jouent la même arme, tes meilleures armes pour chaque rotation,
  objectif de session.
- Best Nine et son historique, X en solo ou en duo, amis en ligne, médailles (premier KO, objectif).
- Page Match X : top 500 et méta des deux divisions, place théorique, meilleur joueur par arme.
- Un assistant à qui écrire ou parler : il répond sur toutes les pages, coache et pilote SPLATS (à installer si tu en veux).
- Vidéos : tes enregistrements, un stream ou un tournoi, lus à l'image : qui est en vie, les spéciaux, le compteur, ce qu'il y a à
  travailler. Suivre un pro ou une équipe, et comparer qui tu veux.
- Les plans des 25 maps pour chaque mode (dessinés par Sunfish), avec un tableau pour placer les joueurs et dessiner.
- Jouer sans le son : sous-titres, alertes en couleur et vibrations, pour les joueurs sourds ou malentendants.
- Toutes les langues du jeu, pour l'interface et pour les noms (armes, maps, titres des bannières...).
- Mises à jour en un clic.

NOUVEAU DANS LA 1.9.9
- 200 succès de plus, 50 par rang : 412 en tout. Totaux d'éliminations et d'encrage, victoires par mode et par map, sets, sessions, revanches…
  Ce que tu as déjà joué compte : ceux que tu as mérités sont débloqués d'un coup à la première ouverture, sans pluie de notifications.
- Top 500 croisés dans les matchs : SPLATS connaît aussi les anciens. Un actuel garde son rang, et un Top 10 ressort ; un ancien a une couronne
  grise, sans rang : « Ex-Top 500 » ou « Ex-Top 10 ». Il est reconnu même s'il a changé de pseudo depuis.
  Les saisons passées (depuis décembre 2022) se lisent une par une pendant que SPLATS est ouvert : les anciens arrivent petit à petit.
- Revoir tes morts : deux boutons de plus. « Trade » (vous vous tuez tous les deux) et « Revenge » (tu en tues un, un autre te tue juste après).
- Revenir à la version d'avant : Réglages, Mises à jour. SPLATS fait une sauvegarde, remet l'ancienne version et garde tes matchs et tes réglages.
- « Signaler un problème », en bas de chaque page : ce qui s'est passé, un message à copier et le diagnostic qui va avec.
- Ton année : Bilans, Année. Mois par mois, ta meilleure session, ta map fétiche, et une image à partager.
- Connexion à Nintendo : si ton compte est refusé, SPLATS dit pourquoi. Compte relié à aucune Switch, abonnement manquant, ou sans doute pas
  le bon compte : il ne parle plus de connexion « expirée » quand elle n'a jamais marché.
- Une maintenance de Nintendo n'est plus prise pour une connexion expirée.
- Trop d'essais d'affilée : SPLATS attend un quart d'heure avant de redemander, au lieu d'aggraver le blocage.

NOUVEAU DANS LA 1.9.8
- Un stream : le match à l'image est toujours montré, même quand ta Switch joue en même temps.
- « Prochain match » : les huit noms sont lus sur les bannières, avec la map et le mode, avant que le chrono parte. SPLATS te dit qui tu
  as déjà croisé, et avec quel bilan. Un nom jamais vu s'affiche d'abord comme le jeu l'écrit. Et il trouve la vidéo dans la fenêtre en une
  ou deux secondes, sans attendre le chrono.
- « Où ils sont » : à côté du stream, le plan de la map montre les joueurs chaque fois que la carte du jeu est ouverte, et ceux d'en face
  autour du joueur suivi. Lui avance d'après le décor, et un cercle dit jusqu'où il peut être. Une marque ancienne pâlit puis s'efface :
  un adversaire n'apparaît que si la carte le montre, ou quand il tombe.
- « À faire maintenant », sur un stream et dans « En direct » : pendant le match, une consigne par équipe selon qui est en vie, les spéciaux
  prêts, l'objectif et le temps. Jamais pendant un match que tu joues. À la fin d'un match de stream, ce que chaque équipe doit travailler
  et ce qui a marché.
- Le plan d'un enregistrement est posé sur la carte ouverte du jeu : les places et les morts sont les vraies. Un super saut au retour est
  reconnu, la prolongation est suivie, et quand SPLATS n'est pas sûr, un cercle le dit, ou il ne place personne.
- Le mode est reconnu à ce que le jeu garde sous le chrono, sur plusieurs images : une Tour n'est plus prise pour des Zones. Une vidéo
  pâle, sombre ou un peu décalée est remise d'aplomb.
- Les armes qui se ressemblent sont départagées par ce qui les distingue. Les morts sont comptées aussi pendant que la carte est ouverte.
- Régie OBS : si rien ne dit qui a gagné, le set passe quand même à la map suivante, et tu donnes le gagnant quand tu veux. Le score suit
  ce que montrent les juges. Le jeu est trouvé dans une fenêtre de n'importe quelle forme.
- Régie OBS, « À dire maintenant » : dès qu'une map finit, le tournant, le retard remonté, la tête qui change et la prolongation.
- Les icônes et les noms des armes s'affichent dès l'ouverture de la page. Un set regardé : la map est écrite sur la ligne de chaque match.
- L'assistant lit aussi Match X, l'historique, un match et la Régie OBS.
- Le fichier de diagnostic contient un journal de la lecture des vidéos, sans nom de joueur ni titre de fenêtre.

NOUVEAU DANS LA 1.9.7
- Enregistrements : les stats du match sont de retour sous ta vidéo. Pour ton match, les huit joueurs avec éliminations, morts, spéciaux et
  encrage. Pour un match que tu regardes, ce que SPLATS a lu à l'image : score, morts, spéciaux lancés, et le vainqueur que montrent les juges.
- La lecture a été réglée sur de vrais matchs entiers, dans les quatre modes. Un match est suivi par ses huit armes et par son propre chrono :
  une pause, une coupe au milieu, la map ouverte ou la prolongation ne le perdent plus. Une vidéo lancée au milieu puis remise au début est
  relue depuis le début.
- Les huit icônes du haut sont cherchées exactement là où le jeu les met, qu'une équipe mène ou non : les armes, les morts et les spéciaux
  lancés sont bien plus justes. Comparé au tableau de fin d'un vrai match.
- Les éliminations : ouvrir la map pendant un match n'en ajoute plus. Les noms des huit joueurs sont mieux lus, deux joueurs qui tombent
  en même temps ne sont plus confondus, et SPLATS sait mieux lequel des huit la vidéo suit.
- Ta jauge et tes éliminations restent avec ton match, même si la vidéo n'est pas dans un dossier de SPLATS. Une vidéo garde un titre
  lisible à la place du nom du fichier.
- Plusieurs matchs dans la même vidéo : les stats et le film passent au match suivant avec la vidéo.
- La map est lue à son nom, écrit par le jeu avant le match, dans les 11 langues. Si le nom n'est pas à l'image, SPLATS la cherche comme avant.
- En direct : la page montre tout le match. Les huit armes, les noms, les morts, les spéciaux, le compteur, ce qui vient de se passer et la
  frise, au moment où ça arrive. Une vidéo ou un stream ouvert dans OBS s'affiche tout de suite ; avec ta carte d'acquisition, la page
  reste discrète pendant ton match, avec un bouton si c'est une rediffusion. La carte « Match en cours » est enlevée.
- Régie OBS, ton habillage : douze modèles à télécharger (tableau des scores, bannières, écrans, cartes). Change-les dans Illustrator,
  Photoshop ou autre, puis remets-les. En SVG, tu déplaces aussi les textes. SPLATS y écrit les noms et les scores en direct.
- Régie OBS : jusqu'à huit joueurs par équipe, quatre titulaires et quatre remplaçants, à la main ou pris dans ton équipe.
- Régie OBS, le match compté tout seul : la carte reste affichée, le score se met à jour, et si un match ne peut pas compter, elle dit
  pourquoi. Les couleurs des deux équipes suivent les encres du match.
- « Entre deux maps » se remplit avec ce que SPLATS a vu, puis se corrige quand le match arrive dans ton historique.

NOUVEAU DANS LA 1.9.6
- Lire une vidéo : choisis le fichier sur ton PC, ou glisse-le dans la page. La lecture part avec la vidéo, depuis le début, et SPLATS dit
  la map, le mode et les huit armes dès les premières secondes. Un montage ou un enregistrement coupé se lit morceau par morceau (45 secondes
  au moins d'un même match), avec des chiffres sur ce qui a été vu. Les dossiers restent là pour qui les préfère.
- Le plan ne clignote plus. SPLATS suit celui qui filme au mouvement de l'image, sans que la map soit ouverte : son trajet, où il passe
  son temps, les morts qui arrivent toujours au même endroit. C'est une estimation (une ligne du stand environ), et après un grand saut
  SPLATS attend le retour à la base. Les autres joueurs apparaissent là où ils tombent.
- Un match de ton historique : son film est replié, il s'ouvre quand tu cliques dessus.
- Matchs regardés : supprime ceux que tu veux, un par un ou plusieurs à la fois, avec quelques secondes pour annuler.
- Les huit joueurs : leur nom comme le jeu l'écrit, lu sur la map ouverte et sur les bandes d'élimination. SPLATS l'écrit en toutes
  lettres quand il l'a appris dans deux de tes matchs, ou quand tu l'as tapé une fois. Leurs trois bonus principaux aussi, quand la map est ouverte.
- Les spéciaux : celui de chaque arme, nommé sur la frise et dans les situations.
- Les postes : selon l'arme et son kit, comme les joueurs de compétition les jouent, et plus selon la seule portée. Tu peux toujours changer.
- Dix situations de plus : un back qui tombe en premier, un combat pris sans lui, une entrée sans échange, un combat gagné malgré leurs
  spéciaux, un joueur qui tient seul, l'équipe enfermée à la base, une zone gardée, un KO évité, une reprise à plusieurs spéciaux, des
  spéciaux prêts et pas lancés.
- Bilan d'un set regardé : chaque joueur, quelle que soit son arme, et les spéciaux qui vont bien ensemble.
- Régie OBS : « Le match compté tout seul ». SPLATS lit ton jeu dans OBS, remplit la map et le mode, montre qui est en vie et le compteur,
  change d'écran et ajoute le point à la fin. Un clic pour dire « C'est l'inverse » ou « Ne pas compter ». Coupé tant que tu ne l'allumes pas.

NOUVEAU DANS LA 1.9.5
- Tes vidéos : montre à SPLATS le dossier où OBS (ou ta carte d'acquisition) enregistre, dans Réglages, Vidéos. Chaque match retrouve
  la sienne à son heure. Rien n'est copié, rien n'est envoyé.
- Le film du match : SPLATS lit le haut de l'image et compare avec Nintendo. Qui est en vie, qui a son spécial, le compteur, qui porte
  l'objectif, ce qui t'a tué. Tu passes d'un moment à l'autre, tu dessines, tu notes, tu en fais une vidéo.
- À travailler : ce qui a coûté dans le match, avec un conseil selon ton poste (aggro, midline, soutien, back), ce qui a marché, et les
  failles d'en face. D'un match à l'autre, ce qui revient se voit dans Analyse.
- Les autres joueurs : ajoute la vidéo d'un coéquipier, ou le replay du jeu filmé avec OBS. SPLATS la cale sur le même chrono, et tu
  passes d'un regard à l'autre, ou plusieurs côte à côte.
- N'importe quelle vidéo (Analyse, Vidéos) : SPLATS y cherche les matchs, reconnaît les tiens à leurs huit armes, et lit aussi ceux des
  autres. Quand c'est un de tes matchs, son code replay s'affiche à côté.
- Un stream : ouvre un tournoi, une ligue ou un streamer dans ton navigateur et montre sa fenêtre à SPLATS. Il suit les deux équipes,
  tient le score du set et dit ce qui se joue, même quand la caméra change. Pas besoin d'OBS, rien n'est enregistré. Garde un bout de la
  fenêtre du stream visible (entièrement cachée, le navigateur arrête son image), ou sers-toi de la petite fenêtre : les deux équipes
  restent au-dessus du stream, même avec un seul écran.
- Joueurs et équipes : choisis « Un joueur » pour suivre un pro d'un match à l'autre. Compare qui tu veux : un pro, un coéquipier, toi,
  ou deux équipes. SPLATS dit les plus gros écarts, et lequel des deux regarder.
- En direct avec OBS : pendant que tu regardes une rediffusion, le film avance avec l'image. Pendant que tu joues, tout se tait, sur le PC
  comme sur le téléphone. OBS peut garder tes éliminations et tes morts (tampon de rediffusion) : effacées au bout d'un jour, 500 Mo au plus.
- Les plans des 25 maps, pour chaque mode, dessinés par Sunfish (まんぼう), licence CC BY-NC-SA 4.0. Place les huit joueurs, dessine,
  enchaîne les étapes, envoie l'image. À côté d'une vidéo, le plan suit le match, et un moment devient un tableau.
- Maps & modes, Armes : tes résultats par arme et par map dans un tableau. Choisis ton arme pour chaque map, écris une note : SPLATS te les
  rappelle quand la rotation commence.
- Équipe, Préparer un set : SPLATS tire les maps, les coche quand elles sont jouées, et classe celles qui restent. Après le scrim, un
  rapport en image pour le coach, où l'adversaire n'est jamais nommé. Et vos résultats selon la compo d'en face.
- Une seule page Matchs : l'historique et le Match X ensemble. L'image d'un match à envoyer, sans le nom des autres.
- Menu du profil : une icône devant chaque ligne.
NOUVEAU DANS LA 1.9.4
- D'un match à l'autre : dans la page d'un match, les flèches (ou ←/→, ou un glissement du doigt) passent au précédent et au suivant,
  dans la liste d'où tu viens. Le retour te ramène à cette page, à la même hauteur, et plus toujours dans l'Historique.
- Téléphone : le menu est en bas, sous le pouce.
- Petite fenêtre (Sessions) : la rotation, ta session et ton dernier match, par-dessus les autres fenêtres. Tu la poses où tu veux à la
  souris. Trois tailles. Il faut Edge ou Chrome.
- Territoire : le pourcentage de chaque équipe est écrit partout, et la partie Territoire de l'accueil montre ta part moyenne, ton
  record et ta victoire la plus serrée.
- D'où vient ce chiffre : clique sur un win % (accueil, maps, rotations, matchups) et tu vois les matchs derrière, entre combien et
  combien est ton vrai niveau, et ce qu'il manque pour en être sûr.
- « À retenir » n'est plus jamais vide : ce qui tient bon, ce qui baisse doucement, et une chose à essayer.
- Nouveau patch : à l'ouverture, une seule fois, ce qu'il change pour tes armes et pour celles qui te battent, lu sur la page de
  Nintendo. Il reste dans Analyse, Performance, Par patch. Quand SPLATS n'est pas sûr du sens d'un changement, il ne tranche pas.
- Te revoilà : après quelques jours sans jouer, ce qui a changé, comment tu reprends d'habitude, et par quoi recommencer. Il peut te
  prévenir quand la rotation commence.
- Premier soir : dès la première synchro, trois choses que Nintendo ne te dit pas.
- Équipe, nouveau départ : SPLATS reconnaît tes équipes dans tes scrims, aux joueurs et aux pseudos, et remarque un changement de nom, des
  arrivées et des départs. Il te propose d'ouvrir une nouvelle page : le passé garde la sienne. C'est toi qui décides. Tu peux aussi le
  faire toi-même, à la date de ton choix.
- Équipe, Roster : « avec / sans » compare l'équipe avec un joueur et sans lui, et tu peux le mettre à l'essai. Rien n'en part sur Discord.
- Équipe, Compos : « Qui avec qui », ce que chaque paire gagne ensemble.
- Analyse, Performance : « Moi ou eux ? », ce qui change dans tes défaites, chez toi et chez tes alliés.
- Match X, duo : un défi à deux, chacun contre sa propre moyenne, sur 15 matchs. Rien à installer pour ton partenaire.
- Rapatrier un ancien historique (Réglages, Sauvegarde) : donne les fichiers de stat.ink, s3s, s3si.ts, nxapi ou ikaWidget, SPLATS y
  retrouve tes matchs, sans doublon. Et ça s'annule.
- Changer de PC : le nouveau affiche un code, l'ancien lui envoie tout, par ta box et chiffré. Ton compte Nintendo est à reconnecter.
- « Un truc cloche ? », dans la bulle de l'IA : un message prêt à coller sur Discord, sans ton pseudo ni tes matchs.
- Gros historique : les pages s'ouvrent bien plus vite. Avec 20 000 matchs, l'accueil passe de 14 à moins de 4 secondes, et les
  autres pages, qui en demandaient 5 à 17, s'ouvrent en moins de 3.
- Chacun son jeu : si tu ne joues qu'en Territoire, les Rotations s'ouvrent en Territoire ; si tu ne fais que des scrims, les pages
  restent sur Privées et l'accueil montre tes derniers matchs.
- Fenêtre sur une moitié d'écran : le bouton Territoire de l'accueil n'est plus coupé, le tableau des builds et « À retenir » tiennent.
- Téléphone : l'horloge et les courbes de Fatigue et tilt se lisent, et les petits liens répondent mieux au doigt.
- Matchups : la ligne de ta moyenne a sa légende au-dessus du graphique, elle était cachée par les armes.
- Discord : toute la carte d'une fonction est cliquable, plus seulement son titre.
- « Changer ce défi » n'apparaît que s'il y a un autre défi à te proposer.
- Le russe et le coréen gardent le même ton partout.

NOUVEAU DANS LA 1.9.3
- Une bulle de conversation, en bas à droite, quand ton IA est réglée (Réglages > La voix > Avec une IA). Tu lui parles comme à
  un coéquipier : elle voit la page ouverte, lit les autres pages, compte et compare tes matchs, ouvre ce que tu demandes, et se
  souvient de la conversation jusqu'à ce que tu fermes SPLATS. Rien n'en est gardé sur le PC.
- Tu changes de modèle en haut de la bulle, et tu peux passer d'un fournisseur à l'autre : chaque clé reste à sa place. Avec
  Ollama sur ton PC, c'est gratuit et rien ne sort.
- Ses chiffres viennent toujours de SPLATS : un nombre que SPLATS n'a pas donné n'est pas affiché, et « Ce qu'il a regardé »
  montre d'où vient la réponse. Les pseudos ne partent jamais, ni les pages Réglages, Discord et OBS.
- La bulle s'éteint dans les réglages de l'IA. Pas d'IA : pas de bulle, et SPLATS répond toujours dans la recherche.
- Ton propre bot Discord : clique sur ta photo, puis Discord. SPLATS t'explique comment le créer en trois étapes, gratuitement.
  Il est en ligne tant que SPLATS tourne sur ton PC. Chaque partie se règle à part, avec l'aperçu du message.
- Solo ou en équipe, à choisir pour chaque serveur. En solo : ta session en direct puis son récap, les rotations avec tes %,
  tes exploits, ton bilan de la semaine, les commandes (/rotation, /stats, /arme, /map, /session, et /splats pour lui poser une
  question), le mot de bienvenue, les rôles à prendre avec une réaction, tes propres messages à l'heure choisie.
- En équipe, il y a en plus les scrims (chacun réagit pour dire s'il vient, le bot rappelle l'heure), les sondages et les
  résultats, avec les codes replay. Un code arrive quand tu mets le replay en ligne depuis le jeu : SPLATS
  l'ajoute alors au message. La commande /replays redonne ceux du dernier set.
- PC éteint : le bot dort aussi. À son retour, il relit les réactions, salue les nouveaux et envoie les résultats qui attendaient.
- Les sondages sont ceux de Discord. Celui des dispos part par exemple chaque dimanche soir : SPLATS écrit les dates, annonce le
  créneau où vous êtes assez, et relance ceux du rôle qui n'ont pas voté. Tu peux aussi écrire ta question et tes réponses, à
  choix unique ou multiple, une fois, chaque jour, chaque semaine, toutes les deux semaines ou chaque mois.
- Plusieurs rosters sur le serveur : chacun a son salon, ses joueurs et ses capitaines, et reçoit ses scrims et ses sondages. Les
  capitaines n'ont pas besoin de SPLATS : /prevoir, /annuler, /score et /sondage, depuis Discord, pour leur roster seulement.
- La page Sondages montre qui a voté quoi. SPLATS ne garde que la semaine en cours : les votes d'avant sont effacés du PC.
- Le jeton du bot reste sur ton PC, chiffré : ni dans les sauvegardes, ni sur ton téléphone. Ne le donne à personne.
- Couleurs des win % : vert dès 50 %, orange de 40 à 49 %, rouge en dessous, sur toutes les pages qui les colorent. Avant, la
  couleur suivait ta moyenne : 50 % pouvait passer du mauvais côté. Les palettes menthe et daltonien ont leurs trois couleurs.
- « Sûr » est bien plus strict : 30 matchs au moins, et SPLATS tient compte du nombre de maps et d'armes qu'il compare. Avec
  l'ancienne règle, un joueur à 50 % partout voyait quand même plusieurs écarts « sûrs », par hasard. Tu verras donc moins de
  « sûr », mais tu peux t'y fier. De 10 à 29 matchs, un écart est une « tendance », en couleur pâle.
- Avant et après un repère, avec et sans un essai : les deux côtés comptent dans le calcul, plus seulement le second.
- Ses conseils : quand un chiffre remonte, SPLATS le dit sans s'en attribuer le mérite.
- Facteurs de victoire : ce qui va avec tes victoires, sans prétendre que c'en est la cause.
- Quand Nintendo met SplatNet à jour, SPLATS relit lui-même ce qui a changé et continue de récupérer tes matchs. S'il n'y arrive
  pas, le bandeau te le dit clairement, au lieu de parler d'un problème de réseau.
- Le menu de ta photo : « Mon profil » ressort, plus grand et plus gras que le reste.
- Correction : avec une IA, l'assistant oubliait certaines demandes (ouvrir une page, lancer une pause, se taire).
- Correction : le bouton choisi (Cartes, Tableau, Contre, Avec...) perdait son texte quand la souris était dessus.
- Sécurité : ta connexion Nintendo, ta clé d'IA, le mot de passe d'OBS, le lien Discord et la clé du téléphone sont maintenant
  chiffrés sur ton PC, avec la protection de Windows. Copiés ailleurs, ces fichiers ne servent à rien.
- La conversion se fait toute seule au premier démarrage : rien à refaire, rien à retaper.
- Si tu copies le dossier de données sur un autre PC, tes matchs suivent, mais il faut te reconnecter à Nintendo.
- Quand les matchs n'arrivent plus, SPLATS dit enfin pourquoi : ta connexion internet, Nintendo, nxapi (le service qui signe les
  connexions), ta connexion Nintendo expirée, ou SplatNet qui a changé. Avant, une panne de nxapi demandait de se reconnecter pour rien.
  « Comprendre » ouvre une page qui montre qui répond, ce qui est à l'abri, et prépare un message pour demander de l'aide.
- Première ouverture : un dessin montre le clic droit à faire, le lien est vérifié dès que tu le colles, et la dernière étape propose
  trois pages selon ce que tu joues.
- Les pages s'ouvrent sur le mode que tu joues le plus, et plus toujours sur Match X.
- Une nouvelle version est proposée même pendant une panne : elle peut être la réparation.
- Après une mise à jour du jeu, les nouvelles armes, maps, badges et effets sont relus dans la journée, et non plus dans la semaine.
  Les patchs sortis pendant que SPLATS était éteint, ou avant son installation, s'ajoutent tout seuls avec leur date.

NOUVEAU DANS LA 1.9.2
- L'assistant : pose-lui n'importe quelle question, à la voix ou par écrit. Il lit toutes les pages, jusqu'aux petits chiffres,
  et calcule sur tes matchs : « combien de morts en moyenne en Tour avec le Calibre 2000 ? », « et en Zones ? », « pourquoi ? ».
  Dis-le comme tu veux, dans les onze langues de l'interface. À l'écrit, les fautes de frappe passent, et les noms anglais du
  jeu aussi (« .52 Gal »).
- Il coache : un conseil tiré de tes matchs, ou de ce que font les joueurs expérimentés, avec sa réponse. Il regarde plus tard
  si le conseil a servi. « Coache-moi » pour faire le point, ou « comment battre un fusil ? », « comment on joue en Tour ? ».
  Dans Réglages, La voix, Ses conseils : souvent, de temps en temps, ou seulement si tu demandes.
- Il pilote SPLATS : « ouvre les builds », « filtre en Palourdes », « cherche Manta Maria » puis « ouvre le premier »,
  « descends », « mets le thème violet ». « Affiche les numéros » pour cliquer à la voix sur tout ce qui est à l'écran.
- Lui écrire, sans micro : Ctrl+K, ta question, Entrée. C'est moins de 1 Mo à télécharger. Lui parler : environ 60 Mo de plus,
  et un petit micro apparaît dans la recherche pour dicter ce que tu cherches.
- Rien de tout ça n'est sur ton PC avant que tu l'installes (Réglages, La voix, Ton assistant), et tout s'enlève d'un clic.
  Le son n'est jamais gardé, et ce que vous vous dites non plus.
- Avec une IA, si tu en as une (facultatif) : OpenAI, Claude, Gemini, Mistral, ou un modèle sur ton PC, avec ta propre clé.
  Des réponses plus variées, et de l'aide quand SPLATS ne comprend pas. Les chiffres viennent toujours de SPLATS, et aucun
  pseudo n'est envoyé. La clé reste sur ce PC, hors des sauvegardes. Limite par mois au choix. Ton fournisseur peut te facturer.
- Jouer sans le son, dans Réglages, Général : malentendant ou sourd, au choix. De grands sous-titres pour tout ce que SPLATS
  dit, même par-dessus une autre fenêtre, le tour de la page qui s'allume en couleur (rien ne clignote), et la vibration du
  téléphone (Android).
- Badges du jeu : en images, ceux qui te manquent aussi. Passe dessus pour voir ce qu'il faut faire, ou demande-le :
  « comment avoir le badge top 3000 ? ».
- Badges du Match X : un palier que tu as dans une division n'est plus proposé dans l'autre, les suivants le restent.

NOUVEAU DANS LA 1.9.1
- La page Succès a six onglets : Cette semaine, Saison, Maîtrise, Badges du jeu, Tous les succès, Records.
- Cette semaine : trois défis chaque lundi, tirés de tes propres matchs (ta map la plus dure, un cran au-dessus
  d'habitude, un changement). Un défi par semaine se change. Une semaine ratée n'efface rien.
- Saison : 30 succès qui repartent de zéro à chaque saison X. Le badge gagné (bronze, argent, or) reste dans ton Profil,
  et tes saisons passées sont comptées sur les matchs que SPLATS a gardés.
- Maîtrise : un rang pour chaque arme (tes victoires depuis le début du jeu) et pour chaque map dans chaque mode.
- Badges du jeu : ceux que tu as, ceux qui te manquent, et les plus proches. La liste se télécharge avec les noms du jeu.
- 12 succès de plus, sur les badges du jeu et les étoiles de tes armes : 212 en tout.
- Sessions, pronostic : combien de tes 10 prochains matchs SPLATS te voit gagner, et le score entre toi et lui.
- Match X, ton fantôme : ton XP face à la tienne de la saison passée, au même jour.
- Bilan du dimanche soir : ta semaine en une notification, à 20 h, jamais pendant une session. À couper dans Réglages.
- La voix : ton PC te dit une phrase entre deux matchs, comme un pote à côté de toi. Coupée au départ. Elle a plusieurs
  façons de dire chaque chose, et un ton qui suit : content quand tu gagnes, plus doux quand tu perds.
  Dans Réglages, La voix : la voix, la vitesse, le volume, ses sujets, combien de phrases, et les heures où elle se tait.
  Les voix naturelles de Microsoft Edge parlent tant que la fenêtre SPLATS est ouverte (la phrase passe par Microsoft) ;
  celles de Windows parlent même fenêtre fermée.
- Lui parler : dis « Splats », puis ta question, sans lâcher la manette, et ton PC te répond à voix haute. La map qui vient,
  ton XP, ta session, pourquoi tu perds, un conseil, un défi, une note pour plus tard, une pause minutée... Tu peux enchaîner
  sans redire son nom (« et en Zones ? », « un autre »).
  Coupé au départ, dans Réglages, La voix, et rien ne peut écouter avant que tu l'installes : SPLATS télécharge alors de
  quoi comprendre ta langue (environ 60 Mo), et tu peux tout désinstaller. Le son reste sur ton PC, ni gardé, ni envoyé.
  Le micro se coupe tout seul quand tu es en vocal (Discord, TeamSpeak, navigateur) ou en live (OBS, Streamlabs), puis
  revient. Tu le coupes quand tu veux : un raccourci au choix, l'icône près de l'horloge, ou « arrête d'écouter ».
${DISCORD_APP_ID ? `- Statut Discord : tes amis voient le mode, le score du set et l'XP de ta session sous ton pseudo. Coupé au départ, dans
  Réglages, Discord et OBS. Pas de mot de passe : SPLATS passe par l'appli Discord de ton PC. Rien pendant tes matchs privés.
` : ""}
NOUVEAU DANS LA 1.9.0
- Succès : 200 à débloquer, 50 par rang (bronze, argent, or, diamant), en 9 familles, dont 12 secrets. Chaque badge
  affiche son chiffre à battre, et son contour se remplit à mesure que tu avances.
- Ce que tu as déjà fait compte : tes matchs gardés par SPLATS, et ce que Nintendo sait depuis le début du jeu
  (victoires par arme, rang max, XP max).
- Un son quand tu débloques un succès, joué par le PC même fenêtre fermée. Il monte avec le rang. À couper ou à tester
  dans Réglages, Sessions.
- Pas de spam : à la première synchro, après une longue absence ou une sauvegarde restaurée, un seul message dans SPLATS,
  sans son. Et jamais plus d'une notification par match.
- Profil : les succès prennent la place des records. Les 4 plus proches, les 8 derniers, et un bouton vers la page
  entière. Tes records sont sur cette page, dans leur onglet.
- Profil : ton XP max dans chaque mode, selon Nintendo, depuis le début du jeu, avec sa date.
- Une image à partager pour chaque succès débloqué : clique dessus.
- Régie OBS, stream solo : le succès s'affiche aussi à l'écran (à couper dans Apparence).
- Correction, Régie OBS, Apparence : le bouton qui montre ton stuff affichait un nom technique.

NOUVEAU DANS LA 1.8.0
- Régie OBS, streamer en spectateur : dans Préparer, dis si tu joues ou si tu regardes la room. SPLATS n'attend plus
  des matchs que Nintendo ne te donne pas.
- Le résultat vient d'un joueur : il ouvre son match privé dans son SPLATS et clique sur « Copier pour le caster ». Tu
  colles le texte dans la Régie (Ctrl+V n'importe où) : le score, la map et les huit joueurs se remplissent.
- Tout un scrim d'un coup : le même bouton est sur la page du set, dans Équipe.
- Si SPLATS ne sait pas qui est dans quelle équipe, il te le demande une fois par set.
- Si Nintendo liste quand même le match d'une room que tu regardes, il remplit le set tout seul, et ne compte jamais dans
  tes stats.

NOUVEAU DANS LA 1.7.1
- Correction, écran d'OBS : après une mise à jour de SPLATS, OBS gardait l'écran de la version d'avant (fond noir, stuff
  en texte coupé). L'écran, l'ancien overlay et le panneau dans OBS se rechargent maintenant tout seuls.
- Cette fois encore : si OBS est relié, SPLATS actualise l'écran lui-même. Sinon, dans OBS, clique sur la source SPLATS
  puis sur Actualiser, ou ferme et rouvre OBS. La Régie te le dit tant que ce n'est pas fait.
- Correction, écran d'OBS : en haut de l'image, le stuff, les phrases et la barre du stream solo ne couvrent plus les
  icônes des joueurs, le chrono, les compteurs ni la jauge de spécial. Ils se placent juste en dessous.
- SPLATS.exe et l'installateur affichent le bon numéro de version dans Windows.
- Sécurité : chaque outil et chaque module qui sert à fabriquer SPLATS est fixé et contrôlé à chaque version.

NOUVEAU DANS LA 1.7.0
- Correction, Régie OBS et Préparer un set : la liste des maps mélangeait celles de Salmon Run (maps en double,
  « Plusieurs sites »). Il reste les 25 maps, une fois chacune, et chacune a sa photo, même jamais jouée. Un ancien
  choix qui pointait vers Salmon Run est remis sur la bonne map.
- Correction, écran d'OBS : avec OBS 28 à 30, le fond des écrans pleins (début, entre deux maps, pause, fin) pouvait
  manquer et laisser voir le jeu.
- Régie en onglets : En direct, Préparer, Apparence, OBS. Tout s'enregistre au fur et à mesure.
- Préparer : les maps se choisissent en images, l'une après l'autre ; couleurs prêtes à l'emploi, logo, équipes.
- Apparence : chaque écran en grand sans passer à l'antenne, trois styles de score (en bloc, de chaque côté, mini).
- Écrans refaits avec la photo des maps, le vainqueur de chaque map à sa couleur, et le tableau des huit joueurs.
- Écran Équipes (touche 6) : les quatre joueurs de chaque côté, leurs armes et leurs moyennes, pris dans tes scrims.
- Cache (touche 7) : couvre le jeu pendant la recherche, le choix d'arme ou le mot de passe du salon.
- Inverser les côtés (touche X) ou les couleurs, quand la caméra spectateur retourne l'affichage du jeu.
- Mon stuff à l'écran : ton arme et tes bonus du dernier match, ou la même chose à coller dans le chat.
- Stream solo : le set X ou la Série en cours dans la barre, les maps du moment sur les écrans d'attente.
- La Régie dans OBS : un panneau à ajouter une fois (OBS 31 ou plus récent). Un compte @ pour chaque caster.

NOUVEAU DANS LA 1.6.0
- Régie OBS, dans le menu de ta photo de profil : tout ton stream depuis une page. Prépare un set (équipes, couleurs,
  logos, maps, casters), passe à l'antenne, donne les maps. Tes matchs privés remplissent le set tout seuls, avec le
  tableau des huit joueurs entre deux maps.
- Un seul écran à ajouter dans OBS : score, casters, début, pause, fin, compte à rebours. Il ne couvre jamais le
  chrono ni les joueurs du jeu.
- À dire maintenant : des phrases prêtes pour le caster (balle de set, bilan sur la map, meilleur joueur, changement
  d'arme...), à afficher d'un clic. SPLATS dit quand un chiffre n'est pas encore sûr.
- OBS relié (OBS 28 ou plus récent) : l'écran ajouté en un clic, les scènes d'OBS qui suivent celles de SPLATS et
  l'inverse (Stream Deck compris), le ralenti des dernières secondes, l'enregistrement et le direct.
- Chapitres : le début, chaque map et tes moments forts notés au temps de ta vidéo, à coller dans YouTube.
- Stream solo : une barre discrète (session, XP, objectif, dernier match) et une carte après chaque match.
- Le téléphone peut servir de télécommande pour la régie, si tu l'autorises sur le PC.
- Couleurs : quatre fonds de plus (noir profond, bleu nuit, vert abysse, bordeaux), le noir reste celui de départ. Et
  les couleurs de victoire et de défaite se choisissent, avec une paire pour les daltoniens.

NOUVEAU DANS LA 1.5.0
- Revue de match, mort par mort : tu regardes ton replay sur la Switch, et sur la page SPLATS (PC ou téléphone) tu
  touches ce qui t'a tué à chaque mort : mal placé, duel perdu, pris à revers, spécial adverse, seul contre deux,
  trop pressé. SPLATS ne voit pas la vidéo, il compte : au bout de 10 matchs, la cause qui revient le plus. Dans
  Analyse, Revue, depuis un match ou depuis une session. Ta consigne revient en notification au début de la session.
- Repères : ajoute à la main ce que tu changes (sensi, manette, connexion…) dans Analyse, Performance. Ton win %
  avant et après chaque repère, et si l'écart est sûr.
- Essai : dis ce que tu testes dans Sessions, un seul petit réglage. Tes matchs sont marqués tout seuls, et la
  comparaison avec et sans dit combien de matchs il manque pour être sûr.
- Équipe, Préparer un set : les maps du tournoi, ton bilan sur chacune, quoi demander ou éviter, ce que joue
  l'adversaire, et une feuille à copier.
- Matchups, bien plus court : la carte, le détail d'une arme, et tout le reste rangé à côté, une ligne par sujet
  avec son chiffre.
- Sur téléphone, les filtres tiennent sur une ligne et s'ouvrent dans un volet.
- Nouveautés : après une mise à jour, les changements en images, avec avant et maintenant. À revoir dans Réglages,
  Mises à jour.
- Le téléphone peut maintenant enregistrer une chose, la revue d'un match. Tout le reste s'y lit seulement.
- Corrigé : l'en-tête passait sur deux lignes vers 1000 px de large.

NOUVEAU DANS LA 1.4.0
- Match : la page devient un duel. Une bande d'encre partagée selon le score, pourquoi ce match, puis les deux
  équipes face à face sur le chiffre de ton choix (élim. + assists, morts, spéciaux, encrage). Le bouton
  « Ancienne version » remet les tableaux, et ton choix est retenu.
- Session : le fil de la session, tes victoires moins tes défaites match après match, avec les pauses, les modes et
  les séries ; « Ce qui a compté », tes objectifs en barres, et les matchs à revoir.
- Match X : quatre jauges qui choisissent le mode, du départ de la saison à ton objectif. La courbe a un point par
  set, la liste montre chaque set avec ses matchs, et « Ce que vaut un set » se lit en barres.
- Maps & modes : une carte par map avec un réservoir par mode, rangées en « Tes terrains » et « À travailler ».
  Le tableau d'avant reste à un clic.
- Analyse, Performance : tout sur un écran, une tuile par question avec sa réponse ; un clic ouvre l'analyse
  complète. Nouveau : le moment où tu prends les KO.
- Analyse, Matchups : la carte des armes. En dehors de la bande grise, c'est sûr ; dedans, le hasard suffit. Touche
  une arme pour son détail par mode et par map, contre toi ou avec toi.
- Bilans : la saison entière, un carré par jour, plus grand quand tu joues plus.
- Profil : nouvelle disposition, Best Nine en 3 par 3, records battus ces 7 derniers jours en vert.
- Équipe : chaque set avec une case par match, le pool de maps, et quoi demander ou éviter.
- Une seule barre de filtres sur Analyse, Historique et Maps, à la couleur du mode choisi. Elle s'adapte : Series ou
  Open en Anarchie, Territoire ou Festival, et le choix d'un mode de jeu là où il y en a plusieurs.
- Ctrl+K cherche partout : armes, maps, joueurs, pages, réglages. Sur téléphone, c'est dans le menu.
- Réglages : une rubrique à la fois, et une recherche.
- Après une série de défaites, un écran de pause se vide en 5 minutes. Un bouton le ferme, et il se coupe dans
  Réglages, Sessions et alertes.
- Chargement, pages vides et erreurs plus clairs ; si SPLATS ne répond plus, la page réessaie toute seule.
- Corrigé : les chiffres des courbes ne sont plus traversés par la ligne et restent lisibles sur téléphone, le
  vide sous les onglets de Match X, « 1 sessions », le décor des événements coupé sur grand écran, et le filtre par
  arme qui manquait sur téléphone.

NOUVEAU DANS LA 1.3.30
- Analyse, Tendance : le graphique redevient comme avant, sans la bande olive que la 1.3.28 avait fait apparaître
  par erreur. La marge des derniers matchs reste écrite à côté de ton win %.
- Tendance suit aussi l'arme choisie en haut d'Analyse : sans arme, rien ne change ; avec une arme, la courbe
  et la moyenne de la saison ne prennent que ses matchs.

NOUVEAU DANS LA 1.3.29
- Les heures s'écrivent comme dans ton pays, selon la langue choisie dans les Réglages (au départ celle de ton
  navigateur) : 23 h 30 en français, 11:30 PM en anglais des États-Unis, 23:30 au Royaume-Uni, 23 Uhr en allemand…
- Partout : rotations, historique, sessions, horloge d'encre, mises à jour, et le récap Discord.
- Accueil : la vague des boutons de mode bouge de nouveau (la 1.3.28 l'avait figée).

NOUVEAU DANS LA 1.3.28
- Sessions, Fatigue et tilt refait autour d'une horloge d'encre : 24 réservoirs, un par heure. L'encre monte avec
  ton win % à cette heure, sa surface ondule, et les heures sûres brillent.
- Le centre de l'horloge affiche l'heure que tu survoles ou touches, sur l'horloge ou dans la liste à côté ; sinon
  ta meilleure heure sûre, ou ta moyenne. « Autres heures » éclaire d'un coup les heures de moins de 10 matchs.
- Un bandeau « Sûr » en haut de la carte reprend tout ce qui est sûr : heures, jours, session, défaites, repos.
- Au fil de la session devient une courbe avec sa marge, les défaites juste avant des colonnes, les jours et les
  jours sans jouer des tuiles. Chaque chiffre garde son nombre de matchs.
- Sur téléphone tout s'empile et l'horloge reste lisible ; les animations s'arrêtent si ton système les coupe.

NOUVEAU DANS LA 1.3.27
- Sessions, Fatigue et tilt refait : les couleurs reviennent. Vert au-dessus de ta moyenne, orange en dessous,
  en couleur pleine quand l'écart est sûr et en pâle quand il ne l'est pas encore ; gris sous 10 matchs.
- Deux colonnes : « Ta session » (au fil de la session, défaites juste avant, relance ou pause, jours sans jouer)
  et « Quand tu joues » (heure, jour). Chaque bloc dit ce qu'il mesure, et ce qui est sûr s'écrit en une ligne
  en haut du bloc (ton meilleur et ton pire créneau, par exemple).
- « Au fil de la session » remplace les 11 lignes du rang du match : match 1, 2–3, 4–6, 7–10, 11 et plus.
- Selon l'heure : de la journée à la nuit (23 h puis 0 h), les heures de moins de 10 matchs regroupées.
- L'effet d'une pause après une défaite dit maintenant s'il est sûr ou pas encore.

NOUVEAU DANS LA 1.3.26
- Sessions : jusqu'à 3 objectifs en même temps (un par stat). Ajoute-les en un clic, change la cible sur place :
  tout est enregistré dès que tu modifies. L'accueil les suit sur une seule ligne, le bilan dit combien sont tenus.
- Les objectifs se comptent maintenant par match, ce que tu peux compter en jouant, au lieu de par 3 minutes.
  Les anciens objectifs restent comptés comme avant sur tes sessions passées.

NOUVEAU DANS LA 1.3.25
- Analyse, nouvel onglet « À retenir » en premier : les 3 choses qui comptent en ce moment avec tes filtres,
  prises dans toutes tes analyses (maps, armes en face, sessions, build en essai). Chacune dit combien de
  victoires elle t'a fait gagner ou perdre, si c'est sûr, et t'emmène là où c'est expliqué. En dessous,
  « Bientôt » : ce qui se débloque et dans combien de matchs.
- Analyse : les onglets ont la forme de ceux de Match X, pour ne plus les confondre avec les filtres. Un point
  sur À retenir quand il y a du neuf. L'Analyse rouvre sur le dernier onglet utilisé.
- Sur téléphone, les onglets d'Analyse et de Match X passent en 2 × 2 au lieu de déborder.
- La même façon de dire « c'est sûr » partout, comme dans Builds : un win % n'est en couleur que quand son
  écart avec ta moyenne est sûr ; moins de 10 matchs, il reste petit et gris. Matchups, Performance, Fatigue et
  tilt, conseils de rotation et Tendance parlent maintenant avec les mêmes mots (sûr, pas encore sûr, comme
  d'habitude) ; sur Maps & modes, un contour marque les cases dont l'écart est sûr.
- « 1 match » au lieu de « 1 matchs ».

NOUVEAU DANS LA 1.3.24
- Builds revu de A à Z : « Par build » ou « Arme contre arme » en haut, puis tes armes avec leur nombre de
  matchs (une recherche pour les autres, limitée aux armes qui ont des matchs avec ces filtres). Une seule arme
  apparaît choisie (avant, deux pouvaient l'être).
- Builds, A contre B prêt tout de suite : ton build habituel contre celui que tu portes en ce moment (ou le
  suivant), avec des boutons A et B colorés sur chaque ligne et « Inverser ». Repères « Habituel » et « En ce
  moment » sur les builds ; tous les bonus visibles (plus de « +1 »), les secondaires en plus petit.
- Builds, des chiffres plus lisibles : une stat n'est colorée, avec son écart, que quand la différence est sûre
  (fini les « ≈ ta moyenne » partout) ; « rien à comparer » au lieu de « pas encore sûr » pour un build qui n'a
  rien en face ; les matchs dépliés donnent la map.
- Builds, essai en cours : les trois stats et le bilan, et un bouton « Comparer avec ton build habituel ».
- Builds, courbe en pleine largeur avec les dates et la ligne zéro ; « Voir ce build » fait clignoter sa ligne ;
  la bande se parcourt aussi au clavier.
- Builds, autres joueurs de ton arme : ta ligne « Toi » en premier, « ton build » pour le groupe qui porte le
  tien, et la colonne « Part ». Les bonus impossibles à mesurer tiennent en une ligne.
- Builds : « Comment lire ? » se replie (et reste replié) ; un clic ne recharge plus toute la page ; pour une
  arme sans match avec ces filtres, un bouton ouvre tous les modes et toutes les saisons.

NOUVEAU DANS LA 1.3.23
- Correction, Builds : une arme choisie par la recherche sans match pour le mode, la saison ou le patch choisis
  restait remplacée par ton arme la plus jouée (les stats ne changeaient pas). Builds le dit maintenant, et
  propose d'élargir les filtres.

NOUVEAU DANS LA 1.3.22
- Builds, courbe en Anarchie : ton bilan cumulé de l'historique (+1 par victoire, −1 par défaite, Série et Open
  ensemble) au lieu des puissances Série et Open.
- Builds, survol de la bande : la fiche du build reste affichée quand tu vas dessus, pour cliquer sur « Voir ce
  build ». Un clic sur un morceau l'épingle (re-clic ou Échap pour la fermer).

NOUVEAU DANS LA 1.3.21
- Builds, la courbe sous la bande des builds suit le mode choisi en haut de l'Analyse : en Match X l'XP de la
  règle, en Anarchie ta puissance d'arme Série ou ta puissance Open (au choix dans la carte), et sur Tout ton
  bilan cumulé (+1 par victoire, −1 par défaite) sur le Match X et l'Anarchie, sans Territoire ni Privées.

NOUVEAU DANS LA 1.3.20
- Analyse : le Labo devient « Builds », centré sur une arme (tes 3 armes les plus jouées en un clic, les autres
  par la recherche). Chaque build a ses spéciaux, morts et encrage à la minute comparés à ta moyenne avec
  l'arme, et son win % avec sa marge : « pas encore sûr » tant que l'écart peut venir du hasard. Les builds qui
  ne diffèrent que d'un bonus secondaire sont regroupés, et « Voir les matchs » ouvre leurs dernières parties.
- Builds, A contre B : seuls les bonus qui changent, l'effet sur chaque stat (« sûr » ou « pas de différence »),
  le win %, le détail par règle et une phrase de lecture.
- Builds, essai en cours : quand tu portes un nouveau build, SPLATS le suit contre ton build habituel jusqu'à
  30 matchs (« déjà visible », « à confirmer », « trop tôt pour juger »). Rappel dans la carte de session de
  l'accueil et sur la page de la session où il a commencé.
- Builds, les autres joueurs de ton arme dans tes lobbys : leurs builds les plus portés, le tien encadré, et
  tes stats face au plus porté. L'effet de chaque bonus chez toi (+10 points), quand tu l'as assez fait varier.
- Builds, courbe d'XP : une bande sous la courbe montre le build porté (5 couleurs au plus, les essais de moins
  de 5 matchs fondus), survol pour le détail, clic dans la légende pour isoler un build, par saison, mois ou
  100 derniers matchs.
- Builds, Arme contre arme : tes armes comparées de la même façon (le Calibre 2000 contre le chic, par exemple).
- Accès directs : « Voir ce build » sur ta ligne d'un match, « Tes builds avec cette arme » sur la fiche d'arme.

NOUVEAU DANS LA 1.3.19
- Accueil : au clic sur un mode, l'encre monte jusqu'en haut de la carte (et l'ancienne se vide) avant que la page
  change, et la couleur du fond glisse vers celle du nouveau mode. Avant, la page changeait d'un coup.
- Accueil : les maps de la prochaine rotation ont le même filtre que celles de la rotation en cours (floutées sous
  un voile sombre).

NOUVEAU DANS LA 1.3.18
- Nouveau thème noir par défaut : il fait ressortir les couleurs des modes. Le violet d'avant reste disponible dans
  Réglages > Général > Thème.
- Accueil : les modes deviennent des cartes avec leurs nouveaux logos. L'encre de la couleur du mode monte quand tu
  passes dessus et remplit la carte choisie. Le mode Privées quitte l'accueil (il reste dans Équipe, l'historique
  et l'analyse).
- Accueil : à côté des modes, la prochaine rotation du mode choisi, avec ton win % sur ses maps. La ligne des
  horaires de la rotation passe dans la police de SPLATS, à la couleur du mode.
- Thèmes d'événement : la semaine avant Noël, le Nouvel An, Halloween, le Nouvel An lunaire et la Saint-Valentin
  (selon le pays de ton PC), et pendant les festivals aux couleurs des équipes : un liseré, un petit décor en haut
  des pages et un compte à rebours dans le bandeau. Désactivable dans Réglages > Général.

NOUVEAU DANS LA 1.3.17
- Couronnes du Top 500 : un badge par division (orange pour OculR, vert pour Cubic) à la place de la couronne et
  du logo du jeu, sur les matchs, les fiches joueur et dans Analyse.
- Couronnes du Top 500 : un joueur du Top 500 de la saison (d'après le classement que SPLATS lit chaque jour) a
  son badge et son rang sur le match et sur sa fiche, même quand le jeu n'affichait pas sa couronne.
- Fiche joueur : la bannière reprend sa taille (elle était réduite à presque rien depuis la 1.3.15), et tous vos
  matchs ensemble, par pages de 10, 20 ou 50.
- Téléphone : le lien ouvert depuis l'appareil photo (QR code) ou une autre appli ouvre bien SPLATS. Avant, la page
  refusait l'accès juste après (il fallait recharger).
- Réglages : sur deux colonnes sur PC (près de deux fois moins à faire défiler), et des interrupteurs pour ce qui
  s'active ou se coupe.

NOUVEAU DANS LA 1.3.16
- Téléphone : dans Réglages > Téléphone, le lien s'affiche aussi en QR code. Scanne-le avec l'appareil photo du
  téléphone (même wifi que le PC) : plus besoin de t'envoyer le lien.
- Nouveau logo : dans la barre du haut, à l'accueil, sur les images de récap, l'icône de SPLATS (barre des tâches,
  près de l'horloge) et l'installateur. Et un nouveau visuel sur l'écran de bienvenue.
- Connexion : un bouton « Retour » à chaque étape. En ajoutant un compte, il te ramène dans SPLATS (avant, il
  fallait quitter).
- Analyse > Matchups > Composition : deux fois moins haute (trois tableaux par ligne, un chiffre par ligne, les
  spéciales sur deux colonnes). Accueil : plus de bande vide dans la carte de la rotation.

NOUVEAU DANS LA 1.3.15
- Couronnes du Top 500 : les joueurs qui portent la couronne dans le jeu l'ont aussi dans SPLATS, sur le match et
  sur leur fiche, avec leur division (OculR ou Cubic, avec son logo) et leur meilleur rang, par exemple
  « Cubic · n°37 Zones ». SplatNet indique la couronne pour chaque match : tes anciens matchs sont couverts aussi.
- Analyse > Matchups : tes résultats selon le nombre de couronnes en face et dans ton équipe, et les joueurs
  couronnés que tu croises.
- Pourquoi ce match : sur chaque match, une note sur 10 (5 = ton niveau habituel avec cette arme sur cette règle)
  et ce qui l'explique, à durée égale : tes morts, tes spéciaux, l'écart entre les équipes, les couronnes en face.
- Comment tu perds (Analyse) : tes défaites en KO rapide (avant 3 min), KO tardif, serrées ou larges au temps,
  par règle et par map, avec la règle où un type domine.
- Armes en hausse (Analyse > Matchups) : les armes qui gagnent du terrain dans le Top 500 de ta division depuis
  une semaine, avec ton win % contre elles. SPLATS relit ce Top 500 une fois par jour.
- L'effet des pauses (Sessions) : après une défaite, ton win % en relançant direct ou après 5 min de pause ;
  l'alerte stop-loss donne ton chiffre quand la pause t'aide.
- Matchs manqués (Historique) : quand plus de 50 matchs d'un type passent sans synchro, SPLATS le signale.
- Copie hors du PC (Réglages > Sauvegarde) : la sauvegarde de la semaine copiée aussi dans un dossier au choix
  (OneDrive, clé USB), 4 gardées.

NOUVEAU DANS LA 1.3.14
- Installateur : SPLATS-1.3.14-Setup.exe installe SPLATS comme un vrai logiciel, sans droits administrateur
  (menu Démarrer, désinstallation depuis les Paramètres Windows), dans la langue de ton PC. Tes données et ta
  connexion sont gardées ; le zip reste disponible en version portable. Tu viens du zip : installe, puis
  supprime l'ancien dossier, SPLATS reprend tout seul « Lancer avec Windows ».
- Sa propre fenêtre : SPLATS s'ouvre dans une fenêtre à lui, sans onglets ni barre d'adresse (Edge en mode
  application). Réglages > « Ouvrir SPLATS » pour revenir à un onglet du navigateur.

NOUVEAU DANS LA 1.3.13
- Fond aux couleurs du mode : l'accueil prend la couleur du mode choisi (plus claire en haut, la couleur du
  mode plus bas), la page Match X celle du X, la page Séries celle de l'Anarchie, et la page d'un match celle de
  son mode. Les pages qui mélangent les modes (Historique, Rotations, Analyse…) gardent le violet de SPLATS.

NOUVEAU DANS LA 1.3.12
- Accueil : le bouton du mode choisi (Match X, Anarchie, Territoire, Privées) a enfin son cadre à la couleur du
  mode avec un léger halo néon, au lieu d'un cadre blanc. La couleur prévue n'arrivait pas jusqu'au bouton.

NOUVEAU DANS LA 1.3.11
- Points Anarchie calculés, changement de saison automatique : au 1er décembre, mars, juin et septembre
  (1 h à Paris en hiver, 2 h en été), SPLATS applique le reset tout seul. S+10 et plus → S+0, S+0 à S+9 → S,
  en dessous deux rangs sous ton meilleur rang, et 300 pts pour tous. Le rang que SplatNet affiche sur ton
  premier match de la saison passe avant la règle (cas du top X renvoyé en S+0). Tu saisis tes points une
  fois, SPLATS enchaîne les saisons ; un calcul arrêté faute de données repart aussi au reset suivant. Si des
  matchs du début de saison manquent (premier match vu au-dessus de S+0), il s'arrête et le dit au lieu de deviner.
- Points Anarchie calculés, vérification sur SplatNet à chaque match : si SplatNet te fait monter d'un rang que
  le calcul n'avait pas atteint, SPLATS se recale au bas de ce rang (badge « estimé », à quelques points près).
  Si SplatNet montre plusieurs rangs d'écart, ou un rang plus bas, il met le calcul en pause et explique
  pourquoi (matchs manqués ou valeur de départ fausse) au lieu d'afficher un faux total ; il repart seul à ta
  prochaine promotion ou au prochain reset, ou dès que tu corriges ta valeur.
- Points Anarchie calculés, matchs manqués : SplatNet ne garde que tes derniers matchs Anarchie. Si une synchro
  n'en retrouve aucun déjà connu, des matchs ont été perdus entre deux synchros : SPLATS le note et met le calcul
  en pause à cet endroit au lieu de dériver sans rien dire.
- Points Anarchie calculés, réinitialisation de rang du jeu : si ton rang baisse sur SplatNet en pleine saison,
  SPLATS comprend que tu as utilisé la réinitialisation et te demande tes nouveaux points.
- Points Anarchie calculés, projection : « ≈ 3 séries gagnées ou 25 victoires en Open pour S+5 », d'après ce que
  te rapportent tes 10 dernières séries gagnées (coût d'entrée déduit) et tes 30 dernières victoires en Open. Sur
  un rang à promotion, la cible est la série de promotion. Sur l'accueil Anarchie et la page Séries.
- Page Séries (depuis « Historique des séries » de l'accueil Anarchie), nouvelles cartes : courbe des points de
  la saison (changements de rang marqués), objectif de rang (points à prendre, promotions sur le chemin, séries
  gagnées et rythme par jour d'ici la fin de saison), points nets par règle et par arme sur la saison, séries de
  promotion (essais et réussite par rang), saisons passées (rang max, points nets, séries réussies, meilleure
  règle). Sur téléphone, les tableaux passent en blocs, sans glisser de côté.
- Sessions : points Anarchie nets de la session à côté de l'XP (page de la session, bloc session de l'accueil,
  image à partager), marqués « partiel » si SplatNet n'a pas donné les points d'un match.
- Rotations : « Bon créneau pour toi » ou « Créneau difficile pour toi » quand ton % sur les maps de la rotation,
  dans sa règle, s'écarte de ta moyenne dans cette règle (assez de matchs requis), avec le détail sous les maps.
- Objectif de cote X (page XP) : en plus de la barre, « ≈ 4 sets gagnés (+24,8 par set gagné) · ≈ 28 sets à ton
  rythme (56 % gagnés), ≈ 0,4 par jour d'ici la fin de saison », d'après tes derniers sets de la règle. Remplace
  l'estimation en matchs, qui partait d'une autre mesure et pouvait la contredire.
- Correction, points Anarchie calculés : arrivé en haut d'un rang sans match de promotion (S+3 à 1 700 pts),
  SPLATS te passe au rang suivant (S+4) en gardant tes points, comme le jeu. Avant, il restait bloqué et
  t'annonçait à tort que ta saisie ne correspondait pas.

NOUVEAU DANS LA 1.3.10
- Accueil sur PC : les cartes de la rotation en cours ont la même hauteur dans tous les modes (Match X n'est
  plus étiré) ; la carte Saison du Match X est plus compacte.
- Profil et accueil Anarchie : deux colonnes indépendantes, plus de vide entre les blocs (Profil : XP par
  règle puis Trophées | Tes armes puis Arsenal Power ; Anarchie : Rang puis Best Nine | Derniers matchs puis
  Arsenal Power).
- Téléphone, barre du haut : synchro, amis et compte sont à droite, juste avant le burger.
- Téléphone, menus Amis et Compte : centrés sous la barre, la page derrière est floutée, plus rien de coupé.
- Téléphone, page d'un match : une ligne compacte par joueur (sans bannière) ; toucher un joueur ouvre sa fiche
  (bannière, arme avec secondaire et spéciale, ses 3 équipements avec leurs bonus) sur un fond flouté, avec
  « Fermer » et « Voir sa fiche ». Sur PC, le tableau ne change pas.
- Téléphone, Maps & modes : toutes les règles tiennent à l'écran, sans glisser de côté.
- Les fenêtres (fiche joueur, détails) s'ouvrent sur un fond flouté, comme le menu burger.

NOUVEAU DANS LA 1.3.9
- Accueil, carte Anarchie : tes points (calculés) et la barre de progression jusqu'au haut du rang ; si le rang
  calculé ne correspond pas à celui de SplatNet, la carte te propose de corriger ta saisie. Carte moins haute.
- Accueil : seulement la rotation en cours (la suite est dans l'onglet Rotations).
- Profil : le bloc XP par règle n'a plus de partie vide.
- Paramètres > Téléphone : plus de texte « null[object …] » quand l'accès est activé.
- Sur téléphone (720 px et moins) : un menu burger à droite, qui ouvre les pages en plein écran ; la barre du
  haut tient sur une ligne. Sur PC, le menu ne change pas.
- Finitions après une revue de toutes les pages :
  - téléphone : plus aucune page ne glisse de côté (Sessions, Profil, Réglages), plus de cartes de 600 px avec
    du vide, l'historique en liste compacte, une courbe de tendance lisible, les modes de l'accueil en 2 × 2, et
    un bord éclairé sur les tableaux qui défilent ;
  - PC : la barre du haut tient sur une ligne sur un écran de portable (1280 px) ; les listes libellé / valeur
    ne traversent plus l'écran (Matchs décisifs, Médailles, Par patch ; Records en colonnes) ; la rotation de
    l'accueil remplit sa carte ; « Ce que vaut un set X » met le tableau et sa lecture côte à côte.

NOUVEAU DANS LA 1.3.8
- Médailles : leurs noms suivent la langue de l'appli, quelle que soit la langue dans laquelle le match a été
  récupéré, avec les noms officiels du jeu (63 médailles, toutes les langues). Correction en russe : la
  médaille de progression n° 1 et le record de progression ont un nom par mode ; SPLATS prend celui du mode
  du match.
- Analyse > Matchups, carte Composition : ton win % selon la composition des deux équipes, d'après les portées
  du jeu (armes longue portée 20 et plus, courte 12 et moins, chargeur, portée moyenne, armes qui peignent
  beaucoup, spéciales de chaque côté). Jamais les compos exactes ; sous 10 matchs : « pas assez de matchs ».
  Remplace les « lignes arrière » et « ancres ».
- Équipe, onglet Compos : le profil de ton équipe (longues, courtes, chargeur) par map et par mode en scrim,
  avec les résultats.
- Équipe, Roster et Compos : un filtre par mode (Défense de zone, Expédition risquée, etc.) pour voir qui
  joue le mieux où.
- Équipe, Maps & modes : avec une équipe choisie, seulement ses matchs à elle (avant : tous tes privés).
- Page d'un set : les codes replay de ses matchs, avec leur validité, et un bouton « Copier pour Discord »
  (score, maps, stats de ton équipe, codes encore valables) à coller dans votre serveur.
- Bilans du jour, de la semaine et du mois (avant : la semaine seule), chacun comparé à la période d'avant.
  Le bilan du mois a un calendrier : matchs et win % de chaque jour, un clic ouvre les sessions du jour.
- Analyse > Performance : la tendance, ton win % sur les 20 ou 50 derniers matchs, match après match, avec
  sa marge d'incertitude et la moyenne de la saison. Match X, Anarchie et Territoire ne se mélangent pas.
- Anarchie Series (Accueil > carte Anarchie > « Historique des séries ») : chaque série avec son résultat, ses
  points, le passage de rang et le rang après, tels que SplatNet les donne (« — » s'il ne les a pas donnés).
  Rang et points : SplatNet ne donne pas le total, donc SPLATS le CALCULE (c'est indiqué) à partir de ta
  saisie ou d'une série de passage réussie, avec la table de rangs de s3si.ts ; il repart à zéro chaque saison.
- Le menu du haut reste visible quand tu fais défiler la page (sur ordinateur ; sur téléphone il défile, pour
  ne pas cacher un cinquième de l'écran). Le bandeau de Deep Cut, lui, défile avec la page.

NOUVEAU DANS LA 1.3.7
- Retrait : « Matchs punitifs ? » disparaît du détail des sessions. Comparer les stats de tes coéquipiers
  sur quelques défaites ne suffit pas pour juger le matchmaking.
- Forme : chaque match est comparé à tes matchs avec la même arme sur la même règle (dès 15 matchs). En
  dessous, à la moyenne de l'arme corrigée de l'écart de la règle, mesuré sur toutes tes armes. La forme dit
  ce qu'elle mesure : « stats à la minute, jeu d'objectif non mesuré ».
- L'alerte « Moins en réussite » s'appelle maintenant « Stats sous ton habitude ».
- Médailles : le premier KO et les médailles d'objectif (Bazookarpe porté le plus longtemps, progression
  n° 1 en Tour, Palourdes et Bazookarpe, défense de zone n° 1) s'affichent dans le détail d'un match et le
  bilan de session. Analyse > Performance : ton win % quand tu fais le premier KO, et tes
  médailles d'objectif par règle. Aussi pour tes anciens matchs.
- Match X > Saison : « Ce que vaut un set X », l'XP probable pour chaque score de 3-0 à 0-3 d'après tes sets
  au même moment de la saison, et la part de sets à gagner pour monter.
- Profil : choix de ta division (OculR / Cubic) en un clic, à côté de l'XP par règle.
- Codes replay : écrits comme en jeu (RRQA-2HTU-4QWC-73J0) et copiés d'un clic. Historique : une colonne
  Replay et le filtre « Avec code replay » pour les retrouver. Chaque code dit jusqu'à quand il marche :
  30 jours sur les serveurs, et plus du tout après une mise à jour du jeu (un correctif x.y.1 les garde).
  Un code mort est barré.
- Liste des fonctions : « objectif de session » partout.

NOUVEAU DANS LA 1.3.6
- Sessions : la liste se lit par pages de 10, 20 ou 50 (ton choix est retenu), comme l'Historique et les
  sets et adversaires de Mon équipe.
- Sessions : l'objectif de session (ex-objectif de séance) passe dans la carte de droite, avec la durée
  idéale, l'échauffement et tes meilleures heures. Fatigue et tilt prend deux fois moins de place : une ligne
  par barre, les cases de moins de 3 matchs masquées.
- Correctif : la durée de session idéale ne s'affichait jamais quand tes premiers matchs étaient faibles.
  Elle se calcule maintenant après l'échauffement, et dit de combien ton win % baisse ensuite.
- Échauffement plus clair : win % et forme des matchs 1-2 contre la suite. Si tu perds un peu plus au début
  mais joues aussi bien, l'app ne parle plus de démarrage à froid.
- Analyse > Matchups : deux cartes au lieu de quatre (contre ces armes, avec ces armes), triées par pires,
  meilleures ou plus croisées, en couleur par rapport à ton win % global. Toutes les armes y sont, plus
  seulement les 40 les plus croisées.

NOUVEAU DANS LA 1.3.5
- Tridenfer : un jour ordinaire, 3 conversations sur 4 parlent du moment de la journée (matin, midi,
  après-midi, soirée, nuit), 1 sur 10 est « à toute heure », le reste parle du jour ou de la saison.
- Tridenfer : les saisons, la rentrée et le froid de janvier suivent ton pays, d'après le fuseau horaire
  du PC : l'hiver commence le 21 décembre en France, le 1er au Japon, et tout est inversé dans
  l'hémisphère sud (Australie, Argentine...).

NOUVEAU DANS LA 1.3.4
- Correctif : le bouton d'actualisation lance toujours une vraie synchro. Juste après un match, il ne
  faisait qu'une vérification rapide sans rien rafraîchir ; il tourne aussi dès le clic.

NOUVEAU DANS LA 1.3.3
- Son du stop-loss : quand les défaites s'enchaînent, le PC joue un son (même fenêtre fermée), pour
  l'entendre depuis la console. Une fois par série de défaites. Son SPLATS par défaut, ou ton propre
  fichier WAV/MP3 dans les Réglages, avec un bouton Tester. Se coupe dans les Réglages.

NOUVEAU DANS LA 1.3.2
- Correctif : la série Anarchie en cours s'affiche enfin (SPLATS la cherchait au mauvais endroit dans la
  réponse de SplatNet, donc il disait toujours « Pas de série en cours »).
- Correctif : la puissance Anarchie (Open) vient de ton dernier match Open (même cause, elle restait vide).
- Série et set X en cours : nouveaux marqueurs aux couleurs du jeu (victoires jaune-vert avec coche,
  vies en cœurs orange qui se vident).

NOUVEAU DANS LA 1.3.1
- Correctif : l'XP actuelle tient compte de la saison. Une règle pas encore jouée en X depuis le début de
  la saison affiche « — » (avec la valeur de la saison précédente à côté), au lieu de l'XP de la saison
  passée. Vaut pour l'XP par règle, l'accueil, la page Match X et le top 500.

NOUVEAU DANS LA 1.3.0
- La page XP devient « Match X », en onglets :
  - Saison : ta courbe, ton XP par règle, tes saisons passées, solo/duo et tes matchs.
  - Top 500 : les deux divisions côte à côte (le 500e, ton écart, ta place ; place théorique dans
    l'autre division) et le 500e des saisons passées.
  - Méta : les armes du top 500 de la semaine, par division et les deux réunies.
  - Classement : les 500 de chaque division, et le meilleur joueur de chaque arme.
- Le classement X et le top 500 quittent le Profil ; l'XP par règle reste sur les deux pages.
- Profil : tes armes s'affichent par 10, avec des pages.
- Accueil en Anarchie : Best Nine et Arsenal Power (série) en copie.
- Amis : une clochette par ami pour être prévenu quand il se connecte ; icône pour Salmon Run ;
  le chiffre vert est remonté.
- Bilan de la semaine : une croix pour le masquer jusqu'au prochain.

NOUVEAU DANS LA 1.2.2
- Amis : un bouton dans la barre du haut, à gauche de ton profil, avec le nombre d'amis en ligne en vert.
  Un clic ouvre la liste (en ligne, en match ou en recherche, le mode, ton bilan avec chacun). La carte Amis
  de l'accueil disparaît.

NOUVEAU DANS LA 1.2.1
- Best Nine (Profil) : tes 9 meilleures puissances d'arme Série de la saison, leur total, l'arme qui est la
  prochaine à rentrer et l'écart, et le total jour après jour.
- Match X solo ou duo (page XP) : win % et XP par match en solo et en duo depuis l'essai du duo, et tes
  partenaires. SplatNet ne le dit pas : un duo, c'est le même coéquipier sur des matchs X qui s'enchaînent.
- Matchs punitifs ? (détail d'une session) : sur tes défaites, tes coéquipiers et tes adversaires comparés à
  tes défaites habituelles, pour voir si c'était le lobby ou toi.
- Amis (Accueil) : qui est en ligne, en match ou en recherche, sur quel mode, et ton bilan avec chacun.

NOUVEAU DANS LA 1.2.0
- Profil : les puissances d'arme reviennent. Nintendo a changé sa page des armes à la version 10 du jeu ;
  SPLATS lit la nouvelle, et quand elle ne donne rien, prend la puissance d'arme Série relevée sur tes matchs
  Série de la saison (marquée *).
- Équipe : un bouton « Remplaçant » par joueur. Un match compte pour l'équipe quand au moins 2 de ses joueurs
  sont avec toi et qu'aucun n'est en face ; le roster ne montre que toi, les titulaires et les remplaçants.
- Fiche d'arme : toi contre les autres joueurs de tes parties qui jouent la même arme (à la minute).
- Accueil : tes 3 meilleures armes pour chaque rotation, d'après tes matchs sur ce mode et ces maps.
- Objectif de séance (page Sessions) : un seul point à travailler, suivi en direct et jugé dans le bilan.
- Messages plus doux quand le niveau baisse, avec ce qui tient encore (« Ce qui tient : ton encrage »).
- Les Tridenfers ont 100 nouvelles conversations selon l'heure, le jour et la période de l'année.
- Correctif : une synchro arrêtée (déconnexion, changement de compte) ne redémarre plus toute seule.

NOUVEAU DANS LA 1.1.0
- Matchs récupérés plus vite : pendant que tu joues, SPLATS regarde toutes les minutes, donc les alertes
  arrivent environ une minute après la fin du match. Les durées de plus d'une heure s'affichent en heures (2h50).
- Forme : chaque match a une note (50 = ton niveau habituel avec l'arme). Nouvelle alerte « sous ton niveau
  depuis 4 matchs », même en gagnant, et « malchance ou baisse de niveau » sur la session.
- Alerte quand tu dépasses ta durée de session idéale. Page Sessions : échauffement et meilleures heures.
- Séries en cours comme en jeu : victoires, vies restantes et « match décisif », en X et en Série.
  Analyse : ton win % à une victoire, sur la dernière vie et au match final. Puissance d'arme Série.
- Top 500 (Profil) : la puissance du 500e de ta division, ton écart au fil de la saison, et la méta du top 500.
- Alertes quand une rotation tombe sur tes meilleures maps. Mode concentration (cache les chiffres en session).
- Bilan de la semaine, records personnels avec notification, fiche adversaire en mode Équipe,
  tes coéquipiers en Ouvert et en Ligue.

NOUVEAU DANS LA 1.0.1
- L'écran d'accord de la première connexion prévient aussi du risque : Nintendo n'autorise pas les outils
  non officiels, donc rien n'est garanti (SplatNet peut changer, des comptes peuvent être sanctionnés).

NOUVEAU DANS LA 1.0.0
- SPLATS sort de sa phase de test : tout ce qui a été construit depuis la 0.1 est réuni dans cette version.
- Les nouvelles versions arrivent toutes seules (bandeau, ou Réglages > Mises à jour), et SPLATS a son
  propre identifiant nxapi pour se connecter à SplatNet.
- Rien ne change dans tes données ni dans ta connexion Nintendo.

INSTALLATION
Avec l'installateur (SPLATS-x.y.z-Setup.exe) :
1. Double-clique dessus. Pas de droits administrateur : SPLATS s'installe pour toi seul, dans
   %LOCALAPPDATA%\\Programs\\SPLATS, avec son raccourci dans le menu Démarrer.
   Windows peut afficher « Windows a protégé votre ordinateur » : clique sur « Informations
   complémentaires », puis « Exécuter quand même ». Il le fait pour les applications qui ne sont pas
   signées numériquement ; les mises à jour faites par SPLATS ne le déclenchent pas.
2. Choisis tes préférences (fenêtre à part, lancement avec Windows, raccourci sur le bureau), puis Installer.
3. SPLATS s'ouvre sur l'assistant : langue, accord nxapi, connexion Nintendo, première synchro.
Pour le désinstaller : Paramètres Windows > Applications. Tes données restent dans %LOCALAPPDATA%\\SPLATS.

Sans installer (le zip, version portable) : décompresse tout le dossier SPLATS où tu veux, puis
double-clique sur SPLATS.exe.

MISES À JOUR
SPLATS regarde au lancement, puis toutes les 6 heures, s'il existe une nouvelle version et te la propose
dans un bandeau. Un clic suffit ; tes matchs et ta connexion sont gardés.
Depuis une version plus ancienne que la 0.9 : quitte SPLATS (clic droit sur l'icône près de l'horloge >
Quitter), remplace l'ancien dossier SPLATS par celui-ci, puis relance SPLATS.exe.

AU QUOTIDIEN
- L'icône SPLATS est près de l'horloge (clic : ouvrir ; clic droit : menu).
- Coche « Lancer avec Windows » pour ne jamais perdre de match.
- SPLATS s'ouvre dans sa propre fenêtre, sans onglets ni barre d'adresse (Edge en mode application).
  Réglages > « Ouvrir SPLATS » pour l'avoir plutôt dans un onglet de ton navigateur.
- Tes données sont dans %LOCALAPPDATA%\\SPLATS.

UN PROBLÈME ?
En bas de chaque page : « Fichier de diagnostic ». Il ne contient ni jeton ni pseudo d'autres joueurs.

VERSIONS
1.1    forme et tilt mesurés sur ton jeu, séries et matchs décisifs, top 500, bilan de la semaine, records.
1.0    fin de la phase de test ; avertissement de risque à la première connexion (1.0.1).
0.9    mises à jour automatiques ; identifiant nxapi propre à SPLATS (0.9.1).
0.8    trophées, badges, tes armes, classement X, historique Nintendo, toutes les langues du jeu ;
       bandeau avec toutes les rotations et les Tridenfers (0.8.1, 0.8.2).
0.7    Festival, filtre par patch partout, détection des nouveaux patchs.
0.6    partage et sauvegarde : Discord, image récap, overlay OBS, téléphone, export CSV.
0.5    mode capitaine (page Équipe).
0.4    analyse avancée (Performance, Matchups, Labo) et objectifs d'XP.
0.3    coaching de session : stop-loss, fatigue, matchs à revoir, journal, alertes de rotation.
0.2    images, profil, plusieurs comptes, page Rotations, codes replay.
0.1    première version : synchro SplatNet, XP, win % par map et par mode.

Licence GPL-3.0. Embarque s3si.ts (GPL-3.0), Deno (MIT), qrcode-generator de Kazuhiko Arase (MIT), Montserrat et
DotGothic16 (SIL OFL 1.1).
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
      `Sinon : installe SPLATS avec le Setup ci-dessous, ou prends le zip (version portable) et remplace l'ancien dossier SPLATS (tes données restent dans %LOCALAPPDATA%\\SPLATS).\n`,
  );
}
console.log(`packaged SPLATS ${APP_VERSION} in ${out}`);

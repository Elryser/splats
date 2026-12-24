// The repair without a programmer (1.9.3). When Nintendo changes its sign-in or its answers, s3si.ts follows within days: this
// brings its fixes into SPLATS's copy (vendor/s3si), keeps SPLATS's own changes, and raises the version when it must. Started by
// GitHub (Actions > réparer > Run workflow, .github/workflows/reparer.yml), which then tests everything and builds an installer.
// It publishes nothing. Nothing is merged when two changes meet, and new places to talk to stop it: somebody has to look.
//
//   deno run -A scripts/repair.ts <clone of s3si.ts, with its history> [--published 1.9.3] [--force] [--summary file.md]
import { dirname, join, posix } from "node:path";
import { fileURLToPath } from "node:url";

export type Repo = { read(commit: string, file: string): Promise<string | null>; head: string };
type Result = "nothing" | "conflict" | "doubt" | "ok";
export type Report = { state: Result; changed: string[]; added: string[]; conflicts: string[]; doubts: string[]; files: Map<string, string> };

const NOT_MERGED = new Set(["BASE", "deno.lock"]);
/** What a copied program may do that would deserve a look before it runs at the players'. */
const RISKY: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/https?:\/\/([a-z0-9.-]+\.[a-z]{2,})/gi, (m) => `parle à ${m[1].toLowerCase()}`],
  [/\bDeno\.(Command|run|dlopen|remove|env)\b/g, (m) => `utilise Deno.${m[1]}`],
  [/\b(eval|new Function)\s*\(/g, (m) => `utilise ${m[1]}`],
];
export const risks = (text: string): Set<string> => new Set(RISKY.flatMap(([re, say]) => [...text.matchAll(re)].map(say)));

/** The files of the copy an import leads to, from one of them. */
const importsOf = (file: string, text: string): string[] =>
  [...text.matchAll(/(?:from|import)\s*\(?\s*["'](\.{1,2}\/[^"']+)["']/g)].map((m) => posix.normalize(posix.join(posix.dirname(file), m[1])));

/** The changes of s3si.ts since `base`, put into SPLATS's copy. `merge` is git's own, given the three texts. */
export async function repair(mine: Map<string, string>, base: string, theirs: Repo, entries: string[], merge: (ours: string, base: string, theirs: string) => Promise<string | null>, force = false): Promise<Report> {
  const files = new Map(mine), out: Report = { state: "nothing", changed: [], added: [], conflicts: [], doubts: [], files };
  const clash = new Set<string>();
  for (const [f, ours] of mine) {
    if (NOT_MERGED.has(f)) continue;
    const was = await theirs.read(base, f), now = await theirs.read(theirs.head, f);
    if (was === null || now === null || was === now) continue;
    const text = ours === was ? now : await merge(ours, was, now);
    if (text === null) clash.add(f);
    else if (text !== ours) files.set(f, text), out.changed.push(f);
  }
  // Only what SPLATS runs matters: s3si.ts has parts of its own that nothing here uses.
  const used = new Set<string>(), todo = [...entries];
  while (todo.length) {
    const f = todo.pop()!;
    if (used.has(f)) continue;
    used.add(f);
    if (!files.has(f)) {
      const text = await theirs.read(theirs.head, f);
      if (text === null) continue;
      files.set(f, text);
      out.added.push(f);
    }
    if (/\.ts$/.test(f)) todo.push(...importsOf(f, files.get(f)!));
  }
  out.conflicts = [...clash].filter((f) => used.has(f));
  const all = (m: Map<string, string>) => risks([...m].filter(([f]) => used.has(f)).map(([, t]) => t).join("\n")), known = all(mine);
  out.doubts = [...all(files)].filter((r) => !known.has(r));
  out.state = out.conflicts.length ? "conflict" : !out.changed.some((f) => used.has(f)) && !out.added.length ? "nothing" : out.doubts.length && !force ? "doubt" : "ok";
  return out;
}

/** 1.9.3 → 1.9.4, when 1.9.3 is already at the players'. */
export const nextVersion = (now: string, published: string | null) => (now === published ? now.replace(/\d+$/, (n) => String(Number(n) + 1)) : now);

const list = (l: string[]) => l.map((x) => `- ${x}`).join("\n");
export function tell(r: Report, version: string, was: string, head: string): string {
  const link = `https://github.com/spacemeowx2/s3si.ts/compare/${was.slice(0, 10)}...${head.slice(0, 10)}`;
  if (r.state === "nothing") return `## Rien à réparer\n\ns3si.ts n'a rien changé dans ce que SPLATS utilise. Si SPLATS est en panne, son auteur n'a pas encore de correction : relance « réparer » demain.\n`;
  if (r.state === "conflict") return `## À faire par quelqu'un qui code\n\nLe même endroit a changé chez s3si.ts et dans SPLATS. Rien n'a été modifié.\n\n${list(r.conflicts)}\n\nDonne le lien de cette page et SECOURS.md à la personne ou à l'IA qui t'aide. Les changements : ${link}\n`;
  if (r.state === "doubt") return `## À vérifier avant\n\nLa correction fait quelque chose de nouveau. Rien n'a été modifié.\n\n${list(r.doubts)}\n\nC'est peut-être normal : Nintendo ou nxapi a pu changer d'adresse. Montre cette page et ${link} à quelqu'un qui s'y connaît. Si c'est bon, relance « réparer » en cochant « Continuer malgré tout ».\n`;
  return `## Réparation prête : SPLATS ${version}\n\n${r.changed.length + r.added.length} fichiers repris de s3si.ts, et tous les tests passent. Rien n'est publié.\n\n1. Va dans **Actions**, puis **build** : une compilation de la branche \`reparation\` vient de partir. Attends qu'elle soit verte (environ 15 minutes).\n2. Ouvre-la, et tout en bas, dans **Artifacts**, prends \`SPLATS-${version}-Setup\`. Installe-le : tes matchs restent.\n3. Si tes matchs arrivent de nouveau, reviens dans **build**, **Run workflow** : choisis la branche \`reparation\`, coche **Publier**.\n4. Ensuite, sur la page du dépôt, **Compare & pull request** puis **Merge** : la réparation rejoint \`main\`.\n\nSi les matchs n'arrivent toujours pas, ne publie pas : relance « réparer » dans un jour ou deux.\n\nCe qui a changé : ${link}\n`;
}

if (import.meta.main) {
  const root = fileURLToPath(new URL("..", import.meta.url)), copy = join(root, "vendor", "s3si"), clone = Deno.args[0];
  const opt = (n: string) => (Deno.args.includes(`--${n}`) ? Deno.args[Deno.args.indexOf(`--${n}`) + 1] : null);
  const run = async (cmd: string, args: string[], cwd = root) => {
    const r = await new Deno.Command(cmd, { args, cwd, stdout: "piped", stderr: "piped" }).output();
    return { ok: r.success, code: r.code, out: new TextDecoder().decode(r.stdout), err: new TextDecoder().decode(r.stderr) };
  };
  const mine = new Map<string, string>();
  const walk = async (dir: string, at = "") => {
    for await (const e of Deno.readDir(dir)) e.isDirectory ? await walk(join(dir, e.name), `${at}${e.name}/`) : mine.set(at + e.name, await Deno.readTextFile(join(dir, e.name)));
  };
  await walk(copy);
  const base = mine.get("BASE")!.trim(), head = (await run("git", ["rev-parse", "HEAD"], clone)).out.trim();
  const merge = async (ours: string, was: string, now: string) => {
    const d = await Deno.makeTempDir(), f = ["ours", "base", "theirs"].map((n) => join(d, n));
    for (const [i, t] of [ours, was, now].entries()) await Deno.writeTextFile(f[i], t);
    const r = await run("git", ["merge-file", "-p", "-q", ...f]);
    await Deno.remove(d, { recursive: true });
    return r.ok ? r.out : null;
  };
  const entry = await Deno.readTextFile(join(root, "app", "collect", "s3si_source.ts"));
  const entries = [...entry.matchAll(/"\.\.\/\.\.\/vendor\/s3si\/([^"]+)"/g)].map((m) => m[1]);
  const theirs: Repo = { head, read: async (c, f) => { const r = await run("git", ["show", `${c}:${f}`], clone); return r.ok ? r.out : null; } };
  const r = await repair(mine, base, theirs, entries, merge, Deno.args.includes("--force"));
  const config = join(root, "app", "config.ts"), text = await Deno.readTextFile(config), v = /APP_VERSION = "(.+?)"/.exec(text)![1], next = nextVersion(v, opt("published"));
  if (r.state === "ok") {
    for (const f of [...r.changed, ...r.added]) {
      await Deno.mkdir(dirname(join(copy, f)), { recursive: true });
      await Deno.writeTextFile(join(copy, f), r.files.get(f)!);
    }
    await Deno.writeTextFile(join(copy, "BASE"), `${head}\n`);
    if (next !== v) {
      await Deno.writeTextFile(config, text.replace(`APP_VERSION = "${v}"`, `APP_VERSION = "${next}"`));
      const swap = async (f: string, a: string, b: string) => Deno.writeTextFile(f, (await Deno.readTextFile(f)).replace(a, b));
      await swap(join(root, "tests", "config_test.ts"), `APP_VERSION, "${v}"`, `APP_VERSION, "${next}"`);
      await swap(join(root, "scripts", "package.ts"), `NOUVEAU DANS LA ${v}\n`, `NOUVEAU DANS LA ${next}\n- Réparation : SPLATS suit le changement de SplatNet, et tes matchs reviennent.\n\nNOUVEAU DANS LA ${v}\n`);
    }
    // The modules a new file may need, added to the list of those SPLATS accepts.
    const c = await run(Deno.execPath(), ["cache", "--frozen=false", "app/main.ts", "app/collect/s3si_source.ts", "app/selfcheck.ts"]);
    if (!c.ok) throw new Error(c.err);
  }
  const said = tell(r, next, base, head);
  console.log(said);
  if (opt("summary")) await Deno.writeTextFile(opt("summary")!, said, { append: true });
  const gh = Deno.env.get("GITHUB_OUTPUT");
  if (gh) await Deno.writeTextFile(gh, `state=${r.state}\nversion=${next}\n`, { append: true });
}

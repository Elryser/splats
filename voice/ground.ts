// What the player's language model is told about them (smart.ts): a few lines of figures, the questions SPLATS answers, what
// their matches show and what experienced players do. Short on purpose: it is sent with each question. No player's name, no
// account, no date of birth or place: results of matches only.
import type { App } from "splats/app.ts";
import { currentX } from "splats/analyze/overview.ts";
import type { Rule } from "splats/types.ts";
import type { Coach } from "./coach.ts";
import type { Figures } from "./figures.ts";
import type { Teller } from "./say.ts";
import type { Ground, Names } from "./smart.ts";
import { list } from "./understand.ts";

const RULES: Rule[] = ["zones", "tower", "rainmaker", "clams"], WAYS = " // ";
type With = { app: App; id: string; t: Teller; g: Figures; coach: Coach; now: Date; examples: Record<string, string[]>; look: Ground["look"]; names: Names };

/** The player in a few lines, as things are now. */
export function sheetOf({ app, id, t, g, now }: Pick<With, "app" | "id" | "t" | "g" | "now">): string[] {
  const pct = (v: number) => t.pc(v), all = g.select({ when: "season" }), out = [`Now: ${now.toLocaleString(t.lang, { weekday: "long", hour: "2-digit", minute: "2-digit" })}`];
  const by = g.rank("weapon", "game", "most", { when: "season" }).list.slice(0, 3).map((w) => `${t.weapon(w.id, w.name)} (${w.v})`);
  if (by.length) out.push(`Most played weapons this season, with matches: ${by.join(", ")}`);
  const wr = g.value("wr", null, all);
  if (wr) out.push(`This season, all modes: ${pct(wr.v)} won, ${wr.n} matches`);
  for (const rule of RULES) {
    const v = g.value("wr", null, g.select({ when: "season", rule })), { xp } = currentX(app.repo, id, rule, now);
    if (v || xp != null) out.push(`${t.rule(rule)}: ${[xp != null ? `X Power ${t.n1(xp)}` : "", v ? `${pct(v.v)} won this season, ${v.n} matches` : ""].filter(Boolean).join(", ")}`);
  }
  const per = (["kill", "death", "special"] as const).map((m) => [m, g.value(m, "avg", g.select({ when: "month" }))] as const).filter((x) => x[1]).map(([m, v]) => `${{ kill: "splats", death: "deaths", special: "specials" }[m]} ${t.n1(v!.v)}`);
  if (per.length) out.push(`Per match this month: ${per.join(", ")}`);
  const s = g.sessions[0];
  out.push(s?.current ? `Current session: ${s.wins} won, ${s.losses} lost` : "No session at the moment");
  return out;
}

export function groundOf(c: With): Ground {
  const { t, coach } = c, say = (key: string) => (t.has(key) ? t.l.say[key].split(WAYS).map((x) => x.replace(/\{\w+(#[^}]*)?\}/g, "").replace(/\s+/g, " ").trim()) : []);
  const from = (...k: string[]) => k.flatMap((x) => c.examples[x] ?? []);
  return {
    lang: t.lang, sheet: () => sheetOf(c), look: c.look, names: c.names,
    questions: () => [...from("stats", "maps", "sessions", "xp", "team"), ...list(t.l.ask.why ?? "").slice(0, 1)].slice(0, 22),
    orders: () => from("drive", "search").slice(0, 8),
    shows: (about) => coach.seen(about ?? {}, 5),
    knowhow: (about) => [...new Set(coach.known(about ?? {}).flatMap(say))].filter((x) => x.length > 20).slice(0, 14),
  };
}

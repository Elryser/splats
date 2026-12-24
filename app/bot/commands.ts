// The commands (1.9.3): what the server may ask SPLATS from Discord. They only read: nothing asked from there changes anything
// in SPLATS, and no player met in a match is ever named.
import { seasonOf } from "../analyze/seasons.ts";
import { winRate } from "../analyze/stats.ts";
import { currentX } from "../analyze/overview.ts";
import { weaponDetail } from "../analyze/weapon_records.ts";
import { type AppLang, LOCALES, uiLang } from "../lang.ts";
import { type Dict, dict } from "../i18n_server.ts";
import type { MatchRow, Mode, Rule } from "../types.ts";
import type { RotationMode } from "../schedules/schedules.ts";
import { type Card, colon, COLOR, type Ctx, type Field, type Message, modeOf, n1, pct, picture, plain, ruleOf, say, stageOf, weaponOf } from "./message.ts";
import { lastCodes, rated, recap, rotations, sessionsFor, strip } from "./publish.ts";
import { buildSets } from "../team/sets.ts";
import { setPayload } from "../team/team_api.ts";
import { CAPTAIN_COMMANDS, type CaptainId, type CommandId, RANKED_MODES, RULES, type ServerSettings } from "./settings.ts";
import { scrimCard } from "./team.ts";
import type { Scrim } from "./state.ts";

type Option = { type: number; name: string; name_localizations?: Record<string, string>; description: string; description_localizations?: Record<string, string>; required?: boolean; autocomplete?: boolean; choices?: unknown[]; max_length?: number; min_value?: number; max_value?: number };
/** Discord's own names for the languages SPLATS speaks. */
const DISCORD_LANG: Record<AppLang, string[]> = {
  "fr-FR": ["fr"], "fr-CA": [], "en-US": ["en-US"], "en-GB": ["en-GB"], "es-ES": ["es-ES"], "es-MX": ["es-419"], "de-DE": ["de"], "it-IT": ["it"], "nl-NL": ["nl"], "ru-RU": ["ru"], "ja-JP": ["ja"], "ko-KR": ["ko"], "zh-CN": ["zh-CN"], "zh-TW": ["zh-TW"],
};
const each = (f: (d: Dict) => string): Record<string, string> => Object.fromEntries(LOCALES.flatMap((l) => DISCORD_LANG[l].map((x) => [x, f(dict(l))])));
const NAME = /^[-_\p{L}\p{N}\p{M}]{1,32}$/u;
/** A name each reader sees in their language; one Discord would refuse is left out. */
const named = (f: (d: Dict) => string) => Object.fromEntries(Object.entries(each((d) => f(d).toLowerCase())).filter(([, v]) => NAME.test(v)));
const described = (f: (d: Dict) => string) => each((d) => f(d).slice(0, 100));
const GROUPS = ["x", "anarchy", "turf", "private"] as const, WHEN = ["season", "month", "week", "all"] as const;
const MODES_OF: Record<typeof GROUPS[number], Mode[]> = { x: ["x"], anarchy: ["anarchy_series", "anarchy_open"], turf: ["turf", "fest"], private: ["private"] };

/** What is sent to Discord for a server. The words are those of the server's language, and each reader sees their own. */
export function definitions(set: ServerSettings, lang: AppLang): unknown[] {
  const captains = set.rosters.list.some((r) => r.captain);
  if (!set.commands.on && !captains) return [];
  const hint = (x: Dict, name: string) => (name === "mode" ? GROUPS.map((m) => x.modes[m]).join(", ") : name === "rule" ? RULES.map((r) => x.rulesShort[r]).join(", ") : x.bot.cmd[`d_${name}` as "d_when"]);
  const d = dict(lang), choice = (value: string, f: (d: Dict) => string) => ({ name: f(d).slice(0, 100), name_localizations: described(f), value });
  const opt = (name: "mode" | "rule" | "weapon" | "map" | "when" | "question" | "day" | "hour" | "team" | "format" | "roster" | "which" | "us" | "them", type: number, more: Partial<Option> = {}): Option => ({
    type, name, name_localizations: named((x) => x.bot.cmd[`o_${name}`]), description: hint(d, name).slice(0, 100), description_localizations: described((x) => hint(x, name)), ...more,
  });
  const roster = set.rosters.list.length > 1 ? [opt("roster", 3, { autocomplete: true })] : [], which = opt("which", 3, { autocomplete: true, required: true }), n = (k: "us" | "them") => opt(k, 4, { required: true, min_value: 0, max_value: 99 });
  const options: Record<CommandId | CaptainId, Option[]> = {
    plan: [opt("day", 3, { autocomplete: true, required: true }), opt("hour", 3, { autocomplete: true, required: true }), opt("team", 3, { max_length: 60 }), opt("format", 3, { choices: ["BO3", "BO5", "BO7", "BO9"].map((x) => ({ name: x, value: x })) }), ...roster],
    cancel: [which], score: [which, n("us"), n("them")], ask: [opt("which", 3, { autocomplete: true })],
    rotation: [opt("mode", 3, { choices: RANKED_MODES.map((m) => choice(m, (x) => x.modes[m])) })],
    stats: [
      opt("mode", 3, { choices: GROUPS.map((m) => choice(m, (x) => x.modes[m])) }), opt("rule", 3, { choices: RULES.map((r) => choice(r, (x) => x.rulesShort[r])) }),
      opt("weapon", 3, { autocomplete: true }), opt("when", 3, { choices: WHEN.map((w) => choice(w, (x) => x.bot.cmd[`w_${w}`])) }),
    ],
    weapon: [opt("weapon", 3, { autocomplete: true, required: true })],
    map: [opt("map", 3, { autocomplete: true, required: true })],
    session: [], scrim: [], poll: [], replays: [],
    splats: [opt("question", 3, { required: true, max_length: 300 })],
  };
  return [...(set.commands.on ? set.commands.list : []), ...(captains ? CAPTAIN_COMMANDS : [])].map((c) => ({
    type: 1, name: c, name_localizations: named((x) => x.bot.cmd[`n_${c}`]), description: d.bot.cmd[`h_${c}`].slice(0, 100), description_localizations: described((x) => x.bot.cmd[`h_${c}`]), options: options[c], contexts: [0],
  }));
}

export const bare = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}.]+/gu, " ").trim();
/** What is proposed while a name is typed: the weapons and maps played most first. */
export function suggest(c: Ctx, kind: "weapon" | "map", typed: string): { name: string; value: string }[] {
  const k = kind === "map" ? "stage" : "weapon", rows = c.app.repo.allMatches({ accountId: c.acc }), n = new Map<string, { name: string; n: number }>();
  for (const id of c.loc.known(k)) n.set(id, { name: c.loc.name(k, id, id), n: 0 });
  for (const r of rows) {
    const id = kind === "map" ? r.stageId : r.weaponId, e = n.get(id) ?? { name: c.loc.name(k, id, kind === "map" ? r.stageName : r.weaponName), n: 0 };
    n.set(id, { ...e, n: e.n + 1 });
  }
  const q = bare(typed), l = [...n].filter(([, v]) => !q || bare(v.name).includes(q));
  return l.sort(([, a], [, b]) => Number(bare(b.name).startsWith(q)) - Number(bare(a.name).startsWith(q)) || b.n - a.n || a.name.localeCompare(b.name)).slice(0, 25).map(([id, v]) => ({ name: v.name.slice(0, 100), value: id.slice(0, 100) }));
}

const none = (c: Ctx): Message => ({ embeds: [{ description: say(c, "nothing"), color: COLOR.grey }] });
/** The rows a line of maps or modes is made of, the best first. */
function lines<K>(c: Ctx, rows: MatchRow[], by: (r: MatchRow) => K, name: (r: MatchRow) => string, min: number, least = 0): string {
  return [...Map.groupBy(rows.filter((r) => r.outcome !== "excluded"), by).values()].filter((g) => g.length >= min).map((g) => ({ g, w: winRate(g) })).filter((x) => (x.w.rate ?? 0) >= least)
    .sort((a, b) => (b.w.rate ?? 0) - (a.w.rate ?? 0) || b.w.n - a.w.n).slice(0, 5).map(({ g, w }) => `${name(g[0])}${colon(c)}**${pct(c, w.rate ?? 0)}** (${w.n})`).join("\n");
}
const perMatch = (c: Ctx, rows: MatchRow[]): Field[] => {
  const mean = (f: (r: MatchRow) => number | null) => {
    const l = rows.map(f).filter((v): v is number => typeof v === "number");
    return l.length ? n1(c, l.reduce((a, b) => a + b, 0) / l.length) : null;
  };
  const k = mean((r) => r.kills), d = mean((r) => r.deaths);
  return k && d ? [{ name: say(c, "perMatch"), value: say(c, "kds", { k, d, s: mean((r) => r.specials) ?? "0" }), inline: true }] : [];
};

export function stats(c: Ctx, o: { mode?: string; rule?: string; weapon?: string; when?: string }): Message {
  const mode = GROUPS.find((x) => x === o.mode), rule = RULES.find((x) => x === o.rule), when = WHEN.find((x) => x === o.when) ?? "season";
  const from = when === "all" ? undefined : when === "season" ? seasonOf(c.now).start : new Date(c.now.getTime() - (when === "week" ? 7 : 30) * 86_400_000);
  const rows = c.app.repo.allMatches({ accountId: c.acc, ...(mode ? { modes: MODES_OF[mode] } : {}), ...(rule ? { rules: [rule as Rule] } : {}), ...(o.weapon ? { weaponId: o.weapon } : {}), ...(from ? { from: from.toISOString() } : {}) });
  const line = rated(c, rows);
  if (!line) return none(c);
  const gun = o.weapon ? rows[0] : null, pic = gun ? picture(c, "weapon", gun.weaponId, "weapon") : { pics: [], url: undefined }, fields = perMatch(c, rows);
  const xs = !mode || mode === "x" ? (rule ? [rule] : RULES).map((r) => [r, currentX(c.app.repo, c.acc, r, c.now).xp] as const).filter((x) => x[1] != null) : [];
  if (xs.length && !o.weapon) fields.push({ name: "XP", value: xs.map(([r, v]) => `${ruleOf(c, r)}${colon(c)}**${n1(c, v!)}**`).join("\n"), inline: true });
  if (!rule) fields.push({ name: say(c, "byRule"), value: lines(c, rows, (r) => r.rule, (r) => ruleOf(c, r.rule), 3), inline: true });
  fields.push({ name: say(c, "bestMaps"), value: lines(c, rows, (r) => `${r.stageId}|${r.rule}`, (r) => `${stageOf(c, r.stageId, r.stageName)}, ${ruleOf(c, r.rule)}`, 5, 0.5) });
  if (!o.weapon) fields.push({ name: say(c, "weapons"), value: lines(c, rows, (r) => r.weaponId, (r) => weaponOf(c, r.weaponId, r.weaponName), 5) });
  const what = [mode ? modeOf(c, mode) : "", rule ? ruleOf(c, rule) : "", gun ? weaponOf(c, gun.weaponId, gun.weaponName) : "", c.d.bot.cmd[`w_${when}`]].filter(Boolean).join(" · ");
  const last = [...rows].sort((a, b) => a.playedAt.localeCompare(b.playedAt)).slice(-10);
  return { embeds: [{ author: { name: c.player }, title: what, description: `${line}\n${strip(c, last)}`, color: COLOR.lime, fields: fields.filter((f) => f.value), thumbnail: pic.url }], pics: pic.pics };
}

export function weapon(c: Ctx, id: string): Message {
  const w = weaponDetail(c.app.repo, c.acc, c.loc, id);
  if (!w || !w.tracked.matches) return none(c);
  const pic = picture(c, "weapon", id, "weapon"), best = w.tracked.best, map = (m: typeof best[number]) => `${plain(m.name)}${colon(c)}**${pct(c, m.wr.rate ?? 0)}** (${m.wr.n})`, rows = c.app.repo.allMatches({ accountId: c.acc, weaponId: id });
  const kit = [w.record?.subName, w.record?.specialName].filter((x): x is string => !!x).map(plain).join(", ");
  return {
    pics: pic.pics,
    embeds: [{
      author: { name: c.player }, title: plain(w.name), thumbnail: pic.url, color: COLOR.lime, description: [rated(c, rows), kit].filter(Boolean).join("\n"),
      fields: [
        ...perMatch(c, rows), { name: say(c, "byRule"), value: w.tracked.byRule.filter((x) => x.wr.rate != null).slice(0, 5).map((x) => `${ruleOf(c, x.rule)}${colon(c)}**${pct(c, x.wr.rate!)}** (${x.wr.n})`).join("\n"), inline: true },
        { name: say(c, "bestMaps"), value: best.map(map).join("\n") }, { name: say(c, "worstMaps"), value: w.tracked.worst.map(map).join("\n") },
      ].filter((f) => f.value),
    }],
  };
}

export function map(c: Ctx, id: string): Message {
  const rows = c.app.repo.allMatches({ accountId: c.acc }).filter((r) => r.stageId === id), pic = picture(c, "stage", id, "map"), line = rated(c, rows);
  if (!rows.length || !line) return none(c);
  return {
    pics: pic.pics,
    embeds: [{
      author: { name: c.player }, title: stageOf(c, id, rows[0].stageName), image: pic.url, color: COLOR.lime, description: line,
      fields: [
        { name: say(c, "byRule"), value: lines(c, rows, (r) => r.rule, (r) => ruleOf(c, r.rule), 1), inline: true },
        { name: say(c, "weapons"), value: lines(c, rows, (r) => r.weaponId, (r) => weaponOf(c, r.weaponId, r.weaponName), 3), inline: true },
      ].filter((f) => f.value),
    }],
  };
}

export function session(c: Ctx): Message {
  const { sessions, rows } = sessionsFor(c), s = sessions[0];
  return s ? recap(c, s, rows, s.current) : none(c);
}
/** The last set of private battles: its maps and their replay codes. `list`: the scrims, for the opponent's name. */
export function lastReplays(c: Ctx, list: Scrim[]): Message {
  const { repo } = c.app, s = buildSets(repo.teamRows({ accountId: c.acc, modes: ["private"] })).filter((x) => x.matches.length >= 2).at(-1), it = s ? setPayload(repo, c.acc, s.id, c.loc) : null;
  return it ? lastCodes(c, it, it.opponent.name ?? (list.find((x) => x.set?.id === it.id)?.vs || null)) : none(c);
}
export function nextScrim(c: Ctx, list: Scrim[]): Message {
  const s = list.filter((x) => x.status === "planned" && Date.parse(x.at) > c.now.getTime() - 3600_000).sort((a, b) => a.at.localeCompare(b.at))[0];
  if (!s) return { embeds: [{ description: say(c, "noScrim"), color: COLOR.grey }] };
  const m = scrimCard(c, s), e = m.embeds![0] as Card;
  // Only the message of the channel can be answered.
  return { embeds: [{ ...e, footer: undefined }] };
}
export const rotationNow = (c: Ctx, mode?: string): Message => {
  const modes = (RANKED_MODES as readonly string[]).includes(mode ?? "") ? [mode as RotationMode] : ["x", "anarchy_series", "anarchy_open"] as RotationMode[];
  const m = rotations(c, c.app.schedules.all(c.now), { modes, next: mode ? 5 : 1, mine: c.set.rotations.mine });
  return m.embeds?.length ? m : none(c);
};
/** Which language the bot's own words are in, for the page. */
export const langOf = (set: ServerSettings, app: AppLang) => uiLang(set.lang ?? app);

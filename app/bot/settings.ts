// What the player chose on the Discord page (1.9.3), for each server the bot is in. Everything read from the page or from the
// database goes through `clean`: an unknown or odd value becomes the one by default, never an error.
import { type AppLang, isAppLang } from "../lang.ts";

export const RANKED_MODES = ["x", "anarchy_series", "anarchy_open", "challenge", "turf"] as const;
export const RULES = ["zones", "tower", "rainmaker", "clams"] as const;
export const COMMANDS = ["rotation", "stats", "weapon", "map", "session", "scrim", "poll", "replays", "splats"] as const;
/** Bronze, silver, gold, and the ones above gold: from that tier up. */
export const TIERS_FROM = { "": "", b: "baod", a: "aod", o: "od" } as const;
export type CommandId = typeof COMMANDS[number];
export type RankedMode = typeof RANKED_MODES[number];
export type Embed = { title: string; text: string; color: string; footer: string; image: string };
export type RoleMenu = { id: string; channel: string; title: string; text: string; one: boolean; items: { emoji: string; role: string; label: string }[]; message: string | null };
/** `at`: when it is posted (null: only when asked); `every`: then again. `message`: the one on Discord, which can be changed. */
export type OwnMessage = { id: string; name: string; channel: string; body: string; embed: Embed | null; at: string | null; every: "" | "day" | "week"; message: string | null; sentAt: string | null };

/** One team of the server: where it talks, who plays in it, who runs it. `polls`: where its polls go; empty: with its scrims. `team`: the one SPLATS knows it by, for its results. */
export type Roster = { id: string; name: string; role: string; channel: string; polls: string; captain: string; team: number | null };
/** An hour of the week that is proposed; `day`: 0 is Monday. */
export type Slot = { day: number; hour: number };
/** A poll the player prepared, to be sent once or again and again. */
export type PollPlan = {
  id: string;
  name: string;
  /** "week": who is free, SPLATS writes the dates; "own": the player's question and answers. */
  kind: "week" | "own";
  /** The rosters it is sent to, each in its own channel; none: to `channel`. */
  rosters: string[];
  channel: string;
  role: string;
  /** Empty for the week's: SPLATS writes it. */
  question: string;
  slots: Slot[];
  /** With an answer for those who cannot come. */
  none: boolean;
  answers: { emoji: string; text: string }[];
  multi: boolean;
  /** Hours it stays open; 0: until the last hour proposed. */
  hours: number;
  /** Sent by itself; else only when the player says so. */
  on: boolean;
  every: "once" | "day" | "week" | "two" | "month";
  day: number;
  date: number;
  hour: number;
  at: string | null;
  /** Players needed on one evening; hours before the end when those who have not voted are called, 0: never. */
  need: number;
  nudge: number;
};
export type ServerSettings = {
  /** Alone or with a team, for each server; empty: not chosen yet, everything is there. */
  profile: "" | "solo" | "team";
  lang: AppLang | null;
  recap: { on: boolean; channel: string; live: boolean; min: number; maps: boolean; hideName: boolean; private: boolean };
  rotations: { on: boolean; channel: string; modes: RankedMode[]; next: number; mine: boolean; alerts: string[]; role: string };
  feats: { on: boolean; channel: string; records: boolean; tier: "" | "b" | "a" | "o"; badges: boolean; streak: number };
  week: { on: boolean; channel: string; day: number; hour: number };
  results: { on: boolean; channel: string; comps: boolean; names: boolean; /** The replay codes, also under the scrims. */ codes: boolean; min: number };
  scrims: { on: boolean; channel: string; role: string; remind: number[]; short: boolean; event: boolean; sheet: string };
  polls: { list: PollPlan[] };
  rosters: { list: Roster[] };
  commands: { on: boolean; list: CommandId[]; hidden: boolean; role: string };
  ask: { ai: boolean; perHour: number };
  welcome: { on: boolean; channel: string; text: string; role: string; bye: boolean; byeText: string };
  roles: { on: boolean; menus: RoleMenu[] };
  messages: { list: OwnMessage[] };
};
type Raw = Record<string, unknown>;

export const id = (v: unknown): string => (typeof v === "string" && /^\d{5,25}$/.test(v) ? v : "");
const obj = (v: unknown): Raw => (v && typeof v === "object" && !Array.isArray(v) ? v as Raw : {});
const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);
const num = (v: unknown, lo: number, hi: number, d: number) => {
  const n = Math.round(Number(v));
  return v !== null && v !== "" && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};
const text = (v: unknown, most: number, d = "") => (typeof v === "string" ? v.replace(/\r\n?/g, "\n").slice(0, most) : d);
const list = <T extends string>(v: unknown, all: readonly T[], d: T[]): T[] => (Array.isArray(v) ? all.filter((x) => v.includes(x)) : d);
const one = <T extends string>(v: unknown, all: readonly T[], d: T): T => all.find((x) => x === v) ?? d;
const key = (v: unknown) => (typeof v === "string" && /^[a-z0-9]{4,16}$/.test(v) ? v : crypto.randomUUID().replace(/-/g, "").slice(0, 10));
const when = (v: unknown) => (typeof v === "string" && Number.isFinite(Date.parse(v)) ? new Date(v).toISOString() : null);
/** An address Discord can show a picture from. */
const picture = (v: unknown) => (typeof v === "string" && /^https:\/\/[^\s"<>]{4,500}$/.test(v.trim()) ? v.trim() : "");
/** An emoji of the keyboard, or one of the server written "name:id". */
export const emoji = (v: unknown): string => {
  const s = typeof v === "string" ? v.trim().replace(/^<a?:(\w+:\d+)>$/, "$1") : "";
  return /^\w{2,32}:\d{5,25}$/.test(s) || (/^(\p{Extended_Pictographic}|\p{Regional_Indicator}|[0-9#*]\uFE0F?\u20E3)/u.test(s) && [...s].length <= 10 && !/\s/.test(s)) ? s : "";
};

export const cleanEmbed = (v: unknown): Embed | null => {
  if (!v || typeof v !== "object") return null;
  const x = v as Raw;
  return { title: text(x.title, 256), text: text(x.text, 3500), color: typeof x.color === "string" && /^#[0-9a-f]{6}$/i.test(x.color) ? x.color.toUpperCase() : "#D6F53D", footer: text(x.footer, 300), image: picture(x.image) };
};
const MOST_ROSTERS = 8, MOST_PLANS = 12, MOST_MENUS = 10, MOST_ITEMS = 20, MOST_MESSAGES = 40;
function cleanMenu(v: unknown): RoleMenu {
  const x = obj(v), seen = new Set<string>();
  const items = (Array.isArray(x.items) ? x.items : []).map((i) => ({ emoji: emoji(obj(i).emoji), role: id(obj(i).role), label: text(obj(i).label, 80) }))
    .filter((i) => i.emoji && i.role && !seen.has(i.emoji) && seen.add(i.emoji)).slice(0, MOST_ITEMS);
  return { id: key(x.id), channel: id(x.channel), title: text(x.title, 200), text: text(x.text, 1500), one: bool(x.one, false), items, message: id(x.message) || null };
}
function cleanRoster(v: unknown): Roster {
  const x = obj(v);
  return { id: key(x.id), name: text(x.name, 40), role: id(x.role), channel: id(x.channel), polls: id(x.polls), captain: id(x.captain), team: Number.isInteger(x.team) ? x.team as number : null };
}
function cleanPlan(v: unknown): PollPlan {
  const x = obj(v), kind = one(x.kind, ["week", "own"] as const, "week"), seen = new Set<string>();
  const slots = (Array.isArray(x.slots) ? x.slots : []).map((s) => ({ day: num(obj(s).day, 0, 6, 0), hour: num(obj(s).hour, 0, 23, 21) })).filter((s) => !seen.has(`${s.day} ${s.hour}`) && seen.add(`${s.day} ${s.hour}`)).sort((a, b) => a.day - b.day || a.hour - b.hour).slice(0, 10);
  return {
    id: key(x.id), name: text(x.name, 60), kind, rosters: (Array.isArray(x.rosters) ? x.rosters : []).filter((r): r is string => typeof r === "string" && /^[a-z0-9]{4,16}$/.test(r)).slice(0, MOST_ROSTERS), channel: id(x.channel), role: id(x.role), question: text(x.question, 300), slots, none: bool(x.none, true),
    answers: (Array.isArray(x.answers) ? x.answers : []).slice(0, 10).map((a) => ({ emoji: emoji(obj(a).emoji), text: text(obj(a).text, 55) })), multi: bool(x.multi, kind === "week"), hours: num(x.hours, 0, 768, kind === "week" ? 0 : 24),
    on: bool(x.on, false), every: one(x.every, ["once", "day", "week", "two", "month"] as const, "week"), day: num(x.day, 0, 6, 0), date: num(x.date, 1, 28, 1), hour: num(x.hour, 0, 23, 19), at: when(x.at), need: num(x.need, 2, 8, 4), nudge: num(x.nudge, 0, 72, 0),
  };
}
function cleanMessage(v: unknown): OwnMessage {
  const x = obj(v);
  return {
    id: key(x.id), name: text(x.name, 60), channel: id(x.channel), body: text(x.body, 2000), embed: cleanEmbed(x.embed), at: when(x.at),
    every: one(x.every, ["", "day", "week"] as const, ""), message: id(x.message) || null, sentAt: when(x.sentAt),
  };
}

/** `cur`: what it was; a part that is not given stays as it is. */
export function clean(raw: unknown, cur?: ServerSettings): ServerSettings {
  const r = obj(raw), part = <K extends keyof ServerSettings>(k: K): [Raw, ServerSettings[K] | undefined] => [obj(r[k]), cur?.[k]];
  const [rc, c1] = part("recap"), [ro, c2] = part("rotations"), [fe, c3] = part("feats"), [we, c4] = part("week"), [re, c5] = part("results"), [sc, c6] = part("scrims");
  const [po, c7] = part("polls"), [co, c8] = part("commands"), [as, c9] = part("ask"), [wl, c10] = part("welcome"), [rl, c11] = part("roles"), [ms, c12] = part("messages"), [rt, c13] = part("rosters");
  const ch = (x: Raw, was: string | undefined, k = "channel") => (x[k] === undefined ? was ?? "" : id(x[k]));
  const rot = /^(x|anarchy_series|anarchy_open|challenge):(zones|tower|rainmaker|clams)$/;
  return {
    profile: r.profile === undefined ? cur?.profile ?? "" : one(r.profile, ["", "solo", "team"] as const, ""),
    lang: r.lang === undefined ? cur?.lang ?? null : isAppLang(r.lang) ? r.lang : null,
    recap: {
      on: bool(rc.on, c1?.on ?? false), channel: ch(rc, c1?.channel), live: bool(rc.live, c1?.live ?? true), min: num(rc.min, 1, 20, c1?.min ?? 3),
      maps: bool(rc.maps, c1?.maps ?? true), hideName: bool(rc.hideName, c1?.hideName ?? false), private: bool(rc.private, c1?.private ?? false),
    },
    rotations: {
      on: bool(ro.on, c2?.on ?? false), channel: ch(ro, c2?.channel), modes: list(ro.modes, RANKED_MODES, c2?.modes ?? ["x", "anarchy_series", "anarchy_open"]),
      next: num(ro.next, 0, 5, c2?.next ?? 2), mine: bool(ro.mine, c2?.mine ?? true), role: ch(ro, c2?.role, "role"),
      alerts: Array.isArray(ro.alerts) ? [...new Set(ro.alerts.map(String).filter((x) => rot.test(x)))] : c2?.alerts ?? [],
    },
    feats: {
      on: bool(fe.on, c3?.on ?? false), channel: ch(fe, c3?.channel), records: bool(fe.records, c3?.records ?? true), tier: one(fe.tier, ["", "b", "a", "o"] as const, c3?.tier ?? "a"),
      badges: bool(fe.badges, c3?.badges ?? true), streak: num(fe.streak, 0, 20, c3?.streak ?? 5),
    },
    week: { on: bool(we.on, c4?.on ?? false), channel: ch(we, c4?.channel), day: num(we.day, 0, 6, c4?.day ?? 0), hour: num(we.hour, 0, 23, c4?.hour ?? 20) },
    results: { on: bool(re.on, c5?.on ?? false), channel: ch(re, c5?.channel), comps: bool(re.comps, c5?.comps ?? true), names: bool(re.names, c5?.names ?? false), codes: bool(re.codes, c5?.codes ?? true), min: num(re.min, 1, 9, c5?.min ?? 2) },
    scrims: {
      on: bool(sc.on, c6?.on ?? false), channel: ch(sc, c6?.channel), role: ch(sc, c6?.role, "role"), short: bool(sc.short, c6?.short ?? true), event: bool(sc.event, c6?.event ?? false), sheet: ch(sc, c6?.sheet, "sheet"),
      remind: Array.isArray(sc.remind) ? [...new Set(sc.remind.map((x) => num(x, 5, 2880, 0)).filter(Boolean))].sort((a, b) => b - a).slice(0, 3) : c6?.remind ?? [60],
    },
    polls: { list: Array.isArray(po.list) ? po.list.slice(0, MOST_PLANS).map(cleanPlan) : c7?.list ?? [] },
    rosters: { list: Array.isArray(rt.list) ? rt.list.slice(0, MOST_ROSTERS).map(cleanRoster) : c13?.list ?? [] },
    commands: { on: bool(co.on, c8?.on ?? false), list: list(co.list, COMMANDS, c8?.list ?? ["rotation", "stats", "weapon", "map", "session", "scrim", "poll", "replays"]), hidden: bool(co.hidden, c8?.hidden ?? false), role: ch(co, c8?.role, "role") },
    ask: { ai: bool(as.ai, c9?.ai ?? false), perHour: num(as.perHour, 1, 100, c9?.perHour ?? 20) },
    welcome: { on: bool(wl.on, c10?.on ?? false), channel: ch(wl, c10?.channel), text: text(wl.text, 1000, c10?.text ?? ""), role: ch(wl, c10?.role, "role"), bye: bool(wl.bye, c10?.bye ?? false), byeText: text(wl.byeText, 1000, c10?.byeText ?? "") },
    roles: { on: bool(rl.on, c11?.on ?? false), menus: Array.isArray(rl.menus) ? rl.menus.slice(0, MOST_MENUS).map(cleanMenu) : c11?.menus ?? [] },
    messages: { list: Array.isArray(ms.list) ? ms.list.slice(0, MOST_MESSAGES).map(cleanMessage) : c12?.list ?? [] },
  };
}

/** Given to those who run a roster, as soon as one has captains: what they ask for is done, on Discord only. */
export const CAPTAIN_COMMANDS = ["plan", "cancel", "score", "ask"] as const;
export type CaptainId = typeof CAPTAIN_COMMANDS[number];
/** What only a team needs. */
const TEAM_COMMANDS: CommandId[] = ["scrim", "poll", "replays"];
/** What runs: in solo, the team's parts sleep, their settings kept for later. */
export const inUse = (s: ServerSettings): ServerSettings => (s.profile !== "solo" ? s : {
  ...s, rosters: { list: [] }, scrims: { ...s.scrims, on: false }, polls: { list: s.polls.list.map((p) => ({ ...p, on: false })) }, results: { ...s.results, on: false }, commands: { ...s.commands, list: s.commands.list.filter((c) => !TEAM_COMMANDS.includes(c)) },
});

/** The bot itself: its token (sealed, never in a backup), who it is, whether it may run, the line under its name. */
export type BotConfig = { token: string; on: boolean; app: string; user: string; name: string; status: "" | "rotation" | "session"; server: string };
export const cleanConfig = (v: unknown): BotConfig => {
  const x = obj(v);
  return { token: text(x.token, 200), on: bool(x.on, true), app: id(x.app), user: id(x.user), name: text(x.name, 80), status: one(x.status, ["", "rotation", "session"] as const, "rotation"), server: id(x.server) };
};
/** What a token looks like: three parts, the first of which is the bot's own number. */
export const goodToken = (s: string): string | null => {
  const t = s.trim().replace(/^Bot\s+/i, "").replace(/^"|"$/g, "");
  return /^[\w-]{20,40}\.[\w-]{5,10}\.[\w-]{25,60}$/.test(t) ? t : null;
};

// The shape of what the bot posts (1.9.3), and the small words of Discord: times each reader sees in their own hour, mentions,
// names whose signs must not become bold or italic. What is built here is what the page shows as a preview.
import type { App } from "../app.ts";
import type { ServerSettings } from "./settings.ts";
import { type Dict, dict, fill } from "../i18n_server.ts";
import type { AppLang } from "../lang.ts";
import { Localizer } from "../lexicon/localize.ts";
import type { Rule } from "../types.ts";

export type Field = { name: string; value: string; inline?: boolean };
export type Card = { title?: string; description?: string; color?: number; fields?: Field[]; footer?: { text: string }; thumbnail?: { url: string }; image?: { url: string }; author?: { name: string } };
/** `pics`: pictures of this PC sent with the message (attachment://name). `ping`: who is really called; anybody else is only named. */
export type Message = { content?: string; embeds?: Card[]; pics?: { name: string; key: string }[]; ping?: { users?: string[]; roles?: string[] }; /** One of Discord's own polls. */ poll?: { question: string; answers: { text: string; emoji: string }[]; multi: boolean; hours: number }; /** The message it answers. */ reply?: string };

export type Ctx = { app: App; acc: string; lang: AppLang; loc: Localizer; d: Dict; now: Date; set: ServerSettings; player: string };
export function ctxOf(app: App, set: ServerSettings, now: Date): Ctx | null {
  const acc = app.accountId, lang = set.lang ?? app.settings().lang;
  return acc ? { app, acc, lang, loc: new Localizer(app.repo.lexicon(), lang), d: dict(lang), now, set, player: app.repo.getAccount(acc)?.name ?? "" } : null;
}

export const COLOR = { lime: 0xD6F53D, loss: 0xFF8A4C, grey: 0x8A8A94, x: 0x22E0B0, anarchy: 0xFF8A1F, turf: 0x4DF05A, violet: 0xB49CFF, gold: 0xFFC23D };
export const hex = (s: string) => Number.parseInt(s.slice(1), 16);
const LIMITS = { title: 256, description: 4096, name: 256, value: 1024, footer: 2048, all: 6000 };
export const cut = (s: string, n: number) => ([...s].length <= n ? s : `${[...s].slice(0, n - 1).join("")}…`);
/** A name as it is: its signs stay signs, and it calls nobody. */
export const plain = (s: string) => s.replace(/[\\*_~`|>[\]]/g, "\\$&").replace(/^[#-]/, "\\$&").replace(/@/g, "@\u200b").replace(/</g, "‹").replace(/\n/g, " ");
export const stamp = (at: string | Date | number, how: "t" | "d" | "D" | "f" | "F" | "R" = "t") => `<t:${Math.floor(new Date(at).getTime() / 1000)}:${how}>`;
export const who = (id: string) => `<@${id}>`;
export const role = (id: string) => `<@&${id}>`;

export const pct = (c: Pick<Ctx, "lang">, rate: number) => new Intl.NumberFormat(c.lang, { style: "percent", maximumFractionDigits: 0 }).format(rate);
export const n1 = (c: Pick<Ctx, "lang">, v: number) => new Intl.NumberFormat(c.lang, { maximumFractionDigits: 1 }).format(v);
export const signed = (c: Pick<Ctx, "lang">, v: number, most = 1) => `${v >= 0 ? "+" : "−"}${new Intl.NumberFormat(c.lang, { maximumFractionDigits: most }).format(Math.abs(v))}`;
export const ruleOf = (c: Pick<Ctx, "d">, r: Rule | string) => c.d.rulesShort[r as "zones"] ?? r;
export const modeOf = (c: Pick<Ctx, "d">, m: string) => c.d.modes[m as "x"] ?? m;
export const stageOf = (c: Pick<Ctx, "loc">, id: string, name: string) => plain(c.loc.name("stage", id, name));
export const weaponOf = (c: Pick<Ctx, "loc">, id: string, name: string) => plain(c.loc.name("weapon", id, name));
export const say = (c: Pick<Ctx, "d">, k: keyof Dict["bot"]["say"], v: Record<string, string | number> = {}) => fill(c.d.bot.say[k], v);

/** " : " in French, ": " in English, "：" in Japanese. */
export const colon = (c: Pick<Ctx, "d">) => c.d.bot.say.colon;

/** One picture of this PC, under a name of its own; nothing when it has not been downloaded. */
export function picture(c: Pick<Ctx, "app" | "loc">, kind: "weapon" | "stage", id: string | null | undefined, name: string): { pics: Message["pics"]; url: { url: string } | undefined } {
  const key = c.loc.img(kind, id)?.replace(/^\/img\//, "");
  if (!key || !/\.(png|jpe?g|webp)$/i.test(key) || !c.app.images.has(key)) return { pics: [], url: undefined };
  const file = `${name}.${key.split(".").pop()!.toLowerCase()}`;
  return { pics: [{ name: file, key }], url: { url: `attachment://${file}` } };
}

/** Within what Discord accepts: too long is cut, empty is left out. */
export function fit(m: Message): Message {
  let left = LIMITS.all;
  const take = (s: string | undefined, n: number) => {
    const v = cut((s ?? "").trim(), Math.max(0, Math.min(n, left)));
    left -= v.length;
    return v || undefined;
  };
  return {
    ...m, content: m.content ? cut(m.content, 2000) : undefined,
    poll: m.poll ? { ...m.poll, question: cut(m.poll.question, 300), answers: m.poll.answers.slice(0, 10).map((a) => ({ ...a, text: cut(a.text, 55) })) } : undefined,
    embeds: (m.embeds ?? []).slice(0, 10).map((e) => {
      const title = take(e.title, LIMITS.title), footer = take(e.footer?.text, LIMITS.footer), description = take(e.description, LIMITS.description);
      const fields = (e.fields ?? []).slice(0, 25).map((f) => ({ name: take(f.name, LIMITS.name) ?? "\u200b", value: take(f.value, LIMITS.value) ?? "", inline: !!f.inline })).filter((f) => f.value);
      return { ...e, title, description, fields: fields.length ? fields : undefined, footer: footer ? { text: footer } : undefined };
    }).filter((e) => e.title || e.description || e.fields || e.image),
  };
}
/** As Discord wants it: only those who must be called are. */
export const wire = (m: Message) => ({ content: m.content ?? "", embeds: m.embeds ?? [], allowed_mentions: { parse: [], users: (m.ping?.users ?? []).slice(0, 100), roles: (m.ping?.roles ?? []).slice(0, 100) },
  ...(m.reply ? { message_reference: { message_id: m.reply, fail_if_not_exists: false } } : {}), ...(m.poll ? { poll: asPoll(m.poll) } : {}),
});
const asPoll = (p: NonNullable<Message["poll"]>) => ({
  question: { text: p.question }, duration: p.hours, allow_multiselect: p.multi, layout_type: 1,
  answers: p.answers.map((a) => ({ poll_media: { text: a.text, ...(a.emoji ? { emoji: /^\w+:\d+$/.test(a.emoji) ? { id: a.emoji.split(":")[1] } : { name: a.emoji } } : {}) } })),
});

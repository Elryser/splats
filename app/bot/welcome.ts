// The server's part (1.9.3): who comes in and who leaves, the roles one takes with a reaction, the messages the player writes.
import { cut, hex, type Ctx, type Message, plain, role, say, who } from "./message.ts";
import type { OwnMessage, RoleMenu } from "./settings.ts";

/** What may stand in a text, in French or in English: {membre}, {serveur}, {nombre}. */
const WORDS: Record<string, "member" | "server" | "count"> = { membre: "member", member: "member", serveur: "server", server: "server", nombre: "count", count: "count" };
export const filled = (text: string, v: Record<"member" | "server" | "count", string>) => text.replace(/\{(\p{L}+)\}/gu, (all, w: string) => (WORDS[w.toLowerCase()] ? v[WORDS[w.toLowerCase()]] : all));

const GROUP = 3;
/** One line each while they are few; together when the PC comes back after a busy day. */
export function hello(c: Ctx, users: string[], server: { name: string; members: number }): Message {
  const text = c.set.welcome.text.trim() || c.d.bot.say.hello, v = (member: string) => filled(text, { member, server: plain(server.name), count: String(server.members) });
  return { content: cut(users.length <= GROUP ? users.map((u) => v(who(u))).join("\n") : v(users.map(who).join(" ")), 2000), ping: { users } };
}
/** Who left cannot be called any more: only the name is left. */
export const bye = (c: Ctx, name: string, server: { name: string; members: number }): Message => ({ content: cut(filled(c.set.welcome.byeText.trim() || c.d.bot.say.bye, { member: `**${plain(name)}**`, server: plain(server.name), count: String(server.members) }), 2000) });

export function menuCard(c: Ctx, m: RoleMenu): Message {
  const show = (e: string) => (/^\w+:\d+$/.test(e) ? `<:${e}>` : e);
  return {
    embeds: [{
      title: m.title || say(c, "roles"), color: 0xB49CFF,
      description: [m.text, m.text ? "" : null, ...m.items.map((i) => `${show(i.emoji)} ${role(i.role)}${i.label ? ` ${i.label}` : ""}`)].filter((x) => x !== null).join("\n"),
      footer: { text: say(c, m.one ? "rolesOne" : "rolesHow") },
    }],
  };
}
/** The player's own words, sent as they are; only the people and roles written in them are called. */
export function own(m: Pick<OwnMessage, "body" | "embed">): Message {
  const e = m.embed, ids = (re: RegExp) => [...new Set([...m.body.matchAll(re)].map((x) => x[1]))];
  return {
    content: m.body.trim() || undefined, ping: { users: ids(/<@!?(\d+)>/g), roles: ids(/<@&(\d+)>/g) },
    embeds: e && (e.title || e.text || e.image) ? [{ title: e.title || undefined, description: e.text || undefined, color: hex(e.color), footer: e.footer ? { text: e.footer } : undefined, image: e.image ? { url: e.image } : undefined }] : [],
  };
}
/** The next time a message is due, after it has been sent; null: never again. The hour of the PC stays the same through the change of hour. */
export function nextTime(at: string, every: OwnMessage["every"], now: Date): string | null {
  if (!every) return null;
  const d = new Date(at), step = every === "day" ? 1 : 7;
  while (d <= now) d.setDate(d.getDate() + step);
  return d.toISOString();
}

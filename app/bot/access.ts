// What the bot may do in a server (1.9.3), worked out as Discord does: its roles, then what each channel changes. The page
// tells what is missing before anything fails.
export type Role = { id: string; name: string; color: number; position: number; permissions: string; managed: boolean };
export type Channel = { id: string; name: string; type: number; position: number; parent_id: string | null; permission_overwrites?: { id: string; type: number; allow: string; deny: string }[] };
export type Place = { id: string; name: string; icon: string | null; owner: string; roles: Role[]; channels: Channel[]; mine: string[]; members: number };

export const CAN = {
  reactions: 1n << 6n, view: 1n << 10n, send: 1n << 11n, messages: 1n << 13n, embeds: 1n << 14n, files: 1n << 15n, history: 1n << 16n, roles: 1n << 28n, events: 1n << 44n, polls: 1n << 49n,
} as const;
export type Can = keyof typeof CAN;
const ADMIN = 1n << 3n, ALL = (1n << 60n) - 1n;
/** What the invitation asks for: enough for every part, and nothing that moderates people. */
export const ASKED: Can[] = ["view", "send", "embeds", "files", "history", "reactions", "messages", "roles", "events", "polls"];
export const askedBits = () => ASKED.reduce((a, k) => a | CAN[k], 0n).toString();
export const inviteUrl = (app: string) => `https://discord.com/oauth2/authorize?client_id=${app}&scope=bot+applications.commands&permissions=${askedBits()}`;
/** Channels one writes in: text and announcements. */
export const isText = (c: Pick<Channel, "type">) => c.type === 0 || c.type === 5;

export function serverBits(p: Place): bigint {
  const all = p.roles.filter((r) => r.id === p.id || p.mine.includes(r.id)).reduce((a, r) => a | BigInt(r.permissions || "0"), 0n);
  return all & ADMIN ? ALL : all;
}
export function channelBits(p: Place, c: Channel, me: string): bigint {
  let bits = serverBits(p);
  if (bits === ALL) return ALL;
  const o = c.permission_overwrites ?? [], put = (l: typeof o) => {
    if (!l.length) return;
    bits = (bits & ~l.reduce((a, x) => a | BigInt(x.deny || "0"), 0n)) | l.reduce((a, x) => a | BigInt(x.allow || "0"), 0n);
  };
  put(o.filter((x) => x.id === p.id));
  put(o.filter((x) => x.type === 0 && x.id !== p.id && p.mine.includes(x.id)));
  put(o.filter((x) => x.type === 1 && x.id === me));
  return bits;
}
export const missing = (bits: bigint, need: Can[]): Can[] => need.filter((k) => !(bits & CAN[k]));

/** Roles that open the server's doors: SPLATS never gives them away for a click. */
const POWERS = [1, 2, 3, 4, 5, 7, 13, 22, 23, 24, 27, 28, 29, 30, 33, 34, 40].reduce((a, n) => a | (1n << BigInt(n)), 0n);
export const top = (p: Place) => Math.max(0, ...p.roles.filter((r) => p.mine.includes(r.id)).map((r) => r.position));
export type RoleTrouble = "power" | "high" | "managed" | null;
export function roleTrouble(p: Place, r: Role): RoleTrouble {
  if (r.managed) return "managed";
  // What everybody may already do opens nothing.
  const all = BigInt(p.roles.find((x) => x.id === p.id)?.permissions || "0");
  if (BigInt(r.permissions || "0") & ~all & POWERS) return "power";
  return r.position >= top(p) ? "high" : null;
}

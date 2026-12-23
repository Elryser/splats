// The Discord status (1.9.1): while a session is being played, the player's friends see the match under their name. The
// Discord app open on this PC is asked for it by the launcher (launcher.c, discordLoop): no account, no password. This part
// writes what to show in <data>/run/discord.json, and takes the file away when there is nothing to show.
import { join } from "node:path";
import { APP_VERSION, UPDATE_REPO } from "../config.ts";
import type { AppLang } from "../lang.ts";
import type { MatchRow } from "../types.ts";
import type { Session } from "../analyze/sessions.ts";
import { dict, fill } from "../i18n_server.ts";

export type PresenceSettings = {
  on: boolean;
  /** What it shows: the mode and its rule, the set (or the session's count), the X Power won. */
  mode: boolean;
  set: boolean;
  xp: boolean;
  /** "Discover SPLATS", a button the others see. */
  button: boolean;
  /** Nothing during private battles: nobody has to know about a scrim. */
  quietPrivate: boolean;
};
export const PRESENCE_DEFAULT: PresenceSettings = { on: false, mode: true, set: true, xp: true, button: false, quietPrivate: true };
export function cleanPresence(v: unknown, cur: PresenceSettings = PRESENCE_DEFAULT): PresenceSettings {
  const x = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return Object.fromEntries(Object.entries(cur).map(([k, was]) => [k, typeof x[k] === "boolean" ? x[k] : was])) as PresenceSettings;
}

export type Shown = { details: string; state: string | null; since: string; button: boolean };
/** Discord cuts at 128 letters, and wants at least two. */
const line = (s: string) => (s.length > 128 ? `${s.slice(0, 127)}…` : s.padEnd(2));

/** What the friends see; null: nothing. `last` is the session's last match. */
export function shown(s: PresenceSettings, session: Session | null, last: MatchRow | null, lang: AppLang): Shown | null {
  if (!s.on || !session?.current || !last || (last.mode === "private" && s.quietPrivate)) return null;
  const d = dict(lang), w = d.dstatus, set = last.set, open = !!set && !set.placement && set.wins < set.maxWins && set.losses < set.maxLosses;
  const xp = Math.round(Object.values(session.xp).reduce((a, v) => a + (v ?? 0), 0)), n = session.wins + session.losses;
  const second = [
    s.set ? (open ? fill(w.set, { a: set!.wins, b: set!.losses }) : n ? fill(w.session, { w: session.wins, n }) : null) : null,
    s.xp && xp ? `${xp > 0 ? "+" : "−"}${Math.abs(xp)} XP` : null,
  ].filter(Boolean).join(" · ");
  const mode = last.mode === "turf" ? d.rules.turf : `${d.modes[last.mode]} · ${d.rules[last.rule]}`;
  return { details: line(s.mode ? mode : w.playing), state: second ? line(second) : null, since: session.start, button: s.button };
}

/** Discord's own words for it. `plain`: without what an older Discord app may refuse. */
export function activity(x: Shown, lang: AppLang, plain = false): Record<string, unknown> {
  return {
    type: 0, details: x.details, ...(x.state ? { state: x.state } : {}), timestamps: { start: Date.parse(x.since) },
    // Under the name, the match rather than "SPLATS".
    ...(plain ? {} : { status_display_type: 2, assets: { large_image: `https://raw.githubusercontent.com/${UPDATE_REPO.replace("-releases", "")}/main/app/ui/brand/discord.png`, large_text: `SPLATS ${APP_VERSION}` } }),
    ...(x.button ? { buttons: [{ label: dict(lang).dstatus.button, url: `https://github.com/${UPDATE_REPO}/releases/latest` }] } : {}),
  };
}

export type Link = { state: "ok" | "closed" | "error" | "waiting"; name: string | null; avatar: string | null; error: string | null };
/** How the launcher got on with Discord: its file, "ok<tab>id<tab>picture<tab>name". */
export function readLink(text: string | null): Link {
  const [what, ...f] = (text ?? "").trim().split("\t"), none = { name: null, avatar: null, error: null };
  const words = (s: string | undefined) => {
    try {
      return JSON.parse(`"${s ?? ""}"`) as string; // still written as in Discord's JSON
    } catch {
      return s ?? "";
    }
  };
  if (what === "ok") return { state: "ok", ...none, name: words(f[2]) || null, avatar: /^\d+$/.test(f[0] ?? "") && /^\w+$/.test(f[1] ?? "") ? `https://cdn.discordapp.com/avatars/${f[0]}/${f[1]}.png?size=128` : null };
  if (what === "closed") return { state: "closed", ...none };
  return what === "error" ? { state: "error", ...none, error: words(f[0]) || "?" } : { state: "waiting", ...none };
}

export class Presence {
  private written: string | null = null;
  private plain = false;
  private n = 0;
  constructor(private run: string, private appId: string | null) {}
  available = () => !!this.appId;
  link = async (): Promise<Link> => readLink(await Deno.readTextFile(join(this.run, "discord")).catch(() => null));

  /**
   * Shows it, or clears it (null). While `on` with nothing to show, an empty status keeps the link: the settings page can
   * say whose account it is.
   */
  async show(x: Shown | null, on: boolean, lang: AppLang): Promise<void> {
    const file = join(this.run, "discord.json");
    if (!on || !this.appId) {
      if (this.written !== "") await Deno.remove(file).catch(() => {});
      this.written = "";
      return;
    }
    // An error about the picture or the display: the same thing in its plainest form.
    if (x && !this.plain && (await this.link()).state === "error") this.plain = true;
    const what = JSON.stringify(x ? activity(x, lang, this.plain) : null);
    if (what === this.written) return;
    this.written = what;
    await Deno.writeTextFile(`${file}.tmp`, `${this.appId}\n{"cmd":"SET_ACTIVITY","args":{"pid":%PID%,"activity":${what}},"nonce":"${++this.n}"}`);
    await Deno.rename(`${file}.tmp`, file);
  }
}

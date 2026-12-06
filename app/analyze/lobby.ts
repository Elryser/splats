// "Punishment matchmaking", measured (1.2): on a session's losses, were your teammates weaker, or your opponents
// stronger, than in your usual losses? Losing teams always look worse, so the yardstick is your other losses,
// not your wins. Net = (splats + assists − deaths) per minute.
import { MIN_DURATION_SEC, type TeamRow } from "./performance.ts";

/** Per minute: the gap that counts as weaker or stronger than usual. */
export const LOBBY_GAP = 0.25;
const MIN_LOSSES = 3, MIN_BASE = 10;

export type LobbyCheck = {
  losses: number;
  /** Teammates and opponents against your usual losses, per minute (negative: weaker), or null. */
  allies: number | null;
  enemies: number | null;
  verdict: "allies" | "enemies" | "usual" | null;
};

type Loss = { key: string; fam: string; allies: number; enemies: number };
const fam = (r: TeamRow) => (r.mode === "turf" || r.mode === "fest" ? "turf" : "ranked");
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const net = (r: TeamRow) => ((r.kills ?? 0) + (r.assists ?? 0) - (r.deaths ?? 0)) / (r.durationSec / 60);

function losses(rows: TeamRow[]): Loss[] {
  const byKey = new Map<string, TeamRow[]>();
  for (const r of rows) byKey.set(r.key, [...(byKey.get(r.key) ?? []), r]);
  const out: Loss[] = [];
  for (const [key, rs] of byKey) {
    const self = rs.find((r) => r.isSelf);
    if (!self || self.outcome !== "loss" || self.durationSec < MIN_DURATION_SEC || self.mode === "private") continue;
    const al = rs.filter((r) => r.team === "mine" && !r.isSelf && r.kills != null), en = rs.filter((r) => r.team !== "mine" && r.kills != null);
    if (!al.length || !en.length) continue;
    out.push({ key, fam: fam(self), allies: mean(al.map(net)), enemies: mean(en.map(net)) });
  }
  return out;
}

export function lobbyCheck(rows: TeamRow[], sessionKeys: Set<string>): LobbyCheck {
  const all = losses(rows);
  const mine = all.filter((l) => sessionKeys.has(l.key));
  const base = new Map<string, Loss[]>();
  for (const l of all) if (!sessionKeys.has(l.key)) base.set(l.fam, [...(base.get(l.fam) ?? []), l]);
  const da: number[] = [], de: number[] = [];
  for (const l of mine) {
    const b = base.get(l.fam);
    if (!b || b.length < MIN_BASE) continue;
    da.push(l.allies - mean(b.map((x) => x.allies)));
    de.push(l.enemies - mean(b.map((x) => x.enemies)));
  }
  if (da.length < MIN_LOSSES) return { losses: mine.length, allies: null, enemies: null, verdict: null };
  const allies = mean(da), enemies = mean(de);
  const verdict = allies <= -LOBBY_GAP ? "allies" : enemies >= LOBBY_GAP ? "enemies" : "usual";
  return { losses: mine.length, allies: Math.round(allies * 100) / 100, enemies: Math.round(enemies * 100) / 100, verdict };
}

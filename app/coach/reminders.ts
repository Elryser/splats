// "Tell me when it starts" (1.9.4): one rotation, once. The rotations one always wants to hear about stay in the settings (rotation_alerts.ts).
import type { Repo } from "../db/repo.ts";
import type { AppLang } from "../lang.ts";
import type { RotationSlot } from "../schedules/schedules.ts";
import type { Rule } from "../types.ts";
import { dueRotationAlerts } from "./rotation_alerts.ts";
import type { Alert } from "./stoploss.ts";

export type Reminder = { mode: string; rule: string; start: string };
const MAX = 10;

export function reminders(repo: Repo): Reminder[] {
  try {
    const l = JSON.parse(repo.getMeta("reminders") ?? "[]");
    return Array.isArray(l) ? l.filter((r) => typeof r?.start === "string") : [];
  } catch {
    return [];
  }
}
const same = (r: Reminder) => (s: { mode: string; rule: string; start: string }) => s.mode === r.mode && s.rule === r.rule && s.start === r.start;

export function addReminder(repo: Repo, r: Reminder, slots: RotationSlot[], now: Date): boolean {
  if (!slots.some((s) => same(r)(s) && Date.parse(s.start) > now.getTime())) return false;
  const l = reminders(repo);
  if (!l.some(same(r))) repo.setMeta("reminders", JSON.stringify([...l, { mode: r.mode, rule: r.rule, start: r.start }].slice(-MAX)));
  return true;
}

/** Those whose rotation has just started; they leave the list, with those that were missed. */
export function dueReminders(repo: Repo, slots: RotationSlot[], now: Date, winRate: (stageId: string, rule: Rule) => { n: number; rate: number | null }, lang: AppLang): Alert[] {
  const l = reminders(repo), over = l.filter((r) => Date.parse(r.start) <= now.getTime());
  if (!over.length) return [];
  repo.setMeta("reminders", JSON.stringify(l.filter((r) => !over.includes(r))));
  const mine = slots.filter((s) => over.some((r) => same(r)(s)));
  return dueRotationAlerts(mine, mine.map((s) => `${s.mode}:${s.rule}`), now, winRate, lang);
}

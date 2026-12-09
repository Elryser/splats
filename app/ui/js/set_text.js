// A set as text to paste in Discord (1.3.8): the score, each match, your side's players over the set, and the
// replay codes that still work. No page access here, so a test can read it.
import { fmtReplay } from "./format.js";

/**
 * `side` and `opp` are the two teams' names; `date` and `until` format the set's start and a code's last day.
 */
export function setText(s, { t, side, opp, date, until }) {
  const res = (m) => (m.outcome === "win" ? t("outcome.win") : m.outcome === "loss" ? t("outcome.loss") : t("outcome.excluded"));
  const score = (m) => (m.myScore != null ? ` ${m.myScore} – ${m.theirScore}` : "");
  const lines = [
    `**${side} ${s.wins} – ${s.losses} ${opp}** · ${s.format ?? t("team.scrim", { n: s.matches.length })} · ${date(s.start)}`,
    ...s.matches.map((m, i) => `${i + 1}. ${t(`rules.${m.rule}`)} · ${m.stageName} · ${res(m)}${score(m)}`),
    "",
    `**${side}** (${t("history.kam")} · ${t("analysis.specials")})`,
    ...s.players.filter((p) => p.team === "mine")
      .map((p) => `- ${p.name} · ${p.weapons.map((w) => w.weaponName).join(", ")} · ${p.kills}/${p.assists}/${p.deaths} · ${p.specials}`),
  ];
  const codes = s.matches.map((m, i) => ({ m, i })).filter(({ m }) => m.replayCode && m.replay?.state === "ok");
  if (codes.length) {
    lines.push("", `**${t("team.replays")}**`,
      ...codes.map(({ m, i }) => `- ${i + 1}. \`${fmtReplay(m.replayCode)}\` (${t("replay.until", { date: until(m.replay.until) })})`));
  }
  return lines.join("\n");
}

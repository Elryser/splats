// One session: summary, every match, the matches to review and the journal.
import { h, mount } from "../dom.js";
import { t, fmtMinutes } from "../i18n.js";
import { fmtDateTime, fmtTime } from "../format.js";
import { anarchyPointsChip, backLink, delta, L, medalIcon, medalMarks, modeBadge, num, replayChip, replayNote, resultPill, xpDelta } from "./common.js";
import { journalWidget } from "./journal.js";
import { img, weaponIcon } from "../img.js";
import { recapButton } from "../recapimg.js";
import { goalBars } from "./goal.js";
import { countedLine, threadCard } from "./thread.js";
import { trialLine } from "./builds.js";
import { reviewLink } from "./review.js";
import { trialNote } from "./trial.js";
import { sessionFilm } from "./film_session.js";

const HELD = { ka: "form.heldKa", deaths: "form.heldDeaths", specials: "form.heldSpecials", paint: "form.heldPaint" };

/** "What holds up: ..." for the stat still at the usual level during a dip, or null. */
export function heldLine(held) {
  return held && HELD[held] ? h("p", { class: "held-line" }, t(HELD[held])) : null;
}

/** Bad luck or a drop in level, from the form of the session's matches; held: the stat that still holds. */
export function luckLine(luck, held = null) {
  if (!luck || luck.avg == null) return null;
  const parts = [`${t("form.label")} ${luck.avg}`];
  if (luck.losses) parts.push(t("form.goodLosses", { n: luck.goodLosses, t: luck.losses }));
  if (luck.carriedWins) parts.push(t("form.carried", { n: luck.carriedWins }));
  return h("div", { class: "luck-line" },
    h("p", { class: "muted num", title: t("form.help") }, parts.join(" · ")),
    h("p", { class: "dim small-note" }, t("form.scope")),
    luck.verdict ? h("p", { class: ["luck-verdict", luck.verdict] }, t(`form.${luck.verdict}`)) : null,
    luck.verdict === "level" ? heldLine(held) : null);
}

/** First splats and objective medals of the session, only when there are some (presences count, not absences). */
function medalsLine(m) {
  if (!m || (!m.firstKo && !m.objective)) return null;
  return h("p", { class: "medal-line num" },
    m.firstKo ? h("span", {}, medalIcon("firstKo"), ` ${t("medals.firstKo")} : ${m.firstKo}`) : null,
    m.objective ? h("span", {}, medalIcon("objective"), ` ${t("medals.objectiveMany")} : ${m.objective}`) : null);
}

export async function render(root, ctx, id) {
  let d;
  try {
    d = await ctx.api.get(`/api/sessions/${encodeURIComponent(id ?? "")}`);
    ctx.matchList({ items: d.matches });
  } catch {
    mount(root, h("h1", { class: "page-title" }, t("sessions.notFound")), h("a", { href: "#/sessions" }, t("match.back")));
    return;
  }
  const s = d.session;
  // 1.3.20: a build tried for the first time during this session, with its link to Builds.
  const trial = await ctx.api.get("/api/builds/trial").then((x) => x.trial).catch(() => null);
  const trials = await ctx.api.get("/api/trials").catch(() => null);
  const keys = new Set(d.matches.map((m) => m.key));
  const newBuild = trial && d.matches.some((m) => m.playedAt === trial.since) && keys.size ? trial : null;
  const review = (r) => {
    const note = h("input", { class: "input small", value: r.note ?? "", maxlength: "500", placeholder: t("review.notePlaceholder"), "aria-label": t("review.note") });
    const done = h("input", { type: "checkbox", checked: r.done, "aria-label": t("review.done") });
    const save = () => ctx.api.post(`/api/reviews/${encodeURIComponent(r.key)}`, { done: done.checked, note: note.value }).catch(() => {});
    done.addEventListener("change", save);
    note.addEventListener("change", save);
    const m = r.match;
    return h("div", { class: ["review", r.done ? "done" : null] },
      h("div", { class: "between" },
        h("strong", {}, t(`review.${r.reason}`)),
        h("label", { class: "review-done" }, done, t("review.done"))),
      m ? h("a", { class: "muted", href: `#/match/${encodeURIComponent(m.key)}` }, `${fmtTime(m.playedAt, L())} · ${m.stageName} · ${t(`rulesShort.${m.rule}`)}`) : null,
      h("div", {}, `${t("match.replayCode")} : `, replayChip(m?.replayCode, m?.replay) ?? h("span", { class: "dim" }, t("match.noReplayCode")), " ", replayNote(m?.replay)),
      reviewLink(m),
      note);
  };
  const share = recapButton(() => {
    const n = s.wins + s.losses;
    const weapons = [...new Map(d.matches.map((m) => [m.weaponId, { img: m.weaponImg, name: m.weaponName }])).values()];
    return {
      kicker: t("share.sessionKicker"),
      title: fmtDateTime(s.start, L()),
      name: ctx.status?.account?.name ?? "",
      big: { left: s.wins, right: s.losses, caption: `${n} ${t("sessions.matches")} · ${n ? Math.round((s.wins / n) * 100) : 0} %` },
      lines: [
        ...Object.entries(s.xp).map(([rule, v]) => ({ label: `XP ${t(`rulesShort.${rule}`)}`, value: delta(v), tone: v > 0 ? "win" : v < 0 ? "loss" : null })),
        s.anarchyPoints
          ? { label: t("sessions.pointsLabel"), value: `${s.anarchyPoints.net >= 0 ? "+" : "−"}${num(Math.abs(s.anarchyPoints.net))}`, tone: s.anarchyPoints.net > 0 ? "win" : s.anarchyPoints.net < 0 ? "loss" : null }
          : null,
        { label: t("share.duration"), value: fmtMinutes(s.minutes), tone: null },
        s.streak ? { label: t("share.end"), value: s.streak > 0 ? `+${s.streak}` : `${s.streak}`, tone: s.streak > 0 ? "win" : "loss" } : null,
      ].filter(Boolean),
      weapons,
    };
  }, `SPLATS-session-${s.id}.png`);
  const counts = [countedLine(d.matches), luckLine(d.luck, d.held), trialLine(ctx, newBuild, "builds.sessionNew"), ...trialNote(trials, d.matches), medalsLine(d.medals)].filter(Boolean);
  const weaponNames = [...new Set(d.matches.map((m) => m.weaponName))], film = sessionFilm(ctx, d.matches);
  mount(root,
    h("div", { class: "between" }, backLink(ctx, "#/sessions"), share.button),
    share.box,
    h("div", { class: "se-head" },
      h("div", {},
        h("h1", { class: "page-title" }, fmtDateTime(s.start, L())),
        h("div", { class: "muted" }, [fmtMinutes(s.minutes), t("common.matches", { n: d.matches.length }), weaponNames.length <= 3 ? weaponNames.join(", ") : null].filter(Boolean).join(" · "))),
      h("div", { class: "se-side" },
        Object.entries(s.xp).map(([rule, v]) => h("div", { class: "se-xp num" }, h("span", { class: "muted" }, t(`rulesShort.${rule}`)), h("strong", { class: v >= 0 ? "pos" : "neg" }, delta(v)))),
        anarchyPointsChip(s.anarchyPoints),
        h("div", { class: "session-score num" }, h("span", { class: "pos" }, s.wins), " – ", h("span", { class: "neg" }, s.losses)))),
    threadCard(d.matches),
    film.el,
    h("div", { class: "se-cards" },
      h("div", { class: "stack" },
        counts.length ? h("section", { class: "card" }, h("h2", {}, t("thread.counted")), counts) : null,
        h("section", { class: "card" },
        d.goals?.length ? [h("h2", {}, t("thread.goals")), goalBars(d.goals)] : null,
        h("h2", {}, t("sessions.journal")), journalWidget(ctx, `session:${s.id}`, d.journal))),
      h("section", { class: "card" },
        h("h2", {}, t("review.title")),
        d.reviews.length ? d.reviews.map(review) : h("p", { class: "muted" }, t("review.none")))),
    h("section", { class: "card" },
        h("h2", {}, t("sessions.matchesTitle")),
        h("div", { class: "table-wrap" }, h("table", { class: "data num" },
          h("thead", {}, h("tr", {}, [t("history.date"), t("history.mode"), t("history.map"), t("history.weapon"), "K/A/D", t("form.label"), t("history.result"), "XP"].map((c) => h("th", { title: c === t("form.label") ? t("form.help") : null }, c)))),
          h("tbody", {}, d.matches.map((m) => {
            const open = () => ctx.navigate(`#/match/${encodeURIComponent(m.key)}`);
            const dx = xpDelta(m);
            return h("tr", { class: "clickable", tabindex: "0", onClick: open, onKeydown: (e) => e.key === "Enter" && open() },
              h("td", {}, fmtTime(m.playedAt, L())),
              h("td", {}, h("span", { class: "with-thumb" }, modeBadge(m.mode, 22), t(`rulesShort.${m.rule}`))),
              h("td", {}, h("span", { class: "with-thumb" }, img(m.stageImg, "", "", "stage-thumb"), m.stageName)),
              h("td", {}, h("span", { class: "with-thumb" }, weaponIcon(m.weaponImg, m.weaponName, 26), m.weaponName)),
              h("td", {}, `${m.kills ?? "–"}/${m.assists ?? "–"}/${m.deaths ?? "–"}`),
              h("td", { class: m.form == null ? "dim" : m.form < 40 ? "neg" : m.form >= 60 ? "pos" : null }, m.form ?? "—"),
              h("td", {}, h("span", { class: "with-thumb" }, resultPill(m), medalMarks(m.medals))),
              h("td", { class: dx == null ? "dim" : dx >= 0 ? "pos" : "neg" }, dx == null ? "—" : delta(dx)));
          }))))));
  return film.stop;
}

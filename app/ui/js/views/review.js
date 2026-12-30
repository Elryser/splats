// The match review (1.5). The replay plays in the game, on the console: SPLATS never sees it. At each death the
// player touches what killed them; the page counts, and Analysis > Review says what comes back. Made for the phone
// lying next to the console, and it works on the PC too. 1.9.5: when the match was recorded and read, each death plays by
// itself next to the question, in a loop until it is answered; without the picture, its time says where to go in the replay.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { fmtDateTime, fmtDuration } from "../format.js";
import { L, modeBadge, pct, replayChip, replayNote, scoreText } from "./common.js";
import { emptyState, needGauge } from "./states.js";
import { createPlayer } from "../film_player.js";
import { footage } from "../footage.js";
import { cast, deathItems, figures, seen } from "./film_parts.js";

const CAUSES = ["place", "duel", "flank", "special", "outnumbered", "rush", "trade", "revenge"];
/** 1.9.9: the words of players get a line that says what they mean here. */
const HINTS = ["trade", "revenge"];
const DRAW = {
  place: ["M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z", "m9.8 8 4.4 4.4M14.2 8l-4.4 4.4"],
  duel: ["M3 12h6M6.5 8.5 10 12l-3.5 3.5M21 12h-6M17.5 8.5 14 12l3.5 3.5"],
  flank: ["M5 19c9 1 14-4 13-12", "m13.5 9.5 4.5-3 3 4.5", "M6 6.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z"],
  special: ["m12 3 2.3 6 6.2.4-4.8 4 1.6 6.1L12 16l-5.3 3.5 1.6-6.1-4.8-4 6.2-.4z"],
  outnumbered: ["M6 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z", "M17 4a3 3 0 1 0 0 6 3 3 0 0 0 0-6z", "M17 14a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"],
  trade: ["m3 4 6 7M21 4l-6 7", "M9 6.5V11H4.5M15 6.5V11h4.5", "M12 14.5a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"],
  revenge: ["m4 4 5.5 5.5M9.5 4 4 9.5", "M20 7v4.5a5 5 0 0 1-5 5H8", "m11.5 13-3.5 3.5 3.5 3.5"],
  rush: ["m4 6 7 6-7 6zM13 6l7 6-7 6z"],
  unknown: ["M9 9a3 3 0 1 1 4.5 2.6c-1 .6-1.5 1.2-1.5 2.4M12 18v.01"],
};
const causeIcon = (id) => h("svg", { class: "rv-icon", viewBox: "0 0 24 24", "aria-hidden": "true" }, DRAW[id].map((d) => h("path", { d })));

export const reviewLink = (m, cls = "btn-small") => (m?.deaths || m?.players?.find((p) => p.isSelf)?.deaths
  ? h("a", { class: cls, href: `#/review/${encodeURIComponent(m.key)}` }, t("rv.open")) : null);

export async function render(root, ctx, key) {
  let d;
  try {
    if (!key) throw null; // the address without a match
    d = await ctx.api.get(`/api/deaths/${encodeURIComponent(key)}`);
  } catch {
    mount(root, h("section", { class: "card" }, emptyState({ title: t("rv.gone"), action: h("a", { class: "btn-small primary", href: "#/analysis/review" }, t("rv.back")) })));
    return;
  }
  const film = await ctx.api.get(`/api/film/${encodeURIComponent(key)}`).catch(() => null), falls = film?.film ? deathItems(film, cast(film).me) : [];
  // The recording of the match, or the few seconds OBS saved at each death.
  const tape = falls.length ? footage(film, { me: cast(film).me }) : null, parts = falls.map((x) => tape.part(seen(x), { marks: falls.map((y) => ({ t: y.t, kind: y.kind })) })), player = parts.some(Boolean) ? createPlayer() : null;
  let causes = d.causes, sending = Promise.resolve(), shown = -1;
  const note = h("p", { class: "error rv-error", role: "alert" });
  // Saved at each touch, one after the other, so a review stopped halfway is kept.
  const save = (next) => {
    causes = next;
    draw();
    sending = sending.then(() => ctx.api.post(`/api/deaths/${encodeURIComponent(d.key)}`, { causes: next })).then(() => mount(note, ""), () => mount(note, t("rv.notSaved")));
  };
  const box = h("div", { class: "rv" }), page = player ? h("div", { class: "rv-film" }, h("div", { class: "card" }, player), box) : box;
  /** The death in question, over and over. */
  const play = (k) => {
    if (!player || shown === k) return;
    shown = k;
    if (parts[k]) player.run([parts[k]], { again: true });
    else player.leave() ?? player.pause();
  };
  const draw = () => {
    const k = causes.length, done = k >= d.deaths, fall = done ? null : falls[k];
    const n = (id) => causes.filter((c) => c === id).length;
    const best = [...CAUSES].sort((a, b) => n(b) - n(a))[0];
    mount(box,
      h("div", { class: "rv-top" }, h("a", { href: `#/match/${encodeURIComponent(d.key)}`, class: "rv-back", "aria-label": t("match.back") }, "←"),
        h("div", {}, h("strong", {}, d.stageName),
          h("span", { class: "muted" }, [t(`rulesShort.${d.rule}`), t(`outcome.${d.outcome}Long`), scoreText(d)].filter(Boolean).join(" · ")))),
      d.replayCode ? h("div", { class: "rv-code" }, h("span", { class: "muted" }, t("match.replayCode")), replayChip(d.replayCode, d.replay), replayNote(d.replay)) : null,
      !d.deaths
        ? h("h1", { class: "rv-title" }, t("rv.noDeath"))
        : [
          h("h1", { class: "rv-title num", "aria-live": "polite" }, done ? t("rv.done") : t("rv.death", { n: k + 1, of: d.deaths })),
          h("div", { class: "rv-segs", "aria-hidden": "true" }, Array.from({ length: d.deaths }, (_, i) => h("i", { class: i < k ? "on" : i === k ? "now" : null }))),
          fall ? h("p", { class: "rv-fall" }, h("b", { class: "num" }, fmtDuration(fall.t)), h("span", {}, fall.text), fall.tags.map(([c, w]) => h("span", { class: c || null }, w))) : null,
          h("p", { class: "rv-help" }, done
            ? n(best) > 1 ? t("rv.here", { cause: t(`rv.c.${best}`), n: n(best) }) : t("rv.hereNone")
            : t(parts[k] ? "rv.watch" : k ? "rv.touch" : falls.length ? "rv.howAt" : "rv.how")),
          h("div", { class: "rv-grid" }, CAUSES.map((id) =>
            h("button", { type: "button", class: ["rv-cause", n(id) ? "on" : null, id === "outnumbered" && fall?.bad ? "seen" : null], disabled: done, onClick: () => save([...causes, id]) },
              h("span", {}, causeIcon(id), n(id) ? h("b", { class: "num" }, n(id)) : null), h("strong", {}, t(`rv.c.${id}`), HINTS.includes(id) ? h("small", {}, t(`rv.s.${id}`)) : null)))),
        ],
      note,
      h("div", { class: "rv-foot" },
        d.deaths ? h("button", { type: "button", class: "btn-small", disabled: !k, onClick: () => save(causes.slice(0, -1)) }, t("rv.undo")) : null,
        done
          ? d.next ? h("a", { class: "btn-small primary", href: `#/review/${encodeURIComponent(d.next)}` }, t("rv.next")) : null
          : h("button", { type: "button", class: "btn-small", onClick: () => save([...causes, "unknown"]) }, t("rv.c.unknown"))),
      h("a", { class: "rv-sum", href: "#/analysis/review" }, t("rv.back")));
    play(done ? falls.length : k);
  };
  mount(root, page);
  if (player) {
    player.load(parts.find(Boolean).clip);
    player.keysFrom(page);
  }
  draw();
  return () => player?.stop();
}

/** "What to keep in mind next session", in the player's words; SPLATS shows it again at the first match. */
function cueCard(d, ctx) {
  const saved = h("span", { class: "dim small-note", role: "status" });
  const input = h("input", { class: "input", id: "rv-cue", value: d.cue, maxlength: "120", placeholder: t("rv.cuePh") });
  input.addEventListener("change", async () => {
    const r = await ctx.api.post("/api/cue", { text: input.value }).catch(() => null);
    mount(saved, t(r ? "journal.saved" : "rv.notSaved"));
  });
  return h("section", { class: "card rv-cue" }, h("h2", {}, t("rv.cue")),
    ctx.status?.readOnly
      ? h("p", { class: d.cue ? "rv-cue-text" : "muted" }, d.cue || t("rv.cueNone"))
      : [h("label", { class: "muted", for: "rv-cue" }, t("rv.cueHelp")), input, saved]);
}

/** Analysis > Review: what comes back over the reviewed matches, and the next ones to review. */
export function reviewTab(d, ctx) {
  const max = Math.max(1, ...d.causes.map((c) => c.n)), top = d.top;
  const split = (label, n, of, cls) => of
    ? h("div", { class: "rv-split" }, h("div", {}, h("strong", {}, label), h("span", { class: "muted num" }, t("rv.of", { n, of }))),
      h("div", { class: "rv-bar" }, h("i", { class: cls, style: { width: `${(n / of) * 100}%` } })), h("b", { class: "num" }, pct(n / of)))
    : null;
  const lead = d.causes.find((c) => c.id !== "unknown");
  const seen = h("span", { class: "muted num" }, `${t("rv.matches", { n: d.matches })} · ${t("rv.deaths", { n: d.deaths })}`);
  const todo = h("section", { class: "card" }, h("h2", {}, t("rv.todo")), h("p", { class: "muted set-help" }, t("rv.todoHelp")),
    d.todo.length
      ? h("div", { class: "rv-list" }, d.todo.map((m) => h("div", { class: "rv-row" },
        h("div", { class: "rv-m" }, h("a", { href: `#/match/${encodeURIComponent(m.key)}` }, m.stageName),
          h("span", { class: "muted" }, modeBadge(m.mode, 16), ` ${t(`rulesShort.${m.rule}`)} · ${fmtDateTime(m.playedAt, L())}`)),
        h("div", { class: "rv-info" }, h("span", { class: ["tag-pill", m.outcome] }, t(`outcome.${m.outcome}Long`)),
          h("span", { class: "rv-d num" }, m.reviewed ? t("state.of", { have: m.reviewed, need: m.deaths }) : t("rv.deaths", { n: m.deaths })),
          h("span", { class: "rv-r" }, replayChip(m.replayCode, m.replay) ?? h("span", { class: "dim small-note" }, t("rv.noReplay")))),
        h("a", { class: ["btn-small", m.reviewed ? null : "primary"], href: `#/review/${encodeURIComponent(m.key)}` }, t(m.reviewed ? "rv.go" : "rv.start")))))
      : h("p", { class: "muted" }, t("rv.todoNone")));
  if (!d.matches) {
    return [h("section", { class: "card rv-intro" }, h("h2", {}, t("rv.title")), h("p", { class: "rv-lead" }, t("rv.intro")), h("p", { class: "muted" }, t("rv.video"))), todo, cueCard(d, ctx)];
  }
  return [
    top
      ? h("div", { class: "rv-hero" }, h("h2", {}, t("rv.top", { cause: t(`rv.c.${top.id}`) })), h("div", { class: "rv-sub" }, h("span", { class: ["tag-pill", top.sure ? "loss" : null] }, t(top.sure ? "rel.sure" : "rel.unsure")), seen))
      : h("section", { class: "card rv-hero need-more" }, h("div", {}, h("h2", {}, d.need ? t("rv.need", { n: d.need }) : t("rv.level")), seen), d.need ? needGauge(d.matches, d.min) : null),
    h("div", { class: "rv-two" },
      h("section", { class: "card" }, h("h2", {}, t("rv.kills")), h("div", { class: "rv-causes" }, d.causes.map((c) =>
        h("div", { class: ["rv-line", top?.id === c.id ? "top" : null] }, causeIcon(c.id), h("span", {}, t(`rv.c.${c.id}`)), h("i", { style: { width: `${(c.n / max) * 100}%` } }), h("b", { class: "num" }, c.n))))),
      h("div", { class: "stack" },
        lead ? h("section", { class: "card" }, h("h2", {}, t("rv.byResult", { cause: t(`rv.c.${lead.id}`) })), split(t("rv.inLoss"), lead.loss, d.loss, "loss"), split(t("rv.inWin"), lead.win, d.win, "win")) : null,
        cueCard(d, ctx))),
    todo,
  ];
}

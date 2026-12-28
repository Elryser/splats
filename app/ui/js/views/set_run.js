// The scrim as it goes (1.9.5), in "Get ready for a set": SPLATS draws the maps, ticks them as they are played, and says what to ask for
// next among those that are left.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { copyText, pct } from "./common.js";
import { glyph } from "../glyphs.js";
import { remembered } from "./filterbar.js";
import { DRAWS, drawMaps, keyOf, leftToPlay, poolOf, runOf, SIZES } from "../set_draw.js";

const kind = remembered("drawKind", DRAWS, "fair"), size = remembered("drawSize", SIZES.map(String), "7");
const TURN = { win: "loss", loss: null };
const record = (c) => [c.wr.n ? `${c.wr.wins} – ${c.wr.losses}` : null, c.vs.wins + c.vs.losses ? t("prep.vs", { w: c.vs.wins, l: c.vs.losses }) : null].filter(Boolean).join(" · ");

/** @param {any} d what /api/team/prep gives @param {(over: any) => Promise<void>} save */
export function runCard(d, save, readOnly) {
  const pool = poolOf(d), by = new Map(pool.map((c) => [keyOf(c), c])), avg = d.avg.rate, box = h("section", { class: "card sr" });
  const cellOf = (k) => by.get(k) ?? { rule: k.slice(0, k.indexOf("|")), stageId: k.slice(k.indexOf("|") + 1), stageName: d.stages.find((s) => s.stageId === k.slice(k.indexOf("|") + 1))?.stageName ?? "?", wr: { n: 0, wins: 0, losses: 0 }, vs: { wins: 0, losses: 0 } };
  const run = d.run ? runOf(d.run) : null;
  const draw = () => save({ start: true, run: { list: drawMaps(pool, Number(size.get()), { kind: kind.get(), avg }), done: {} } });
  const again = (i) => save({ run: { list: drawMaps(pool, d.run.list.length, { kind: kind.get(), avg, keep: d.run.list.map((k, j) => (j === i ? null : k)) }), done: d.run.done } });
  // One touch: won, then lost, then nothing. What SplatNet says needs none.
  const tick = (l) => {
    const done = { ...d.run.done }, next = l.outcome ? TURN[l.outcome] : "win";
    if (next) done[l.key] = next;
    else delete done[l.key];
    return save({ run: { list: d.run.list, done } });
  };
  const n = h("select", { class: "input small", "aria-label": t("draw.size"), onChange: () => size.set(n.value) }, SIZES.map((x) => h("option", { value: x, selected: String(x) === size.get() }, t("draw.maps", { n: x }))));
  const kinds = h("div", { class: "fm-kinds", role: "group", "aria-label": t("draw.title") });
  const drawKinds = () => mount(kinds, DRAWS.map((k) => h("button", { type: "button", class: "btn-small", "aria-pressed": String(k === kind.get()), title: t(`draw.${k}Help`), onClick: () => {
    kind.set(k);
    drawKinds();
  } }, t(`draw.${k}`))));
  drawKinds();
  const tools = readOnly ? null : h("div", { class: "sr-tools" }, kinds, n, h("button", { type: "button", class: ["btn-small", run ? null : "primary"], onClick: draw }, t(run ? "draw.again" : "draw.go")));
  if (!run) {
    mount(box, h("div", { class: "between sr-head" }, h("div", {}, h("h2", {}, t("draw.title")), h("p", { class: "muted set-help" }, t("draw.help"))), tools));
    return box;
  }
  const copy = h("button", { type: "button", class: "btn-small", onClick: async () => {
    await copyText([`**${t("draw.title")}**`, ...run.lines.map((l, i) => `${i + 1}. ${t(`rules.${cellOf(l.key).rule}`)} · ${cellOf(l.key).stageName}`)].join("\n"));
    copy.textContent = t("team.copiedDiscord");
    setTimeout(() => (copy.textContent = t("team.copyDiscord")), 2000);
  } }, t("team.copyDiscord"));
  mount(box, h("div", { class: "between sr-head" }, h("h2", {}, t("draw.title"), run.wins + run.losses ? h("span", { class: "sr-score num" }, `${run.wins} – ${run.losses}`) : null), tools),
    h("ol", { class: "sr-list" }, run.lines.map((l, i) => {
      const c = cellOf(l.key);
      return h("li", { class: [l.outcome, i === run.next ? "now" : null] }, h("span", { class: "num sr-n" }, i + 1), h("span", { class: "sr-rule" }, t(`rulesShort.${c.rule}`)), h("strong", {}, c.stageName), h("span", { class: "muted num sr-rec" }, record(c)),
        h("span", { class: "sr-do" }, readOnly || l.outcome ? null : h("button", { type: "button", class: "vp-b", title: t("draw.other"), "aria-label": t("draw.other"), onClick: () => again(i) }, glyph("loop", 17)),
          l.match && !l.byHand ? h("a", { class: ["tag-pill", l.outcome], href: `#/match/${encodeURIComponent(l.match)}` }, t(`outcome.${l.outcome}Long`))
            : readOnly ? (l.outcome ? h("span", { class: ["tag-pill", l.outcome] }, t(`outcome.${l.outcome}Long`)) : null)
            : h("button", { type: "button", class: ["tag-pill", l.outcome ?? "todo"], title: t("draw.tick"), onClick: () => tick(l) }, l.outcome ? t(`outcome.${l.outcome}Long`) : t("draw.toPlay"))));
    })),
    h("div", { class: "sr-foot" }, copy, readOnly ? null : h("button", { type: "button", class: "btn-small", onClick: () => save({ run: null }) }, t("draw.clear")), h("p", { class: "dim small-note" }, t("draw.auto"))));
  return box;
}

/** What to ask for next, once some of the maps are gone. null while nothing was played. */
export function nextCard(d) {
  const run = d.run ? runOf(d.run) : null, gone = run ? [...run.lines.filter((l) => l.outcome).map((l) => l.key), ...run.others.map((p) => p.key)] : [];
  if (!gone.length) return null;
  const left = leftToPlay(poolOf(d), gone, d.avg.rate), line = (c, i, cls) => h("li", { class: cls }, h("b", { class: "num" }, i + 1), h("div", {}, h("strong", {}, t("prep.mapRule", { map: c.stageName, rule: t(`rulesShort.${c.rule}`) })), h("span", { class: "muted num" }, record(c))), c.wr.n ? h("span", { class: "num sr-pct" }, pct(c.wr.rate)) : null);
  return h("section", { class: "card sr-next" }, h("h2", {}, t("draw.next")), h("p", { class: "muted set-help" }, t("draw.left", { n: left.n })),
    left.ask.length || left.avoid.length ? null : h("p", { class: "muted" }, t("draw.nothing")),
    left.ask.length ? [h("h3", { class: "pos" }, t("team.ask")), h("ol", {}, left.ask.map((c, i) => line(c, i, "ask")))] : null,
    left.avoid.length ? [h("h3", { class: "neg" }, t("team.avoid")), h("ol", {}, left.avoid.map((c, i) => line(c, i, "avoid")))] : null);
}

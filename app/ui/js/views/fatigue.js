// Sessions page, "Fatigue et tilt" (1.3.28): what is sure first, the ink clock of your hours with its list, your
// win % over the session and after losses in a row, the days, the break after a loss and the days off. Every win %
// is coloured the same way (the --ic of .ink-tone): green above your average, orange below, solid when the gap is
// sure, pale when not yet, grey under 10 matches.
import { h } from "../dom.js";
import { t } from "../i18n.js";
import { L, pct } from "./common.js";
import { fmtHour } from "../format.js";
import { isSure, levelClass, LEVELS, pairVerdict, rateClass, REL_MIN, relWordKey } from "../reliability.js";
import { cardCut, clockCentre, clockHours, courseRows, courseScale, dialHours, hourRows, sureList, takeaways, tone } from "../fatigue_rows.js";
import { fitFont, hourAngle, inkPath, inkRadius, vialPath } from "../ink_clock.js";
import { toneClass } from "./vial.js";

/** What a gap must beat to be sure on the card being drawn: it looks at some forty win % at once (1.9.3). */
let CUT;
const tones = (wr, overall) => toneClass(wr, overall, CUT);

/** Buckets with fewer matches than this are left out of the charts (a 100 % on one match says nothing). */
const SHOWN_MIN = 3;
const shown = (all) => (all.some((b) => b.wr.n >= SHOWN_MIN) ? all.filter((b) => b.wr.n >= SHOWN_MIN) : all);

/** Weekday name, 0 = Sunday, in the app's locale (2024-01-07 was a Sunday). */
const weekday = (i, lang, style = "short") =>
  new Date(Date.UTC(2024, 0, 7 + i, 12)).toLocaleDateString(lang, { weekday: style, timeZone: "UTC" });

const matches = (n) => t("common.matches", { n });
/** Under a chart: written in full, or short where the card is narrow (app.css). */
const count = (n) => [h("tspan", { class: "lg" }, matches(n)), h("tspan", { class: "sh" }, t("common.n", { n }))];
/** "2-3" and "4+" as the server names them, with a real dash. */
const dash = (l) => String(l).replace("-", "–");
/** A label as a number when it is one, so "1" gets the singular. */
const asN = (l) => (/^\d+$/.test(l) ? Number(l) : dash(l));

const courseLong = (l) =>
  l.one ? t("sessions.matchN", { n: l.one }) : l.to ? t("sessions.fat.matches", { a: l.from, b: l.to }) : t("sessions.fat.matchesFrom", { n: l.from });
const courseShort = (l) =>
  l.one ? t("sessions.fat.axisFirst") : l.to ? t("sessions.fat.axisRange", { a: l.from, b: l.to }) : t("sessions.fat.axisFrom", { n: l.from });
const lossShort = (l) =>
  l === "0" ? t("sessions.fat.lossNone") : /^\d+$/.test(l) ? t("sessions.fat.lossN", { n: Number(l) }) : t("sessions.fat.lossMore", { n: parseInt(l, 10) });
/** An hour as your country writes it: "23 h", "11 PM", "23:00"… (1.3.29). */
const hourName = (hh) => fmtHour(hh, L());
/** On the dial, "06 Uhr" and "06:00" would touch the vials: the number alone, as on any clock. */
const dialHour = (hh) => hourName(hh).replace(/\s*Uhr$|:00$/, "");
const hourLabel = (l) => (l === "other" ? t("sessions.fat.otherHours") : hourName(l));
/** Losses in a row before a match, in a sentence: "sans défaite avant", "après 3+ déf.". */
const lossLong = (l) => (l === "0" ? t("sessions.fat.chipLosses0") : t("sessions.fat.chipLosses", { n: asN(l) }));

/** The colours, once, under the title. */
function legend(overall) {
  const sw = (...cls) => h("span", { class: ["fat-swatch", ...cls], "aria-hidden": "true" });
  return h("p", { class: "fat-legend" },
    h("span", {}, sw("avg"), t("sessions.fat.avg", { rate: pct(overall) })),
    LEVELS.map((l) => h("span", {}, sw("ink-tone", l, "solid"), t(`rel.${l}`))),
    h("span", {}, LEVELS.map((l) => sw("ink-tone", l)), t("sessions.fat.legendPale")),
    h("span", {}, sw("ink-tone", "few"), t("sessions.fat.legendFew")));
}

/** What is sure, everywhere in the card, in one line of chips. */
function sureStrip(list, lang) {
  const label = (x) => {
    if (x.kind === "hour") return hourName(x.label);
    if (x.kind === "day") return weekday(Number(x.label), lang, "long");
    if (x.kind === "course") return courseLong(x.label);
    if (x.kind === "losses") return lossLong(x.label);
    return t("sessions.fat.chipRest", { n: asN(x.label) });
  };
  return h("p", { class: "fat-sure" },
    h("span", { class: "fat-sure-k" }, t("rel.sure")),
    list.map((x) => h("span", { class: ["fat-chip", rateClass(x.wr.rate)] }, `${label(x)} · ${pct(x.wr.rate)} · ${matches(x.wr.n)}`)),
    h("span", { class: "fat-sure-rest" }, t(list.length ? "sessions.fat.sureRest" : "sessions.fat.sureNone")));
}

/** A block's lines worth reading: its best and worst sure gaps, or a word saying nothing is sure yet. */
function takes(rows, overall, label) {
  const lines = takeaways(rows, overall, CUT);
  if (!lines.length) return h("p", { class: "fat-take none" }, t("sessions.fat.noneSure"));
  return lines.map((tk) =>
    h("p", { class: ["fat-take", rateClass(tk.row.wr.rate)] },
      t("sessions.fat.take", { label: label(tk.row.label), rate: pct(tk.row.wr.rate), n: tk.row.wr.n, word: t(`rel.${tk.verdict}`) })));
}

const panel = (cls, ...kids) => h("div", { class: ["fat-panel", cls] }, ...kids);
const head = (title, help = null) => h("div", { class: "fat-ph" }, h("h3", {}, title), help ? h("p", { class: "fat-desc" }, help) : null);

// ---- The ink clock -------------------------------------------------------------------------------------------
const C = 180, R0 = 60, R1 = 148, RI = 63, RO = 145, AMP = 2.4;
const DEG = Math.PI / 180, HALF = 5.6 * DEG, INSET = 0.9 * DEG, TRICKLE = 1.7 * DEG;
let clockSeq = 0;

/** The splat at the centre, a wobbly disc that never reaches the vials. */
const splatPath = () => "M" + Array.from({ length: 72 }, (_, k) => {
  const a = (2 * Math.PI * k) / 72, r = 45 + 3.6 * Math.sin(5 * a + 0.6) + 2.3 * Math.sin(9 * a + 1.4) + 1.3 * Math.sin(14 * a);
  return `${(C + r * Math.cos(a)).toFixed(2)} ${(C + r * Math.sin(a)).toFixed(2)}`;
}).join(" L") + " Z";

/**
 * One vial per hour around the dial, 0 h at the top: the ink rises from the centre with your win % at that hour,
 * its surface waves, the sure hours glow. The centre reads out the hour you point at (or tap), else your best sure
 * hour, else your average. Under 10 matches, a thin grey trickle; no match, an empty vial.
 */
function inkClock(hours, overall, other, lang) {
  const id = `ink${++clockSeq}`;
  const centre = clockCentre(hours, overall);
  const best = centre.kind === "best" ? hours[centre.h] : null;
  const defs = h("defs", {});
  const vials = new Map();
  const order = [...hours].sort((a, b) => ((a.h + 18) % 24) - ((b.h + 18) % 24));
  const vialEls = order.map((x, i) => {
    const a = hourAngle(x.h);
    const g = h("g", { class: ["ink-vial", x.kind] }, h("path", { class: "ink-tank", d: vialPath(C, C, R0, R1, a - HALF, a + HALF, 4) }));
    if (x.kind === "few") {
      const r = Math.max(inkRadius(x.wr.rate ?? 0, RI, RO), RI + 4);
      g.append(h("path", { class: "ink-fill trickle ink-tone few", d: vialPath(C, C, RI, r, a - TRICKLE, a + TRICKLE, 1.5), style: { "--i": i } }));
    } else if (x.kind === "judged") {
      const r = inkRadius(x.wr.rate ?? 0, RI, RO), a0 = a - HALF + INSET, a1 = a + HALF - INSET, phase = x.h * 1.7;
      const cls = tones(x.wr, overall), gid = `${id}-${x.h}`;
      defs.append(h("radialGradient", { id: gid, class: cls, gradientUnits: "userSpaceOnUse", cx: C, cy: C, r: (r + AMP).toFixed(2) },
        h("stop", { class: "root", offset: (RI / (r + AMP)).toFixed(3) }), h("stop", { class: "mid", offset: "0.84" }), h("stop", { class: "top", offset: "1" })));
      g.append(h("path", {
        class: ["ink-fill", "wave", ...cls], d: inkPath(C, C, RI, r, a0, a1, 3, AMP, phase), fill: `url(#${gid})`,
        style: { "--i": i, "--d2": `path("${inkPath(C, C, RI, r, a0, a1, 3, AMP, phase + Math.PI)}")`, "--sd": `${(2.4 + (x.h % 5) * 0.15).toFixed(2)}s` },
      }));
    }
    vials.set(x.h, g);
    return g;
  });
  const splatCls = best ? tones(best.wr, overall) : ["neutral"];
  const splat = h("path", { class: ["ink-splat", ...splatCls], d: splatPath() });
  const drops = [[-52, 55, 3.4], [128, 54, 2.6], [205, 55, 1.9]].map(([deg, r, s]) =>
    h("circle", { class: ["ink-drop", ...splatCls], cx: (C + r * Math.cos(deg * DEG)).toFixed(2), cy: (C + r * Math.sin(deg * DEG)).toFixed(2), r: s }));
  const labels = dialHours(hours).map((hh) => hours[hh]).map((x) => {
    const a = hourAngle(x.h);
    return h("text", {
      class: ["ink-hour", x.kind === "judged" && x.sure ? rateClass(x.wr.rate) : null],
      x: (C + 164 * Math.cos(a)).toFixed(2), y: (C + 164 * Math.sin(a) + 4).toFixed(2), "text-anchor": "middle",
    }, dialHour(x.h));
  });
  const roTag = h("text", { class: "ro-tag", x: C, y: C - 17, "text-anchor": "middle" });
  const roBig = h("text", { class: "ro-big", x: C, y: C + 8, "text-anchor": "middle" });
  const roLine = h("text", { class: "ro-line", x: C, y: C + 24, "text-anchor": "middle" });
  const svg = h("svg", { class: "ink-clock", viewBox: "0 0 360 360", role: "img", "aria-label": t("sessions.fat.clockAria") },
    defs, splat, drops, h("g", {}, vialEls),
    overall != null ? h("circle", { class: "ink-avg", cx: C, cy: C, r: inkRadius(overall, RI, RO).toFixed(2) }) : null,
    labels, h("g", { class: "ink-ro" }, roTag, roBig, roLine));

  const write = (tag, big, line, bigCls = []) => {
    // The splash is narrower than the hole it leaves when an hour is pointed at.
    const wide = svg.classList.contains("active");
    roTag.textContent = tag;
    roTag.style.fontSize = `${fitFont(tag, wide ? 88 : 64, 11)}px`;
    roBig.textContent = big;
    roBig.style.fontSize = `${fitFont(big, 84, 25)}px`;
    roLine.textContent = line;
    roLine.style.fontSize = `${fitFont(line, wide ? 88 : 66, 12)}px`;
    roBig.setAttribute("class", ["ro-big", ...bigCls].filter(Boolean).join(" "));
  };
  const rows = new Map();
  /** What the centre shows: an hour ({ h }), the quiet hours ("other"), or null for the default. */
  const show = (state) => {
    for (const g of vials.values()) g.classList.remove("on");
    for (const tr of rows.values()) tr.classList.remove("on");
    svg.classList.toggle("active", state != null);
    if (state == null) {
      if (best) write(t("sessions.fat.roBest"), hourName(best.h), pct(best.wr.rate));
      else write(t("sessions.fat.roAvg"), pct(overall), matches(hours.reduce((s, x) => s + x.wr.n, 0)));
      return;
    }
    if (state === "other") {
      for (const x of hours) if (x.kind === "few") vials.get(x.h).classList.add("on");
      rows.get("other")?.classList.add("on");
      if (other) write(t("sessions.fat.otherHours"), pct(other.rate), matches(other.n), tones(other, overall));
      return;
    }
    const x = hours[state.h];
    vials.get(x.h).classList.add("on");
    rows.get(String(x.h))?.classList.add("on");
    if (x.kind === "none") return write(t("sessions.fat.roNone"), hourName(x.h), "", ["none"]);
    const line = `${pct(x.wr.rate)} · ${t("common.n", { n: x.wr.n })}`;
    if (x.kind === "few") return write(t("sessions.fat.roFew"), hourName(x.h), line, tones(x.wr, overall));
    const tag = x.sure ? t(x.verdict === "better" ? "sessions.fat.roSureUp" : "sessions.fat.roSureDown") : t(relWordKey(x.wr, overall, CUT));
    write(tag, hourName(x.h), line, tones(x.wr, overall));
  };
  /** Hovering shows, leaving hides; a tap shows until another tap (a finger "leaves" as soon as it lifts). */
  const hover = (el, state) => {
    el.addEventListener("pointerenter", () => show(state));
    el.addEventListener("pointerleave", (e) => {
      if (e.pointerType !== "touch" && document.activeElement !== el) show(null);
    });
    el.addEventListener("click", () => show(state));
  };
  for (const [hh, g] of vials) hover(g, { h: hh });
  splat.addEventListener("click", () => show(null));
  show(null);

  // The waves and the glow only run while the clock is on screen.
  if (typeof IntersectionObserver === "function") {
    const io = new IntersectionObserver((entries) => {
      if (!svg.isConnected) return io.disconnect();
      for (const e of entries) svg.classList.toggle("still", !e.isIntersecting);
    });
    io.observe(svg);
  }
  return {
    svg,
    /** Links a row of the hour list to the clock: hovering, focusing or tapping it shows its hour in the centre. */
    link(tr, label) {
      const state = label === "other" ? "other" : { h: Number(label) };
      rows.set(label, tr);
      hover(tr, state);
      tr.addEventListener("focus", () => show(state));
      tr.addEventListener("blur", () => show(null));
    },
  };
}

/** The hours with 10 matches or more and the quiet ones together, linked to the clock. */
function hourList(rows, overall, clock) {
  return h("table", { class: "fat-hours-t" },
    h("thead", {}, h("tr", {},
      h("th", { scope: "col" }, t("sessions.fat.colHour")),
      h("th", { scope: "col", class: "r" }, "Win %"),
      h("th", { scope: "col", class: "r" }, t("sessions.fat.colMatches")))),
    h("tbody", {}, rows.map((r) => {
      const tr = h("tr", { tabindex: "0" },
        h("th", { scope: "row" }, h("span", { class: "fat-hour" }, h("span", { class: ["fat-swatch", "sq", ...tones(r.wr, overall)], "aria-hidden": "true" }), hourLabel(r.label))),
        h("td", { class: ["num", "r", levelClass(r.wr)] }, pct(r.wr.rate)),
        h("td", { class: "num r dim" }, r.wr.n));
      clock.link(tr, r.label);
      return tr;
    })));
}

// ---- The two charts ------------------------------------------------------------------------------------------
const chartAria = (title, rows, label) => `${title} : ${rows.map((r) => `${label(r.label)} ${pct(r.wr.rate)} (${matches(r.wr.n)})`).join(", ")}`;

/** Your win % over the session: a point per group of match ranks, its 95 % interval as a band, your average dashed. */
function courseChart(rows, overall) {
  const { lo, hi } = courseScale(rows, overall);
  const y = (v) => +(140 - ((v - lo) / (hi - lo)) * 114).toFixed(1);
  const n = rows.length, x = (i) => +(n === 1 ? 212 : 44 + (i * 336) / (n - 1)).toFixed(1);
  const band = [...rows.map((r, i) => `${x(i)},${y(r.wr.ci.hi)}`), ...rows.map((r, i) => `${x(i)},${y(r.wr.ci.lo)}`).reverse()].join(" ");
  const kids = [h("polygon", { class: "fc-band", points: band })];
  if (overall != null) {
    const ya = y(overall), lastUp = rows[n - 1].wr.rate >= overall;
    kids.push(h("line", { class: "fc-avg", x1: 16, x2: 414, y1: ya, y2: ya }),
      h("text", { class: "fc-avg-l", x: 414, y: lastUp && ya + 16 < 150 ? ya + 16 : ya - 7, "text-anchor": "end" }, t("sessions.fat.avgShort", { rate: pct(overall) })));
  }
  kids.push(h("polyline", { class: "fc-line", points: rows.map((r, i) => `${x(i)},${y(r.wr.rate)}`).join(" ") }));
  rows.forEach((r, i) => {
    const yy = y(r.wr.rate), below = overall != null && r.wr.rate < overall && yy + 21 < 152;
    kids.push(h("circle", { class: ["fc-dot", ...tones(r.wr, overall)], cx: x(i), cy: yy, r: 7 }),
      h("text", { class: "fc-val", x: x(i), y: below ? yy + 21 : yy - 13, "text-anchor": "middle" }, pct(r.wr.rate)),
      h("text", { class: "fc-x", style: { "--fit": `${fitFont(courseShort(r.label), 76, 14)}px` }, x: x(i), y: 168, "text-anchor": "middle" }, courseShort(r.label)),
      h("text", { class: "fc-n", x: x(i), y: 184, "text-anchor": "middle" }, count(r.wr.n)));
  });
  return h("svg", { class: "fat-chart", viewBox: "0 0 420 192", role: "img", "aria-label": chartAria(t("sessions.fat.course"), rows, courseLong) }, kids);
}

/** Your win % after 0, 1, 2 or 3+ losses in a row: a column each from 0, your average dashed across. */
function lossChart(rows, overall) {
  const top = Math.max(0.8, Math.ceil(Math.max(...rows.map((r) => r.wr.rate ?? 0)) * 10) / 10);
  const y = (v) => +(140 - (v / top) * 114).toFixed(1);
  const n = rows.length, x = (i) => +(n === 1 ? 210 : 62 + (i * 300) / (n - 1)).toFixed(1);
  const kids = rows.map((r, i) => {
    const yy = y(r.wr.rate ?? 0), inside = 140 - yy >= 28, few = tone(r.wr, overall, CUT).few;
    return [
      h("rect", { class: ["fl-bar", ...tones(r.wr, overall)], x: x(i) - 30, y: yy, width: 60, height: +(140 - yy).toFixed(1), rx: 9 }),
      h("text", { class: ["fl-val", inside ? (few ? "on-few" : "on-ink") : null], x: x(i), y: inside ? yy + 20 : yy - 8, "text-anchor": "middle" }, pct(r.wr.rate)),
      h("text", { class: "fc-x", style: { "--fit": `${fitFont(lossShort(r.label), n < 4 ? 120 : 88, 14)}px` }, x: x(i), y: 168, "text-anchor": "middle" }, lossShort(r.label)),
      h("text", { class: "fc-n", x: x(i), y: 184, "text-anchor": "middle" }, count(r.wr.n)),
    ];
  });
  if (overall != null) kids.push(h("line", { class: "fc-avg", x1: 16, x2: 404, y1: y(overall), y2: y(overall) }));
  // No empty band above the columns: the drawing starts just over the highest one (or your average).
  const vy = Math.max(0, Math.floor(Math.min(...rows.map((r) => y(r.wr.rate ?? 0)), overall != null ? y(overall) : 140) - 22));
  return h("svg", { class: "fat-chart", viewBox: `0 ${vy} 420 ${192 - vy}`, role: "img", "aria-label": chartAria(t("sessions.afterLosses"), rows, lossShort) }, kids);
}

// ---- Tiles and the break after a loss --------------------------------------------------------------------------
function tile(label, wr, overall) {
  const k = tone(wr, overall, CUT);
  return h("div", { class: ["fat-tile", ...tones(wr, overall)] },
    h("span", { class: "fat-tile-k" }, label),
    h("strong", { class: ["fat-tile-v", "num", levelClass(wr)] }, wr.n ? pct(wr.rate) : "—"),
    // "83 matchs", or "83 m." when the tiles are four in a row on a phone.
    h("span", { class: "fat-tile-n" }, h("span", { class: "lg" }, matches(wr.n)), h("span", { class: "sh" }, t("common.n", { n: wr.n }))),
    h("span", { class: "fat-tile-bar", "aria-hidden": "true" }, h("span", { style: { width: `${(wr.rate ?? 0) * 100}%` } })),
    k.sure ? h("span", { class: "sr-only" }, t(`rel.${k.verdict}`)) : null);
}

/**
 * What a break after a loss does for you, in one sentence, once both sides have enough matches; with how sure it
 * is, and coloured only when sure (11 matches after a break prove little).
 */
function pauseLine(list) {
  const d = list.find((b) => b.label === "direct"), p = list.find((b) => b.label === "pause");
  if (!d || !p || d.small || p.small || d.wr.rate == null || p.wr.rate == null) {
    return h("p", { class: "fat-take none" }, t("sessions.pause.few", { n: 10 }));
  }
  const key = p.wr.rate >= d.wr.rate + 0.05 ? "helps" : p.wr.rate <= d.wr.rate - 0.05 ? "hurts" : "same";
  const sure = isSure(pairVerdict(p.wr, d.wr));
  return h("p", { class: ["pause-line", sure ? key : null] },
    t(`sessions.pause.${key}`, { pause: pct(p.wr.rate), direct: pct(d.wr.rate), np: p.wr.n, nd: d.wr.n }),
    " ", h("span", { class: ["rel-tag", sure ? (key === "hurts" ? "neg" : "pos") : null] }, t(sure ? "rel.sure" : "rel.unsure")));
}

function pausePanel(list) {
  const stat = (b, label) => h("div", { class: ["fat-stat", !(b?.wr.n >= REL_MIN) ? "few" : null] },
    h("span", { class: "fat-tile-k" }, label),
    h("strong", { class: "fat-tile-v num" }, b?.wr.n ? pct(b.wr.rate) : "—"),
    h("span", { class: "fat-tile-n" }, matches(b?.wr.n ?? 0)));
  return panel("fat-pause", head(t("sessions.afterLossPause"), t("sessions.fat.pauseHelp")),
    h("div", { class: "fat-stats" },
      stat(list.find((b) => b.label === "direct"), t("sessions.pause.direct")),
      stat(list.find((b) => b.label === "pause"), t("sessions.pause.pause", { min: 5 }))),
    pauseLine(list));
}

/** The card. */
export function fatigueCard(fat, lang) {
  const overall = fat.overall.rate;
  if (!(fat.overall.n > 0) || overall == null) {
    return h("section", { class: "card fat-card" }, h("h2", {}, t("sessions.fatigue")), h("p", { class: "muted" }, t("common.noData")));
  }
  const course = courseRows(fat.byIndex), losses = shown(fat.afterLosses);
  CUT = cardCut([fat.byHour, fat.byWeekday, course, fat.afterLosses, fat.byRest], overall);
  const hours = clockHours(fat.byHour, overall, CUT), list = hourRows(fat.byHour);
  const clock = inkClock(hours, overall, list.find((r) => r.label === "other")?.wr ?? null, lang);
  const sure = sureList([
    { kind: "hour", rows: fat.byHour.filter((b) => b.wr.n >= REL_MIN) },
    { kind: "day", rows: fat.byWeekday },
    { kind: "course", rows: course },
    { kind: "losses", rows: fat.afterLosses },
    { kind: "rest", rows: fat.byRest },
  ], overall, CUT);
  const day = (l) => weekday(Number(l), lang, "long");
  return h("section", { class: "card fat-card" },
    h("header", { class: "fat-head" },
      h("div", {}, h("h2", {}, t("sessions.fatigue")),
        h("p", { class: "fat-sum" }, t("sessions.fat.summary", { n: fat.overall.n, rate: pct(overall) }))),
      legend(overall)),
    sureStrip(sure, lang),
    panel("fat-hours",
      h("div", { class: "fat-clock-box" }, clock.svg),
      h("div", { class: "fat-hours-side" },
        head(t("sessions.byHour"), t("sessions.fat.clockHelp")),
        hourList(list, overall, clock),
        takes(list, overall, hourLabel),
        h("p", { class: "fat-note" }, t("sessions.fat.clockNote")))),
    h("div", { class: "fat-pair" },
      course.length ? panel("", head(t("sessions.fat.course"), t("sessions.fat.courseHelp")), courseChart(course, overall), takes(course, overall, courseLong)) : null,
      losses.length
        ? panel("", head(t("sessions.afterLosses"), t("sessions.fat.lossesHelp")), lossChart(losses, overall),
          takes(losses, overall, lossLong))
        : null),
    panel("", head(t("sessions.byWeekday")),
      h("div", { class: "fat-tiles days" }, fat.byWeekday.map((b) => tile(weekday(Number(b.label), lang), b.wr, overall))),
      takes(fat.byWeekday, overall, day)),
    h("div", { class: "fat-pair" },
      pausePanel(fat.afterLossPause ?? []),
      panel("", head(t("sessions.byRest"), t("sessions.fat.restHelp")),
        h("div", { class: "fat-tiles rest" }, fat.byRest.map((b) => tile(t("sessions.daysOff", { n: asN(b.label) }), b.wr, overall))),
        takes(fat.byRest, overall, (l) => t("sessions.daysOff", { n: asN(l) })))));
}

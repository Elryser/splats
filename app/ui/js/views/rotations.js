// Every mode's rotations, current and upcoming, with map pictures and the player's win % on each map.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { fmtTime } from "../format.js";
import { chips, L, pct } from "./common.js";
import { mapWhy, stageBg } from "./home.js";
import { relWordKey, sumWr } from "../reliability.js";
import { weaponIcon } from "../img.js";
import { notePen, planLink } from "./map_note.js";

/** The modes one may write about. */
const BOOK = new Set(["zones", "tower", "rainmaker", "clams", "turf"]);

const MODES = ["x", "anarchy_series", "anarchy_open", "turf", "challenge", "fest"];
let mode = sessionStorage.getItem("splats.rotMode");
/** Until one is chosen: the mode this player plays. */
const THEIRS = { x: "x", anarchy: "anarchy_series", turf: "turf" };

function day(iso) {
  const d = new Date(iso), now = new Date();
  const same = (a, b) => a.toDateString() === b.toDateString();
  if (same(d, now)) return t("rotations.today");
  if (same(d, new Date(now.getTime() + 86400000))) return t("rotations.tomorrow");
  return d.toLocaleDateString(L(), { weekday: "long", day: "numeric", month: "short" });
}

function stageTile(ctx, st, i, rule, redraw) {
  return h("div", { class: `tile ${i ? "t2" : "t1"} rot-tile${st.img ? " has-img" : ""}` },
    st.img ? stageBg(st.img) : null,
    // 1.9.5: the weapon chosen for this map, and the pen to write something about it.
    st.pick ? h("span", { class: "rot-pick", title: t("wmap.yours", { weapon: st.pick.weaponName }) }, weaponIcon(st.pick.weaponImg, st.pick.weaponName, 34)) : null,
    BOOK.has(rule) ? [notePen(ctx, { stageId: st.id, stageName: st.name, rule }, redraw), planLink(st.id, rule)] : null,
    h("span", { class: "name" }, st.name),
    h("span", { class: "pct num", ...(st.n ? mapWhy(st, rule) : {}) }, st.n ? pct(st.rate) : "—"),
    h("span", { class: "sub num" }, st.n ? t("rotations.record", { w: st.w, l: st.l }) : t("home.notPlayed")));
}

/** 1.3.11: a good or hard slot for you, from your % on its maps in its rule against your usual % in that rule. */
function adviceBadge(a) {
  if (!a || (a.verdict !== "good" && a.verdict !== "hard")) return null;
  return h("span", { class: ["badge", "rot-advice", a.verdict] }, t(a.verdict === "good" ? "rotations.adviceGood" : "rotations.adviceHard"));
}

function adviceLine(a, rule) {
  if (!a) return null;
  if (a.verdict === "few") return h("p", { class: "dim small-note", style: { margin: 0 } }, t("rotations.adviceFew"));
  // 1.3.25: how sure the gap is, in the words of every page (the badge still follows the 5-point rule).
  return h("p", { class: "muted num small-note", style: { margin: 0 } },
    t("rotations.adviceLine", { rate: pct(a.rate), n: a.n, rule: t(`rulesShort.${rule}`), ruleRate: pct(a.ruleRate) }),
    ` · ${t(relWordKey(sumWr([{ wins: a.w, losses: a.l }]), a.ruleRate))}`);
}

/** What the player wrote about the maps of a rotation, to read before playing there. */
function slotNotes(sl) {
  const l = sl.stages.filter((st) => st.notes?.length);
  return l.length ? h("div", { class: "mn-words rot-notes" }, l.map((st) => h("p", {}, h("b", {}, st.name), st.notes.join("\n")))) : null;
}

function slotCard(ctx, sl, now, redraw) {
  const live = Date.parse(sl.start) <= now && now < Date.parse(sl.end);
  const label = sl.event?.name ?? (sl.variant ? t(`rotations.fest_${sl.variant}`) : null);
  return h("section", { class: `card rot-slot${live ? " live" : ""}${sl.advice?.verdict === "good" ? " good-slot" : ""}` },
    h("div", { class: "between" },
      h("div", {},
        h("div", { class: "led num" }, live ? t("rotations.now", { end: fmtTime(sl.end, L()) }) : `${day(sl.start)} · ${fmtTime(sl.start, L())} → ${fmtTime(sl.end, L())}`),
        h("h2", {}, t(`rules.${sl.rule}`), label ? h("span", { class: "muted rot-label" }, ` · ${label}`) : null)),
      h("div", { class: "set-inline", style: { gap: "6px" } },
        adviceBadge(sl.advice),
        live ? h("span", { class: "badge live-badge" }, t("rotations.live")) : null)),
    sl.event?.desc ? h("p", { class: "muted", style: { margin: 0, fontSize: "13px" } }, sl.event.desc) : null,
    h("div", { class: "tiles rot-tiles" }, sl.stages.map((st, i) => stageTile(ctx, st, i, sl.rule, redraw))),
    slotNotes(sl),
    adviceLine(sl.advice, sl.rule));
}

export async function render(root, ctx) {
  const draw = async () => {
    const sch = await ctx.api.get("/api/schedules").catch(() => ({ slots: [] }));
    const slots = sch.slots ?? [];
    mode ??= THEIRS[ctx.group] ?? "x";
    const present = MODES.filter((m) => slots.some((s) => s.mode === m));
    if (present.length && !present.includes(mode)) mode = present[0];
    const now = Date.now();
    const mine = slots.filter((s) => s.mode === mode);
    mount(root,
      h("div", { class: "between" }, h("h1", { class: "page-title" }, t("rotations.title")),
        chips(present.map((m) => ({ id: m, label: t(`modes.${m}`) })), mode, (m) => {
          mode = m;
          try {
            sessionStorage.setItem("splats.rotMode", m);
          } catch { /* storage unavailable */ }
          draw();
        }, t("common.mode"))),
      h("p", { class: "muted", style: { margin: 0 } }, t("rotations.hint")),
      mine.length
        ? h("div", { class: "rot-list" }, mine.map((sl) => slotCard(ctx, sl, now, draw)))
        : h("section", { class: "card" }, h("p", { class: "muted" }, present.length ? t("rotations.noneForMode") : t("rotations.unavailable"))));
  };
  await draw();
}

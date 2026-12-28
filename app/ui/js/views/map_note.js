// What the player writes about a map (1.9.5), for one mode or for all of them: on the map's card, on the rotation that brings it, on the
// page of a match just played there. The words come back by themselves when that map is about to be played.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { modal } from "./common.js";
import { glyph } from "../glyphs.js";
import { planOf, stageNo } from "../plans.js";

const RULES = ["zones", "tower", "rainmaker", "clams", "turf"], MAX = 240;

/** Opens the window to write. @param {{ stageId: string, stageName: string, rule?: string | null }} m `rule`: the mode proposed first @param {(notes: Record<string, string>) => void} done */
export async function writeNote(ctx, m, done) {
  const { notes } = await ctx.api.get("/api/map-book");
  let rule = m.rule && RULES.includes(m.rule) && (notes[`${m.rule}|${m.stageId}`] || !notes[`*|${m.stageId}`]) ? m.rule : "*";
  modal((close) => {
    const text = h("textarea", { class: "input mn-text", rows: "4", maxlength: String(MAX), placeholder: t("mapnote.ph"), "aria-label": t("mapnote.title", { map: m.stageName }) }), tabs = h("div", { class: "fm-kinds", role: "group", "aria-label": t("common.rule") }), left = h("span", { class: "muted num" }), oops = h("p", { class: "error", role: "alert", hidden: true });
    const key = () => `${rule}|${m.stageId}`, count = () => (left.textContent = String(MAX - text.value.length));
    const show = () => {
      text.value = notes[key()] ?? "";
      count();
      mount(tabs, ["*", ...RULES].map((r) => h("button", { type: "button", class: "btn-small", "aria-pressed": String(r === rule), onClick: () => {
        notes[key()] = text.value; // kept while going from one mode to another
        rule = r;
        show();
      } }, r === "*" ? t("team.allModes") : t(`rulesShort.${r}`), r !== rule && notes[`${r}|${m.stageId}`] ? " •" : null)));
    };
    text.addEventListener("input", count);
    show();
    return h("form", { class: "mn-form", onSubmit: async (e) => {
      e.preventDefault();
      notes[key()] = text.value;
      let last = null;
      for (const r of ["*", ...RULES]) {
        const v = notes[`${r}|${m.stageId}`];
        if (v !== undefined) last = await ctx.api.post("/api/map-book/note", { rule: r === "*" ? null : r, stageId: m.stageId, text: v }).catch(() => null);
        if (v !== undefined && !last) return void (oops.hidden = false, oops.textContent = t("common.error", { msg: "" }));
      }
      close();
      done(last?.notes ?? notes);
    } }, h("h2", {}, t("mapnote.title", { map: m.stageName })), h("p", { class: "muted" }, t("mapnote.help")), tabs, text, oops, h("div", { class: "between" }, left, h("button", { type: "submit", class: "btn-small primary" }, t("film.noteSave"))));
  }, { class: "mn-box", label: t("mapnote.title", { map: m.stageName }) });
}

/** A pen that opens it. */
export const notePen = (ctx, m, done, label = null) => h("button", { type: "button", class: ["mn-pen", label ? "btn-small" : null], title: t("mapnote.write"), "aria-label": label ? null : t("mapnote.write"), onClick: (e) => {
  e.stopPropagation();
  writeNote(ctx, m, done);
} }, glyph("pen", 16), label);

/** The way to the plan of a map, next to the pen; nothing on a stage that has none. */
export function planLink(stageId, rule, label = null) {
  const no = stageNo(stageId), a = h("a", { class: ["mn-pen", "mn-plan", label ? "btn-small" : null], href: `#/plan/${no}-${RULES.includes(rule) ? rule : "zones"}`, title: t("plan.open"), "aria-label": label ? null : t("plan.open"), hidden: true, onClick: (e) => e.stopPropagation() }, glyph("plan", label ? 16 : 18), label);
  planOf(no).then((p) => (a.hidden = !p)).catch(() => {});
  return a;
}

/** The words of a map. @param {[string | null, string][]} list the mode they are for, or null, and the text */
export const noteWords = (list) => (list.length ? h("div", { class: "mn-words" }, list.map(([rule, text]) => h("p", {}, rule ? h("b", {}, t(`rulesShort.${rule}`)) : null, text))) : null);
/** The notes of one map from the book, the general one first. */
export const notesOn = (notes, stageId, rules = RULES) => ["*", ...rules].flatMap((r) => (notes[`${r}|${stageId}`] ? [[r === "*" ? null : r, notes[`${r}|${stageId}`]]] : []));

/** On the page of a match: what is written about its map, and the pen, while it is fresh. */
export function mapNoteHere(ctx, m) {
  const box = h("div", { class: "mn-here" });
  if (!RULES.includes(m.rule) || !m.stageId) return box;
  const draw = (notes) => mount(box, noteWords(notesOn(notes, m.stageId, [m.rule])), notePen(ctx, m, draw, t("mapnote.here", { map: m.stageName })), planLink(m.stageId, m.rule, t("plan.open")));
  ctx.api.get("/api/map-book").then((b) => draw(b.notes)).catch(() => {});
  return box;
}

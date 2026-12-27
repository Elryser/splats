// Settings > Backup (1.9.4): an old history brought in from another program, and everything taken from one PC to another. The engine reads,
// counts and moves (app/import, app/move); nothing is kept before the player says so, and an import can be taken back.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { L, num } from "./common.js";
import { fmtDateTime } from "../format.js";

const btn = (label, onClick, cls = "") => h("button", { type: "button", class: `btn-small ${cls}`, onClick }, label);
const month = (m, o) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString(L(), o);
const day = (iso) => new Date(iso).toLocaleDateString(L(), { day: "numeric", month: "long", year: "numeric" });

/** One bar per month, the empty ones too: the holes of a history are part of it. */
function monthBars(list) {
  if (!list.length) return null;
  const by = new Map(list.map((x) => [x.m, x.n])), all = [], [y0, m0] = list[0].m.split("-").map(Number), [y1, m1] = list.at(-1).m.split("-").map(Number);
  for (let y = y0, m = m0; y < y1 || (y === y1 && m <= m1); m === 12 ? (y++, m = 1) : m++) all.push(`${y}-${String(m).padStart(2, "0")}`);
  const max = Math.max(...by.values());
  return h("div", { class: "bi-months" }, h("div", { class: "bi-bars", "aria-hidden": "true" }, all.map((m) => h("i", { title: `${month(m, { month: "long", year: "numeric" })} : ${by.get(m) ?? 0}`, style: { height: `${by.has(m) ? Math.max(6, (by.get(m) / max) * 100) : 2}%` } }))),
    h("div", { class: "between" }, h("span", {}, month(all[0], { month: "short", year: "numeric" })), h("span", {}, month(all.at(-1), { month: "short", year: "numeric" }))));
}
const row = (label, n, cls = "") => (n ? h("li", { class: cls }, h("span", {}, label), h("strong", { class: "num" }, num(n))) : null);

export function importCard(ctx) {
  const box = h("section", { class: "card bi" }), input = h("input", { type: "file", multiple: true, hidden: true, accept: ".json,.jsonl,.ndjson,.gz,.zip,application/json,application/zip,application/gzip" });
  let note = null, reading = null;
  const pick = (cls) => btn(t("import.pick"), () => input.click(), cls);
  const draw = async (state) => {
    const s = state ?? await ctx.api.get("/api/import").catch(() => null);
    if (!s) return;
    const p = s.pending, run = s.keeping;
    mount(box, h("h2", {}, t("import.title")), h("p", { class: "muted set-help" }, t("import.help")), input,
      run ? [h("p", { class: "num" }, t("import.keeping", { done: num(run.done), total: num(run.total) })), h("div", { class: "progress" }, h("div", { style: { width: `${run.total ? (run.done / run.total) * 100 : 0}%` } }))]
      : reading ? h("p", { role: "status" }, t("import.reading", { file: reading }))
      : p ? [
        p.fresh ? [h("p", { class: "bi-big" }, h("strong", { class: "num" }, num(p.fresh)), " ", t("import.fresh")), monthBars(p.months)] : h("p", { class: "bi-none" }, t(p.found ? "import.nothingNew" : "import.nothing")),
        h("ul", { class: "bi-rows" }, row(t("import.splatnet"), p.sources.splatnet), row(t("import.statink"), p.sources.statink), row(t("import.already"), p.already, "dim"), row(t("import.others"), p.others, "dim"), row(t("import.unplaced"), p.unplaced, "dim")),
        p.owners.length ? h("p", { class: "muted small-note" }, t("import.owners", { names: p.owners.map((o) => o.name).join(", ") })) : null,
        p.unread.length ? h("p", { class: "neg small-note" }, t("import.unread", { files: p.unread.slice(0, 4).join(", ") })) : null,
        h("div", { class: "patch-row" }, p.fresh ? btn(t("import.keep"), keep, "primary") : null, pick(p.fresh ? "" : "primary"), btn(t("team.cancel"), async () => (await ctx.api.post("/api/import/clear"), note = null, draw())))]
      : [h("div", { class: "patch-row" }, pick("primary")), s.last ? undoRow(s.last) : null],
      note ? h("p", { class: [note.bad ? "neg" : "ok", "small-note"], role: "status" }, note.text) : null);
  };
  const undoRow = (l) => {
    let armed = false;
    const b = btn(t("import.undo"), async () => {
      if (!armed) return void (armed = true, b.textContent = t("import.undoSure", { n: num(l.n) }));
      b.disabled = true;
      const r = await ctx.api.post("/api/import/undo").catch(() => null);
      note = r ? { text: t("import.undone", { n: num(r.removed) }) } : { bad: true, text: t("import.failed") };
      draw();
    });
    return h("div", { class: "bi-last" }, h("p", { class: "muted small-note" }, t("import.last", { n: num(l.n), d: fmtDateTime(l.at, L()), a: day(l.from), b: day(l.to) })), b);
  };
  async function keep() {
    // The engine works on its own: the page asks how far it is.
    const poll = setInterval(async () => {
      const s = await ctx.api.get("/api/import").catch(() => null);
      if (s?.keeping) draw(s);
    }, 500);
    draw({ keeping: { done: 0, total: 0 } });
    const r = await ctx.api.post("/api/import/keep").catch(() => null);
    clearInterval(poll);
    note = r ? { text: t("import.kept", { n: num(r.kept) }) } : { bad: true, text: t("import.failed") };
    draw();
  }
  input.addEventListener("change", async () => {
    note = null;
    for (const f of [...input.files]) {
      reading = f.name;
      draw({});
      await ctx.api.upload(`/api/import?name=${encodeURIComponent(f.name)}`, f).catch((e) => (note = { bad: true, text: e.code === "too_big" ? t("backup.tooBig") : t("import.failed") }));
    }
    reading = null;
    input.value = "";
    draw();
  });
  draw();
  return box;
}

const BUSY = ["packing", "moving", "restoring"];
/** Everything from the old PC to the new one. `only`: "to" on the welcome screen of the new one. `onDone`: once it is all here. */
export function movePart(ctx, { only = null, onDone = null } = {}) {
  const box = h("div", { class: "mv" }), field = h("input", { class: "input mv-code", placeholder: "XXXXX-XXXXX", maxlength: 14, autocomplete: "off", spellcheck: "false", "aria-label": t("move.code") });
  let timer = 0, sure = false, told = false;
  const act = async (path, body) => draw((await ctx.api.post(`/api/move/${path}`, body).catch(() => null))?.state ?? null);
  const begin = (here) => {
    if (here && !sure) return void (sure = true, draw(null, here));
    sure = false;
    act("receive");
  };
  const send = () => {
    // Sending answers at the end: what happens meanwhile is asked for.
    ctx.api.post("/api/move/send", { code: field.value }).catch(() => null).then((r) => draw(r?.state ?? null));
    setTimeout(() => draw(), 250);
  };
  const progress = (s) => [h("p", { class: "num" }, t(`move.step.${s.step}${s.step === "moving" ? `.${s.role}` : ""}`)), h("div", { class: "progress" }, h("div", { style: { width: `${s.step === "moving" && s.total ? (s.done / s.total) * 100 : s.step === "restoring" ? 100 : 4}%` } }))];
  async function draw(state, known) {
    clearTimeout(timer);
    const got = state === undefined || state === null ? await ctx.api.get("/api/move").catch(() => null) : null, s = state ?? got?.state ?? null, here = known ?? got?.here ?? 0;
    if (!box.isConnected && told) return;
    const again = btn(t("move.again"), () => act("stop"));
    if (s && (BUSY.includes(s.step) || s.step === "waiting")) timer = setTimeout(() => box.isConnected && draw(), s.step === "waiting" ? 1500 : 400);
    if (s?.step === "done" && s.role === "to" && !told) told = true, onDone?.(s);
    mount(box, s && BUSY.includes(s.step) ? progress(s)
      : s?.step === "waiting" ? [h("p", {}, t("move.type")), s.codes.map((c, i) => h("p", { class: ["mv-show num", i ? "small" : null] }, c)), s.codes.length > 1 ? h("p", { class: "muted small-note" }, t("move.others")) : null, h("p", { class: "muted small-note" }, t("move.wall")), h("div", { class: "patch-row" }, btn(t("team.cancel"), () => act("stop")))]
      : s?.step === "done" ? [h("p", { class: "ok" }, t(`move.done.${s.role}`, { n: num(s.matches ?? 0) })), h("div", { class: "patch-row" }, again)]
      : s?.step === "failed" ? [h("p", { class: "neg" }, t(`move.err.${s.error}`)), h("div", { class: "patch-row" }, again)]
      : h("div", { class: "mv-two" },
        h("div", {}, h("h3", {}, t("move.new")), h("p", { class: "muted small-note" }, t("move.newHelp")), sure ? h("p", { class: "neg small-note" }, t("move.replace", { n: num(here) })) : null, h("div", { class: "patch-row" }, btn(t(sure ? "move.sure" : "move.receive"), () => begin(here), sure ? "danger" : "primary"))),
        only === "to" ? null : h("div", {}, h("h3", {}, t("move.old")), h("p", { class: "muted small-note" }, t("move.oldHelp")), h("form", { class: "copy-row", onSubmit: (e) => (e.preventDefault(), field.value.trim() && send()) }, field, h("button", { type: "submit", class: "btn-small primary" }, t("move.send"))))));
  }
  draw();
  return box;
}

export const moveCard = (ctx) => h("section", { class: "card" }, h("h2", {}, t("move.title")), h("p", { class: "muted set-help" }, t("move.help")), movePart(ctx, { onDone: () => ctx.refreshStatus?.() }));

// Marks in time (1.5): what the player changed and when, written by hand, on their win % curve. A tile of the
// Performance tab, and its card: the curve cut by the marks, before and after each one, and a small form.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { L, pct } from "./common.js";
import { markChart, markGap, markVerdict } from "../mark_chart.js";
import { relClass } from "../reliability.js";
import { tile } from "./perf.js";
import { toneClass, vial } from "./vial.js";
import { emptyState } from "./states.js";

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const dayText = (at) => new Date(`${at}T12:00:00`).toLocaleDateString(L(), { day: "numeric", month: "long", year: at.slice(0, 4) === today().slice(0, 4) ? undefined : "numeric" });
const gapText = (m) => {
  const g = markGap(m);
  return g == null ? "—" : t("mk.pts", { v: g > 0 ? `+${g}` : g < 0 ? `−${-g}` : "0" });
};
const word = { better: "rel.better", worse: "rel.worse", unsure: "rel.unsure", few: "rel.fewShort" };

const W = 1000, H = 300;
/** The curve, the average of each stretch and the lines of the marks, stretched to the plot. */
function curve(c, cls) {
  const p = (x, y) => `${(x * W).toFixed(1)} ${(y * H).toFixed(1)}`;
  return h("svg", { class: cls, viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: "none", "aria-hidden": "true" },
    c.line.length ? h("path", { class: "mk-line", d: `M${c.line.map(([x, y]) => p(x, y)).join(" L")}` }) : null,
    c.segs.map((s) => h("path", { class: "mk-avg", d: `M${p(s.x0, s.y)} L${p(s.x1, s.y)}` })),
    c.flags.map((f) => h("path", { class: "mk-cut", d: `M${p(f.x, 0)} L${p(f.x, 1)}` })));
}

function plot(d) {
  const narrow = matchMedia("(max-width: 720px)").matches;
  const c = markChart(d, narrow ? 300 : 960);
  const pc = (v) => `${(v * 100).toFixed(2)}%`;
  return h("div", { class: "mk-chart", style: { "--rows": narrow ? 1 : c.rows } },
    h("div", { class: "mk-plot" }, curve(c),
      c.ticks.map((k) => h("span", { class: "th-tick num", style: { top: pc(k.y) } }, pct(k.v))),
      c.segs.filter((s) => s.x1 - s.x0 > (narrow ? 0.14 : 0.055)).map((s) => h("span", { class: "mk-rate num", style: { left: pc((s.x0 + s.x1) / 2), top: pc(s.y) } }, pct(s.rate))),
      // On a phone the names do not fit: numbers, the same as on the cards below.
      c.flags.map((f) => h("span", { class: ["mk-flag", narrow ? "n" : null], style: narrow ? { left: pc(f.x) } : { left: pc(f.left), "--row": f.row } }, narrow ? f.i + 1 : f.name))),
    h("p", { class: "dim small-note" }, t("mk.foot")));
}

function markCard(m, i, { onEdit, onRemove, readOnly }) {
  const v = markVerdict(m), sure = v === "better" || v === "worse";
  const glass = (wr, ref, label) => h("div", { class: "mk-glass" },
    h("div", { class: "vial-box" }, vial({ w: 60, h: 86, rate: wr.rate, ref, cls: ref == null ? ["ink-plain"] : toneClass(wr, ref) })),
    h("strong", { class: "num" }, wr.n ? pct(wr.rate) : "—"), h("span", { class: "muted" }, label), h("span", { class: "dim num" }, t("common.n", { n: wr.n })));
  return h("section", { class: "mk-card" },
    h("div", { class: "between" }, h("div", {}, h("h3", {}, h("span", { class: "mk-n num" }, i + 1), m.name), h("span", { class: "muted small-note" }, dayText(m.at))),
      h("span", { class: ["tag-pill", v === "better" ? "win" : v === "worse" ? "loss" : null] }, t(sure ? "rel.sure" : word[v]))),
    h("div", { class: "mk-ba" }, glass(m.before, null, t("mk.before")), h("span", { class: "mk-arrow", "aria-hidden": "true" }, "→"), glass(m.after, m.before.rate, t("mk.after")),
      h("strong", { class: ["mk-gap", "num", relClass(v)] }, gapText(m))),
    h("p", { class: "muted" }, t(sure ? "mk.sure" : v === "few" ? "mk.few" : "mk.unsure")),
    readOnly ? null : h("div", { class: "mk-acts" },
      h("button", { type: "button", class: "link-btn", onClick: onEdit }, t("mk.edit")), h("button", { type: "button", class: "link-btn", onClick: onRemove }, t("mk.remove"))));
}

/** The whole card, drawn again after each change; onChange tells the tile. */
function marksCard(ctx, q, first, onChange) {
  const box = h("section", { class: "card mk" });
  const readOnly = !!ctx.status?.readOnly;
  let form = null; // null: closed; {}: a new mark; a mark: being edited
  const draw = (d) => {
    const save = async (e) => {
      e.preventDefault();
      const body = { name: name.value, at: day.value };
      try {
        await (form.id ? ctx.api.put(`/api/marks/${form.id}`, body) : ctx.api.post("/api/marks", body));
      } catch (err) {
        mount(msg, err.code === "bad_mark" ? t("mk.bad") : t("rv.notSaved"));
        return;
      }
      form = null;
      await reload();
    };
    const name = h("input", { class: "input", id: "mk-name", maxlength: "40", value: form?.name ?? "", placeholder: t("mk.namePh"), required: true });
    const day = h("input", { class: "input", id: "mk-day", type: "date", max: today(), value: form?.at ?? today(), required: true });
    const msg = h("p", { class: "error", role: "alert" });
    const edit = (m) => {
      form = m;
      draw(d);
      box.querySelector("#mk-name")?.focus();
    };
    mount(box,
      h("div", { class: "between mk-head" }, h("h2", {}, t("mk.title")),
        readOnly || form ? null : h("button", { type: "button", class: "btn-small primary", onClick: () => edit({}) }, `+ ${t("mk.add")}`)),
      h("p", { class: "muted set-help" }, t("mk.help")),
      form
        ? h("form", { class: "mk-form", onSubmit: save },
          h("label", { for: "mk-name" }, t("mk.name"), name), h("label", { for: "mk-day" }, t("mk.day"), day),
          h("div", { class: "mk-form-go" }, h("button", { type: "submit", class: "btn-small primary" }, t("mk.save")), h("button", { type: "button", class: "btn-small", onClick: () => edit(null) }, t("common.cancel"))), msg)
        : null,
      d.marks.length
        ? [plot(d), h("div", { class: "mk-cards" }, d.marks.map((m, i) => markCard(m, i, {
          readOnly, onEdit: () => edit(m),
          onRemove: async () => {
            await ctx.api.del(`/api/marks/${m.id}`).catch(() => {});
            await reload();
          },
        })).reverse())]
        : form ? null : emptyState({ title: t("mk.none") }));
  };
  const reload = async () => {
    const d = await ctx.api.get(`/api/marks?${q}`);
    draw(d);
    onChange(d);
  };
  draw(first);
  return box;
}

/** The tile of the Performance tab. Its wrapper redraws it alone when a mark changes. */
export function marksTile(ctx, q, first) {
  const host = h("div", { class: "contents" });
  const draw = (d) => {
    const m = d.marks[d.marks.length - 1], v = m ? markVerdict(m) : null, c = markChart(d);
    mount(host, tile({
      q: t("mk.title"),
      answer: m ? [`${m.name} : `, h("span", { class: ["num", relClass(v)] }, gapText(m))] : t("mk.none"),
      view: c ? h("span", { class: "mk-mini" }, curve(c)) : h("span", { class: "muted mk-hint" }, t("mk.help")),
      foot: m ? `${t(word[v])} · ${dayText(m.at)}` : ctx.status?.readOnly ? null : `+ ${t("mk.add")}`,
      open: () => marksCard(ctx, q, d, draw),
    }));
  };
  draw(first);
  return host;
}

// A trial (1.5): "steady reticle"... A few lines in the Sessions side card, nothing louder: what runs, how many
// matches it marked by itself, stop. The comparison opens over the page.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { fmtDateTime } from "../format.js";
import { GROUPS, L, modal, num, pct } from "./common.js";
import { REL_MIN, relClass, relVerdict } from "../reliability.js";
import { toneClass, vial } from "./vial.js";
import { trialsIn } from "../trial_match.js";

const where = (x) => [x.group ? t(`modes.${x.group}`) : null, x.weaponName].filter(Boolean).join(" · ");
const wrVerdict = (x) => (x.with.n < REL_MIN || x.without.n < REL_MIN ? "few" : relVerdict(x.with, x.without.rate));
const word = { better: "rel.better", worse: "rel.worse", unsure: "rel.unsure", few: "rel.fewShort" };
const verdictTag = (v) => h("span", { class: ["tag-pill", v === "better" ? "win" : v === "worse" ? "loss" : null] }, t(word[v]));
const STAT = { ka: "goal.stat.ka", deaths: "goal.stat.deaths", specials: "goal.stat.specials" };

function compareCard(x, { onRemove = null } = {}) {
  const v = wrVerdict(x);
  const glass = (wr, ref, label) => h("div", { class: "mk-glass" },
    h("div", { class: "vial-box" }, vial({ w: 60, h: 86, rate: wr.rate, ref, cls: ref == null ? ["ink-plain"] : toneClass(wr, ref) })),
    h("strong", { class: "num" }, wr.n ? pct(wr.rate) : "—"), h("span", { class: "muted" }, label), h("span", { class: "dim num" }, t("common.n", { n: wr.n })));
  const bars = (s) => {
    const max = Math.max(s.with ?? 0, s.without ?? 0, 0.01);
    const bar = (label, val, cls) => [h("span", { class: "muted" }, label), h("i", { class: cls, style: { width: `${((val ?? 0) / max) * 100}%` } }), h("b", { class: "num" }, val == null ? "—" : num(val, 2))];
    return h("div", { class: "tr-stat" }, h("div", { class: "between" }, h("strong", {}, t(STAT[s.stat])), verdictTag(s.verdict)),
      h("div", { class: "tr-bars" }, bar(t("tr.with"), s.with, s.verdict === "better" ? "win" : s.verdict === "worse" ? "loss" : "now"), bar(t("tr.without"), s.without, null)));
  };
  return h("section", { class: "card tr-card" }, h("h2", {}, x.name),
    h("p", { class: "muted" }, [where(x), t("tr.since", { n: x.n, d: fmtDateTime(x.from, L()) })].filter(Boolean).join(" · ")),
    h("div", { class: "tr-two" },
      h("div", {}, h("div", { class: "between" }, h("h3", {}, t("analysis.wr")), verdictTag(v)),
        h("div", { class: "mk-ba" }, glass(x.with, x.without.rate, t("tr.with")), glass(x.without, null, t("tr.without"))),
        v === "unsure" && x.needed && x.needed > x.with.n && x.needed <= 2000 ? h("p", { class: "muted" }, t("tr.needed", { n: x.needed })) : null),
      h("div", { class: "tr-stats" }, x.stats.map(bars))),
    h("p", { class: "dim small-note" }, t("tr.ref")),
    onRemove ? h("button", { type: "button", class: "link-btn", onClick: onRemove }, t("mk.remove")) : null);
}

/** The side block of the Sessions page. It redraws itself, not the page. */
export function trialBlock(data, ctx) {
  const box = h("div", { class: "side-block tr-block" });
  const readOnly = !!ctx.status?.readOnly;
  let form = false;
  const act = async (fn) => {
    try {
      data = await fn();
      form = false;
      draw();
    } catch { /* SPLATS does not answer: the block stays as it was */ }
  };
  const openForm = async () => {
    ctx.weapons ??= await ctx.api.get("/api/weapons").catch(() => []);
    form = true;
    draw();
    box.querySelector("input")?.focus();
  };
  const draw = () => {
    const c = data.current;
    const open = (x) => {
      const close = modal(compareCard(x, readOnly || !x.to ? {} : { onRemove: () => act(async () => {
        const d = await ctx.api.del(`/api/trials/${x.id}`);
        close();
        return d;
      }) }), { class: "modal-wide", label: x.name });
    };
    const parts = [];
    if (c) {
      parts.push(h("h3", {}, t("tr.title")), h("strong", {}, c.name),
        h("p", { class: "muted small-note" }, [t("tr.since", { n: c.n, d: fmtDateTime(c.from, L()) }), where(c)].filter(Boolean).join(" · ")),
        h("div", { class: "set-inline" }, h("button", { type: "button", class: "btn-small", onClick: () => open(c) }, t("tr.see")),
          readOnly ? null : h("button", { type: "button", class: "link-btn", onClick: () => act(() => ctx.api.post("/api/trials/stop")) }, t("tr.stop"))));
    } else if (form) {
      const name = h("input", { class: "input", id: "tr-name", maxlength: "40", placeholder: t("tr.whatPh"), required: true });
      const mode = h("select", { class: "input", "aria-label": t("tr.where") }, h("option", { value: "" }, t("tr.anyMode")), GROUPS.filter((g) => ["x", "anarchy", "turf", "private"].includes(g.id)).map((g) => h("option", { value: g.id }, t(`modes.${g.id}`))));
      const weapon = h("select", { class: "input", "aria-label": t("common.weapon") }, h("option", { value: "" }, t("tr.anyWeapon")),
        [...(ctx.weapons ?? [])].sort((a, b) => b.n - a.n).map((w) => h("option", { value: w.id }, w.name)));
      parts.push(h("h3", {}, t("tr.none")), h("form", { class: "tr-form", onSubmit: (e) => {
        e.preventDefault();
        act(() => ctx.api.post("/api/trials", { name: name.value, group: mode.value || null, weaponId: weapon.value || null }));
      } },
      h("label", { for: "tr-name" }, t("tr.what"), name), h("div", { class: "tr-where" }, h("span", {}, t("tr.where")), mode, weapon),
      h("div", { class: "set-inline" }, h("button", { type: "submit", class: "btn-small primary" }, t("tr.start")), h("button", { type: "button", class: "link-btn", onClick: () => { form = false; draw(); } }, t("common.cancel")))));
    } else {
      parts.push(h("h3", {}, t("tr.none")), h("p", { class: "muted small-note" }, t("tr.help")),
        readOnly ? null : h("button", { type: "button", class: "btn-small tr-new", onClick: openForm }, t("tr.start")));
    }
    if (data.past.length && !form) {
      parts.push(h("span", { class: "tr-past-t muted" }, t("tr.past")), data.past.slice(0, 4).map((x) =>
        h("button", { type: "button", class: "tr-past", onClick: () => open(x) }, h("span", {}, x.name), h("span", { class: ["num", relClass(wrVerdict(x))] }, x.with.n ? pct(x.with.rate) : "—"))));
    }
    mount(box, parts);
  };
  draw();
  return box;
}

/** "Trial “Steady reticle”: 6 matches of this session", on a session's page. */
export const trialNote = (data, matches) => (data ? trialsIn([data.current, ...data.past].filter(Boolean), matches).map((x) => h("p", { class: "tr-note" }, t("tr.inSession", { name: x.name, n: x.n }))) : []);

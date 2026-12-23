// The achievements (1.9): what is about to fall, then every line, bronze to diamond from left to right. Since 1.9.1 the
// page also holds the week's challenges, the season, mastery and the game's badges (views/hub.js), and the records.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { FAMILIES, latest, nearest, progressOf, TIERS, waiting } from "../ach_list.js";
import { badge } from "../ach_badge.js";
import { drawAchievement } from "../ach_share.js";
import { drawGameBadges, drawMastery, drawSeason, drawWeek, seasonBadges } from "./hub.js";
import { L, modal, num } from "./common.js";

let fam = "all", st = "all"; // kept while the page is left and opened again

const dayOf = (iso, long = false) => {
  const d = new Date(iso);
  return d.toLocaleDateString(L(), { day: "numeric", month: long ? "long" : "short", ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }) });
};
const n1 = (v) => num(v, v % 1 ? 1 : 0);
const alt = (a) => `${a.name ?? t("ach.secret")}, ${t(`ach.tier.${a.tier}`)}`;
/** "in the 4 modes": the mode that is still behind says more than "1 to go". */
const missing = (a, p, low) => (a.line === "x4" && low ? `${t(`rules.${low.rule}`)} ${num(low.xp, 1)}` : t("ach.left", { n: n1(p.left) }));

/** Achievements the page tells by itself: the first count, a long absence. */
export function quietCard(q, action) {
  return h("div", { class: "ach-quiet", role: "status" }, h("strong", { class: "num" }, num(q.n)), h("div", {}, h("b", {}, t(q.first ? "ach.first" : "ach.away")), q.first ? h("p", {}, t("ach.firstHelp")) : null), action);
}

function shareDialog(ctx, a) {
  const hide = h("input", { type: "checkbox" }), box = h("div", { class: "ach-share" });
  const draw = async () => {
    const m = a.match, place = m ? [m.weapon, [m.stage, t(`rules.${m.rule}`)].join(" · ")] : [];
    const c = await drawAchievement(a, { who: hide.checked ? null : ctx.status?.account?.name ?? null, where: [...place, a.at ? dayOf(a.at, true) : null] });
    c.setAttribute("role", "img");
    c.setAttribute("aria-label", `${a.name} : ${a.desc}`);
    mount(box, c, h("div", { class: "patch-row" }, h("label", { class: "check" }, hide, t("share.hideName")),
      h("a", { class: "btn-small primary", href: c.toDataURL("image/png"), download: `SPLATS-${a.id.replace(".", "-")}.png` }, t("share.download")),
      h("button", { type: "button", class: "btn-small", onClick: async (e) => {
        try {
          await navigator.clipboard.write([new ClipboardItem({ "image/png": await new Promise((r) => c.toBlob(r, "image/png")) })]);
          e.target.textContent = t("share.copied");
        } catch {
          e.target.textContent = t("share.copyFailed");
        }
      } }, t("share.copy")),
      m ? h("a", { class: "btn-small", href: `#/match/${encodeURIComponent(m.key)}`, onClick: () => close() }, t("ach.match")) : null,
      h("button", { type: "button", class: "btn-small", onClick: () => close() }, t("common.close"))));
  };
  hide.addEventListener("change", draw);
  const close = modal(box, { label: a.name, cross: false });
  draw();
}

function card(ctx, a, far) {
  const p = progressOf(a), under = a.done ? (a.at ? t("ach.on", { date: dayOf(a.at) }) : t("ach.before")) : !a.name ? "" : p ? t("ach.of", { a: n1(p.value), b: n1(p.max) }) : t("ach.todo");
  const body = [badge(a, 68, alt(a)), h("div", {}, a.isNew ? h("span", { class: "ach-is-new" }, t("ach.new")) : null, h("strong", {}, a.name ?? t("ach.secret")), h("p", {}, a.desc ?? t("ach.secretHelp")),
    h("span", { class: "ach-foot num" }, h("span", {}, under), h("b", {}, t("ach.pts", { n: a.pts }))))];
  const props = { class: ["ach-card", `t-${a.tier}`, a.done ? "done" : far.has(a.id) ? "far" : null], style: { "--c": TIERS.indexOf(a.tier) + 1 } };
  return a.done ? h("button", { type: "button", ...props, title: t("ach.share"), onClick: () => shareDialog(ctx, a) }, body) : h("article", props, body);
}

function list(ctx, d) {
  const near = nearest(d.items, 3), far = waiting(d.items), box = h("div", { class: "ach-list", style: { display: "contents" } });
  const press = (label, on, pick) => h("button", { type: "button", "aria-pressed": String(on), onClick: pick }, label);
  const draw = () => {
    const shown = d.items.filter((a) => (fam === "all" || a.fam === fam) && (st === "all" || (st === "done") === a.done));
    mount(box,
      h("div", { class: "ach-bar" },
        h("div", { class: "ach-fams", role: "group", "aria-label": t("ach.family") }, ["all", ...FAMILIES].map((f) => press(f === "all" ? `${t("ach.every")} (${d.total})` : t(`ach.fam.${f}`), fam === f, () => set({ f })))),
        h("div", { class: "ach-seg", role: "group", "aria-label": t("ach.state") }, [["all", "every"], ["done", "done"], ["todo", "todo"]].map(([k, key]) => press(t(`ach.${key}`), st === k, () => set({ s: k }))))),
      h("div", { class: "ach-cols ach-tiers" }, d.tiers.map((x) => h("div", { class: `t-${x.tier}` }, h("i", { "aria-hidden": "true" }), h("strong", {}, t(`ach.tier.${x.tier}`)), h("span", { class: "num", "aria-label": `${t(`ach.tier.${x.tier}`)} : ${t("ach.of", { a: x.done, b: x.all })}` }, x.done, h("small", {}, ` / ${x.all}`))))),
      FAMILIES.map((f) => {
        const mine = shown.filter((a) => a.fam === f), all = d.items.filter((a) => a.fam === f);
        return mine.length ? h("section", { class: "ach-fam" }, h("h2", {}, t(`ach.fam.${f}`), h("small", { class: "num" }, t("ach.of", { a: all.filter((a) => a.done).length, b: all.length }))), h("div", { class: "ach-cols" }, mine.map((a) => card(ctx, a, far)))) : null;
      }),
      shown.length ? null : h("p", { class: "muted" }, t("ach.none")));
  };
  const set = ({ f = fam, s = st }) => {
    const back = document.activeElement?.textContent;
    fam = f, st = s;
    draw();
    [...box.querySelectorAll(".ach-bar button")].find((b) => b.textContent === back)?.focus({ preventScroll: true });
  };
  draw();
  return [
    d.quiet ? quietCard(d.quiet, null) : null,
    near.length ? h("section", { class: "ach-fam" }, h("h2", {}, t("ach.near")), h("div", { class: "ach-near" }, near.map((a) => {
      const p = progressOf(a);
      return h("article", { class: `t-${a.tier}` }, badge(a, 100, alt(a)), h("div", {}, h("strong", {}, a.name), h("p", {}, a.desc), p ? h("span", { class: "ach-left num" }, h("span", {}, t("ach.of", { a: n1(p.value), b: n1(p.max) })), h("em", {}, missing(a, p, d.low))) : null));
    }))) : d.done ? null : h("p", { class: "muted" }, t("ach.empty")),
    box,
  ];
}

/** The page's tabs (1.9.1): its address says which one, #/achievements alone is the week. */
const TABS = [["week", "hub.week"], ["season", "hub.season"], ["mastery", "hub.mastery"], ["badges", "hub.badges"], ["all", "hub.all"], ["records", "records.title"]];
const DRAW = { week: drawWeek, season: drawSeason, mastery: drawMastery, badges: drawGameBadges };

async function drawAll(box, ctx) {
  const d = await ctx.api.get("/api/achievements");
  mount(box,
    h("div", { class: "ach-head" }, h("div", {}, h("h1", { class: "page-title" }, t("ach.title")),
      h("p", { class: "ach-sum num" }, h("strong", {}, num(d.points)), `${t("ach.pointsOf", { n: num(d.pointsMax) })} · ${t("ach.countOf", { a: d.done, b: d.total })}`))),
    list(ctx, d));
  // Seen: no longer new the next time. A phone only reads.
  if (!ctx.status?.readOnly && (d.quiet || d.items.some((a) => a.isNew))) ctx.api.post("/api/achievements/seen").then(() => ctx.refreshStatus()).catch(() => {});
}

export async function render(root, ctx, arg) {
  const tab = TABS.some(([id]) => id === arg) ? arg : "week", box = tab === "records" ? h("section", { class: "card" }) : h("div", { class: tab === "all" ? "stack" : "hub-box" });
  const nav = h("nav", { class: "ach-seg", "aria-label": t("ach.title") }, TABS.map(([id, key]) => h("a", { href: id === "week" ? "#/achievements" : `#/achievements/${id}`, "aria-current": id === tab ? "page" : null }, t(key))));
  mount(root,
    h("div", { class: "hub-bar" }, h("a", { class: "ach-back", href: "#/profile" }, h("svg", { width: 18, height: 18, viewBox: "0 0 18 18", "aria-hidden": "true" }, h("path", { d: "M11 3L5 9l6 6", fill: "none", stroke: "currentColor", "stroke-width": 2.6, "stroke-linecap": "round", "stroke-linejoin": "round" })), t("profile.title")), nav),
    box);
  // On a phone the tabs scroll: the open one stays in sight.
  const on = nav.querySelector('[aria-current="page"]');
  nav.scrollLeft = Math.max(0, on.offsetLeft - nav.offsetLeft - 60);
  await (tab === "records" ? drawRecords(box, ctx) : tab === "all" ? drawAll(box, ctx) : DRAW[tab](box, ctx));
}

// ---------------------------------------------------------------- in the profile
/** Twelve badges, in full rows: the 4 closest and the 8 latest, 3 and 9 on a phone; more of the latest when nothing is close. */
export async function drawAchievements(box, ctx) {
  const d = await ctx.api.get("/api/achievements").catch(() => null);
  if (!d) return;
  const row = matchMedia("(max-width: 720px)").matches ? 3 : 4, near = nearest(d.items, row), last = latest(d.items, 12 - (near.length ? row : 0));
  const tiles = (title, items, note) => (items.length ? h("section", {}, h("h3", {}, title), h("ul", { class: "pf-tiles" }, items.map((a) => h("li", { title: a.desc }, badge(a, 80, alt(a)), h("strong", {}, a.name), h("span", { class: "num" }, note(a)))))) : null);
  mount(box,
    h("div", { class: "between" }, h("div", {}, h("h2", {}, t("ach.title")), h("p", { class: "num" }, t("ach.line", { p: num(d.points), a: d.done, b: d.total }))), h("a", { class: "ach-go", href: "#/achievements/all" }, t("ach.all", { n: d.total }))),
    near.length || last.length ? null : h("p", { class: "muted" }, t("ach.empty")),
    tiles(t("ach.near"), near, (a) => {
      const p = progressOf(a);
      return p ? `${n1(p.value)} / ${n1(p.max)}` : t("ach.todo");
    }),
    tiles(t("ach.last"), last, (a) => (a.at ? dayOf(a.at) : t("ach.before"))),
    await seasonBadges(ctx));
}

// ---------------------------------------------------------------- records
async function drawRecords(box, ctx) {
  const all = await ctx.api.get("/api/records").catch(() => []);
  const label = (r) => r.id.startsWith("xp:") ? t("records.xp", { rule: t(`rules.${r.id.slice(3)}`) }) : t(`records.${r.id}`);
  const value = (r) => r.id.startsWith("xp:") || r.id === "seriesPower" ? num(r.value, 1) : num(r.value);
  // Beaten in the last 7 days: in green, so a new one is seen at once.
  const fresh = (r) => Date.now() - Date.parse(r.at) < 7 * 86_400_000;
  mount(box,
    h("div", { class: "between" }, h("h2", {}, t("records.title")), all.some(fresh) ? h("span", { class: "muted small-note" }, t("records.fresh")) : null),
    h("p", { class: "muted set-help" }, t("records.help")),
    all.length
      ? h("ul", { class: "pf-recs" }, all.map((r) => {
        const body = [h("span", { class: "pf-rec-l" }, label(r)), h("strong", { class: "num" }, value(r)),
          h("span", { class: "dim" }, [new Date(r.at).toLocaleDateString(L(), { day: "numeric", month: "short", year: "numeric" }), r.weaponName].filter(Boolean).join(" · "))];
        return h("li", { class: fresh(r) ? "fresh" : null }, r.key ? h("a", { href: `#/match/${encodeURIComponent(r.key)}` }, body) : h("div", {}, body));
      }))
      : h("p", { class: "muted" }, t("records.none")));
}

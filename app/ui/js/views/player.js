import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { fmtDateTime } from "../format.js";
import { backLink, crownLines, L, PAGE_SIZES, pager, pageSize, pct, resultPill } from "./common.js";
import { nameplate } from "./nameplate.js";
import { weaponIcon } from "../img.js";

export async function render(root, ctx, id) {
  let p;
  try {
    p = await ctx.api.get(`/api/players/${encodeURIComponent(id ?? "")}`);
  } catch {
    mount(root, h("h1", { class: "page-title" }, t("player.notFound")), h("a", { href: "#/home" }, t("match.back")));
    return;
  }
  ctx.matchList({ items: p.matches });
  const record = (label, wr) =>
    h("div", { class: "stat" }, h("span", { class: "stat-label" }, label),
      h("span", { class: "stat-value num" }, wr.n ? pct(wr.rate) : "—"),
      h("span", { class: "muted num" }, t("player.record", { w: wr.wins, l: wr.losses })));
  mount(root,
    // 1.9.5: put next to you, a teammate or a player watched.
    h("div", { class: "between" }, backLink(ctx, "#/home"), h("a", { class: "btn-small", href: `#/pro/${encodeURIComponent(`m:${p.id}`)}` }, t("pro.compare"))),
    h("section", { class: "card profile-head" },
      // 1.3.16: the plate's block has its own width (without it, the plate shrank to a sliver since 1.3.15).
      h("div", { class: "player-id" },
        nameplate(p, { size: "lg" }),
        p.crown
          ? h("div", { class: "player-crown" }, crownLines(p.crown.info, p.crown.past, { crown: !!p.crown.at }),
            p.crown.at ? h("span", { class: "muted" }, t("crowns.lastSeen", { date: fmtDateTime(p.crown.at, L()) })) : null)
          : null),
      h("div", { class: "stat-grid" },
        h("div", { class: "stat" }, h("span", { class: "stat-label" }, t("player.encounters")), h("span", { class: "stat-value num" }, p.encounters)),
        record(t("player.with"), p.with),
        record(t("player.against"), p.against),
        h("div", { class: "stat" }, h("span", { class: "stat-label" }, t("player.lastSeen")), h("span", { class: "stat-value small num" }, fmtDateTime(p.lastSeen, L()))))),
    h("div", { class: "row" },
      h("section", { class: "card side" },
        h("h2", {}, t("player.weapons")),
        h("ul", { class: "weapon-list" }, p.weapons.map((w) =>
          h("li", {}, weaponIcon(w.img, w.name, 36), h("span", { class: "grow-text" }, w.name), h("span", { class: "num muted" }, t("common.matches", { n: w.n })))))),
      matchesCard(ctx, p.matches)));
}

/** 1.3.16: your matches together, in pages of 10, 20 or 50 (the same choice as the other lists). */
function matchesCard(ctx, matches) {
  const box = h("section", { class: "card grow" });
  let page = 0;
  const draw = () => {
    const size = pageSize("player");
    if (page * size >= matches.length) page = 0;
    const shown = matches.slice(page * size, (page + 1) * size);
    mount(box,
      h("h2", {}, t("player.matches")),
      h("div", { class: "table-wrap" },
        h("table", { class: "data num" },
          h("thead", {}, h("tr", {}, [t("history.date"), t("history.mode"), t("history.map"), t("player.side"), t("player.theirWeapon"), t("history.result")].map((c) => h("th", {}, c)))),
          h("tbody", {}, shown.map((m) => {
            const open = () => ctx.navigate(`#/match/${encodeURIComponent(m.key)}`);
            return h("tr", { class: "clickable", tabindex: "0", onClick: open, onKeydown: (e) => e.key === "Enter" && open() },
              h("td", {}, fmtDateTime(m.playedAt, L())),
              h("td", {}, `${t(`modes.${m.mode}`)} · ${t(`rulesShort.${m.rule}`)}`),
              h("td", {}, m.stageName),
              h("td", {}, h("span", { class: `side ${m.side}` }, t(`player.${m.side}`))),
              h("td", {}, m.theirWeapon),
              h("td", {}, resultPill(m)));
          })))),
      matches.length > PAGE_SIZES[0]
        ? pager({ list: "player", page, size, total: matches.length, onPage: (x) => { page = x; draw(); }, onSize: () => { page = 0; draw(); } })
        : null);
  };
  draw();
  return box;
}

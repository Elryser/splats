// 1.2 additions players asked for: Best Nine (Profile), solo vs duo in X (X page),
// "punishment matchmaking" checked (session detail) and friends online (Home).
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { modeBadge, num, pct, when } from "./common.js";
import { weaponIcon } from "../img.js";

function nineSpark(history) {
  if (history.length < 2) return null;
  const W = 520, H = 90, P = 6;
  const lo = Math.min(...history.map((p) => p.total)), hi = Math.max(...history.map((p) => p.total));
  const x = (i) => P + (i / (history.length - 1)) * (W - 2 * P);
  const y = (v) => H - P - ((v - lo) / Math.max(1, hi - lo)) * (H - 2 * P);
  return h("svg", { class: "top500-spark nine-spark", viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": t("nine.chart") },
    h("polyline", { class: "line-me", fill: "none", points: history.map((p, i) => `${x(i)},${y(p.total)}`).join(" ") }));
}

export async function drawBestNine(card, ctx) {
  const b = await ctx.api.get("/api/best-nine").catch(() => null);
  if (!b) return mount(card, h("h2", {}, t("nine.title")), h("p", { class: "muted" }, t("nine.empty")));
  const seen = b.nine.some((w) => w.from === "matches");
  mount(card,
    h("div", { class: "between" },
      h("h2", {}, t("nine.title")),
      h("span", { class: "nine-total num" }, b.total == null ? "—" : num(b.total, 1))),
    b.nine.length
      ? h("ol", { class: "nine-list" }, b.nine.map((w) =>
        h("li", {}, weaponIcon(w.img, w.name, 30), h("span", { class: "grow-text" }, w.name),
          h("span", { class: "num" }, num(w.power, 1), w.from === "matches" ? "*" : ""))))
      : h("p", { class: "muted" }, t("nine.empty")),
    b.nine.length && b.nine.length < 9 ? h("p", { class: "muted small-note" }, t("nine.open", { n: 9 - b.nine.length })) : null,
    b.next && b.gap != null
      ? h("p", { class: "nine-next" }, weaponIcon(b.next.img, b.next.name, 24), t("nine.next", { name: b.next.name, gap: num(b.gap, 1) }))
      : null,
    nineSpark(b.history),
    h("p", { class: "muted small-note" }, t("nine.help"), seen ? ` * ${t("profile.powerSeen")}` : ""));
}

export async function drawDuo(card, ctx) {
  const d = await ctx.api.get("/api/duo").catch(() => null);
  if (!d) return mount(card);
  const col = (label, s) =>
    h("div", { class: "duo-col" },
      h("h3", {}, label),
      h("div", { class: "stat-grid" },
        h("div", { class: "stat" }, h("span", { class: "stat-label" }, t("duo.matches")), h("span", { class: "stat-value num" }, num(s.matches))),
        h("div", { class: "stat" }, h("span", { class: "stat-label" }, t("duo.winRate")), h("span", { class: "stat-value num" }, s.rate == null ? "—" : pct(s.rate))),
        h("div", { class: "stat" }, h("span", { class: "stat-label" }, t("duo.xpPerMatch")),
          h("span", { class: ["stat-value", "num", s.xpPerMatch > 0 ? "pos" : s.xpPerMatch < 0 ? "neg" : null] },
            s.xpPerMatch == null ? "—" : `${s.xpPerMatch > 0 ? "+" : ""}${num(s.xpPerMatch, 1)}`))));
  const total = d.solo.matches + d.duo.matches;
  mount(card,
    h("h2", {}, t("duo.title")),
    total
      ? h("div", { class: "duo-cols" }, col(t("duo.solo"), d.solo), col(t("duo.duo"), d.duo))
      : h("p", { class: "muted" }, t("duo.empty")),
    d.partners.length
      ? h("div", {},
        h("p", { class: "muted", style: { margin: "10px 0 6px" } }, t("duo.partners")),
        h("ul", { class: "weapon-list" }, d.partners.slice(0, 6).map((p) =>
          h("li", {}, h("span", { class: "grow-text" }, p.name),
            h("span", { class: "num muted" }, t("common.matches", { n: p.matches })),
            h("span", { class: "num" }, p.rate == null ? "—" : pct(p.rate))))))
      : null,
    h("p", { class: "muted small-note" }, t("duo.help")));
}

/** Session detail: on this session's losses, were your teammates weaker or your opponents stronger than usual? */
export function lobbyLine(lobby) {
  if (!lobby || !lobby.losses) return null;
  if (!lobby.verdict) return h("p", { class: "lobby-line muted" }, t("lobby.wait"));
  const n = num(Math.abs(lobby.verdict === "enemies" ? lobby.enemies : lobby.allies), 2);
  return h("p", { class: ["lobby-line", lobby.verdict === "usual" ? "muted" : null], title: t("lobby.help") },
    h("strong", {}, t("lobby.title")), " ", t(`lobby.${lobby.verdict}`, { n, losses: lobby.losses }));
}

const STATE_CLASS = { playing: "pos", matching: "pos", coop: "", tableturf: "", online: "", offline: "dim" };

export function friendsCard(ctx, { focus = false } = {}) {
  const card = h("section", { class: "card grow friends-card" }, h("h2", {}, t("friends.title")), h("p", { class: "muted" }, t("common.loading")));
  ctx.api.get("/api/friends").then((d) => {
    const on = d.friends.filter((f) => f.state !== "offline"), off = d.friends.length - on.length;
    const record = (f) => {
      if (focus) return null;
      const r = f.record;
      if (!r) return h("span", { class: "muted small-note" }, t("friends.never"));
      return h("span", { class: "num small-note" },
        r.with ? t("friends.with", { w: r.wins, l: r.losses }) : null,
        r.with && r.against ? " · " : null,
        r.against ? t("friends.against", { n: r.against }) : null,
        h("span", { class: "muted" }, ` · ${when(r.last)}`));
    };
    mount(card,
      h("div", { class: "between" }, h("h2", {}, t("friends.title")), h("span", { class: "muted small-note" }, t("friends.count", { on: on.length, all: d.friends.length }))),
      d.friends.length
        ? h("ul", { class: "friend-list" }, on.map((f) =>
          h("li", {},
            h("span", { class: ["friend-dot", STATE_CLASS[f.state]] }, "●"),
            h("span", { class: "friend-name" }, f.name),
            f.mode ? modeBadge(f.mode, 18) : null,
            h("span", { class: ["small-note", STATE_CLASS[f.state]] }, t(`friends.${f.state}`), f.mode ? ` · ${t(`modes.${f.mode}`)}` : ""),
            h("span", { class: "grow-text" }),
            record(f))))
        : h("p", { class: "muted" }, t("friends.empty")),
      d.friends.length && !on.length ? h("p", { class: "muted" }, t("friends.nobody")) : null,
      off ? h("p", { class: "muted small-note" }, t("friends.offlineMore", { n: off })) : null);
  }).catch(() => mount(card, h("h2", {}, t("friends.title")), h("p", { class: "muted" }, t("friends.unavailable"))));
  return card;
}

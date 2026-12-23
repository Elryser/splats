// The Discord status (1.9.1), in Settings > Discord and OBS: linked with the Discord app of this PC, what it shows, and
// what the friends see.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";

const SHOWS = [["mode", "dstatus.mode", null], ["set", "dstatus.score", "dstatus.scoreHelp"], ["xp", "dstatus.xp", "dstatus.xpHelp"], ["button", "dstatus.buttonOpt", "dstatus.buttonHelp"], ["quietPrivate", "dstatus.private", "dstatus.privateHelp"]];
const clock = (ms) => {
  const s = Math.max(0, Math.floor(ms / 1000)), p = (n) => String(n).padStart(2, "0");
  return s >= 3600 ? `${Math.floor(s / 3600)}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}` : `${p(Math.floor(s / 60))}:${p(s % 60)}`;
};

/** null: this SPLATS has no number at Discord. */
export async function statusCard(ctx, s, { row, check, save }) {
  let p = await ctx.api.get("/api/presence").catch(() => null);
  if (!p?.available) return null;
  const box = h("section", { class: "card ds" }), link = h("div", { class: "ds-link" }), seen = h("div", { class: "ds-seen" }), time = h("span", { class: "muted" });
  const keep = async (part) => {
    Object.assign(s.presence, part);
    await save({ presence: part });
    await look();
  };
  const me = () => p.link.name ?? ctx.status?.account?.name ?? "SPLATS";
  const face = (size, off = false) => (p.link.avatar ? h("img", { class: "ds-face", src: p.link.avatar, alt: "", width: size, height: size, referrerpolicy: "no-referrer" }) : h("span", { class: "ds-face", "data-off": off ? "" : null, "aria-hidden": "true" }, [...me()][0].toUpperCase()));
  const drawLink = () => {
    const on = s.presence.on, { state, name, error } = p.link;
    mount(link, face(48, !on || state !== "ok"), h("div", { class: "ds-who" }, h("strong", {}, !on ? t("dstatus.off") : name ? t("dstatus.linked", { name }) : "Discord"),
      h("span", { class: "muted", role: "status" }, !on ? t("dstatus.offHelp") : state === "ok" ? t("dstatus.open") : state === "closed" ? t("dstatus.closed") : state === "error" ? t("dstatus.error", { msg: error }) : t("dstatus.waiting"))),
    h("button", { type: "button", class: on ? "btn-small" : "btn-small primary", onClick: () => keep({ on: !on }) }, t(on ? "dstatus.unlink" : "dstatus.link")));
  };
  const drawSeen = () => {
    const x = p.shows;
    mount(seen, h("div", { class: "ds-top" }, face(56), h("strong", {}, me())),
      x ? h("div", { class: "ds-card" }, h("span", { class: "ds-play" }, t("dstatus.plays")), h("div", { class: "ds-body" }, h("img", { src: "brand/icon.svg", alt: "", width: 64, height: 64 }), h("div", {}, h("strong", {}, x.details), x.state ? h("span", {}, x.state) : null, time)), x.button ? h("span", { class: "ds-btn" }, t("dstatus.button")) : null) : h("p", { class: "muted" }, t("dstatus.nothing")),
      x && !(p.live && s.presence.on && p.link.state === "ok") ? h("p", { class: "muted small-note" }, t("dstatus.example")) : null);
    tick();
  };
  const tick = () => (time.textContent = p.shows ? t("dstatus.elapsed", { t: clock(p.live ? Date.now() - Date.parse(p.shows.since) : 47 * 60_000 + 12_000) }) : "");
  async function look() {
    p = await ctx.api.get("/api/presence").catch(() => p);
    drawLink();
    drawSeen();
  }
  drawLink();
  drawSeen();
  mount(box, h("h2", {}, t("dstatus.title")), h("p", { class: "muted set-help" }, t("dstatus.help")),
    h("div", { class: "ds-cols" }, h("div", { class: "ds-left" }, link, h("h3", {}, t("dstatus.shows")), SHOWS.map(([k, label, help]) => row(t(label), check(s.presence[k], (x) => keep({ [k]: x }), t("settings.on")), help ? t(help) : null))), h("div", { class: "ds-right" }, h("h3", {}, t("dstatus.seen")), seen)));
  (async () => {
    for (let i = 1;; i++) {
      await new Promise((r) => setTimeout(r, 1000));
      if (!box.isConnected) return;
      tick();
      if (i % 3 === 0 && !document.hidden) await look();
    }
  })();
  return box;
}

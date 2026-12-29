// The studio's "Prepare" tab (1.7): the two teams, the match, the maps in pictures, the casters. Everything is kept as
// it changes. Built once, then only what changed elsewhere is written again: what is being typed stays.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { modal } from "./common.js";
import { paint, tagOf } from "../onair_view.js";
import { drawMaps, mapGroups, nextGame, turnRule, tooClose, tooDark } from "../studio_view.js";
import { fileButton } from "../logo_file.js";
import { oppName } from "./team.js";
import { field, group, input, mapPhoto, S, segment, select } from "./studio_parts.js";

const COLORS = ["#4F7BFF", "#FFC23D", "#FF5A5F", "#22C55E", "#B06BFF", "#FF7A1A", "#19D3DA", "#FF5DB1", "#C6F135", "#F4F4F6"];

/** One map of the set as a picture: its number, its rule, its name, and who won it. */
export function mapTile(d, g, i, o = {}) {
  const st = d.stages.find((x) => x.id === g.stageId), won = g.winner ? d.show[g.winner] : null;
  return h(o.onClick ? "button" : "div", { type: o.onClick ? "button" : null, class: ["st-map", st ? null : "empty", o.on ? "on" : null, won ? "won" : null], style: won ? paint(won) : null, onClick: o.onClick ?? null, "aria-pressed": o.pressed === undefined ? null : String(o.pressed) },
    mapPhoto(st?.img), h("small", {}, h("i", { class: "num" }, i + 1), h("span", {}, g.rule ? t(`rulesShort.${g.rule}`) : ""), won ? h("b", { class: "num" }, g.a !== null && g.b !== null ? (g.ko ? t("outcome.ko") : `${Math.max(g.a, g.b)} – ${Math.min(g.a, g.b)}`) : tagOf(d.show[g.winner].shown)) : null),
    h("strong", {}, st?.name ?? S("stageAny")));
}

/** Rule and map, chosen in pictures; each choice goes on to the next map still empty. */
function pickMaps(now, act, from) {
  let i = from;
  modal((close) => {
    const strip = h("div", { class: "st-strip" }), rules = h("div", { class: "st-rules", role: "radiogroup", "aria-label": S("rule") }), grid = h("div"), title = h("h2", {}), foot = h("div", { class: "between" });
    let rule = null;
    const save = (patch) => act("", { games: now().show.games.map((g, k) => ({ rule: g.rule, stageId: g.stageId, ...(k === i ? patch : {}) })) });
    const open = (k) => {
      i = k;
      rule = now().show.games[k].rule ?? turnRule(now().show.games, k, now().rules);
      draw();
    };
    const pick = async (stageId) => {
      if (!await save({ rule, stageId })) return;
      const n = nextGame(now().show.games, i);
      if (n === null) draw();
      else open(n);
    };
    function draw() {
      const d = now(), g = d.show.games[i], { pool, rest } = mapGroups(d.stages, d.prep.maps, rule);
      mount(title, S("air.map", { n: i + 1 }));
      mount(strip, d.show.games.map((x, k) => mapTile(d, x, k, { onClick: () => open(k), pressed: k === i, on: k === i })));
      mount(rules, d.rules.map((r) => h("button", { type: "button", role: "radio", "aria-checked": String(r === rule), onClick: () => {
        rule = r;
        if (g.stageId) save({ rule: r }).then(draw);
        else draw();
      } }, t(`rules.${r}`))));
      const tiles = (list) => h("div", { class: "st-grid-maps" }, list.map((x) => h("button", { type: "button", class: "st-map", "aria-pressed": String(x.id === g.stageId), onClick: () => pick(x.id) }, mapPhoto(x.img), h("strong", {}, x.name))));
      mount(grid, pool.length ? [h("h3", {}, S("poolMaps")), tiles(pool), h("h3", {}, S("otherMaps"))] : null, tiles(rest));
      mount(foot, g.stageId && !g.winner ? h("button", { type: "button", class: "btn-small", onClick: () => save({ rule: null, stageId: null }).then(draw) }, S("clearMap")) : h("span"),
        h("button", { type: "button", class: "btn-small primary", onClick: close }, S("done")));
    }
    open(i);
    return h("div", { class: "card st-picker" }, title, strip, rules, h("div", { class: "st-scroll" }, grid), foot);
  }, { class: "modal-wide", label: S("maps") });
}

export function prepTab(now, act) {
  const el = h("div", { class: "st-prep" }), warn = h("p", { class: "error st-warn", role: "status" });
  let kept = [], built = null, tiles = null;
  /** Kept with its value, so that a change made elsewhere (or a name given by a choice) shows, except where one types. */
  const live = (node, read) => (kept.push([node, read]), node);
  const text = (key, o) => live(input(now().show[key], { ...o, onChange: (e) => act("", { [key]: e.target.value }) }), () => now().show[key]);

  function team(k) {
    const s = now().show, box = h("section", { class: "card st-team" }), top = h("div", { class: "st-team-top" });
    const send = (patch) => act("", { [k]: patch });
    const name = live(input(s[k].name, { maxlength: 40, placeholder: S(k === "a" ? "teamA" : "teamB"), "aria-label": S("name"), onChange: (e) => send({ name: e.target.value }) }), () => now().show[k].name);
    const other = h("input", { type: "color", "aria-label": S("otherColor"), title: S("otherColor"), onChange: (e) => send({ color: e.target.value }) }), swatches = h("div", { class: "st-swatches", role: "radiogroup", "aria-label": S("color") }), who = h("div");
    const draw = () => {
      const d = now(), x = d.show[k], mine = d.show.own === k, known = COLORS.includes(x.color);
      for (const [n, v] of Object.entries(paint(x))) box.style.setProperty(n, v);
      mount(top, h("span", { class: ["st-crest", x.logo ? "pic" : null] }, x.logo ? h("img", { src: x.logo, alt: "" }) : tagOf(x.shown)), h("h2", {}, x.shown), mine ? h("span", { class: "st-mine" }, S("myTeam")) : null);
      if (document.activeElement !== other) other.value = x.color.toLowerCase();
      if (!swatches.contains(document.activeElement)) mount(swatches, COLORS.map((c) => h("button", { type: "button", role: "radio", "aria-checked": String(c === x.color), "aria-label": c, style: { background: c }, onClick: () => send({ color: c }) })), h("label", { class: ["st-other", known ? null : "on"] }, other));
      else for (const b of swatches.querySelectorAll("button")) b.setAttribute("aria-checked", String(b.getAttribute("aria-label") === x.color));
      // Who SPLATS will show when nothing is typed.
      const [plays, waits] = [false, true].map((sub) => (d.rosters?.[k] ?? []).filter((y) => y.sub === sub));
      eight.forEach((x, i) => (x.placeholder = (i < 4 ? plays[i] : waits[i - 4])?.name ?? "—"));
      if (who.contains(document.activeElement)) return;
      const pick = (sel, list, value, all, done) => select(sel, [["", all], ...list], value ?? "", done);
      mount(who, d.show.own === null ? null : mine
        ? d.teams.length ? field(S("myTeam"), pick(S("myTeam"), d.teams.map((y) => [y.id, y.name]), d.show.teamId, S("allScrims"), (v) => act("", { teamId: v ? Number(v) : null, ...(v ? { [k]: { name: d.teams.find((y) => String(y.id) === v).name } } : {}) })), S("myTeamHelp")) : null
        : d.opponents.length ? field(S("opponent"), pick(S("opponent"), d.opponents.map((y) => [y.id, oppName(y)]), d.show.opponentId, S("otherOpp"), (v) => {
          const o = d.opponents.find((y) => y.id === v);
          act("", { opponentId: v || null, ...(o ? { [k]: { name: o.name ?? oppName(o) } } : {}) });
        })) : null);
    };
    // The four who start, then up to four substitutes (1.9.7).
    const eight = Array.from({ length: 8 }, (_, i) => live(input(s[k].players[i] ?? "", { maxlength: 24, "aria-label": `${S(i < 4 ? "players4" : "subs4")} ${i % 4 + 1}`, onChange: () => send({ players: eight.map((x) => x.value.trim()) }) }), () => now().show[k].players[i] ?? null));
    const logo = h("div", { class: "st-inline" });
    const drawLogo = () => mount(logo, fileButton(S("logo"), (data) => send({ logo: data }), () => mount(warn, S("logoBad"))), now().show[k].logo ? h("button", { type: "button", class: "link-btn", onClick: () => send({ logo: null }) }, S("noLogo")) : null);
    mount(box, top, h("div", { class: "st-team-in" }, field(S("name"), name), who, group(S("color"), swatches), logo, group(S("players4"), h("div", { class: "st-four" }, eight.slice(0, 4)), S("players4Help")), group(S("subs4"), h("div", { class: "st-four" }, eight.slice(4)))));
    return { el: box, draw: () => { draw(); drawLogo(); } };
  }

  let parts = [];
  const drawTiles = () => {
    const d = now();
    mount(tiles, d.show.games.map((g, i) => mapTile(d, g, i, { onClick: () => pickMaps(now, act, i) })));
  };
  function build() {
    const d = now(), s = d.show;
    kept = [];
    parts = [];
    built = s.kind;
    if (s.kind === "solo") {
      return void mount(el, h("section", { class: "card" }, h("h2", {}, S("soloTitle")), h("p", { class: "muted set-help" }, S("soloHelp")),
        h("div", { class: "st-look" }, field(S("streamTitle"), text("title", { maxlength: 60 })), field(S("streamSub"), text("round", { maxlength: 60 })), field(S("note"), text("note", { maxlength: 80 }), S("noteHelp")))));
    }
    const a = team("a"), b = team("b"), side = h("div", { class: "st-inline" }), format = h("div"), casters = h("div", { class: "st-casters" }), pool = h("div", { class: "st-inline" });
    tiles = h("div", { class: "st-tiles" });
    const cast = Array.from({ length: 4 }, (_, i) => {
      const send = () => act("", { casters: cast.map((c) => ({ name: c.name.value, role: c.role.value, at: c.at.value })) });
      return { name: live(input(s.casters[i]?.name ?? "", { maxlength: 30, placeholder: S("casterName"), "aria-label": S("casterName"), onChange: send }), () => now().show.casters[i]?.name ?? null), role: live(input(s.casters[i]?.role ?? "", { maxlength: 30, placeholder: S("casterRole"), "aria-label": S("casterRole"), onChange: send }), () => now().show.casters[i]?.role ?? null), at: live(input(s.casters[i]?.at ?? "", { maxlength: 30, placeholder: S("casterAt"), "aria-label": S("casterAt"), onChange: send }), () => now().show.casters[i]?.at ?? null) };
    });
    mount(casters, cast.map((c) => h("div", { class: "st-inline" }, c.name, c.role, c.at)));
    parts = [a.draw, b.draw, drawTiles, () => {
      const d = now(), x = d.show;
      mount(warn, tooClose(x.a.color, x.b.color) ? S("tooClose") : tooDark(x.a.color) || tooDark(x.b.color) ? S("tooDark") : null);
      mount(side, segment(S("own"), [["a", S("ownA")], ["b", S("ownB")], ["", S("ownNone")]], x.own ?? "", (v) => act("", { own: v || null })), x.own ? segment(S("seat"), [["play", S("seatPlay")], ["watch", S("seatWatch")]], x.watch ? "watch" : "play", (v) => act("", { watch: v === "watch" })) : null);
      mount(format, segment(t("prep.format"), [3, 5, 7, 9].map((n) => [n, `BO${n}`]), x.bo, (v) => act("", { bo: v })));
      mount(pool, d.prep.maps.length ? h("button", { type: "button", class: "btn-small", onClick: () => {
        const drawn = drawMaps(d.prep.maps, x.games.length, d.rules);
        act("", { games: x.games.map((g, i) => (g.winner ? { rule: g.rule, stageId: g.stageId } : drawn[i])) });
      } }, S("draw")) : null, h("a", { href: "#/prep", class: "link-btn" }, S("noPool")));
    }];
    mount(el, h("div", { class: "between" }, side, h("span", { class: "muted small-note" }, S("autosave"))), h("div", { class: "st-teams" }, a.el, h("span", { class: "st-x", "aria-hidden": "true" }, "VS"), b.el), warn,
      h("section", { class: "card" }, h("div", { class: "between" }, h("h2", {}, S("maps")), h("div", { class: "st-inline" }, pool, format)), tiles),
      h("div", { class: "st-pair" },
        h("section", { class: "card" }, h("h2", {}, S("match")), h("div", { class: "st-look" }, field(S("event"), text("title", { maxlength: 60, placeholder: S("eventHint") })), field(S("round"), text("round", { maxlength: 60, placeholder: S("roundHint") }))), field(S("note"), text("note", { maxlength: 80 }), S("noteHelp"))),
        h("section", { class: "card" }, h("h2", {}, S("casters")), casters)));
  }
  return {
    el,
    draw() {
      if (built !== now().show.kind) build();
      for (const [node, read] of kept) {
        const v = read();
        if (v !== null && node !== document.activeElement && node.value !== v) node.value = v;
      }
      for (const p of parts) p();
    },
  };
}

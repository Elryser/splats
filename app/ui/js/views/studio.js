// The studio (1.6): what goes on air, from one page. A set (score, maps, casters, sentences to say) or a stream alone.
// The picture itself is onair.html, given to OBS; this page changes the show and follows it live, and OBS when it is
// linked. The phone shows the same page, as a remote when the player allowed it.
import { h, mount } from "../dom.js";
import { LOCALES, t } from "../i18n.js";
import { copyText, L, modal, tintPage } from "./common.js";
import { chapterLines, drawMaps, stamp, tooClose, tooDark } from "../studio_view.js";
import { fileButton } from "../logo_file.js";
import { oppName } from "./team.js";

const SCENES = ["start", "live", "between", "pause", "end"], WAITS = [0, 2, 5, 10, 15, 30];
const S = (k, v) => t(`studio.${k}`, v);
const ERRORS = ["obs_off", "obs_refused", "replay_off", "replay_started", "replay_failed", "no_browser", "lan_off", "read_only"];
const field = (label, control, help = null) => h("label", { class: "st-field" }, h("span", {}, label), control, help ? h("small", {}, help) : null);
const tick = (label, checked, onChange) => {
  const el = h("input", { type: "checkbox", checked, onChange: () => onChange(el.checked) });
  return h("label", { class: "set-check switch st-tick" }, el, h("span", {}, label));
};
const select = (label, options, value, onChange) => {
  const el = h("select", { class: "input", "aria-label": label }, options.map(([v, name]) => h("option", { value: v, selected: String(v) === String(value) ? true : null }, name)));
  if (onChange) el.addEventListener("change", () => onChange(el.value));
  return el;
};
const input = (value, o = {}) => h("input", { class: "input", type: "text", autocomplete: "off", value, ...o });

export async function render(root, ctx) {
  tintPage("private");
  let d = await ctx.api.get("/api/studio"), wait = 5, closed = false;
  const msg = h("p", { class: "st-msg", role: "status" });
  let msgTimer = 0;
  const say = (text, bad = false) => {
    mount(msg, text);
    msg.classList.toggle("bad", bad);
    clearTimeout(msgTimer);
    if (text) msgTimer = setTimeout(() => mount(msg), 9000);
  };
  const act = async (path, body = {}, done = null) => {
    try {
      d = await ctx.api.post(`/api/studio${path}`, body);
      draw();
      say(done ?? "");
      return true;
    } catch (e) {
      say(ERRORS.includes(e.code) ? S(`err.${e.code}`) : t("common.error", { msg: e.message }), true);
      return false;
    }
  };

  // What the player is typing stays: these are made once.
  const box = (cls) => h("section", { class: ["card", cls] });
  const head = h("div", { class: "page-head st-head" }), link = h("div"), scenes = h("div"), scoreCard = box("st-score"), setCard = box(), tableCard = h("div"), sayList = h("div", { class: "st-says" }), chapterCard = box(), lookCard = box(), obsCard = h("div"), soloCard = box();
  const frame = h("iframe", { class: "st-frame", src: "onair.html?preview=1", title: S("preview"), tabindex: "-1", scrolling: "no" });
  const own = { value: input("", { maxlength: 14, placeholder: S("ownValue"), "aria-label": S("ownValue") }), text: input("", { maxlength: 160, placeholder: S("ownText"), "aria-label": S("ownText") }), pin: h("input", { type: "checkbox" }) };
  const ownForm = h("form", { class: "st-own", onSubmit: async (e) => {
    e.preventDefault();
    if (own.value.value.trim() || own.text.value.trim()) await act("/card", { value: own.value.value, text: own.text.value, pin: own.pin.checked });
  } }, own.value, own.text, h("div", { class: "st-own-foot" }, h("label", { class: "check" }, own.pin, S("pin")), h("button", { type: "submit", class: "btn-small primary" }, S("show"))));
  const markText = input("", { maxlength: 80, placeholder: S("markText"), "aria-label": S("markText") });

  const lit = (id) => d.show.card && d.show.card.id === id && (!d.show.card.until || Date.parse(d.show.card.until) > Date.now());
  const teamName = (k) => d.show[k].shown;
  const mapText = (g) => [g.rule ? t(`rulesShort.${g.rule}`) : null, d.stages.find((s) => s.id === g.stageId)?.name].filter(Boolean).join(" · ");
  const mark = async () => {
    if (await act("/mark", { text: markText.value }, S("marked"))) markText.value = "";
  };
  const replay = () => act("/replay", {}, "");
  const scene = (x) => act("/scene", { scene: x, min: x === "live" || x === "end" ? 0 : wait });

  // ---------------------------------------------------------------- the head
  function drawHead() {
    const o = d.obs, x = o.health, on = d.show.onAir;
    const pill = (text, cls = null) => h("span", { class: ["st-pill", cls] }, h("i"), text);
    const kinds = h("div", { class: "mx-tabs", role: "group", "aria-label": S("kind") }, ["set", "solo"].map((k) => h("button", { type: "button", class: "mx-tab", "aria-pressed": String(d.show.kind === k), disabled: !d.canDrive || d.onPhone, onClick: () => d.show.kind !== k && act("", { kind: k }) }, S(`kind_${k}`))));
    mount(head,
      h("div", { class: "st-title" }, h("h1", { class: "page-title" }, S("title")),
        h("div", { class: "st-pills" }, o.enabled ? pill(o.state === "on" ? S("obsOn") : o.state === "connecting" ? S("obsWait") : S("obsLost"), o.state === "on" ? "ok" : "off") : null,
          x?.streaming ? pill(S("streaming", { time: stamp(x.streamMs) }), "live") : null, x?.recording ? pill(S("recording", { time: stamp(x.recordMs) }), "live") : null,
          x?.streaming && x.lost !== null && x.lost > 0.005 ? pill(S("lost", { rate: x.lost.toLocaleString(L(), { style: "percent", maximumFractionDigits: 1 }) }), "bad") : null)),
      h("div", { class: "head-side" }, kinds, !d.canDrive ? null : on
        ? [h("span", { class: "st-air" }, S("onAir")), d.onPhone ? null : h("button", { type: "button", class: "btn-small", onClick: () => act("/off") }, S("stop"))]
        : h("button", { type: "button", class: "btn-small primary st-go", onClick: () => scene(d.show.scene === "end" ? "start" : d.show.scene) }, S("go"))));
  }

  // ---------------------------------------------------------------- linking OBS
  const pw = h("input", { class: "input", type: "password", autocomplete: "off", "aria-label": S("password") });
  const urlRow = (url) => h("div", { class: "patch-row" }, h("code", { class: "url-box" }, url), h("button", { type: "button", class: "btn-small", onClick: async (e) => {
    await copyText(url);
    e.target.textContent = t("overlay.copied");
  } }, t("overlay.copy")));
  const add = () => act("/obs/add", {}, S("added", { scene: d.obs.current ?? "" }));
  const connect = (more = {}) => act("/obs", { enabled: true, ...(pw.value ? { password: pw.value } : {}), ...more }).then((ok) => ok && (pw.value = ""));
  function drawLink() {
    const o = d.obs, on = o.state === "on";
    if (d.onPhone || (o.enabled && (on || o.state === "connecting"))) return mount(link);
    // Linked before, OBS is just not open: one line, not the three steps again.
    if (o.enabled && o.state !== "bad_password") {
      return mount(link, h("section", { class: "card st-lost" }, h("p", {}, S("unreachable")), h("button", { type: "button", class: "btn-small", onClick: () => act("/obs", { enabled: false }) }, S("unlink"))));
    }
    pw.placeholder = o.hasPassword ? S("passwordKept") : S("password");
    const why = o.enabled && o.state === "bad_password" ? S("badPassword") : null;
    if (link.contains(document.activeElement) && document.activeElement === pw) return void (link.querySelector(".st-why") && mount(link.querySelector(".st-why"), why));
    mount(link, h("section", { class: "card st-link" }, h("div", { class: "between" }, h("h2", {}, S("linkTitle")), h("span", { class: "muted" }, S("linkOptional"))),
      h("ol", { class: "st-steps" },
        h("li", {}, h("strong", {}, S("step1")), h("p", {}, S("step1Help"))),
        h("li", {}, h("strong", {}, S("step2")), h("p", {}, S("step2Help")),
          h("form", { class: "st-inline", onSubmit: (e) => { e.preventDefault(); connect(); } }, pw, h("button", { type: "submit", class: "btn-small primary" }, S("link"))), h("p", { class: "st-why error", role: "status" }, why)),
        h("li", {}, h("strong", {}, S("step3")), h("p", {}, S("step3Help")), h("button", { type: "button", class: "btn-small", disabled: true }, S("add")))),
      h("details", { class: "st-more" }, h("summary", {}, S("byHand")), h("p", { class: "muted set-help" }, S("byHandHelp")), urlRow(d.urls.here))));
  }

  // ---------------------------------------------------------------- the screen and its scenes
  function drawScenes() {
    const names = d.show.kind === "solo" ? SCENES.filter((x) => x !== "between") : SCENES, x = d.obs.health;
    mount(scenes,
      h("div", { class: "st-scenes" }, names.map((k) => h("button", { type: "button", "aria-pressed": String(d.show.onAir && d.show.scene === k), disabled: !d.canDrive, onClick: () => scene(k) }, S(`scene_${k}`), h("kbd", {}, SCENES.indexOf(k) + 1)))),
      d.canDrive ? h("div", { class: "st-inline st-wait" }, h("span", { class: "muted" }, S("countdown")), select(S("countdown"), WAITS.map((m) => [m, m ? S("min", { n: m }) : S("without")]), wait, (v) => (wait = Number(v)))) : null,
      h("div", { class: "st-two" },
        h("button", { type: "button", class: "btn-small", disabled: !d.canDrive || d.obs.state !== "on" || d.replaying, onClick: replay }, d.replaying ? S("replaying") : S("replay"), h("kbd", {}, "R")),
        h("button", { type: "button", class: "btn-small", disabled: !d.canDrive || !d.show.onAir, onClick: mark }, S("mark"), h("kbd", {}, "M")),
        d.obs.state === "on" && x && !d.onPhone ? [
          h("button", { type: "button", class: "btn-small", onClick: () => act("/obs/output", { what: "record", on: !x.recording }) }, S(x.recording ? "recStop" : "rec")),
          h("button", { type: "button", class: ["btn-small", x.streaming ? "danger" : null], onClick: () => confirm(S(x.streaming ? "liveStopSure" : "liveSure")) && act("/obs/output", { what: "stream", on: !x.streaming }) }, S(x.streaming ? "liveStop" : "live")),
        ] : null),
      d.obs.state !== "on" && !d.onPhone ? h("p", { class: "muted small-note" }, S("replayNeeds")) : null);
  }

  // ---------------------------------------------------------------- the set
  function drawSet() {
    const s = d.show, side = (k) => h("div", { class: "st-side", style: { "--c": s[k].color } }, h("strong", {}, h("i"), teamName(k)),
      d.canDrive ? h("div", { class: "st-pm" },
        h("button", { type: "button", "aria-label": S("minus", { team: teamName(k) }), disabled: !d.score[k], onClick: () => act("/game", { side: k, undo: true }) }, "−"),
        h("button", { type: "button", "aria-label": S("plus", { team: teamName(k) }), disabled: d.current === null, onClick: () => act("/game", { side: k }) }, "+")) : null);
    mount(scoreCard, h("div", { class: "st-vs" }, side("a"), h("b", { class: "st-num num" }, `${d.score.a} – ${d.score.b}`), side("b")),
      d.winner ? h("p", { class: "st-over" }, S("air.wins", { team: teamName(d.winner), x: d.score[d.winner], y: d.score[d.winner === "a" ? "b" : "a"] })) : null);
    mount(setCard, h("div", { class: "between" }, h("h2", {}, [`BO${s.bo}`, s.round || s.title].filter(Boolean).join(" · ")), d.canDrive && !d.onPhone ? h("div", { class: "st-inline" },
      h("button", { type: "button", class: "btn-small", onClick: () => setForm(ctx, () => d, act) }, S("prepare")),
      d.score.a + d.score.b ? h("button", { type: "button", class: "btn-small", onClick: () => confirm(S("newSure")) && act("/new") }, S("newSet")) : null) : null),
      h("ol", { class: "st-maps" }, s.games.map((g, i) => h("li", { class: [i === d.current ? "now" : null, !g.winner && d.winner ? "off" : null] }, h("small", {}, g.rule ? t(`rulesShort.${g.rule}`) : S("air.map", { n: i + 1 })), h("strong", {}, d.stages.find((x) => x.id === g.stageId)?.name ?? "—"),
        g.winner ? h("span", { class: "num", style: { "--c": s[g.winner].color } }, h("i"), g.a !== null && g.b !== null ? (g.ko ? t("outcome.ko") : `${g.a} – ${g.b}`) : teamName(g.winner)) : i === d.current ? h("span", { class: "st-best" }, S(s.onAir && s.scene === "live" ? "playing" : "air.next")) : null))),
      h("p", { class: "muted small-note" }, !s.own ? S("neutral") : s.look.auto ? S("autoOn") : S("autoOff")));
    const tb = d.table, cols = ["kills", "assists", "deaths", "specials"];
    mount(tableCard, tb ? h("section", { class: "card" }, h("h2", {}, S("players", { n: tb.n })), h("div", { class: "st-tables" }, ["a", "b"].map((k) =>
      h("table", { class: "data st-table", style: { "--c": s[k].color } }, h("thead", {}, h("tr", {}, h("th", {}, teamName(k)), cols.map((c) => h("th", { class: "num" }, S(`air.${c}`))))),
        h("tbody", {}, tb[k].map((p) => h("tr", {}, h("td", {}, h("strong", {}, p.name), h("small", { class: "muted" }, p.weaponName)), cols.map((c) => h("td", { class: ["num", p[c].best ? "st-best" : null] }, p[c].v ?? "—"))))))))) : null);
  }

  // ---------------------------------------------------------------- what to say
  function drawSay() {
    const c = d.show.card, onCard = c && (!c.until || Date.parse(c.until) > Date.now());
    const row = (p) => h("div", { class: ["st-say", lit(p.id) ? "on" : null] },
      h("div", {}, p.value ? h("b", { class: "num" }, p.value) : null, h("p", {}, p.text), p.n ? h("span", { class: ["tag-pill", p.sure ? "win" : null] }, p.sure ? t("rel.sure") : t("rel.unsure")) : null),
      ...[d.canDrive ? h("button", { type: "button", class: "btn-small", onClick: () => (lit(p.id) ? act("/card", { clear: true }) : act("/card", { id: p.id, value: p.value, text: p.text, pin: own.pin.checked })) }, S(lit(p.id) ? "hide" : "show")) : null]);
    mount(sayList, onCard && !d.points.some((p) => p.id === c.id) ? row({ id: c.id, value: c.value, text: c.text }) : null,
      d.points.length ? d.points.map(row) : d.show.kind === "set" ? h("p", { class: "muted" }, S("sayNone")) : null);
  }

  // ---------------------------------------------------------------- the moments
  const label = (c) => (c.kind === "start" ? S("m_start") : c.kind === "end" ? S(d.show.kind === "set" ? "m_end" : "scene_end") : c.kind === "map" ? [S("air.map", { n: c.n }), mapText(d.show.games[c.n - 1] ?? {})].filter(Boolean).join(" · ") : c.text || S("m_mark"));
  function drawChapters() {
    if (chapterCard.contains(document.activeElement) && document.activeElement === markText) {
      const ol = chapterCard.querySelector("ol");
      return void (ol && mount(ol, d.chapters.map((c) => h("li", {}, h("span", { class: "num" }, stamp(c.ms)), label(c)))));
    }
    mount(chapterCard, h("div", { class: "between" }, h("h2", {}, S("chapters")), d.chapters.length ? h("button", { type: "button", class: "btn-small", onClick: async (e) => {
      await copyText(chapterLines(d.chapters, label).join("\n"));
      e.target.textContent = t("overlay.copied");
    } }, S("copyChapters")) : null),
      d.chapters.length ? h("ol", { class: "st-chapters" }, d.chapters.map((c) => h("li", {}, h("span", { class: "num" }, stamp(c.ms)), label(c)))) : h("p", { class: "muted set-help" }, S("chaptersNone")),
      d.canDrive && d.show.onAir ? h("form", { class: "st-inline", onSubmit: (e) => { e.preventDefault(); mark(); } }, markText, h("button", { type: "submit", class: "btn-small" }, S("mark"))) : null);
  }

  // ---------------------------------------------------------------- the look, alone, OBS
  const look = (patch) => act("", { look: patch });
  function drawLook() {
    const l = d.show.look, solo = d.show.kind === "solo";
    const size = h("input", { type: "range", min: 70, max: 150, step: 5, value: l.size, "aria-label": S("size"), onChange: () => look({ size: Number(size.value) }) });
    const secs = h("input", { class: "input num", type: "number", min: 5, max: 60, value: l.cardSec, "aria-label": S("cardSec"), onChange: () => look({ cardSec: Number(secs.value) || 12 }) });
    mount(lookCard, h("h2", {}, S("look")),
      h("div", { class: "st-look" },
        h("div", { class: "st-field" }, h("span", {}, S(solo ? "placeBar" : "place")), h("div", { class: "st-corners", role: "radiogroup", "aria-label": S("place") }, ["tl", "tr", "bl", "br"].map((p) => h("button", { type: "button", role: "radio", "aria-checked": String(l.place === p), "aria-label": S(`at_${p}`), title: S(`at_${p}`), onClick: () => look({ place: p }) }, h("i"))))),
        field(`${S("size")} · ${l.size} %`, size), field(S("cardSec"), secs),
        field(S("airLang"), select(S("airLang"), [["", S("sameLang")], ...LOCALES], l.lang, (v) => look({ lang: v })))),
      h("div", { class: "st-ticks" }, solo
        ? ["session", "xp", "goal", "last", "pop"].map((k) => tick(S(`solo_${k}`), l[k], (v) => look({ [k]: v })))
        : [tick(S("showScore"), l.score, (v) => look({ score: v })), tick(S("showCasters"), l.casters, (v) => look({ casters: v })), tick(S("auto"), l.auto, (v) => look({ auto: v })), tick(S("autoScene"), l.autoScene, (v) => look({ autoScene: v }))]));
  }
  function drawSolo() {
    if (soloCard.contains(document.activeElement)) return;
    const s = d.show, title = input(s.title, { maxlength: 60, onChange: () => act("", { title: title.value }) }), round = input(s.round, { maxlength: 60, onChange: () => act("", { round: round.value }) }), note = input(s.note, { maxlength: 80, onChange: () => act("", { note: note.value }) });
    mount(soloCard, h("h2", {}, S("soloTitle")), h("p", { class: "muted set-help" }, S("soloHelp")), h("div", { class: "st-look" }, field(S("streamTitle"), title), field(S("streamSub"), round), field(S("note"), note, S("noteHelp"))));
  }
  let pictures = null;
  function drawObs() {
    const o = d.obs;
    if (d.onPhone || !o.enabled || o.state !== "on") return mount(obsCard, d.onPhone && !d.canDrive ? h("section", { class: "card" }, h("p", { class: "muted" }, S("phoneFollows"))) : null);
    if (obsCard.contains(document.activeElement) && document.activeElement.matches("select, input")) return;
    const opts = [["", S("noChange")], ...o.scenes.map((x) => [x, x])], open = [...obsCard.querySelectorAll("details")].map((x) => x.open);
    const speed = select(S("speed"), [25, 50, 75, 100].map((n) => [n, `${n} %`]), o.speed, (v) => act("/obs", { speed: Number(v) }));
    const src = h("select", { class: "input", "aria-label": S("picSource") }, (pictures ?? []).map((x) => h("option", { value: x }, x)));
    if (pictures === null) {
      pictures = [];
      ctx.api.get("/api/studio/sources").then((r) => { pictures = r.sources; drawObs(); }).catch(() => {});
    }
    mount(obsCard, h("section", { class: "card" }, h("div", { class: "between" }, h("h2", {}, `OBS ${o.version ?? ""}`), h("button", { type: "button", class: "btn-small", onClick: () => act("/obs", { enabled: false }) }, S("unlink"))),
      h("div", { class: "st-inline" }, h("button", { type: "button", class: "btn-small primary", onClick: add }, S("addTo", { scene: o.current ?? "" })), h("span", { class: "muted small-note" }, S("addHelp"))),
      h("details", { class: "st-more", open: open[0] }, h("summary", {}, S("mapScenes")), h("p", { class: "muted set-help" }, S("mapHelp")),
        h("div", { class: "st-look" }, SCENES.map((k) => field(S(`scene_${k}`), select(S(`scene_${k}`), opts, o.map[k] ?? "", (v) => act("/obs", { map: { ...o.map, [k]: v } })))))),
      h("details", { class: "st-more", open: open[1] }, h("summary", {}, S("more")),
        h("div", { class: "st-look" }, field(S("speed"), speed, S("speedHelp"))), h("div", { class: "st-ticks" }, tick(S("remote"), o.remote, (v) => act("/obs", { remote: v }))), h("p", { class: "muted set-help" }, S("remoteHelp")),
        h("p", { class: "muted set-help" }, S("byHandHelp")), urlRow(d.urls.here), d.urls.lan ? [h("p", { class: "muted set-help" }, S("secondPc")), urlRow(d.urls.lan)] : null),
      h("details", { class: "st-more", open: open[2] || d.shots.on }, h("summary", {}, S("pics")), h("p", { class: "muted set-help" }, S("picsHelp")),
        h("div", { class: "st-inline" }, src, h("button", { type: "button", class: "btn-small", disabled: !d.shots.on && !pictures.length, onClick: () => act("/pictures", { source: d.shots.on ? null : src.value }) }, S(d.shots.on ? "picsStop" : "picsStart")),
          d.shots.n && !d.shots.on ? h("a", { class: "btn-small", href: "/api/studio/pictures.zip", download: "SPLATS-images.zip" }, S("picsGet", { n: d.shots.n })) : d.shots.on ? h("span", { class: "num" }, S("picsN", { n: d.shots.n })) : null),
        d.shots.error ? h("p", { class: "error" }, d.shots.error) : null)));
  }

  const screenCard = h("section", { class: "card st-screen" }, h("h2", {}, S("preview")), h("div", { class: "st-view" }, frame), scenes);
  const sayTitle = h("h2", {});
  const sayCard = h("section", { class: "card" }, sayTitle, sayList, ownForm);
  const grid = h("div", { class: "st-grid" });
  let kind = null;
  function draw() {
    if (closed) return;
    if (kind !== d.show.kind) {
      kind = d.show.kind;
      mount(grid, h("div", {}, screenCard, chapterCard, d.onPhone || kind === "solo" ? null : lookCard), h("div", {}, kind === "set" ? [scoreCard, setCard, tableCard] : [soloCard, d.onPhone ? null : lookCard]), h("div", {}, sayCard, obsCard));
    }
    ownForm.hidden = !d.canDrive;
    mount(sayTitle, S(d.show.kind === "set" ? "sayTitle" : "soloSay"));
    drawHead();
    drawLink();
    drawScenes();
    if (kind === "set") drawSet();
    else drawSolo();
    drawSay();
    drawChapters();
    if (!d.onPhone && !lookCard.contains(document.activeElement?.closest?.("select, input") ?? null)) drawLook();
    drawObs();
  }
  mount(root, head, msg, link, grid);
  draw();

  // ---------------------------------------------------------------- live
  const live = new EventSource("/api/studio/live");
  let reading = false, again = false;
  const read = async () => {
    if (reading) return void (again = true);
    reading = true;
    try {
      const next = await ctx.api.get("/api/studio");
      if (next.v >= d.v || next.v < 5) d = next;
      draw();
    } catch { /* SPLATS restarting: the next message reads again */ }
    reading = false;
    if (again) {
      again = false;
      read();
    }
  };
  live.addEventListener("message", (e) => Number(e.data) !== d.v && read());
  const slow = setInterval(async () => {
    // OBS's times and health, without the rest.
    if (d.obs.state !== "on") return;
    const o = await ctx.api.get("/api/studio/obs").catch(() => null);
    if (!o || closed) return;
    d.obs = { ...d.obs, state: o.state, health: o.health };
    drawHead();
    drawSay();
  }, 3000);
  const onKey = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || !d.canDrive || e.target.closest?.("input, select, textarea, [role=dialog]") || document.body.classList.contains("modal-open")) return;
    const k = e.key.toLowerCase();
    if (/^[1-5]$/.test(k) && !(d.show.kind === "solo" && k === "3")) scene(SCENES[k - 1]);
    else if (k === "r" && d.obs.state === "on") replay();
    else if (k === "m" && d.show.onAir) mark();
    else return;
    e.preventDefault();
  };
  document.addEventListener("keydown", onKey);
  if (ctx.studioSet) {
    ctx.studioSet = null;
    setForm(ctx, () => d, act);
  }
  return () => {
    closed = true;
    live.close();
    clearInterval(slow);
    clearTimeout(msgTimer);
    document.removeEventListener("keydown", onKey);
  };
}

/** The set, before it: teams, colours, logos, the maps, the casters. */
function setForm(ctx, now, act) {
  const d = now(), s = d.show;
  modal((close) => {
    const team = (k) => {
      const name = input(s[k].name, { maxlength: 40, placeholder: S(k === "a" ? "teamA" : "teamB"), "aria-label": S("name") }), color = h("input", { type: "color", value: s[k].color.toLowerCase(), "aria-label": S("color") });
      const st = { logo: s[k].logo }, pic = h("div", { class: "st-logo" });
      const drawLogo = () => mount(pic, st.logo ? [h("img", { src: st.logo, alt: "" }), h("button", { type: "button", class: "link-btn", onClick: () => { st.logo = null; drawLogo(); } }, S("noLogo"))]
        : fileButton(S("logo"), (data) => { st.logo = data; drawLogo(); }, () => mount(warn, S("logoBad"))));
      drawLogo();
      return { name, color, get logo() { return st.logo; }, el: h("fieldset", { class: "st-team" }, h("div", { class: "st-inline" }, color, name), pic) };
    };
    const warn = h("p", { class: "error", role: "status" }), a = team("a"), b = team("b");
    const mine = select(S("own"), [["a", S("ownA")], ["b", S("ownB")], ["", S("ownNone")]], s.own ?? "");
    const myTeam = select(S("myTeam"), [["", S("allScrims")], ...d.teams.map((x) => [x.id, x.name])], s.teamId ?? "");
    const opp = select(S("opponent"), [["", S("otherOpp")], ...d.opponents.map((o) => [o.id, oppName(o)])], s.opponentId ?? "");
    const sideOf = (yours) => (mine.value === "b" ? (yours ? b : a) : yours ? a : b);
    myTeam.addEventListener("change", () => { if (myTeam.value) sideOf(true).name.value = d.teams.find((x) => String(x.id) === myTeam.value).name; });
    opp.addEventListener("change", () => { const o = d.opponents.find((x) => x.id === opp.value); if (o) sideOf(false).name.value = o.name ?? oppName(o); });
    const check = () => mount(warn, tooClose(a.color.value, b.color.value) ? S("tooClose") : tooDark(a.color.value) || tooDark(b.color.value) ? S("tooDark") : null);
    a.color.addEventListener("input", check);
    b.color.addEventListener("input", check);
    const title = input(s.title, { maxlength: 60, placeholder: S("eventHint") }), round = input(s.round, { maxlength: 60, placeholder: S("roundHint") }), note = input(s.note, { maxlength: 80 });
    const maps = h("ol", { class: "st-pick" });
    let games = s.games.map((g) => ({ rule: g.rule, stageId: g.stageId, done: !!g.winner }));
    const drawGames = () => mount(maps, games.map((g) => h("li", {},
      select(S("rule"), [["", S("ruleAny")], ...d.rules.map((r) => [r, t(`rulesShort.${r}`)])], g.rule ?? "", (v) => (g.rule = v || null)),
      select(S("stage"), [["", S("stageAny")], ...d.stages.map((x) => [x.id, x.name])], g.stageId ?? "", (v) => (g.stageId = v || null)))));
    const bo = select(t("prep.format"), [3, 5, 7, 9].map((n) => [n, `BO${n}`]), s.bo, (v) => {
      games = Array.from({ length: Number(v) }, (_, i) => games[i] ?? { rule: null, stageId: null, done: false });
      drawGames();
    });
    const casters = Array.from({ length: 4 }, (_, i) => ({ name: input(s.casters[i]?.name ?? "", { maxlength: 30, placeholder: S("casterName"), "aria-label": S("casterName") }), role: input(s.casters[i]?.role ?? "", { maxlength: 30, placeholder: S("casterRole"), "aria-label": S("casterRole") }) }));
    const pool = d.prep.maps;
    drawGames();
    check();
    return h("form", { class: "card st-form", onSubmit: async (e) => {
      e.preventDefault();
      const side = (x) => ({ name: x.name.value, color: x.color.value, logo: x.logo });
      if (await act("", { a: side(a), b: side(b), own: mine.value || null, teamId: myTeam.value ? Number(myTeam.value) : null, opponentId: opp.value || null, title: title.value, round: round.value, note: note.value, bo: Number(bo.value), games: games.map(({ rule, stageId }) => ({ rule, stageId })), casters: casters.map((c) => ({ name: c.name.value, role: c.role.value })) })) close();
    } }, h("h2", {}, S("prepare")),
      h("div", { class: "st-look" }, field(S("own"), mine), d.teams.length ? field(S("myTeam"), myTeam, S("myTeamHelp")) : null, d.opponents.length ? field(S("opponent"), opp) : null),
      h("div", { class: "st-teams" }, a.el, b.el), warn,
      h("div", { class: "st-look" }, field(S("event"), title), field(S("round"), round), field(t("prep.format"), bo)),
      h("div", { class: "between" }, h("h3", {}, S("maps")), pool.length ? h("button", { type: "button", class: "btn-small", onClick: () => {
        const drawn = drawMaps(pool, games.length, d.rules);
        games = games.map((g, i) => (g.done ? g : { ...drawn[i], done: false }));
        drawGames();
      } }, S("draw")) : h("a", { href: "#/prep", class: "link-btn", onClick: close }, S("noPool"))), maps,
      h("h3", {}, S("casters")), h("div", { class: "st-casters" }, casters.map((c) => h("div", { class: "st-inline" }, c.name, c.role))),
      field(S("note"), note, S("noteHelp")),
      h("div", { class: "pp-pick-foot" }, h("button", { type: "submit", class: "btn-small primary" }, t("team.save"))));
  }, { class: "modal-wide", label: S("prepare") });
}

import { assertEquals } from "./_assert.ts";

// 1.3.16: the new SPLATS logo (SVGs made for SPLATS) replaces the drop and the typed wordmark.
const ROOT = new URL("../", import.meta.url);
const read = (p: string) => Deno.readTextFileSync(new URL(p, ROOT));
const paths = (svg: string) => [...svg.matchAll(/\sd="([^"]+)"/g)].map((m) => m[1]);

Deno.test("the brand files are plain shapes: a viewBox, a size, white or lime fills, nothing that runs or loads", () => {
  for (const f of ["logo.svg", "logo-v.svg", "icon.svg"]) {
    const svg = read(`app/ui/brand/${f}`);
    assertEquals(/^<svg [^>]*viewBox="[\d. -]+"/.test(svg), true, f);
    assertEquals(/<svg [^>]*width="\d+" height="\d+"/.test(svg), true, `${f}: a size, so a canvas can draw it`);
    assertEquals(/<script|href=|url\(|<image|<foreignObject/i.test(svg), false, f);
    const fills = [...svg.matchAll(/fill="([^"]+)"/g)].map((m) => m[1].toUpperCase());
    assertEquals(fills.length > 0 && fills.every((c) => c === "#FFF" || c === "#D6F53D"), true, `${f}: ${fills}`);
  }
});

Deno.test("the icon is the squid of the logo, in lime, and the favicon is that icon on the dark tile", () => {
  const icon = read("app/ui/brand/icon.svg");
  const squid = paths(icon);
  assertEquals(squid.length > 0 && /fill="#D6F53D"/i.test(icon), true);
  // The same squid as in the full logos.
  for (const f of ["logo-v.svg"]) for (const d of squid) assertEquals(paths(read(`app/ui/brand/${f}`)).includes(d), true, f);
  const fav = read("app/ui/favicon.svg");
  for (const d of squid) assertEquals(fav.includes(d), true);
  assertEquals(/fill="#120E18"/i.test(fav), true);
  assertEquals(fav.includes("M16 4c5 6 9 11"), false, "the old drop is gone");
});

Deno.test("the app shows the logo files: top bar, welcome, recap image, installer art", () => {
  assertEquals(read("app/ui/js/app.js").includes('"brand/logo.svg"'), true);
  assertEquals(read("app/ui/js/views/welcome.js").includes('"brand/logo-v.svg"'), true);
  assertEquals(read("app/ui/js/recapimg.js").includes('"brand/logo.svg"'), true);
  const art = read("installer/art/art.html");
  assertEquals(art.includes("../../app/ui/brand/logo-v.svg") && art.includes("../../app/ui/brand/icon.svg"), true);
  assertEquals(read("launcher/make_icon.py").includes("brand/icon.svg"), true);
});

// 1.3.16: the Top 500 badges (one per division, drawn for SPLATS) replace the crown and the game's division logo in
// the crown chip. Tentatek = ATLANTIC (Americas, Europe), Takoroka = PACIFIC.
Deno.test("the Top 500 badges: one per division, plain shapes, used by the crown chip", () => {
  for (const f of ["top500-tentatek.svg", "top500-takoroka.svg"]) {
    const svg = read(`app/ui/brand/${f}`);
    assertEquals(/^<svg [^>]*viewBox="[\d. -]+" width="\d+" height="\d+"/.test(svg), true, f);
    assertEquals(/<script|<style|href=|url\(|<image|<foreignObject|class=/i.test(svg), false, f);
  }
  const common = read("app/ui/js/views/common.js");
  assertEquals(/ATLANTIC: "brand\/top500-tentatek\.svg"/.test(common) && /PACIFIC: "brand\/top500-takoroka\.svg"/.test(common), true);
});

// 1.3.18: the home mode cards: the captain's icons (drawn for SPLATS) and the wave of the ink that fills a card.
Deno.test("the mode icons and the ink wave: plain shapes, used by the home page", () => {
  for (const f of ["mode-x.svg", "mode-anarchy.svg", "mode-turf.svg", "ink-wave.svg"]) {
    const svg = read(`app/ui/brand/${f}`);
    assertEquals(/^<svg [^>]*viewBox="[\d. -]+"/.test(svg), true, f);
    assertEquals(/<script|<style|href=|url\(|<image|<foreignObject|class=/i.test(svg), false, f);
  }
  const css = read("app/ui/css/app.css");
  for (const m of ["x", "anarchy", "turf"]) assertEquals(css.includes(`url(../brand/mode-${m}.svg)`), true, m);
  assertEquals(css.includes("url(../brand/ink-wave.svg)"), true);
  assertEquals(read("app/ui/js/views/home.js").includes("nextRotations("), true);
});

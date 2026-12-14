import { assertEquals } from "./_assert.ts";
import { createApp } from "../app/app.ts";
import { handle } from "../app/server/server.ts";

// 1.3.16: the welcome screen shows the new art (a colour background and the characters, two files so each screen
// size frames them on its own), with no text over it.
const ROOT = new URL("../", import.meta.url);
const PORT = 47321;
const ART = ["app/ui/art/welcome-bg.webp", "app/ui/art/welcome-chars.webp"];

Deno.test("the welcome art: two light WebP files", () => {
  let total = 0;
  for (const f of ART) {
    const b = Deno.readFileSync(new URL(f, ROOT));
    const tag = (i: number) => new TextDecoder().decode(b.subarray(i, i + 4));
    assertEquals([tag(0), tag(8)], ["RIFF", "WEBP"], f);
    total += b.length;
  }
  assertEquals(total < 400_000, true, `${total} bytes`);
});

Deno.test("the engine serves the welcome art as WebP", async () => {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  for (const f of ["/art/welcome-bg.webp", "/art/welcome-chars.webp"]) {
    const r = await handle(new Request(`http://127.0.0.1:${PORT}${f}`, { headers: { host: `127.0.0.1:${PORT}` } }), app, PORT);
    assertEquals([r.status, r.headers.get("content-type")], [200, "image/webp"], f);
    await r.body?.cancel();
  }
});

Deno.test("the welcome screen uses the art, without the old drawing or the text over it", () => {
  const view = Deno.readTextFileSync(new URL("app/ui/js/views/welcome.js", ROOT));
  assertEquals(view.includes('"art/welcome-chars.webp"'), true);
  assertEquals(view.includes("XP · RANGS"), false);
  assertEquals(view.includes("M380 150c120"), false);
  assertEquals(Deno.readTextFileSync(new URL("app/ui/css/app.css", ROOT)).includes("url(../art/welcome-bg.webp)"), true);
});

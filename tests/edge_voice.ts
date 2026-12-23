// What Microsoft Edge offers SPLATS's window (1.9.1): opens it as the launcher does, with the window's own code, lists the
// natural voices and tries one without any click. Run by .github/workflows/build.yml for information: it needs the
// network and never stops a build.   deno run -A tests/edge_voice.ts <msedge.exe>
const js = await Deno.readTextFile(new URL("../app/ui/js/voice_live.js", import.meta.url));
const page = `<!DOCTYPE html><meta charset="utf-8"><title>voice</title><script type="module">
import { browserVoices, naturalVoices, shortName, utterances } from "/voice_live.js";
const tell = (x) => fetch("/tell", { method: "POST", body: JSON.stringify(x) });
let all = await browserVoices();
for (let i = 0; i < 10 && !naturalVoices(all, "fr-FR").length; i++) { await new Promise((r) => setTimeout(r, 1000)); all = speechSynthesis.getVoices(); }
const fr = naturalVoices(all, "fr-FR");
await tell({ voices: all.length, natural: Object.fromEntries(["fr-FR", "en-US", "de-DE", "es-ES", "it-IT", "nl-NL", "ja-JP", "ko-KR", "ru-RU", "zh-CN", "zh-TW"].map((l) => [l, naturalVoices(all, l).length])), fr: fr.map((v) => shortName(v.name) + " " + v.lang) });
if (!fr.length) await tell({ end: "no natural voice" });
else {
  const t0 = performance.now(), list = utterances({ parts: [{ text: "Et c'est gagné !", mood: "up" }, { text: "Souffle un bon coup.", mood: "soft" }], rate: 0, volume: 80 }, fr[0]);
  list.forEach((u, i) => {
    for (const e of ["start", "end", "error"]) u.addEventListener(e, (x) => tell({ part: i, event: e, ms: Math.round(performance.now() - t0), why: x.error }).then(() => (e === "error" || (e === "end" && i)) && tell({ end: e })));
    speechSynthesis.speak(u);
  });
}
</script>`;
const over = Promise.withResolvers<void>();
const server = Deno.serve({ port: 0, hostname: "127.0.0.1", onListen: () => {} }, async (req) => {
  const p = new URL(req.url).pathname;
  if (p === "/tell") {
    const x = await req.json();
    console.log("edge:", JSON.stringify(x));
    if (x.end) over.resolve();
    return new Response("ok");
  }
  return p === "/voice_live.js" ? new Response(js, { headers: { "content-type": "text/javascript" } }) : new Response(page, { headers: { "content-type": "text/html" } });
});
const dir = await Deno.makeTempDir();
const edge = new Deno.Command(Deno.args[0], { args: [`--app=http://127.0.0.1:${server.addr.port}/`, `--user-data-dir=${dir}`, "--no-first-run", "--no-default-browser-check", "--autoplay-policy=no-user-gesture-required"], stdout: "null", stderr: "null" }).spawn();
const late = setTimeout(() => (console.log("edge: no answer in 60 s"), over.resolve()), 60_000);
await over.promise;
clearTimeout(late);
try {
  edge.kill();
} catch { /* already closed */ }
Deno.exit(0);

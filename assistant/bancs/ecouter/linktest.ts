import { MicroLink } from "/home/claude/splats/app/micro/link.ts";
const log = (...a: unknown[]) => console.log(((performance.now() - t0) / 1000).toFixed(2), ...a);
const t0 = performance.now();
const link = new MicroLink({ heard: (h) => { log("entendu", h.name, h.open, h.talking, JSON.stringify(h.text), h.words.map((w) => `${w.word}:${w.conf.toFixed(2)}`).join(" ")); if (h.text.includes("suite")) link.open(5000); }, state: (s) => log("état", s.linked, s.mic, s.devices.length, s.paused), ready: (r) => log("prêt", r), flip: (p) => log("bascule", p) });
const s = Deno.serve({ port: 47555, onListen() {} }, async (req) => {
  const p = new URL(req.url).pathname;
  if (p === "/api/micro/live") return link.stream();
  link.take(p.split("/").pop()!, await req.json());
  return Response.json({ ok: true });
});
const cmds = Deno.readTextFileSync("cmds.txt").trim().split("\n");
const wake = ["ce plat", "plat"];
link.configure({ model: "fr", device: "", mask: 3, key: 0, wake, stops: ["silence", "stop", "chut", "tais toi"] }, [...wake, ...cmds, ...wake.flatMap((w) => cmds.map((c) => `${w} ${c}`)), "[unk]"]);
await Deno.writeTextFile("data/run/port", "47555");
const lib = new Deno.Command("env/bin/python", { args: ["-c", "import vosk,os;print(os.path.dirname(vosk.__file__))"] }).outputSync();
const p = new Deno.Command("/tmp/micro-test", { args: ["data"], env: { SPLATS_VOSK: new TextDecoder().decode(lib.stdout).trim() + "/libvosk.so", SPLATS_SOUND: Deno.realPathSync(Deno.args[0]) }, stdout: "inherit", stderr: "inherit" }).spawn();
await new Promise((r) => setTimeout(r, Number(Deno.args[1] ?? 9000)));
try { p.kill(); } catch { log("déjà arrêté", (await p.status).code, (await p.status).signal); } link.close(); await s.shutdown(); Deno.exit(0);

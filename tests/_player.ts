// An account of the running app whose newest match can be held back, then played (achievements, challenges, voice).
import { type AccountBackend, type App, createApp } from "../app/app.ts";
import { handle } from "../app/server/server.ts";
import { FakeSource } from "../app/collect/fake_source.ts";
import { matchKey } from "../app/collect/match_key.ts";
import { DEFAULT_START, generateFixtures } from "../app/demo/fixtures.ts";

const PORT = 47321;
// deno-lint-ignore no-explicit-any
export const call = async (app: App, method: string, path: string, body?: unknown): Promise<any> =>
  await (await handle(new Request(`http://127.0.0.1:${PORT}${path}`, { method, headers: { host: `127.0.0.1:${PORT}`, "x-splats": "1", "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }), app, PORT)).json();
export const settled = (ms = 60) => new Promise((r) => setTimeout(r, ms));

/** An account whose newest match ended a moment ago and is kept back until `play()`. */
export async function player(edit: (self: { kill: number; death: number }) => void) {
  const probe = generateFixtures(42), newest = [...probe.battles.values()].map((v) => Date.parse(v.detail.playedTime)).sort((a, b) => b - a)[0];
  const fx = generateFixtures(42, DEFAULT_START + Date.now() - 6 * 60_000 - newest);
  const [id, last] = [...fx.battles].sort((a, b) => Date.parse(b[1].detail.playedTime) - Date.parse(a[1].detail.playedTime))[0];
  // deno-lint-ignore no-explicit-any
  edit((last.detail.myTeam.players as any[]).find((p) => p.isMyself).result);
  // The same match is in several lists, under an id of its own in each.
  const held = (Object.values(fx.lists) as string[][]).map((l) => ({ l, ids: l.filter((x) => matchKey(x) === matchKey(id)) }));
  for (const { l, ids } of held) for (const x of ids) l.splice(l.indexOf(x), 1);
  const dir = await Deno.makeTempDir(), src = new FakeSource(fx);
  const backend: AccountBackend = { isLoggedIn: () => Promise.resolve(true), startLogin: () => Promise.reject(), finishLogin: () => Promise.resolve(), makeSource: () => src };
  await Deno.mkdir(`${dir}/accounts/default`, { recursive: true });
  const app = await createApp({ dataDir: dir, startTimers: false, backend });
  const told = async () => {
    const out: Record<string, string>[] = [];
    try {
      for await (const f of Deno.readDir(`${dir}/run/notify`)) if (f.name.endsWith(".json")) out.push(JSON.parse(await Deno.readTextFile(`${dir}/run/notify/${f.name}`)));
    } catch { /* nothing was said */ }
    return out;
  };
  const play = async () => {
    for (const { l, ids } of held) l.unshift(...ids);
    await app.sync!.runOnce();
    await settled(900); // the first time, the sound is made
  };
  return { app, dir, told, play };
}

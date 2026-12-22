import { assertEquals } from "./_assert.ts";
import { fakeObs, until } from "./_fake_obs.ts";
import { addAir, obsScenes, playReplay } from "../app/studio/obs_actions.ts";
import { cleanObs, obsAuth, ObsError, ObsLink } from "../app/studio/obs_ws.ts";

// 1.6: the link with OBS (its own remote control, obs-websocket 5).
Deno.test("the answer to OBS's challenge is the one of its documentation", async () => {
  // base64(sha256(base64(sha256(password + salt)) + challenge)), from the protocol's own example values.
  assertEquals(await obsAuth("supersecretpassword", "lM1GncleQOaCu9lT1yeUZhFYnqhsLLP1G5lAGo3ixaI=", "+IxH4CnCiqpX1rM9scsNynZzbOe4KhDeYcTNS3PDaeY="), "1Ct943GAT+6YQUUX47Ia/ncufilbe6+oD6lY+5kaCu4=");
});

Deno.test("the address: this PC by default, a local network PC if asked, nothing else", () => {
  assertEquals(cleanObs({ enabled: true, password: " p w " }), { enabled: true, host: "127.0.0.1", port: 4455, password: " p w " });
  assertEquals(cleanObs({ enabled: true, host: "192.168.1.20", port: 4460 }, { enabled: false, host: "127.0.0.1", port: 4455, password: "kept" }),
    { enabled: true, host: "192.168.1.20", port: 4460, password: "kept" });
  assertEquals([cleanObs({ host: "8.8.8.8" }).host, cleanObs({ host: "evil.example" }).host, cleanObs({ port: 99999 }).port], ["127.0.0.1", "127.0.0.1", 4455]);
});

Deno.test("linked with the password: requests, refusals, events; and back by itself when OBS restarts", async () => {
  const obs = fakeObs({ password: "pw", on: (t) => (t === "GetSceneList" ? { currentProgramSceneName: "Jeu" } : t === "StartReplayBuffer" ? { error: 604, comment: "off" } : undefined) });
  const states: string[] = [], events: string[] = [];
  const link = new ObsLink({ onState: (s) => states.push(s), onEvent: (t) => events.push(t), retryMs: 30 });
  try {
    link.configure({ enabled: true, host: "127.0.0.1", port: obs.port, password: "pw" });
    await until(() => link.state === "on");
    assertEquals((await link.request("GetSceneList")).currentProgramSceneName, "Jeu");
    const e = await link.request("StartReplayBuffer").catch((x) => x);
    assertEquals([e instanceof ObsError, e.code], [true, 604]);
    const saved = link.waitEvent("ReplayBufferSaved", 1000);
    obs.event("ReplayBufferSaved", { savedReplayPath: "C:/r.mkv" });
    assertEquals([(await saved)?.savedReplayPath, events], ["C:/r.mkv", ["ReplayBufferSaved"]]);
    obs.drop();
    await until(() => link.state !== "on");
    await until(() => link.state === "on");
    assertEquals(states.filter((s) => s === "on").length, 2);
  } finally {
    link.stop();
    await obs.stop();
  }
  assertEquals([link.state, (await link.request("GetVersion").catch((x) => x)).code], ["off", 0]);
});

Deno.test("a wrong password is said and not tried again; OBS closed is said, and tried again", async () => {
  const obs = fakeObs({ password: "pw" });
  const link = new ObsLink({ retryMs: 20 });
  link.configure({ enabled: true, host: "127.0.0.1", port: obs.port, password: "no" });
  await until(() => link.state === "bad_password");
  await new Promise((r) => setTimeout(r, 80));
  assertEquals(link.state, "bad_password");
  const { port } = obs;
  await obs.stop();
  link.configure({ enabled: true, host: "127.0.0.1", port, password: "pw" });
  await until(() => link.state === "unreachable");
  link.stop();
});

Deno.test("SPLATS's screen: made once over the whole picture, then only its address changes", async () => {
  const have = new Set<string>();
  const obs = fakeObs({ on: (t, d) => {
    if (t === "GetSceneList") return { scenes: [{ sceneName: "Fin" }, { sceneName: "Jeu" }], currentProgramSceneName: "Jeu" };
    if (t === "GetVideoSettings") return { baseWidth: 2560, baseHeight: 1440 };
    if (t === "CreateInput") {
      if (d.inputKind === "nope") return { error: 605 };
      if (have.has(String(d.inputName))) return { error: 601 };
      have.add(String(d.inputName));
      return { sceneItemId: 7 };
    }
    if (t === "GetSceneItemId") return { sceneItemId: 7 };
  } });
  const link = new ObsLink();
  link.configure({ enabled: true, host: "127.0.0.1", port: obs.port, password: "" });
  await until(() => link.state === "on");
  assertEquals(await obsScenes(link), { scenes: ["Jeu", "Fin"], current: "Jeu" });
  assertEquals(await addAir(link, "http://a/1"), "Jeu");
  await addAir(link, "http://a/2", "Fin");
  assertEquals([obs.named("SetInputSettings").length, (obs.named("SetInputSettings")[0].inputSettings as { url: string }).url], [1, "http://a/2"]);
  const tr = obs.named("SetSceneItemTransform")[0].sceneItemTransform as { boundsWidth: number; boundsHeight: number };
  assertEquals([tr.boundsWidth, tr.boundsHeight], [2560, 1440]);
  link.stop();
  await obs.stop();
});

Deno.test("the slow motion: says when OBS's buffer is off, plays the saved file, then the scene of before", async () => {
  let current = "Jeu", buffer = false, off = true;
  const obs = fakeObs({ on: (t, d) => {
    if (t === "GetReplayBufferStatus") return off ? { error: 604 } : { outputActive: buffer };
    if (t === "StartReplayBuffer") buffer = true;
    if (t === "GetSceneList") return { scenes: [{ sceneName: "Jeu" }], currentProgramSceneName: current };
    if (t === "GetVideoSettings") return { baseWidth: 1920, baseHeight: 1080 };
    if (t === "SaveReplayBuffer") setTimeout(() => obs.event("ReplayBufferSaved", { savedReplayPath: "C:/r.mkv" }), 5);
    if (t === "CreateInput") return { sceneItemId: 1 };
    if (t === "GetSceneItemId") return { error: 600 };
    if (t === "CreateSceneItem") return { error: 600 };
    if (t === "SetCurrentProgramScene") current = String(d.sceneName);
    if (t === "GetMediaInputStatus") {
      setTimeout(() => obs.event("MediaInputPlaybackEnded", { inputName: "SPLATS Replay video" }), 30);
      return { mediaDuration: 10000 };
    }
  } });
  const link = new ObsLink(), said = () => playReplay(link, { speed: 40 }).then(() => "played", (e) => e.message);
  link.configure({ enabled: true, host: "127.0.0.1", port: obs.port, password: "" });
  await until(() => link.state === "on");
  const first = await said();
  off = false;
  assertEquals([first, await said(), await said(), current], ["replay_off", "replay_started", "played", "Jeu"]);
  assertEquals([obs.named("SetCurrentProgramScene").map((x) => x.sceneName), (obs.named("CreateInput")[0].inputSettings as { speed_percent: number }).speed_percent], [["SPLATS Replay", "Jeu"], 40]);
  link.stop();
  await obs.stop();
});

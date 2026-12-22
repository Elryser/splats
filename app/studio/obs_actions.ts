// What SPLATS asks of OBS (1.6): the scenes, its own screen added in one click, the slow motion made from OBS's
// replay buffer, the state of the stream, and a picture of the game (to prepare the live reading).
import { type ObsLink, ObsError } from "./obs_ws.ts";

/** The names SPLATS gives to what it adds: the same in every language, so it finds them again. */
export const AIR_INPUT = "SPLATS", REPLAY_SCENE = "SPLATS Replay", REPLAY_INPUT = "SPLATS Replay video";
/** OBS's refusals (its protocol's codes). */
const ALREADY = 601, NOT_FOUND = 600, NO_KIND = 605, NOT_AVAILABLE = 604, ALREADY_ON = 500;
type Data = Record<string, unknown>;

export type ObsScenes = { scenes: string[]; current: string | null };

export async function obsScenes(l: ObsLink): Promise<ObsScenes> {
  const d = await l.request("GetSceneList");
  // OBS lists them from the last to the first.
  return { scenes: (d.scenes as Data[] ?? []).map((s) => String(s.sceneName)).reverse(), current: (d.currentProgramSceneName as string) || null };
}

const refused = (code: number) => (e: unknown) => {
  if (e instanceof ObsError && e.code === code) return null;
  throw e;
};

/** Over the whole picture, whatever the size of OBS's canvas. */
async function fill(l: ObsLink, sceneName: string, sceneItemId: number) {
  const v = await l.request("GetVideoSettings");
  await l.request("SetSceneItemTransform", { sceneName, sceneItemId, sceneItemTransform: {
    positionX: 0, positionY: 0, alignment: 5, boundsType: "OBS_BOUNDS_SCALE_INNER", boundsAlignment: 0, boundsWidth: v.baseWidth, boundsHeight: v.baseHeight,
  } });
}

const itemOf = async (l: ObsLink, sceneName: string, sourceName: string) =>
  (await l.request("GetSceneItemId", { sceneName, sourceName }).catch(refused(NOT_FOUND)))?.sceneItemId as number | undefined;

/** An input in a scene: made once, then only its settings change. */
async function ensure(l: ObsLink, sceneName: string, inputName: string, inputKind: string, inputSettings: Data) {
  let id: number | undefined;
  const made = await l.request("CreateInput", { sceneName, inputName, inputKind, inputSettings, sceneItemEnabled: true }).catch(refused(ALREADY));
  if (made) id = made.sceneItemId as number;
  else {
    await l.request("SetInputSettings", { inputName, inputSettings, overlay: true });
    id = await itemOf(l, sceneName, inputName) ?? (await l.request("CreateSceneItem", { sceneName, sourceName: inputName })).sceneItemId as number;
  }
  await fill(l, sceneName, id);
}

/** SPLATS's screen, on top of the scene shown (or the one asked). Throws "no_browser" when this OBS has no browser source. */
export async function addAir(l: ObsLink, url: string, scene?: string): Promise<string> {
  const sceneName = scene ?? (await obsScenes(l)).current ?? "";
  try {
    await ensure(l, sceneName, AIR_INPUT, "browser_source", { url, width: 1920, height: 1080, fps_custom: false, shutdown: false, css: "" });
  } catch (e) {
    if (e instanceof ObsError && e.code === NO_KIND) throw new Error("no_browser");
    throw e;
  }
  return sceneName;
}

/**
 * SPLATS's pages given to OBS, whatever the name of their source: each one loads itself again, without OBS's cache (the
 * button "Refresh cache of current page"). Says how many. Only for pages older than 1.7.1: the others do it alone.
 */
export async function renewPages(l: ObsLink): Promise<number> {
  const inputs = (await l.request("GetInputList", { inputKind: "browser_source" })).inputs as Data[] ?? [];
  let n = 0;
  for (const inputName of inputs.map((x) => String(x.inputName))) {
    const s = (await l.request("GetInputSettings", { inputName }).catch(refused(NOT_FOUND)))?.inputSettings as Data | undefined;
    if (!/^http:\/\/[^/]+:\d+\/(onair|overlay)\.html\b/.test(String(s?.url ?? ""))) continue;
    await l.request("PressInputPropertiesButton", { inputName, propertyName: "refreshnocache" });
    n++;
  }
  return n;
}

export const goToScene = (l: ObsLink, sceneName: string) => l.request("SetCurrentProgramScene", { sceneName });

/**
 * The last seconds, slowed down: OBS saves its replay buffer, plays it in a scene of its own (SPLATS's screen stays on
 * top), then the scene of before comes back. Throws "replay_off" when the buffer is not turned on in OBS's settings.
 */
export async function playReplay(l: ObsLink, o: { speed?: number; onStart?: () => void } = {}): Promise<void> {
  const speed = Math.min(100, Math.max(20, Math.round(o.speed ?? 50)));
  const st = await l.request("GetReplayBufferStatus").catch(refused(NOT_AVAILABLE));
  if (!st) throw new Error("replay_off");
  if (!st.outputActive) {
    await l.request("StartReplayBuffer").catch(refused(ALREADY_ON));
    throw new Error("replay_started"); // nothing recorded yet: the next one will work
  }
  const back = (await obsScenes(l)).current;
  const saved = l.waitEvent("ReplayBufferSaved", 8000);
  await l.request("SaveReplayBuffer");
  const file = (await saved)?.savedReplayPath ?? (await l.request("GetLastReplayBufferReplay").catch(() => null))?.savedReplayPath;
  if (!file) throw new Error("replay_failed");
  await l.request("CreateScene", { sceneName: REPLAY_SCENE }).catch(refused(ALREADY));
  await ensure(l, REPLAY_SCENE, REPLAY_INPUT, "ffmpeg_source", {
    local_file: file, is_local_file: true, looping: false, restart_on_activate: true, close_when_inactive: true, speed_percent: speed, clear_on_media_end: false,
  });
  if (!(await itemOf(l, REPLAY_SCENE, AIR_INPUT))) {
    const id = (await l.request("CreateSceneItem", { sceneName: REPLAY_SCENE, sourceName: AIR_INPUT }).catch(refused(NOT_FOUND)))?.sceneItemId as number | undefined;
    if (id) await fill(l, REPLAY_SCENE, id);
  }
  o.onStart?.();
  try {
    await goToScene(l, REPLAY_SCENE);
    await new Promise((r) => setTimeout(r, 400));
    const media = await l.request("GetMediaInputStatus", { inputName: REPLAY_INPUT }).catch(() => ({} as Data));
    const long = Math.min(90_000, (Number(media.mediaDuration) || 20_000) * 100 / speed + 1500);
    await l.waitEvent("MediaInputPlaybackEnded", long);
  } finally {
    // Only if nobody chose another scene meanwhile.
    if (back && back !== REPLAY_SCENE && (await obsScenes(l).catch(() => null))?.current === REPLAY_SCENE) await goToScene(l, back).catch(() => {});
  }
}

export type ObsHealth = {
  streaming: boolean; streamMs: number; recording: boolean; recordMs: number; replay: boolean | null;
  /** Share of the frames the network lost since the stream started, 0 to 1. */
  lost: number | null; cpu: number | null; fps: number | null;
};
export async function obsHealth(l: ObsLink): Promise<ObsHealth> {
  const [s, r, b, st] = await Promise.all([
    l.request("GetStreamStatus"), l.request("GetRecordStatus"), l.request("GetReplayBufferStatus").catch(refused(NOT_AVAILABLE)), l.request("GetStats").catch(() => null),
  ]);
  const total = Number(s.outputTotalFrames) || 0;
  return {
    streaming: !!s.outputActive, streamMs: Number(s.outputDuration) || 0, recording: !!r.outputActive, recordMs: Number(r.outputDuration) || 0,
    replay: b ? !!b.outputActive : null, lost: s.outputActive && total ? Number(s.outputSkippedFrames ?? 0) / total : null,
    cpu: st ? Number(st.cpuUsage) : null, fps: st ? Number(st.activeFps) : null,
  };
}

/** Pictures OBS can give: its scenes and the inputs that hold a picture. */
export async function obsSources(l: ObsLink): Promise<string[]> {
  const inputs = (await l.request("GetInputList")).inputs as Data[] ?? [];
  const video = /dshow|capture|window|game|monitor|ndi|v4l2|media|ffmpeg|image|decklink|elgato/i;
  return inputs.filter((i) => video.test(String(i.inputKind)) && !/audio|wasapi|pulse|coreaudio|alsa/i.test(String(i.inputKind)) && i.inputName !== REPLAY_INPUT).map((i) => String(i.inputName));
}

/** One JPEG of a source, 1280 wide. */
export async function obsPicture(l: ObsLink, sourceName: string): Promise<Uint8Array> {
  const d = await l.request("GetSourceScreenshot", { sourceName, imageFormat: "jpg", imageWidth: 1280, imageCompressionQuality: 82 });
  return Uint8Array.from(atob(String(d.imageData).split(",")[1] ?? ""), (c) => c.charCodeAt(0));
}

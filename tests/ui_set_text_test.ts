import { assertEquals } from "./_assert.ts";
import { setText } from "../app/ui/js/set_text.js";

const t = (k: string, p?: Record<string, unknown>) => (p ? `${k}${JSON.stringify(p)}` : k);
const match = (over: Record<string, unknown>) => ({ rule: "zones", stageName: "Map A", outcome: "win", myScore: 100, theirScore: 38, replayCode: null, replay: null, ...over });
const set = {
  wins: 2, losses: 1, format: "BO3", start: "2026-12-09T20:30:00Z",
  matches: [
    match({ replayCode: "RK3P7Y2MQX9D4F1A", replay: { state: "ok", until: "2027-01-08T00:00:00Z", update: null } }),
    match({ rule: "tower", stageName: "Map B", outcome: "loss", myScore: 19, theirScore: 100, replayCode: "RAAAABBBBCCCCDDDD", replay: { state: "expired", until: "2026-12-01T00:00:00Z", update: null } }),
    match({ outcome: "win", myScore: null, theirScore: null }),
  ],
  players: [
    { team: "mine", name: "Damien", weapons: [{ weaponName: ".52 Gal" }], kills: 12, assists: 4, deaths: 6, specials: 5 },
    { team: "mine", name: "Kaito", weapons: [{ weaponName: "Splattershot" }, { weaponName: "Hydra" }], kills: 8, assists: 2, deaths: 7, specials: 3 },
    { team: "theirs", name: "Rival", weapons: [{ weaponName: "Dualies" }], kills: 9, assists: 1, deaths: 9, specials: 2 },
  ],
};

Deno.test("a set as text for Discord: score, each match, your players, the replay codes that still work", () => {
  const text = setText(set, { t, side: "BlackHole", opp: "Kraken", date: () => "9 déc. 21:30", until: () => "8 janv." });
  assertEquals(text.split("\n"), [
    "**BlackHole 2 – 1 Kraken** · BO3 · 9 déc. 21:30",
    "1. rules.zones · Map A · outcome.win 100 – 38",
    "2. rules.tower · Map B · outcome.loss 19 – 100",
    "3. rules.zones · Map A · outcome.win",
    "",
    "**BlackHole** (history.kam · analysis.specials)",
    "- Damien · .52 Gal · 12/4/6 · 5",
    "- Kaito · Splattershot, Hydra · 8/2/7 · 3",
    "",
    "**team.replays**",
    '- 1. `RK3P-7Y2M-QX9D-4F1A` (replay.until{"date":"8 janv."})',
  ]);
});

Deno.test("no replay section when no code still works; a scrim names its match count", () => {
  const text = setText({ ...set, format: null, matches: set.matches.slice(1) }, { t, side: "S", opp: "O", date: () => "d", until: () => "u" });
  assertEquals(text.split("\n")[0], '**S 2 – 1 O** · team.scrim{"n":2} · d');
  assertEquals(text.includes("team.replays"), false);
});

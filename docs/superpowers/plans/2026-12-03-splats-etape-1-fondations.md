# SPLATS — Étape 1 « Fondations » Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Windows zip that a non-technical player unzips and double-clicks: SPLATS.exe sits in the tray, connects their Nintendo account through a graphical wizard, syncs every PvP match from SplatNet 3 in the background, and shows Accueil, XP & MMR, Maps & modes and Historique in the browser.

**Architecture:** A native C tray launcher (built with zig) starts a hidden Deno engine. The engine collects data through a vendored copy of s3si.ts behind a `SplatnetSource` interface, keeps every raw match forever (gzip JSON) plus normalized rows in SQLite (`node:sqlite`), and serves a vanilla-JS UI and a JSON API on 127.0.0.1. A `--demo` mode runs the whole app on generated fixtures, which is how everything except the real Nintendo adapter is tested here and on CI.

**Tech Stack:** Deno 2.9.6 (TypeScript, `node:sqlite`, `Deno.serve`), s3si.ts @ `34cdc5f20c015da2846683739d4db0fd7bff7082` (GPL-3.0), vanilla ES-module JS + SVG for the UI, C/Win32 + zig 0.17.1 for the launcher, GitHub Actions `windows-latest` for checks and packaging.

**Spec:** `docs/superpowers/specs/2026-12-03-splats-design.md` (Partie A §4.1, §4.2 écrans 1, 2, 4, 12, §4.3, §4 bis lignes « étape 1 », §6 étape 1 ; Partie B §7, §8).

## Global Constraints

- Windows 10/11 x64, no admin rights. All user data under `%LOCALAPPDATA%\SPLATS\` (engine flag `--data <dir>` overrides).
- Deno runtime shipped and pinned: 2.9.6 (`@deno/win32-x64` npm package). s3si.ts vendored unmodified at commit `34cdc5f20c015da2846683739d4db0fd7bff7082` with its LICENSE; project license GPL-3.0.
- Engine HTTP server binds `127.0.0.1` only in étape 1; port 47321, fallback 47322–47330; chosen port written to `<data>\run\port`.
- Sync interval default 5 min, user-settable 3–15 min. Every account's matches are fetched once (dedupe by match key).
- Win% always shown with n; Wilson 95 % interval (z = 1.96); cells with n < 10 flagged « peu de données ».
- `EXEMPTED_LOSE` and `DRAW` are excluded from win% (neither win nor loss); `DEEMED_LOSE` counts as a loss.
- SplatNet `result.kill` includes assists: kills = `kill − assist`.
- No Nintendo art or fonts bundled. Fonts bundled locally: Montserrat 500–900 and DotGothic16 (OFL, from `@fontsource`). Game images are loaded from the SplatNet URLs in the data at render time.
- UI in French and English; default French when `navigator.language` starts with `fr`, else English. Every UI string goes through i18n.
- Palette (spec §4.3, exact): bg `#120E18`, surface `#1C1726`, surface-2 `#262035`, border `#2A2236`, border-strong `#352C45`, text `#F4F1F8`, muted `#B8AFC8`, dim `#9A90AB`, win/XP `#D6F53D`, loss `#FF8A4C`, MMR `#B49CFF`, level `#4DFF5F`, LED `#E6F53A`, mode X `#22E0B0`, Anarchie `#FF8A1F`, Territoire `#4DF05A`, Privées `#B49CFF`, tiles `#E5338C` / `#22C46E` (text `#0B2416`) / `#5B3BE8`.
- Tokens (session, gToken, bulletToken, id tokens) never written to logs, API responses or diagnostics. No login request is sent before nxapi consent is recorded.
- Private phase: no auto-update; the app shows its version only.
- nxapi client id: s3si.ts default during the private phase; registering SPLATS' own client is a pre-public checklist item (README).

## Review Focus

1. **Nintendo login breaks mid-use** (nxapi HTTP 406, SplatNet 401, network down): sync stops with backoff (5, 10, 20, 40, max 60 min), status becomes `auth_broken` or `network_error`, the UI shows a red indicator with the reminder « ne dépasse pas 50 matchs », nothing already stored is lost, the engine never crash-loops. → Task 7 tests.
2. **The same match seen twice** (once in « Latest », once in « X »; or a re-sync): stored once, raw file written once. → Tasks 4 and 7 tests.
3. **Odd matches**: `EXEMPTED_LOSE`, `DEEMED_LOSE`, `DRAW`, a disconnected player with `result: null`, a 40-second match, a missing `xMatch`, Tricolor with three teams: normalized without throwing, counted per the Global Constraints. → Tasks 3 and 9 tests.
4. **A malicious web page calling the local API** (cross-site POST, DNS rebinding with a foreign `Host`): rejected with 403. → Task 11 tests.
5. **A Windows user folder with spaces and accents** (`C:\Users\Clément Dupont\`): the launcher, engine and archive all work. → Task 5 test, Task 15 wide-char API use, Task 16 CI smoke run from such a path.

---

## File Structure

```
deno.json                         tasks, compiler options, fmt/lint config
app/
  main.ts                         entry: args, wiring, start server + sync loop
  config.ts                       version, ports, paths, intervals
  log.ts                          rotating file logger with token redaction
  types.ts                        shared domain types (NormalizedMatch, Filters…)
  db/db.ts                        open + migrate SQLite
  db/repo.ts                      all SQL reads/writes
  collect/source.ts               SplatnetSource interface + raw types
  collect/fake_source.ts          fixtures-backed source (tests, --demo)
  collect/s3si_source.ts          real adapter over vendor/s3si
  collect/query_hash.ts           persisted-query hash extraction from SplatNet web JS
  collect/match_key.ts            ids → match key / player uid / time
  collect/normalize.ts            VsInfo → NormalizedMatch
  collect/archive.ts              gzip raw store
  collect/xp.ts                   X Power chain
  collect/sync.ts                 SyncService (loop, status, backoff)
  analyze/stats.ts                wilson, winRate
  analyze/seasons.ts              season of a date
  analyze/overview.ts             Accueil payload
  analyze/heatmap.ts              Maps & modes payload
  analyze/xpseries.ts             XP & MMR payload
  schedules/schedules.ts          splatoon3.ink rotations
  server/security.ts              Host/Origin/header checks
  server/server.ts                routes + static files
  diag/diagnostics.ts             redacted support zip
  ui/index.html, ui/css/*.css, ui/fonts/*, ui/i18n/{fr,en}.json
  ui/js/{app,api,i18n,format,charts,dom}.js
  ui/js/views/{welcome,home,xp,maps,history,match}.js
vendor/s3si/                      s3si.ts @34cdc5f (src/, deps.ts, LICENSE)
launcher/{launcher.c,launcher.rc,make_icon.py,build.sh}
scripts/package.ts                assemble dist/SPLATS
tests/fixtures/gen.ts             deterministic fixture generator
tests/*_test.ts
.github/workflows/build.yml
```

---

### Task 1: Project skeleton, config and redacting logger

**Files:**
- Create: `deno.json`, `app/config.ts`, `app/log.ts`, `app/types.ts`, `README.md` (replace), `.gitignore`
- Test: `tests/log_test.ts`, `tests/config_test.ts`

**Interfaces:**
- Produces: `APP_VERSION = "0.1.0"`, `DEFAULT_PORT = 47321`, `SYNC_DEFAULT_MIN = 5`, `SYNC_MIN = 3`, `SYNC_MAX = 15`; `resolvePaths(dataDir?: string): Paths` with `{data, db, raw, accounts, cache, logs, run}`; `redact(text: string): string`; `createLogger(dir: string): Logger` (`debug|info|warn|error(msg, extra?)`), 5 files × 2 MB rotation.
- Produces (types.ts): `Mode = "turf"|"anarchy_open"|"anarchy_series"|"x"|"challenge"|"private"|"fest"`, `Rule = "turf"|"zones"|"tower"|"rainmaker"|"clams"|"tricolor"`, `Outcome = "win"|"loss"|"excluded"`, `Filters = {accountId: string; modes?: Mode[]; rules?: Rule[]; from?: string; to?: string; weaponId?: string}`. `MatchRow = {key, playedAt, mode: Mode, rule: Rule, stageId, stageName, outcome: Outcome, knockout, durationSec, myScore, theirScore, weaponName, kills, assists, deaths, specials, paint, xpBefore, xpAfter, replayCode, mmr: number|null}`.

- [ ] **Step 1: Write failing tests**

```ts
Deno.test("redact removes token-like values", () => {
  const s = redact('{"sessionToken":"eyJhbGciOiJIUzI1NiJ9.abc.def","gToken":"xyz123","bulletToken":"Zm9v"} Bearer eyJ0eXAi.aaa.bbb');
  assertEquals(s.includes("eyJ"), false);
  assertEquals(s.includes("xyz123"), false);
  assertEquals(s.includes("Zm9v"), false);
  assertStringIncludes(s, "[REDACTED]");
});
Deno.test("resolvePaths uses --data dir with accents and spaces", () => {
  const p = resolvePaths("C:\\Users\\Clément Dupont\\AppData\\Local\\SPLATS");
  assertStringIncludes(p.db, "Clément Dupont");
  assertEquals(p.db.endsWith("splats.db"), true);
});
```

- [ ] **Step 2: Run** `deno task test tests/log_test.ts tests/config_test.ts` — Expected: FAIL (modules missing)
- [ ] **Step 3: Implement** config, logger, types; `deno.json` tasks: `test` = `deno test -A tests/`, `check` = `deno check app/main.ts` (excludes `collect/s3si_source.ts`, which `main.ts` imports dynamically), `check:full` = also checks `app/collect/s3si_source.ts` (CI only), `demo` = `deno run -A app/main.ts --demo --data ./.demo-data`. Redaction keys: `sessionToken|gToken|bulletToken|idToken|accessToken|session_token_code|token`, plus JWT-shaped strings `eyJ[\w-]+\.[\w-]+\.[\w-]+` and `Bearer \S+`.
- [ ] **Step 4: Run tests** — Expected: PASS
- [ ] **Step 5: Commit** `chore: project skeleton, config and redacting logger`

### Task 2: Deterministic fixture generator

**Files:**
- Create: `tests/fixtures/gen.ts`, `tests/fixtures/README.md`
- Test: `tests/fixtures_test.ts`

**Interfaces:**
- Produces: `generateFixtures(seed = 42): FixtureSet` with `{battles: Map<string, VsInfo>, lists: Record<"latest"|"regular"|"bankara"|"x"|"event"|"private", string[]>, profile: RawProfile, replays: RawReplay[]}`. `VsInfo`, `RawProfile`, `RawReplay` come from `app/collect/source.ts` (Task 7 creates them; this task creates that file's type section first).

Data shape follows s3si.ts `src/types.ts` exactly (VsInfo, VsHistoryDetail, VsTeam, VsPlayer, HistoryGroupItem, XMatchMeasurement, BankaraMatchChallenge). Ids are base64 of `VsHistoryDetail-u-<uid>:<LIST>:<yyyymmddThhmmss>_<uuid>`; player ids base64 of `VsPlayer-u-<uid>:<LIST>:<ts>_<uuid>:u-<playerUid>`. Content: 260 matches over 45 days, the user always `isMyself` on `.52 Gal`, rules × modes: 140 X (4 rules), 50 Anarchy Open, 20 Anarchy Series, 30 Turf, 15 Private, 5 Fest Tricolor. Required edge cases: 2 `EXEMPTED_LOSE`, 2 `DEEMED_LOSE`, 1 `DRAW`, 1 teammate with `result: null`, 1 match with `duration: 40`, 5 X matches present in both `latest` and `x` lists, 2 replays pointing to stored matches, 1 X measurement group `INPROGRESS` with `isInitial: true`.

- [ ] **Step 1: Write failing test**

```ts
Deno.test("fixtures are deterministic and cover edge cases", () => {
  const a = generateFixtures(42), b = generateFixtures(42);
  assertEquals(JSON.stringify([...a.battles.keys()]), JSON.stringify([...b.battles.keys()]));
  const details = [...a.battles.values()].map((v) => v.detail);
  assertEquals(details.length, 260);
  assertEquals(details.filter((d) => d.judgement === "EXEMPTED_LOSE").length, 2);
  assertEquals(details.filter((d) => d.duration < 60).length, 1);
  assertEquals(a.lists.latest.filter((id) => a.lists.x.some((x) => x !== id && sameMatch(x, id))).length >= 5, true);
});
```
(`sameMatch` = decoded `<ts>_<uuid>` equality, inline helper in the test.)

- [ ] **Step 2: Run** — Expected: FAIL
- [ ] **Step 3: Implement** with a seeded PRNG (mulberry32); stage ids `VsStage-1..24` with English names, weapon ids by class ranges (shooters 0–399, rollers 1000s, chargers 2000s, sloshers 3000s, splatlings 4000s, dualies 5000s, brellas 6000s, stringers 7000s, splatanas 8000s), `.52 Gal` = `Weapon-50`.
- [ ] **Step 4: Run** — Expected: PASS
- [ ] **Step 5: Commit** `test: deterministic SplatNet fixtures`

### Task 3: Match identity and normalization

**Files:**
- Create: `app/collect/match_key.ts`, `app/collect/normalize.ts`
- Test: `tests/normalize_test.ts`

**Interfaces:**
- Consumes: `VsInfo` (Task 2/7 types).
- Produces: `parseBattleId(id: string): {uid: string; list: string; time: Date; key: string}` where `key = "<yyyymmddThhmmss>_<uuid>"`; `playerUidFromId(id: string): string | null` (the trailing `u-…`); `normalizeVs(info: VsInfo, accountId: string): NormalizedMatch`.
- `NormalizedMatch = {accountId, key, playedAt: string, mode: Mode, rule: Rule, stageId, stageName, judgement, outcome: Outcome, knockout: "win"|"loss"|null, durationSec, myScore: number|null, theirScore: number|null, myPaintRatio, xpBefore: number|null, anarchyRank: string|null, anarchyPointsDelta: number|null, anarchyPower: number|null, festPower: number|null, replayCode: null, self: NormalizedPlayer, players: NormalizedPlayer[]}`; `NormalizedPlayer = {team: "mine"|"other1"|"other2", isSelf, uid: string|null, name, nameId: string|null, weaponId, weaponName, subName, specialName: string|null, kills: number|null, assists, deaths, specials, paint, gear: {head: string[], clothes: string[], shoes: string[]} /* [main, ...subs] ability names */}`.
- Mode map: `REGULAR→turf`, `BANKARA+OPEN→anarchy_open`, `BANKARA+CHALLENGE→anarchy_series`, `X_MATCH→x`, `LEAGUE→challenge`, `PRIVATE→private`, `FEST→fest`. Rule map: `TURF_WAR→turf`, `AREA→zones`, `LOFT→tower`, `GOAL→rainmaker`, `CLAM→clams`, `TRI_COLOR→tricolor`.

- [ ] **Step 1: Write failing tests** — one per rule:

```ts
Deno.test("same match from two lists gets one key", ...)          // parseBattleId(latestId).key === parseBattleId(xId).key
Deno.test("kills exclude assists", ...)                          // result {kill: 9, assist: 3} → kills 6, assists 3
Deno.test("outcome mapping", ...)                                // WIN→win, LOSE→loss, DEEMED_LOSE→loss, EXEMPTED_LOSE→excluded, DRAW→excluded
Deno.test("mode and rule mapping", ...)                          // BANKARA+CHALLENGE+LOFT → anarchy_series/tower
Deno.test("disconnected player with null result", ...)           // kills/assists/deaths/specials null, no throw
Deno.test("tricolor three teams", ...)                           // players.length 8, teams mine/other1/other2
Deno.test("x match without xMatch block", ...)                   // xpBefore null, no throw
Deno.test("anarchy fields from listNode and bankaraMatch", ...)  // anarchyRank "S+42", pointsDelta 8, power 1912.4
```

- [ ] **Step 2: Run** — Expected: FAIL
- [ ] **Step 3: Implement** with optional chaining everywhere; unknown enum values map to `turf`/`turf` and log `warn` once per value.
- [ ] **Step 4: Run** — Expected: PASS (8 tests)
- [ ] **Step 5: Commit** `feat: normalize SplatNet battles`

### Task 4: SQLite schema and repository

**Files:**
- Create: `app/db/db.ts`, `app/db/repo.ts`
- Test: `tests/repo_test.ts`

**Interfaces:**
- Consumes: `NormalizedMatch`, `Filters`.
- Produces: `openDb(path: string): Db` (WAL, `foreign_keys=ON`, migrations by `PRAGMA user_version`); `class Repo` with `upsertAccount(a: {id, name, nameId, level?: number}): void`, `hasMatch(accountId, key): boolean`, `insertMatch(m: NormalizedMatch): boolean` (one transaction for match + players; returns false if it already existed), `listMatches(f: Filters, page: {limit: number; offset: number}): MatchRow[]`, `countMatches(f): number`, `getMatch(accountId, key): NormalizedMatch | null`, `setXpAfter(accountId, key, xp: number|null)`, `xMatchesByRule(accountId, rule): {key, playedAt, xpBefore, xpAfter}[]` (time ascending), `setReplay(accountId, key, code)`, `setMmr(accountId, key, value: number): void` (1000 ≤ value ≤ 4000), `mmrPoints(accountId, rule?): {key, playedAt, rule, value}[]`, `getMeta(k)`, `setMeta(k, v)`, `logSync(entry)`.
- Tables v1: `accounts`, `matches` (PK `account_id, key`, indexes on `played_at`, `mode, rule`, `stage_id`), `players` (FK to match, `ord`), `mmr_entries`, `meta`, `sync_log`.

- [ ] **Step 1: Write failing tests**

```ts
Deno.test("insertMatch is idempotent", ...)      // second insert returns false; countMatches === 1; players rows === 8
Deno.test("insert is atomic", ...)               // a match whose 5th player has weaponId undefined throws → 0 matches, 0 players
Deno.test("filters by mode, rule and dates", ...) // fixture DB: x+zones count equals manual count from fixtures
Deno.test("mmr range validated", ...)            // setMmr(…, 999) throws RangeError; 2118 stored
```

- [ ] **Step 2: Run** — Expected: FAIL
- [ ] **Step 3: Implement** with `DatabaseSync` from `node:sqlite`, prepared statements cached on the Repo.
- [ ] **Step 4: Run** — Expected: PASS
- [ ] **Step 5: Commit** `feat: SQLite schema and repository`

### Task 5: Raw archive

**Files:**
- Create: `app/collect/archive.ts`
- Test: `tests/archive_test.ts`

**Interfaces:**
- Produces: `class Archive(root: string)` with `has(accountId, key): Promise<boolean>`, `write(accountId, key, raw: unknown): Promise<void>` (gzip via `CompressionStream`, `<root>/<accountId>/vs/<yyyy-mm>/<key>.json.gz`, write to `.tmp` then rename), `read(accountId, key): Promise<unknown | null>`, `keys(accountId): AsyncIterable<string>`.

- [ ] **Step 1: Write failing tests** — round-trip equality; path under a temp dir named `Clément Dupont é` works; a leftover `.tmp` is ignored by `keys()` and `has()`.
- [ ] **Step 2: Run** — Expected: FAIL
- [ ] **Step 3: Implement**
- [ ] **Step 4: Run** — Expected: PASS
- [ ] **Step 5: Commit** `feat: gzip raw archive`

### Task 6: X Power chain

**Files:**
- Create: `app/collect/xp.ts`
- Test: `tests/xp_test.ts`

**Interfaces:**
- Consumes: `Repo.xMatchesByRule`, `Repo.setXpAfter`, raw `groupInfo.xMatchMeasurement` via `Archive.read`.
- Produces: `recomputeXp(repo: Repo, archive: Archive, accountId: string): Promise<void>`.
- Rule: per rule, time-ascending; `xpAfter[i] = xpBefore[i+1]` when the next X match of the same rule has `xpBefore != null`; for the newest match of the rule, `xpAfter = groupInfo.xMatchMeasurement.xPowerAfter` when the measurement `state === "COMPLETED"`, else null. Matches inside an `isInitial` measurement keep `xpAfter = null`.

- [ ] **Step 1: Write failing tests** — chain of 3 zones matches (2000.0, 2012.4, 2003.5) → xpAfter (2012.4, 2003.5, xPowerAfter 2015.1); tower matches do not chain into zones; initial measurement → null.
- [ ] **Step 2: Run** — Expected: FAIL
- [ ] **Step 3: Implement**
- [ ] **Step 4: Run** — Expected: PASS
- [ ] **Step 5: Commit** `feat: X Power chain per rule`

### Task 7: Source interface, fake source and SyncService

**Files:**
- Create: `app/collect/source.ts`, `app/collect/fake_source.ts`, `app/collect/sync.ts`
- Test: `tests/sync_test.ts`

**Interfaces:**
- Produces (`source.ts`): the raw types copied from s3si.ts `src/types.ts` (`VsInfo` and its parts), `RawProfile = {name: string; nameId: string; byname?: string; level: number | null; nameplateUrl?: string}`, `RawReplay = {code: string; battleId: string}`, `SourceError` with `kind: "auth" | "network" | "upstream" | "unknown"`, and

```ts
interface SplatnetSource {
  getProfile(): Promise<RawProfile>;
  listBattleIds(): Promise<string[]>;          // all lists, newest first, may contain duplicates of one match
  fetchBattle(id: string): Promise<VsInfo>;
  listReplays(): Promise<RawReplay[]>;          // may throw SourceError("upstream") when the hash is unknown
}
```
- Produces (`fake_source.ts`): `class FakeSource implements SplatnetSource` built from `FixtureSet`, with `failNext(kind, times)` for tests.
- Produces (`sync.ts`): `class SyncService({repo, archive, source, accountId, log, now?, intervalMin})` with `runOnce(): Promise<SyncResult>` (`{fetched, skipped, failed, newKeys: string[]}`), `start()`, `stop()`, `triggerNow()`, `setPaused(b)`, `status(): SyncStatus` = `{state: "idle"|"syncing"|"ok"|"auth_broken"|"network_error"|"paused", lastSyncAt: string|null, lastError: string|null, nextRunAt: string|null, matchesStored: number}`.
- Behavior: dedupe ids by match key before fetching; skip keys already in repo; per match: `archive.write` then `normalizeVs` then `repo.insertMatch`; one failing match is logged and skipped (`failed++`), the run continues; after a run `recomputeXp`; replays: `listReplays()` errors are logged as `warn` and do not change `state`; `kind: "auth"` → `auth_broken`, `"network"` → `network_error`; backoff 5, 10, 20, 40, 60 min after consecutive failures, reset on success.

- [ ] **Step 1: Write failing tests**

```ts
Deno.test("first sync stores every unique match once", ...)   // fetched === 260, countMatches === 260, archive has 260 keys
Deno.test("second sync fetches nothing", ...)                 // fetched === 0, skipped === 260
Deno.test("auth failure sets auth_broken and keeps data", ...) // failNext("auth", 1) → state auth_broken, count unchanged, nextRunAt = now + 5 min
Deno.test("backoff doubles and caps at 60 min", ...)          // 6 consecutive network failures → gaps 5,10,20,40,60,60
Deno.test("one bad match does not stop the run", ...)         // battle with corrupt detail → failed 1, fetched 259
Deno.test("replay codes are attached", ...)                   // the 2 fixture replays set replayCode on their matches
```

- [ ] **Step 2: Run** — Expected: FAIL
- [ ] **Step 3: Implement**; the timer uses `setTimeout` with injected `now()` for tests.
- [ ] **Step 4: Run** — Expected: PASS
- [ ] **Step 5: Commit** `feat: sync service with backoff and dedupe`

### Task 8: Real Nintendo adapter over s3si.ts

**Files:**
- Create: `vendor/s3si/` (copy of `src/`, `deps.ts`, `LICENSE` from s3si.ts @34cdc5f; no edits), `app/collect/query_hash.ts`, `app/collect/s3si_source.ts`, `vendor/s3si/VENDORED.md` (commit hash, date, how to update)
- Test: `tests/query_hash_test.ts`

**Interfaces:**
- Consumes: s3si.ts `Profile`, `StateBackend`, `Env`, `loginSteps`, `ensureNxapiConsent` (not called: consent comes from our UI), `Splatnet3`, `GameFetcher`.
- Produces: `extractQueryHash(js: string, name: string): string | null` — regex `params:\{id:"([0-9a-f]{64})",metadata:\{\},name:"<name>"`; `resolveQueryHash(name, fetchText, cacheDir): Promise<string | null>` — loads `https://api.lp1.av5ja.srv.nintendo.net/`, finds `static/js/main.*.js`, extracts, caches per web-view version for 7 days.
- Produces: `class S3siSource implements SplatnetSource` (`constructor({stateFile: string, log, cacheDir})`), plus login helpers used by the server: `startLogin(): Promise<{url: string; verifier: string}>`, `finishLogin(stateFile, verifier, callbackUrl): Promise<void>` (stores `sessionToken` and `nxapiConsent: true` in the account's s3si state file), `isLoggedIn(stateFile): Promise<boolean>`. `getProfile` uses `Splatnet3.getSummary()`'s `HistoryRecordQuery` (`currentPlayer.name/nameId/byname`, `playHistory.rank`), falling back to the self player of the newest match. `listReplays` subclasses `Splatnet3` to call `request` with the resolved `ReplayQuery` hash; unknown hash → `SourceError("upstream")`. Error mapping: s3si `APIError` with HTTP 401/403/406 or messages from the token stage → `auth`; `TypeError` from fetch / timeouts → `network`; others → `upstream`.
- The `Env` passed to s3si: `prompts` that throw `SourceError("auth", "login required")` (never block on stdin), `logger` → our logger (redacted), `newFetcher` = s3si `DEFAULT_ENV.newFetcher`.

- [ ] **Step 1: Write failing test** — `extractQueryHash` finds the hash in a 3-line minified sample containing `ReplayQuery` and `HistoryRecordQuery`, returns null for a missing name.
- [ ] **Step 2: Run** — Expected: FAIL
- [ ] **Step 3: Implement**; `main.ts` loads this module with `await import()` only when not in `--demo`.
- [ ] **Step 4: Run** the unit test — Expected: PASS. The adapter itself is type-checked by `deno task check:full` on CI (Task 16), where deno.land and jsr are reachable.
- [ ] **Step 5: Commit** `feat: Nintendo adapter over vendored s3si.ts`

### Task 9: Analytics for étape 1

**Files:**
- Create: `app/analyze/stats.ts`, `app/analyze/seasons.ts`, `app/analyze/overview.ts`, `app/analyze/heatmap.ts`, `app/analyze/xpseries.ts`
- Test: `tests/stats_test.ts`, `tests/seasons_test.ts`, `tests/analyze_test.ts`

**Interfaces:**
- Produces: `wilson(wins: number, n: number, z = 1.96): {lo: number; hi: number}`; `winRate(rows): {wins, losses, n, rate: number|null, ci}` (excluded outcomes ignored); `seasonOf(d: Date): {id: string; name: "Chill"|"Fresh"|"Sizzle"|"Drizzle"; year: number; start: Date; end: Date}` (UTC; Chill = Dec–Feb and belongs to the year of its December, Fresh = Mar–May, Sizzle = Jun–Aug, Drizzle = Sep–Nov).
- Produces: `buildOverview(repo, f): Overview` = `{profile, rules: {rule, xp: number|null, delta7d: number|null, peakSeason: number|null, mmr: number|null, wr: WinRate}[] /* zones, tower, rainmaker, clams */, modes: {mode, wr, n}[], lastMatches: MatchRow[] /* 8 */}`; `buildHeatmap(repo, f): {rules: Rule[]; rows: {stageId, stageName, cells: {rule, wr: WinRate, low: boolean}[]}[]}` sorted by total n desc; `buildXpSeries(repo, accountId, rule): {points: {key, playedAt, xpBefore, xpAfter}[]; mmr: {key, playedAt, value}[]}`.

- [ ] **Step 1: Write failing tests**

```ts
Deno.test("wilson 7/10", () => { const r = wilson(7, 10); assertAlmostEquals(r.lo, 0.3968, 1e-3); assertAlmostEquals(r.hi, 0.8922, 1e-3); });
Deno.test("wilson n=0", () => assertEquals(wilson(0, 0), { lo: 0, hi: 1 }));
Deno.test("excluded outcomes ignored", ...)   // win, loss, excluded, excluded → n 2, rate 0.5
Deno.test("season boundaries", ...)           // 2026-12-01T00:00Z → Chill 2026; 2027-02-28T23:59Z → Chill 2026; 2027-03-01 → Fresh 2027
Deno.test("heatmap low flag", ...)            // fixture cell with n 6 → low true
Deno.test("overview xp is newest xpAfter else xpBefore", ...)
```

- [ ] **Step 2: Run** — Expected: FAIL
- [ ] **Step 3: Implement**
- [ ] **Step 4: Run** — Expected: PASS
- [ ] **Step 5: Commit** `feat: overview, heatmap and XP series`

### Task 10: Rotations from splatoon3.ink

**Files:**
- Create: `app/schedules/schedules.ts`, `tests/fixtures/schedules.sample.json`, `tests/fixtures/locale-fr.sample.json`
- Test: `tests/schedules_test.ts`

**Interfaces:**
- Produces: `parseSchedules(json, locale): RotationSlot[]` with `RotationSlot = {mode: "x"|"anarchy_open"|"anarchy_series"|"turf", rule: Rule, start: string, end: string, stages: {id: string; name: string}[]}`; `class Schedules(cacheDir, fetchJson, lang: "fr"|"en")` with `current(now): RotationSlot[]` and `upcoming(now, mode, count): RotationSlot[]`, refresh every 30 min, last good copy kept on disk. Sources: `https://splatoon3.ink/data/schedules.json` and `https://splatoon3.ink/data/locale/fr-FR.json` / `en-US.json`; header `User-Agent: SPLATS/<APP_VERSION> (github.com/diraisondamien29-ux/splats)`.

- [ ] **Step 1: Write failing tests** — sample with 2 X slots → `current()` at a time inside slot 1 returns the X slot with 2 stages and French names from the locale sample; network failure keeps the cached copy.
- [ ] **Step 2: Run** — Expected: FAIL
- [ ] **Step 3: Implement**; the sample files mirror the live structure (`data.xSchedules.nodes[].{startTime,endTime,xMatchSetting.{vsRule.rule,vsStages[].{vsStageId,id,name}}}`, `bankaraSchedules…bankaraMatchSettings[].bankaraMode`).
- [ ] **Step 4: Run** — Expected: PASS
- [ ] **Step 5: Commit** `feat: rotations`

### Task 11: HTTP server, security and API

**Files:**
- Create: `app/server/security.ts`, `app/server/server.ts`, `app/main.ts`
- Test: `tests/security_test.ts`, `tests/api_test.ts`

**Interfaces:**
- Consumes: everything above.
- Produces: `checkRequest(req: Request, port: number): Response | null` — 403 unless `Host` ∈ {`127.0.0.1:<port>`, `localhost:<port>`}; for non-GET also require `Origin` absent or equal to `http://127.0.0.1:<port>` / `http://localhost:<port>` and header `X-SPLATS: 1`.
- Produces: `startServer({port, app}): Promise<{port: number; close(): Promise<void>}>` trying 47321–47330, writing `<data>/run/port`.
- Routes (JSON unless noted): `GET /api/status` → `{version, account|null, sync: SyncStatus, demo}`; `POST /api/setup/consent`; `POST /api/setup/login/start` → `{url}` (stores verifier in memory 15 min); `POST /api/setup/login/finish {callbackUrl}` → `{ok, profile}` (400 with `code: "bad_link"` if the URL is not `npf71b963c1b7b6d119://auth…`); `POST /api/sync` (trigger); `POST /api/sync/pause {paused}`; `GET /api/overview?filters`; `GET /api/heatmap?filters`; `GET /api/xp?rule=`; `GET /api/matches?filters&limit&offset`; `GET /api/matches/:key`; `POST /api/matches/:key/mmr {value}`; `GET /api/schedules`; `GET /api/settings` / `POST /api/settings {syncIntervalMin (3–15), autostart: boolean, lang}` (persisted in `meta`; `autostart` also written to `<data>/run/autostart` as `1`/`0` for the launcher); `GET /api/diagnostics` (zip, Task 12); static `GET /*` from `app/ui/` with `index.html` fallback and `Cache-Control: no-store` on HTML.
- `main.ts` args: `--data <dir>`, `--demo` (FakeSource + fixtures + an account « Demo#0000 », no network calls), `--port <n>`, `--open` (open the browser once started, via `explorer.exe` on Windows / skipped elsewhere).

- [ ] **Step 1: Write failing tests**

```ts
Deno.test("foreign Host is rejected", ...)                 // Host: evil.example:47321 → 403
Deno.test("cross-site POST is rejected", ...)              // Origin: https://evil.example → 403
Deno.test("POST without X-SPLATS is rejected", ...)        // → 403
Deno.test("demo overview responds", ...)                   // GET /api/overview → 200, rules.length 4
Deno.test("bad login link gives bad_link", ...)            // POST finish {callbackUrl:"https://x"} → 400 code bad_link
Deno.test("port fallback", ...)                            // 47321 busy → server on 47322, run/port contains 47322
Deno.test("status never contains tokens", ...)             // JSON.stringify(status) has no "Token"
```

- [ ] **Step 2: Run** — Expected: FAIL
- [ ] **Step 3: Implement**
- [ ] **Step 4: Run** — Expected: PASS
- [ ] **Step 5: Commit** `feat: local API with Host/Origin protection`

### Task 12: Diagnostics zip

**Files:**
- Create: `app/diag/diagnostics.ts`
- Test: `tests/diag_test.ts`

**Interfaces:**
- Produces: `buildDiagnostics({paths, repo, archive, status}): Promise<Uint8Array>` (zip built with `jsr`-free code: store method, CRC32 implemented locally) containing `info.json` (versions, OS, counts per mode, sync status, last 50 `sync_log` rows), `engine.log` tail (redacted), and `sample.json` = the newest raw match with every `name`, `nameId`, `byname` replaced by `Joueur1…8` and image URLs kept.

- [ ] **Step 1: Write failing tests** — zip opens (parse central directory in test); `sample.json` contains no fixture player names; whole zip bytes contain no `"sessionToken"` value written into the test state file.
- [ ] **Step 2: Run** — Expected: FAIL
- [ ] **Step 3: Implement**
- [ ] **Step 4: Run** — Expected: PASS
- [ ] **Step 5: Commit** `feat: redacted diagnostics zip`

### Task 13: UI shell, design tokens and i18n

**Files:**
- Create: `app/ui/index.html`, `app/ui/css/tokens.css`, `app/ui/css/app.css`, `app/ui/fonts/` (woff2 from `@fontsource/montserrat` 500–900 and `@fontsource/dotgothic16`, with their OFL licenses), `app/ui/i18n/fr.json`, `app/ui/i18n/en.json`, `app/ui/js/app.js`, `app/ui/js/api.js`, `app/ui/js/i18n.js`, `app/ui/js/format.js`, `app/ui/js/dom.js`
- Test: `tests/ui_i18n_test.ts`, `tests/ui_format_test.ts`

**Interfaces:**
- Produces: `api.get(path)`, `api.post(path, body)` (adds `X-SPLATS: 1`); `t(key, vars?)`; `setLang("fr"|"en")`; `fmtNum(v, digits)` (fr: `2 031,4`, en: `2,031.4`), `fmtPct(rate)` (fr: `62 %` with U+202F), `fmtDelta(v)` (`+12,4` / `−8,9` with U+2212); router on `location.hash`: `#/welcome`, `#/home`, `#/xp`, `#/maps`, `#/history`, `#/match/<key>`; layout pieces: header (logo SPLATS + drop, nav, player search input disabled with tooltip « bientôt », bell with status dot, level in `#4DFF5F`, initial avatar, name★tag), LED ticker (`DotGothic16`, `#E6F53A`, 45 s loop), footer (« Application non affiliée à Nintendo », « Aller sur SplatNet 3 » → `https://lp1.nso.nintendo.net/`… open in new tab).
- Status dot: green `ok`/`idle`, yellow `syncing`, red `auth_broken`/`network_error` with tooltip and a banner on every page: « Connexion Nintendo coupée. Tes matchs ne sont plus récupérés : ne dépasse pas 50 matchs par mode avant que ce soit réglé. » (en translation in en.json).

- [ ] **Step 1: Write failing tests** — fr and en files have identical key sets; `fmtNum(2031.4, 1)` → `2 031,4` (fr); `fmtPct(0.62)` → `62 %` (fr) / `62%` (en); `fmtDelta(-8.9)` → `−8,9`.
- [ ] **Step 2: Run** — Expected: FAIL
- [ ] **Step 3: Implement**; DOM built with a 20-line `h(tag, props, ...children)` helper; no framework, no CDN.
- [ ] **Step 4: Run** — Expected: PASS
- [ ] **Step 5: Commit** `feat: UI shell, tokens and i18n`

### Task 14: UI views and charts

**Files:**
- Create: `app/ui/js/charts.js`, `app/ui/js/views/welcome.js`, `home.js`, `xp.js`, `maps.js`, `history.js`, `match.js`
- Test: `tests/ui_charts_test.ts`

**Interfaces:**
- Consumes: Task 11 routes, Task 13 helpers.
- Produces: `linePath(points: {x:number,y:number}[], box: {w,h,pad}, domain?): {d: string, yTicks: {y:number,label:number}[]}` and `scale(domain:[number,number], range:[number,number])` in `charts.js`.
- Views (copy and layout as on the canvas artboards « SPLATS · Accueil PC » and « SPLATS · Bienvenue »):
  - **welcome**: language FR/EN → nxapi consent text (what is sent, to whom, why; buttons « J'accepte » / « Annuler ») → « Ouvrir la page Nintendo » (opens the URL from `/login/start`) + paste field « Colle ici le lien copié depuis “Sélectionner ce compte” » + 3-image-free instructions → first sync with progress (`/api/status` polled every 2 s, counts by mode) → « Lancer SPLATS avec Windows » checkbox (stored in `/api/settings`, read by the launcher via `<data>/run/autostart`).
  - **home**: rotation tiles (current X rotation: 2 stages with the user's win% + n on that stage×rule, third tile = next X rotation with the user's win% for that rule), mode buttons (X, Anarchie, Territoire, Privées; selected one filters `lastMatches` and the stat line), XP & MMR card with rule tabs, last 8 matches list.
  - **xp**: rule tabs, XP line (xpBefore/xpAfter steps) + MMR dots, table of the matches with replay code, « Ouvrir dans Inksight » (copies the code and opens `https://hana.lol/inksight/`) and the MMR input.
  - **maps**: filters (mode, période: saison / 30 j / tout), heatmap grid stage × rule, each cell: win%, n, interval on hover, dashed border when `low`.
  - **history**: filters, 50 per page, row → match sheet.
  - **match**: header (mode, rule, stage, result, KO, score, duration), two/three team tables (weapon, É/A/M, spéciaux, encrage, gear abilities as text), replay code + MMR entry.

- [ ] **Step 1: Write failing tests** — `scale([0,10],[0,100])(5) === 50`; `linePath` of 3 points produces `M…L…L…` with 3 coordinates inside the box; y ticks are 4 rounded values covering the domain.
- [ ] **Step 2: Run** — Expected: FAIL
- [ ] **Step 3: Implement** views; verify each in `deno task demo` (open `http://127.0.0.1:47321/#/home` etc.) at 1440 px and 390 px wide.
- [ ] **Step 4: Run** — Expected: PASS
- [ ] **Step 5: Commit** `feat: welcome, home, XP, maps, history and match views`

### Task 15: Tray launcher

**Files:**
- Create: `launcher/launcher.c`, `launcher/launcher.rc`, `launcher/make_icon.py`, `launcher/splats.ico` (generated), `launcher/build.sh`
- Verification only (no unit tests): build + CI smoke (Task 16)

**Interfaces:**
- Consumes: engine CLI (`runtime\deno.exe run --cached-only --allow-net --allow-read --allow-write --allow-env --allow-run=explorer.exe app\main.ts --data "<LOCALAPPDATA>\SPLATS" --open`), `<data>\run\port`, `<data>\run\autostart`.
- Behavior: Unicode (`wWinMain`, `-municode`), single instance via `CreateMutexW(L"Local\\SPLATS")` (second launch only opens the browser on the running port); engine started with `CREATE_NO_WINDOW` inside a Job object with `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`, `DENO_DIR=<exe dir>\deno_dir`, `DENO_NO_UPDATE_CHECK=1`; restart on exit with delays 2, 5, 15, 30, 60 s, after 5 crashes in 10 min a balloon « SPLATS s'est arrêté, ouvre le diagnostic » and no more restarts; tray icon with tooltip « SPLATS », menu « Ouvrir SPLATS » (default, also on double-click), « Lancer avec Windows » (checkmark; writes/removes `HKCU\Software\Microsoft\Windows\CurrentVersion\Run\SPLATS` = `"<exe path>"`), « Quitter » (closes the job). Strings in French and English chosen by `GetUserDefaultUILanguage()`.
- Build: `python3 -m ziglang cc -target x86_64-windows-gnu -O2 -municode -mwindows launcher.c launcher.rc -o SPLATS.exe -lshell32 -luser32 -ladvapi32 -lole32`.

- [ ] **Step 1: Generate the icon** — `make_icon.py` draws the SPLATS drop (lime `#D6F53D` on `#120E18`, 16/24/32/48/256 px) with Pillow and writes `splats.ico`.
- [ ] **Step 2: Build** `bash launcher/build.sh` — Expected: `SPLATS.exe` produced, `file SPLATS.exe` reports `PE32+ executable (GUI) x86-64`.
- [ ] **Step 3: Commit** `feat: tray launcher`

### Task 16: Packaging and Windows CI

**Files:**
- Create: `scripts/package.ts`, `.github/workflows/build.yml`

**Interfaces:**
- Produces: `deno run -A scripts/package.ts --out dist/SPLATS` assembling `SPLATS.exe`, `runtime/deno.exe`, `app/`, `vendor/`, `deno_dir/` (pre-cached with `DENO_DIR=dist/SPLATS/deno_dir deno cache app/main.ts app/collect/s3si_source.ts`), `LICENSE`, `LISEZMOI.txt` (install steps + the SmartScreen « Informations complémentaires → Exécuter quand même » note), then `SPLATS-<version>-win64.zip`.
- Workflow `build.yml` on push and pull_request, `runs-on: windows-latest`: checkout → `denoland/setup-deno@v2` (2.9.6) → `deno task test` → `deno task check:full` → `pip install ziglang==0.17.1` + build launcher → `npm pack @deno/win32-x64@2.9.6` for `deno.exe` → package → **smoke test** from a folder named `D:\a\SPLATS test é\`: start `runtime\deno.exe … --demo --data "<that folder>\data"`, poll `GET http://127.0.0.1:<port>/api/status` until 200 (max 60 s), `GET /` returns HTML, `GET /api/overview` has 4 rules, then stop → upload artifact `SPLATS-win64`. On tags `v*`: attach the zip to a GitHub Release (private repo).

- [ ] **Step 1: Write the workflow and packager**
- [ ] **Step 2: Push** and watch the run: `gh run watch` — Expected: all steps green, artifact `SPLATS-win64` present
- [ ] **Step 3: Commit** `ci: Windows build, smoke test and packaging`

### Task 17: Real-account validation with Damien

**Files:**
- Modify: whatever the findings require; add a regression fixture for each real-data surprise in `tests/fixtures/real/` (anonymized via the diagnostics sample).

- [ ] **Step 1:** Tag `v0.1.0`, give Damien the zip and a 6-step test sheet (unzip, launch, consent, login, first sync, check 3 recent matches against SplatNet in the NSO app).
- [ ] **Step 2:** Collect his diagnostics zip; compare `sample.json` with the fixture shape; add any differing fields to `normalize.ts` with a test built from the anonymized sample.
- [ ] **Step 3:** Verify ReplayQuery hash resolution and HistoryRecordQuery profile on his account; if replays fail, the xp view keeps manual code entry (already in Task 14) and the README lists it as known.
- [ ] **Step 4:** Release `v0.1.1` with the fixes; commit `fix: real-data adjustments from first account`.

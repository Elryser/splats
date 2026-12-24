import { assertEquals } from "./_assert.ts";
import { classify } from "../app/collect/classify.ts";
import { candidateIds, extractAllQueryHashes, extractQueryHash, extractWebViewVersion, FALLBACK_QUERY_IDS, queryAttempts } from "../app/collect/query_hash.ts";

const H1 = "a".repeat(64), H2 = "0123456789abcdef".repeat(4);
const JS = [
  `var x=1;e.exports={params:{id:"${H1}",metadata:{},name:"HistoryRecordQuery",operationKind:"query",text:null}};`,
  `const y={params:{id:"${H2}",metadata:{},name:"ReplayQuery",operationKind:"query",text:null}};`,
  `"0f1e2d3c4b5a69788796a5b4c3d2e1f00f1e2d3c";var r="revision_info_not_set",v=\`12.0.1-\`;`,
].join("\n");

Deno.test("extractQueryHash finds persisted query ids by name", () => {
  assertEquals(extractQueryHash(JS, "ReplayQuery"), H2);
  assertEquals(extractQueryHash(JS, "HistoryRecordQuery"), H1);
  assertEquals(extractQueryHash(JS, "MissingQuery"), null);
});

Deno.test("extractWebViewVersion builds version-revision", () => {
  assertEquals(extractWebViewVersion(JS), "12.0.1-0f1e2d3c");
  assertEquals(extractWebViewVersion("nothing"), null);
});

Deno.test("extractAllQueryHashes lists every query of the bundle", () => {
  assertEquals(extractAllQueryHashes(JS), { HistoryRecordQuery: H1, ReplayQuery: H2 });
});

Deno.test("candidateIds puts the web app id first, then the fallbacks, without repeats", () => {
  const fb = FALLBACK_QUERY_IDS.XRankingQuery;
  assertEquals(candidateIds("XRankingQuery", H1), [H1, ...fb]);
  assertEquals(candidateIds("XRankingQuery", fb[1]), [fb[1], fb[0]]);
  assertEquals(candidateIds("UnknownQuery", null), []);
});

Deno.test("the weapon page is WeaponQuery since web app 10.0 (WeaponRecordQuery is gone)", () => {
  assertEquals(candidateIds("WeaponQuery", null), ["a329d22727dbec795dcfa1fa93804756a62542dc0a96dfb94c0f710068a2eb38"]);
  assertEquals(FALLBACK_QUERY_IDS.WeaponRecordQuery, undefined);
});

Deno.test("queryAttempts: the web app's id with its own version first, known ids with the built-in one first", () => {
  const A = "a".repeat(64), B = "b".repeat(64);
  assertEquals(queryAttempts([A, B], A, "12.1.0-abcdef12"), [[A, "12.1.0-abcdef12"], [A, null], [B, null], [B, "12.1.0-abcdef12"]]);
  assertEquals(queryAttempts([A, B], A, null), [[A, null], [B, null]]);
});

Deno.test("classify keeps Nintendo's error text for the log", () => {
  const e = Object.assign(new Error("Splatnet3 request failed: {\"errors\":[{\"message\":\"Unknown query\"}]}"), { response: { status: 400 } });
  assertEquals(classify(e).message, 'SplatNet HTTP 400 ({"errors":[{"message":"Unknown query"}]})');
  const old = Object.assign(new Error("Forbidden error (ERROR_OBSOLETE_VERSION). Cannot fetch tokens at this time."), { response: { status: 403 } });
  assertEquals([classify(old).kind, classify(Object.assign(new Error("no"), { response: { status: 403 } })).kind], ["upstream", "auth"]);
});

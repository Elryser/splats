import { assertEquals } from "./_assert.ts";
import { extractQueryHash, extractWebViewVersion } from "../app/collect/query_hash.ts";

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

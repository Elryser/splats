import { SourceError } from "./source.ts";

/**
 * Turns any error from the Nintendo adapter into a SourceError.
 * Order matters: an offline PC must read as "network", never as a broken login, even when the failing URL is nxapi's.
 */
export function classify(e: unknown): SourceError {
  if (e instanceof SourceError) return e;
  const msg = e instanceof Error ? e.message : String(e);
  const status = (e as { response?: { status?: unknown } } | null)?.response?.status;
  if (typeof status === "number") {
    // The web app version announced is too old (1.9.3): signing in again would change nothing.
    if (status === 403 && /OBSOLETE/.test(msg)) return new SourceError("upstream", "SplatNet wants a newer web app version (HTTP 403)");
    if (status === 401 || status === 403 || status === 406) return new SourceError("auth", `SplatNet HTTP ${status}`);
    // Nintendo's own words, when the adapter kept them ("Splatnet3 request failed: {...}").
    const detail = /request failed: (.+)$/.exec(msg)?.[1];
    return new SourceError("upstream", `SplatNet HTTP ${status}${detail ? ` (${detail})` : ""}`);
  }
  if (e instanceof TypeError || /error sending request|timed? ?out|network|dns|connection (refused|reset|closed)|ECONN|ENOTFOUND|EAI_AGAIN/i.test(msg)) {
    return new SourceError("network", msg);
  }
  if (/nxapi|token|login|session|consent|\b40[136]\b/i.test(msg)) return new SourceError("auth", msg);
  return new SourceError("upstream", msg);
}

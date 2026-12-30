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
  // The service that signs the requests, or Nintendo's sign-in, is out of order (1.9.3): the player's sign-in is not to blame.
  const http = Number(/\(HTTP (\d{3})\)/.exec(msg)?.[1] ?? 0), down = http >= 500 || http === 429 || /returned (invalid|an empty)/.test(msg);
  if (/^nxapi /.test(msg) && (http || down) || /^Nintendo /.test(msg) && down) return new SourceError("busy", msg);
  // Nintendo's own code (1.9.9). A maintenance or a server at fault answers the same way as a refusal: signing in again would change nothing.
  const code = refusal(msg);
  if (code === 9437 || code >= 9499) return new SourceError("busy", msg);
  if (code === 9427) return new SourceError("upstream", msg);
  if (/nxapi|token|login|session|consent|\b40[136]\b/i.test(msg)) return new SourceError("auth", msg);
  return new SourceError("upstream", msg);
}

/** Nintendo's code in "rejected authentication (9407)."; 0 when there is none. */
const refusal = (msg: string) => Number(/rejected authentication \((\d+)\)/.exec(msg)?.[1] ?? 0);

/** What the player is told: whose fault it is, and so what to do. */
export type Cause = "network" | "nxapi" | "nintendo" | "signed_out" | "refused" | "not_linked" | "membership" | "wait" | "unplayed" | "changed" | "unknown";
export function causeOf(e: unknown): Cause {
  if (!(e instanceof SourceError)) return "unknown";
  // "refused" is said by the sync alone: it knows whether this sign-in ever worked.
  if (e.kind === "auth") return refusal(e.message) === 9407 ? "not_linked" : refusal(e.message) === 9450 ? "membership" : "signed_out";
  if (e.kind === "network") return "network";
  if (e.kind === "busy") return !/^nxapi /.test(e.message) ? "nintendo" : /\(HTTP 429\)/.test(e.message) ? "wait" : "nxapi";
  if (e.kind !== "upstream") return "unknown";
  const http = Number(/^SplatNet HTTP (\d{3})/.exec(e.message)?.[1] ?? 0);
  // 204: SplatNet knows nobody by this account, which has never played online.
  return http === 204 ? "unplayed" : http >= 500 || http === 429 ? "nintendo" : "changed";
}

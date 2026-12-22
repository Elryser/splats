// A page left open while SPLATS updates itself behind it (1.7.1): the screen given to OBS stays loaded for hours, the
// phone and the panel in OBS too. The engine writes its version in the address of the scripts (/v/1.7.1/js/…): each page
// knows the version it was made with, and loads itself again when the engine answers with another one.
export const versionIn = (url) => /\/v\/([^/]+)\//.exec(url)?.[1] ?? null;
/** The version this page was made with; null for files read on their own (the tests). */
export const BUILT = versionIn(import.meta.url);
export const outdated = (version, built = BUILT) => !!built && !!version && version !== built;

let asked = false;
/** Loads the page again when `version` (the engine's) is not its own. At most once every 5 seconds, whatever happens. */
export function keepFresh(version) {
  if (asked || !outdated(version)) return asked;
  asked = true;
  setTimeout(() => location.reload(), Math.max(0, 5000 - performance.now()));
  return true;
}

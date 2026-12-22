// The break screen (1.4): after a losing streak, 5 minutes that run from the alert, not from the moment the page is
// looked at. Pure, so it is tested (tests/ui_pause_test.ts); views/pause.js draws it.

/** The break of the "after a loss" figures (app/analyze/fatigue.ts): 5 minutes or more. */
export const PAUSE_S = 300;

/** Seconds left of the break started at `at` (ISO), from PAUSE_S down to 0. */
export const pauseLeft = (at, now = Date.now()) => Math.min(PAUSE_S, Math.max(0, Math.ceil(PAUSE_S - (now - Date.parse(at)) / 1000)));

/** The alert that opens the screen: the latest losing streak, its 5 minutes still running and not seen yet. */
export function pauseAlert(alerts, seenKey, now = Date.now()) {
  const a = alerts.find((x) => /^stoploss:[^:]+:streak:/.test(x.key));
  return a && a.key !== seenKey && pauseLeft(a.at, now) > 0 ? a : null;
}

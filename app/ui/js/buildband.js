// The band of builds under the XP curve (Builds, 1.3.20): which build was worn when, readable with any number of changes.

/** Colours for the most worn builds; every other build is grey. */
export const BAND_COLORS = ["#E5338C", "#22C4A0", "#8A7CF0", "#F0B43C", "#4FA3FF"];
export const BAND_GREY = "#5A5A63";

/**
 * Runs of matches with one build ({ from, to (exclusive), build }). A run shorter than minRun melts into the one
 * before (the first into the one after), then neighbours with the same build join.
 */
export function bandSegments(points, minRun = 5) {
  const runs = [];
  points.forEach((p, i) => {
    const last = runs[runs.length - 1];
    if (last && last.build === p.build) last.to = i + 1;
    else runs.push({ from: i, to: i + 1, build: p.build });
  });
  let changed = true;
  while (changed && runs.length > 1) {
    changed = false;
    const i = runs.findIndex((r) => r.to - r.from < minRun);
    if (i < 0) break;
    if (i > 0) runs[i - 1].to = runs[i].to;
    else runs[1].from = runs[0].from;
    runs.splice(i, 1);
    for (let k = runs.length - 1; k > 0; k--) {
      if (runs[k].build === runs[k - 1].build) {
        runs[k - 1].to = runs[k].to;
        runs.splice(k, 1);
      }
    }
    changed = true;
  }
  return runs;
}

/** build id → colour index for the max most worn builds of the points; the others are left out (grey). */
export function bandColors(points, max = BAND_COLORS.length) {
  const n = new Map();
  for (const p of points) if (p.build) n.set(p.build, (n.get(p.build) ?? 0) + 1);
  return new Map([...n].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]))).slice(0, max).map(([id], i) => [id, i]));
}

/** The points of a period: "season" (all), "month" (30 days to the last point) or "last" (the 100 latest). */
export function bandPeriod(points, period) {
  if (period === "last") return points.slice(-100);
  if (period === "month" && points.length) {
    const end = new Date(points[points.length - 1].at).getTime();
    return points.filter((p) => new Date(p.at).getTime() > end - 30 * 86400000);
  }
  return points;
}

/** XP won or lost over a run: its last point against the point before it (its first point for the first run). */
export function runXp(points, run) {
  const before = points[run.from - 1] ?? points[run.from];
  return Math.round((points[run.to - 1].xp - before.xp) * 10) / 10;
}

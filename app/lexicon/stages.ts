// The versus maps (1.7). splatoon3.ink names the maps of Salmon Run beside them: Big Run is played on maps of the same
// name, and "Multiple Sites" is not one. Only the id tells them apart.
import type { Repo } from "../db/repo.ts";
import type { Localizer } from "./localize.ts";

const kindOf = (id: string): string => {
  try {
    return /^(VsStage|CoopStage)--?\d+$/.exec(atob(id))?.[1] ?? "";
  } catch {
    return "";
  }
};
export const isVsStage = (id: string) => kindOf(id) === "VsStage";
export const isCoopStage = (id: string) => kindOf(id) === "CoopStage";

/** Every versus map, met or not, in the order of its name. */
export function stageList(repo: Repo, accountId: string, loc: Localizer): { id: string; name: string }[] {
  const met = new Map(repo.allMatches({ accountId }).map((m) => [m.stageId, m.stageName]));
  for (const id of loc.known("stage")) if (isVsStage(id) && !met.has(id)) met.set(id, id);
  return [...met].map(([id, name]) => ({ id, name: loc.name("stage", id, name) })).sort((a, b) => a.name.localeCompare(b.name, loc.lang));
}

/** A map of Salmon Run chosen before 1.7 stands for the versus map of the same name; null when there is none. */
export function versusTwin(loc: Localizer, id: string): string | null {
  if (!isCoopStage(id)) return id;
  const name = loc.name("stage", id, "");
  return name ? loc.known("stage").find((x) => isVsStage(x) && loc.name("stage", x, "") === name) ?? null : null;
}

// deno-lint-ignore no-explicit-any
type Json = any;
/** The large picture of every versus map, given with the rotations. */
export function stagePictures(schedules: Json): { id: string; url: string }[] {
  const nodes = schedules?.data?.vsStages?.nodes;
  return (Array.isArray(nodes) ? nodes : []).flatMap((n: Json) => (typeof n?.id === "string" && isVsStage(n.id) && typeof n.originalImage?.url === "string" ? [{ id: n.id, url: n.originalImage.url }] : []));
}

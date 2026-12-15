// 1.3.18: SPLATS' colours: black by default, the former purple in Settings > General. Remembered in the browser so
// the first page already has them; the engine's setting wins once it has answered.
export const THEMES = ["black", "purple"];

export function applyTheme(theme) {
  const v = THEMES.includes(theme) ? theme : "black";
  document.documentElement.dataset.theme = v;
  try {
    localStorage.setItem("splats.theme", v);
  } catch { /* storage unavailable: the engine's setting is applied at each start */ }
  return v;
}

export function earlyTheme() {
  try {
    document.documentElement.dataset.theme = localStorage.getItem("splats.theme") === "purple" ? "purple" : "black";
  } catch {
    document.documentElement.dataset.theme = "black";
  }
}

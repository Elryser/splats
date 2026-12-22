// SPLATS' colours: the background (1.3.18; black by default, five others in 1.6) and the pair of a win and a loss
// (1.6, one made for colour blindness). Remembered in the browser so the first page already has them; the engine's
// settings win once it has answered. The colours themselves: css/tokens.css.
export const THEMES = ["black", "oled", "purple", "night", "abyss", "wine"];
export const COLORS = ["lime", "mint", "safe"];

const setter = (name, all) => (value) => {
  const v = all.includes(value) ? value : all[0];
  document.documentElement.dataset[name] = v;
  try {
    localStorage.setItem(`splats.${name}`, v);
  } catch { /* storage unavailable: the engine's setting is applied at each start */ }
  return v;
};
export const applyTheme = setter("theme", THEMES);
export const applyColors = setter("colors", COLORS);

export function earlyTheme() {
  const read = (k) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  };
  applyTheme(read("splats.theme"));
  applyColors(read("splats.colors"));
}

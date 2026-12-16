import type { Theme } from "@jejak/shared/settings";

export const THEME_CACHE_KEY = "jejak.theme";

function cacheTheme(theme: Theme): void {
  try {
    localStorage.setItem(THEME_CACHE_KEY, theme);
  } catch {
    // Storage can be unavailable (private mode); the theme then only applies after load.
  }
}

export function applyTheme(theme: Theme): void {
  const root = document.documentElement;

  if (theme === "system") {
    root.removeAttribute("data-theme");
  } else {
    root.setAttribute("data-theme", theme);
  }

  cacheTheme(theme);
}

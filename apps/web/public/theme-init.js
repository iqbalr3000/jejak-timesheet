// Key must match THEME_CACHE_KEY in src/lib/theme.ts.
try {
  const theme = localStorage.getItem("jejak.theme");
  if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme;
} catch (_) {}

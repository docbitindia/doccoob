export type AppTheme = "light" | "dark";
const EVENT_NAME = "docbit-theme-change";

export function getAppTheme(): AppTheme {
  if (typeof window === "undefined") return "light";
  try {
    const stored = window.localStorage.getItem("docbit-theme");
    if (stored === "light" || stored === "dark") return stored;
  } catch { /* Use the default light theme when storage is blocked. */ }
  return "light";
}

export function applyAppTheme(theme: AppTheme): void {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
  const themeColor = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (themeColor) themeColor.content = theme === "dark" ? "#111820" : "#f7f8fa";
}

export function setAppTheme(theme: AppTheme): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem("docbit-theme", theme);
  } catch { /* The current page can still change themes without persistence. */ }
  applyAppTheme(theme);
  window.dispatchEvent(new Event(EVENT_NAME));
}

export function subscribeAppTheme(callback: () => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  window.addEventListener(EVENT_NAME, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(EVENT_NAME, callback);
    window.removeEventListener("storage", callback);
  };
}

/**
 * PWA install-prompt state, shared by the custom install banner.
 *
 * The `beforeinstallprompt` listeners are registered in `src/main.tsx`
 * BEFORE React mounts. Chrome dispatches the event a few milliseconds after
 * the page load event, so listeners attached later (for example inside a
 * component effect that runs after an await) can miss it entirely.
 */

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export interface InstallState {
  /** The captured install event, or null when Chrome has not offered one (yet). */
  event: BeforeInstallPromptEvent | null;
  /** True when DocBit already runs as an installed app. The banner never shows then. */
  installed: boolean;
  /** True only when a fresh prompt exists, the app is not installed, and the user has not dismissed the banner in the last 14 days. */
  showBanner: boolean;
}

const DISMISS_KEY = "docbit-install-dismissed-at";
const DISMISS_TTL_MS = 14 * 24 * 60 * 60 * 1000;

let deferredEvent: BeforeInstallPromptEvent | null = null;
let installed = false;
let snapshot: InstallState = { event: null, installed: false, showBanner: false };
const listeners = new Set<() => void>();

function detectInstalled(): boolean {
  const standalone = window.matchMedia?.("(display-mode: standalone)").matches
    || window.matchMedia?.("(display-mode: minimal-ui)").matches;
  // iOS Safari has no beforeinstallprompt; it sets navigator.standalone instead.
  const iosStandalone = (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  return Boolean(standalone || iosStandalone);
}

/** Storage is optional: private browsing and hardened browser settings may deny it. */
function readDismissedAt(): number {
  try {
    return Number(window.localStorage.getItem(DISMISS_KEY) ?? 0);
  } catch {
    return 0;
  }
}

function writeDismissedAt(timestamp: number): void {
  try {
    window.localStorage.setItem(DISMISS_KEY, String(timestamp));
  } catch {
    // The banner can still be dismissed for the current render/session.
  }
}

function clearDismissedAt(): void {
  try {
    window.localStorage.removeItem(DISMISS_KEY);
  } catch {
    // Storage may be disabled; installed state still suppresses the banner.
  }
}

function dismissedRecently(): boolean {
  const dismissedAt = readDismissedAt();
  return Number.isFinite(dismissedAt) && dismissedAt > 0 && Date.now() - dismissedAt < DISMISS_TTL_MS;
}

function recompute(): void {
  snapshot = {
    event: deferredEvent,
    installed,
    // "Only if not installed": Chrome only fires the event when the app is
    // installable, and detectInstalled() covers sessions opened in standalone.
    showBanner: deferredEvent !== null && !installed && !dismissedRecently(),
  };
  listeners.forEach((listener) => listener());
}

/** Registers the install listeners exactly once. Call it before createRoot(). */
export function captureInstallPrompt(): void {
  installed = detectInstalled();
  recompute();

  window.addEventListener("beforeinstallprompt", (event) => {
    // Suppress Chrome's automatic mini-infobar; the custom banner replaces it.
    event.preventDefault();
    deferredEvent = event as BeforeInstallPromptEvent;
    recompute();
  });

  window.addEventListener("appinstalled", () => {
    deferredEvent = null;
    installed = true;
    clearDismissedAt();
    recompute();
  });

  // Leaving standalone (uninstall) must re-arm the banner on the next event.
  window.matchMedia?.("(display-mode: standalone)").addEventListener?.("change", () => {
    installed = detectInstalled();
    recompute();
  });
}

export function subscribeInstallState(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Stable snapshot reference for useSyncExternalStore on the client. */
export function getInstallSnapshot(): InstallState {
  return snapshot;
}

/**
 * Server-rendered pages cannot access the browser install event or storage.
 * Keep the banner hidden during SSR/prerender; the client subscription will
 * reveal it after hydration if Chrome has supplied a valid install prompt.
 */
const SERVER_INSTALL_SNAPSHOT: InstallState = Object.freeze({
  event: null,
  installed: false,
  showBanner: false,
});

export function getServerInstallSnapshot(): InstallState {
  return SERVER_INSTALL_SNAPSHOT;
}

/**
 * Shows the browser install dialog from a user gesture. Returns the outcome;
 * "accepted" is followed by an appinstalled event.
 */
export async function runInstallPrompt(): Promise<"accepted" | "dismissed" | "unavailable"> {
  const event = deferredEvent;
  if (!event) return "unavailable";
  deferredEvent = null;
  recompute();
  try {
    await event.prompt(); // must be called: prevents the "Banner not shown" warning
    return (await event.userChoice).outcome;
  } catch {
    return "dismissed";
  }
}

/** Hides the current banner; storage persists the 14-day dismissal when available. */
export function dismissInstallBanner(): void {
  writeDismissedAt(Date.now());
  // Keep dismissal effective for this page even if storage is unavailable.
  deferredEvent = null;
  recompute();
}

import { useState, useSyncExternalStore } from "react";
import { Download, X } from "lucide-react";

import {
  dismissInstallBanner,
  getInstallSnapshot,
  getServerInstallSnapshot,
  runInstallPrompt,
  subscribeInstallState,
} from "@/lib/install-prompt";

/**
 * Custom PWA install banner. Renders ONLY when the app is not installed
 * (Chrome fired beforeinstallprompt and the session is not standalone) and
 * the user has not dismissed it within the last 14 days. Tapping Install
 * calls prompt() from the user gesture, which is what Chrome requires —
 * this is the call whose absence produces the
 * "Banner not shown: beforeinstallpromptevent.preventDefault() called" warning.
 */
export function InstallBanner() {
  const state = useSyncExternalStore(
    subscribeInstallState,
    getInstallSnapshot,
    getServerInstallSnapshot,
  );
  const [busy, setBusy] = useState(false);

  if (!state.showBanner || !state.event) return null;

  const install = async () => {
    setBusy(true);
    try {
      // Consumes the stored event: prompt() runs here, inside the click gesture.
      await runInstallPrompt();
    } finally {
      setBusy(false);
    }
    // On "accepted" the appinstalled listener clears the state; on "dismissed"
    // the banner simply disappears because the event is consumed.
  };

  return (
    <aside
      role="dialog"
      aria-label="Install DocBit"
      className="fixed inset-x-2 bottom-[calc(0.375rem+env(safe-area-inset-bottom,0px))] z-[100] flex items-center gap-2 rounded-xl border border-border bg-card p-2.5 shadow-xl lg:inset-x-auto lg:bottom-5 lg:right-5 lg:w-96 lg:flex-col lg:items-start lg:gap-3 lg:rounded-2xl lg:p-4 lg:shadow-2xl"
    >
      <div className="flex min-w-0 flex-1 items-center gap-2 lg:items-start lg:gap-3">
        <img
          src="/docbit-brand/docbit-transparent-icon-192.png"
          alt=""
          width={40}
          height={40}
          decoding="async"
          className="size-8 shrink-0 rounded-lg lg:size-10 lg:rounded-xl"
        />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold leading-4 text-foreground lg:text-base lg:leading-normal">Install DocBit</p>
          <p className="mt-0.5 text-[11px] leading-4 text-muted-foreground lg:text-sm lg:leading-normal">
            <span className="lg:hidden">Add to your home screen.</span>
            <span className="hidden lg:inline">Add a desktop shortcut for a seamless, app-like experience.</span>
          </p>
        </div>
        <button
          type="button"
          aria-label="Dismiss install suggestion"
          onClick={dismissInstallBanner}
          className="grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted lg:size-8"
        >
          <X className="size-4" />
        </button>
      </div>
      <button
        type="button"
        onClick={() => void install()}
        disabled={busy}
        className="flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-primary px-2.5 text-xs font-semibold text-primary-foreground disabled:opacity-60 lg:mt-3 lg:h-10 lg:w-full lg:gap-2 lg:rounded-xl lg:px-3 lg:text-sm"
      >
        <Download className="size-4" aria-hidden="true" />
        <span className="lg:hidden">{busy ? "Opening…" : "Install"}</span>
        <span className="hidden lg:inline">{busy ? "Opening installer…" : "Install app"}</span>
      </button>
    </aside>
  );
}

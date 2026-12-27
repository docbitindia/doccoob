import {
  FileSpreadsheet,
  Loader2,
  Menu as MenuIcon,
  Upload,
  X,
} from "lucide-react";
import { lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore, type DragEvent } from "react";

import { Button } from "@/components/ui/button";
import { InstallBanner } from "@/components/studio/install-banner";
import { MAX_UPLOAD_LABEL } from "@/lib/docbit/limits.ts";
import { cn } from "@/lib/utils";

import { ThemeToggle } from "./theme-toggle-button";
import { HomeBusinessSections } from "./home-business-sections";
import { HeroBackdrop, HeroHeadline, HeroVisual } from "./hero-visual";
import { PublicFooter } from "./public-footer";
import { BetaNotice } from "./beta-notice";
import { navigateToPage, type StaticPage } from "./static-page-nav";
import { currentPath, navigate, parseRoute, subscribeRoute, workspacePath, workspaceSlug } from "@/lib/app-router";
import { usePageSeo } from "@/lib/page-seo";

type StudioStoreModule = typeof import("@/store/studio");
let studioStorePromise: Promise<StudioStoreModule> | null = null;
function loadStudioStore(): Promise<StudioStoreModule> {
  return (studioStorePromise ??= import("@/store/studio"));
}
function warmStudioChunks() {
  void loadStudioStore();
  void import("./studio-workspace");
}

const Studio = lazy(() => import("./studio-workspace").then((m) => ({ default: m.Studio })));
const AboutPage = lazy(() => import("./static-pages").then((m) => ({ default: m.AboutPage })));
const FeaturesPage = lazy(() => import("./static-pages").then((m) => ({ default: m.FeaturesPage })));
const TermsPage = lazy(() => import("./static-pages").then((m) => ({ default: m.TermsPage })));
const PrivacyPage = lazy(() => import("./static-pages").then((m) => ({ default: m.PrivacyPage })));
const FeedbackPage = lazy(() => import("./static-pages").then((m) => ({ default: m.FeedbackPage })));

const ACCEPT = ".csv,.tsv,.xlsx,.xls,.xlsm,.json,text/csv,application/json";

export function DocBitApp({ initialPath = "/" }: { initialPath?: string }) {
  const pathname = useSyncExternalStore(subscribeRoute, currentPath, () => initialPath);
  usePageSeo(pathname);
  const route = parseRoute(pathname);
  const [studioBridge, setStudioBridge] = useState<{ phase: "desk" | "studio"; fileName: string | null }>({
    phase: "desk",
    fileName: null,
  });
  const wasStudio = useRef(false);
  const studioAttachedRef = useRef(false);
  const studioUnsubRef = useRef<(() => void) | null>(null);

  useEffect(() => () => {
    studioUnsubRef.current?.();
    studioUnsubRef.current = null;
  }, []);

  const attachStudioListener = () => {
    if (studioAttachedRef.current) return;
    studioAttachedRef.current = true;
    void loadStudioStore().then(({ useStudio }) => {
      const sync = () => {
        const s = useStudio.getState();
        const nextFileName = s.dataset ? s.dataset.meta.fileName : null;
        setStudioBridge((prev) =>
          prev.phase === s.phase && prev.fileName === nextFileName
            ? prev
            : { phase: s.phase, fileName: nextFileName },
        );
      };
      sync();
      studioUnsubRef.current = useStudio.subscribe(sync);
    });
  };

  useEffect(() => {
    if (studioBridge.phase !== "studio" || !studioBridge.fileName) {
      wasStudio.current = false;
      return;
    }
    const enteredStudio = !wasStudio.current;
    wasStudio.current = true;
    if (route.kind === "workspace") {
      const canonical = workspacePath(studioBridge.fileName, route.slug === workspaceSlug(studioBridge.fileName) ? route.page : "edit");
      if (pathname !== canonical) navigate(canonical, { replace: true });
    } else if (route.kind === "home" && enteredStudio) {
      navigate(workspacePath(studioBridge.fileName, "edit"));
    }
  }, [pathname, studioBridge, route]);

  // A file dropped outside the drop zone must never navigate the tab away.
  useEffect(() => {
    const stop = (event: globalThis.DragEvent) => event.preventDefault();
    window.addEventListener("dragover", stop);
    window.addEventListener("drop", stop);
    return () => {
      window.removeEventListener("dragover", stop);
      window.removeEventListener("drop", stop);
    };
  }, []);

  if (route.kind === "home" || route.kind === "static" || studioBridge.phase === "desk" || !studioBridge.fileName) {
    return <Desk initialPath={initialPath} onStudioReady={attachStudioListener} />;
  }
  return (
    <Suspense
      fallback={
        <div role="status" className="flex h-dvh items-center justify-center bg-background p-6 text-sm text-muted-foreground">
          Loading workspace…
        </div>
      }
    >
      <Studio />
    </Suspense>
  );
}

function Desk({
  initialPath = "/",
  onStudioReady,
}: {
  initialPath?: string;
  onStudioReady: () => void;
}) {
  const [busy, setBusy] = useState<"read" | null>(null);
  const [loadingFile, setLoadingFile] = useState<{ name: string; stage: string } | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mobileMenuButtonRef = useRef<HTMLButtonElement>(null);
  const mobileMenuRef = useRef<HTMLElement>(null);

  const pathname = useSyncExternalStore(subscribeRoute, currentPath, () => initialPath);
  const route = parseRoute(pathname);
  const page: StaticPage | null = route.kind === "static" && route.page !== "plans" ? route.page ?? null : null;
  useEffect(() => {
    if (route.kind === "static" && route.page === "plans") navigateToPage(null);
    window.scrollTo({ top: 0 });
  }, [pathname, route.kind, route]);
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const close = (event: globalThis.PointerEvent) => {
      const target = event.target as Node;
      if (!mobileMenuRef.current?.contains(target) && !mobileMenuButtonRef.current?.contains(target)) setMobileMenuOpen(false);
    };
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") { setMobileMenuOpen(false); mobileMenuButtonRef.current?.focus(); } };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", key); };
  }, [mobileMenuOpen]);

  async function take(file: File | undefined) {
    if (!file || busy) return;
    setBusy("read");
    setLoadingFile({ name: file.name, stage: "Preparing importer…" });
    setImportError(null);
    try {
      const { useStudio } = await loadStudioStore();
      onStudioReady();
      setLoadingFile({ name: file.name, stage: "Processing file in browser…" });
      const previousId = useStudio.getState().workspaceId;
      await useStudio.getState().importFile(file);
      const state = useStudio.getState();
      setImportError(state.importError);
      if (state.workspaceId !== previousId && state.dataset && state.phase === "studio") {
        setLoadingFile({ name: file.name, stage: "Opening workspace…" });
        navigate(workspacePath(state.dataset.meta.fileName, "edit"));
      }
    } finally {
      setBusy(null);
      setLoadingFile(null);
    }
  }

  async function startBlankTable() {
    if (busy) return;
    setBusy("read");
    setLoadingFile({ name: "Blank table", stage: "Opening workspace…" });
    setImportError(null);
    try {
      const { useStudio } = await loadStudioStore();
      onStudioReady();
      useStudio.getState().createBlankDataset();
      const state = useStudio.getState();
      if (state.dataset && state.phase === "studio") navigate(workspacePath(state.dataset.meta.fileName, "edit"));
    } finally {
      setBusy(null);
      setLoadingFile(null);
    }
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    setOver(false);
    void take(event.dataTransfer.files?.[0]);
  }

  const onBackHome = () => { navigateToPage(null); setMobileMenuOpen(false); };
  const goPage = (next: StaticPage) => { navigateToPage(next); setMobileMenuOpen(false); };
  const showAmbientBg = !page || page === "about" || page === "features" || page === "privacy" || page === "terms";

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="workspace-header marketing-nav relative pt-safe px-safe z-20 shrink-0 border-b border-border bg-background">
        <div className="flex min-h-14 min-w-0 items-center gap-2 px-3 py-2 sm:gap-3 sm:px-4">
          <button type="button" onClick={onBackHome} className="home-header-brand" aria-label="DocBit home">
            <picture>
              <source srcSet="/docbit-brand/docbit-logo-transparent.webp" type="image/webp" />
              <img
                src="/docbit-brand/docbit-logo-transparent.png"
                alt="DocBit"
                width={84}
                height={28}
                decoding="async"
                fetchPriority="high"
                className="desk-wordmark h-7 w-auto max-w-28 object-contain object-left"
                draggable={false}
              />
            </picture>
          </button>
          <div className="ml-auto flex items-center gap-2">
            <nav className="hidden items-center gap-5 text-sm text-muted-foreground md:flex" aria-label="Main navigation">
              <a href="/about" onClick={(event) => { if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) { event.preventDefault(); goPage("about"); } }} className={cn("whitespace-nowrap shrink-0 hover:text-foreground", page === "about" && "text-foreground font-medium")}>About</a>
              <a href="/features" onClick={(event) => { if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) { event.preventDefault(); goPage("features"); } }} className={cn("whitespace-nowrap shrink-0 hover:text-foreground", page === "features" && "text-foreground font-medium")}>Features</a>
              <a href="/feedback" onClick={(event) => { if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) { event.preventDefault(); goPage("feedback"); } }} className={cn("whitespace-nowrap shrink-0 hover:text-foreground", page === "feedback" && "text-foreground font-medium")}>Feedback</a>
            </nav>
            <ThemeToggle className="workspace-header-theme" />
            <button ref={mobileMenuButtonRef} type="button" className="workspace-header-icon home-mobile-menu md:hidden" aria-controls="docbit-mobile-navigation" aria-label={mobileMenuOpen ? "Close menu" : "Open menu"} aria-expanded={mobileMenuOpen} onClick={() => setMobileMenuOpen((open) => !open)}>
              {mobileMenuOpen ? <X className="size-4"/> : <MenuIcon className="size-4"/>}
            </button>
          </div>
        </div>
      </header>
      <main className={cn("public-page-container mx-auto flex min-h-0 w-full flex-1 flex-col", page ? "max-w-none px-4 pt-4 pb-[max(2rem,env(safe-area-inset-bottom))] sm:px-7 sm:pt-6 lg:px-10" : "max-w-none px-0 pt-0 pb-0")}>
        {mobileMenuOpen ? (
          <nav ref={mobileMenuRef} id="docbit-mobile-navigation" className="fixed right-3 top-[calc(3.5rem+env(safe-area-inset-top))] z-50 flex w-52 flex-col gap-1 rounded-xl border border-border bg-popover p-2 text-sm text-popover-foreground shadow-xl ring-1 ring-black/5 md:hidden" aria-label="Mobile navigation">
            <a href="/about" onClick={(event) => { if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) { event.preventDefault(); goPage("about"); } }} className={cn("rounded-lg px-3 py-2.5 text-left hover:bg-muted", page === "about" && "bg-muted font-medium text-foreground")}>About</a>
            <a href="/features" onClick={(event) => { if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) { event.preventDefault(); goPage("features"); } }} className={cn("rounded-lg px-3 py-2.5 text-left hover:bg-muted", page === "features" && "bg-muted font-medium text-foreground")}>Features</a>
            <a href="/feedback" onClick={(event) => { if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) { event.preventDefault(); goPage("feedback"); } }} className={cn("rounded-lg px-3 py-2.5 text-left hover:bg-muted", page === "feedback" && "bg-muted font-medium text-foreground")}>Feedback</a>
          </nav>
        ) : null}
        <div className={cn("flex min-w-0 flex-1 flex-col", page ? (showAmbientBg ? "relative isolate overflow-x-clip bg-transparent" : "overflow-x-clip") : "home-main-content relative isolate w-full pb-[max(2rem,env(safe-area-inset-bottom))]")}>
          {showAmbientBg ? (
            <div className="home-fixed-bg" aria-hidden="true">
              <HeroBackdrop />
            </div>
          ) : null}
          {page ? (
            <Suspense fallback={<p role="status" className="p-6 text-sm text-muted-foreground">Loading page…</p>}>
              {page === "about" ? <AboutPage onBack={onBackHome} />
                : page === "features" ? <FeaturesPage onBack={onBackHome} />
                : page === "terms" ? <TermsPage onBack={onBackHome} />
                : page === "privacy" ? <PrivacyPage onBack={onBackHome} />
                : page === "feedback" ? <FeedbackPage onBack={onBackHome} />
                : null}
            </Suspense>
          ) : (
            <>
              {route.kind === "home" ? (
                <div className="mx-auto w-full max-w-6xl px-4 sm:px-7 lg:px-10">
                  <InstallBanner />
                </div>
              ) : null}
              <div className="marketing-hero">
                <div className="home-hero-panel marketing-hero-grid mx-auto grid w-full max-w-6xl items-center">
                  <section className="hero-copy w-full text-center lg:text-left">
                    <p className="hero-badge inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[.13em] text-ring"><span className="hero-badge-dot size-1.5 rounded-full bg-emerald-500"/>Beta version</p>
                    <h1 className="mt-5 text-[2.4rem] font-semibold leading-[1.02] tracking-[-.045em] text-foreground sm:text-5xl lg:max-w-[15ch] lg:text-6xl">
                      <HeroHeadline />
                    </h1>
                    <p className="hero-sub mx-auto mt-4 max-w-lg text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7 lg:mx-0">
                      Edit your data, organize your records, and generate a polished PDF report.
                    </p>
                    <section
                      id="start"
                      aria-label="Upload data file"
                      className={cn("hero-upload-actions hero-rise-4", over && "is-drag-over")}
                      onPointerEnter={warmStudioChunks}
                      onFocus={warmStudioChunks}
                      onDragEnter={(event) => { event.preventDefault(); setOver(true); warmStudioChunks(); }}
                      onDragOver={(event) => { event.preventDefault(); setOver(true); }}
                      onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false); }}
                      onDrop={onDrop}
                    >
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        <Button className="min-h-11 w-full max-w-xs sm:w-auto" onClick={() => inputRef.current?.click()} disabled={busy === "read"}>
                          {busy === "read" ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Upload className="size-4" aria-hidden="true" />}
                          {busy === "read" ? "Processing…" : "Choose file"}
                        </Button>
                        <Button variant="outline" className="min-h-11 w-full max-w-xs sm:w-auto" onClick={() => void startBlankTable()} disabled={busy === "read"}>
                          <FileSpreadsheet className="size-4" />
                          Start Blank
                        </Button>
                      </div>
                      <input
                        ref={inputRef}
                        type="file"
                        accept={ACCEPT}
                        className="sr-only"
                        aria-label="Choose a data file"
                        onChange={(event) => { void take(event.target.files?.[0]); event.target.value = ""; }}
                      />
                      {busy === "read" && loadingFile ? (
                        <div
                          role="status"
                          aria-live="polite"
                          className="mx-auto mt-3.5 w-full max-w-md rounded-xl border border-border bg-card/95 px-3.5 py-2.5 text-left shadow-sm backdrop-blur-sm"
                        >
                          <div className="flex items-center justify-between gap-2.5">
                            <div className="flex min-w-0 items-center gap-2">
                              <Loader2 className="size-3.5 shrink-0 animate-spin text-primary" aria-hidden="true" />
                              <span className="truncate text-xs font-semibold text-foreground">{loadingFile.name}</span>
                            </div>
                            <span className="shrink-0 text-[11px] font-medium text-ring">{loadingFile.stage}</span>
                          </div>
                          <div
                            role="progressbar"
                            aria-label={`Loading ${loadingFile.name}`}
                            aria-valuetext={loadingFile.stage}
                            className="docbit-indeterminate-track mt-2 h-1.5 w-full overflow-hidden rounded-full"
                          >
                            <div className="docbit-indeterminate-bar h-full rounded-full" />
                          </div>
                        </div>
                      ) : (
                        <p className="mt-3 text-xs text-muted-foreground">Or drop a file here · Excel, CSV, TSV or JSON · Up to {MAX_UPLOAD_LABEL}</p>
                      )}
                      {importError ? (
                        <p role="alert" className="mx-auto mt-3 max-w-xl rounded-lg bg-destructive/10 px-3 py-2.5 text-left text-sm text-destructive">
                          {importError}
                        </p>
                      ) : null}
                    </section>
                  </section>
                  <section className="hero-visual-section" aria-label="How DocBit transforms data into a PDF report">
                    <HeroVisual />
                  </section>
                </div>
              </div>

              <HomeBusinessSections />
              <div className="mx-auto w-full max-w-6xl px-4 sm:px-7 lg:px-10">
                <PublicFooter />
                <BetaNotice />
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}

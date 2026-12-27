import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";

/**
 * Shared mobile bottom sheet.
 *
 * Behaviour contract:
 * - Starts directly from the bottom of the screen (bottom: 0) and sits above
 *   the mobile navigation bar (z-60) so the backdrop and sheet hide it behind.
 * - Swipe-to-close works ONLY from the drag handle; scrolling the content
 *   never dismisses the sheet.
 * - Smooth transition with a sensible dismiss threshold and snap-back.
 * - Respects the safe-area insets.
 */

const DISMISS_THRESHOLD = 96;

export function BottomSheet({ open, onOpenChange, title, subtitle, headerHint, children, footer, initialHeight = "82dvh", cellEditor = false }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  subtitle?: string;
  headerHint?: string;
  children: ReactNode;
  footer?: ReactNode;
  initialHeight?: string;
  cellEditor?: boolean;
}) {
  const [dragOffset, setDragOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const dragStart = useRef<number | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const overlayHistoryRef = useRef(false);
  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;

  const resetDrag = useCallback(() => {
    dragStart.current = null;
    setDragging(false);
    setDragOffset(0);
  }, []);

  // Escape closes; drag state resets when the sheet closes.
  useEffect(() => {
    if (!open) resetDrag();
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onOpenChange(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange, resetDrag]);

  // Android/browser Back closes the active sheet before leaving its route.
  useEffect(() => {
    if (!open) return;
    window.history.pushState({ docbitOverlay: "bottom-sheet" }, "", window.location.href);
    overlayHistoryRef.current = true;
    const closeOnBack = () => { overlayHistoryRef.current = false; onOpenChangeRef.current(false); };
    window.addEventListener("popstate", closeOnBack);
    return () => {
      window.removeEventListener("popstate", closeOnBack);
      if (overlayHistoryRef.current && window.history.state?.docbitOverlay === "bottom-sheet") {
        overlayHistoryRef.current = false;
        window.history.back();
      }
    };
  }, [open]);

  if (!open) return null;

  function onHandlePointerDown(event: React.PointerEvent<HTMLDivElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    dragStart.current = event.clientY;
    setDragging(true);
  }
  function onHandlePointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (dragStart.current === null) return;
    const delta = Math.max(0, event.clientY - dragStart.current);
    setDragOffset(delta);
  }
  function onHandlePointerUp(event: React.PointerEvent<HTMLDivElement>) {
    if (dragStart.current === null) return;
    const delta = Math.max(0, event.clientY - dragStart.current);
    event.currentTarget.releasePointerCapture(event.pointerId);
    dragStart.current = null;
    setDragging(false);
    if (delta > DISMISS_THRESHOLD) {
      setDragOffset(0);
      onOpenChange(false);
    } else {
      // Snap back smoothly.
      setDragOffset(0);
    }
  }

  return (
    <div className="fixed inset-0 z-[75]" role="dialog" aria-modal="true" aria-label={title} data-cell-editor-surface={cellEditor ? "" : undefined}>
      {/* Dimmed backdrop covers the full viewport, including the bottom navigation bar behind it. */}
      <button
        type="button"
        aria-label="Close sheet"
        tabIndex={-1}
        className="fade-in absolute inset-0 w-full bg-slate-950/40 backdrop-blur-[2px]"
        onClick={() => onOpenChange(false)}
      />
      <div
        className="sheet-in docbit-sheet-above-nav absolute inset-x-0 bottom-0 mx-auto flex max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-b-0 border-border bg-card shadow-2xl outline-none"
        style={{
          maxHeight: `min(${initialHeight}, calc(100dvh - 1rem))`,
          transform: dragging ? `translateY(${dragOffset}px)` : undefined,
          transition: dragging ? "none" : "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)",
        }}
      >
        {/* Drag handle: the only surface that dismisses via swipe. */}
        <div
          data-testid="sheet-drag-handle"
          onPointerDown={onHandlePointerDown}
          onPointerMove={onHandlePointerMove}
          onPointerUp={onHandlePointerUp}
          onPointerCancel={onHandlePointerUp}
          className="docbit-sheet-header flex touch-none justify-center pt-2 pb-1"
          aria-hidden="true"
        >
          <span className="h-1 w-9 cursor-grab rounded-full bg-border active:cursor-grabbing" />
        </div>
        {/* Tight heading/subheading block shared by every sheet. */}
        <div className="docbit-sheet-header flex shrink-0 items-center justify-between gap-3 border-b border-border px-4 pb-3">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold leading-5 text-foreground">{title}</h2>
            {subtitle ? <p className="mt-0.5 truncate text-xs leading-4 text-muted-foreground">{subtitle}</p> : null}
          </div>
          {headerHint ? (
            <span className="shrink-0 whitespace-nowrap text-[11px] font-medium text-white/85">
              {headerHint}
            </span>
          ) : (
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              aria-label={`Close ${title}`}
              className="grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-muted"
            >
              <X size={18} />
            </button>
          )}
        </div>
        <div ref={contentRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {children}
        </div>
        {footer ? (
          <div className="flex shrink-0 gap-2 border-t border-border bg-card p-4 pb-[max(1rem,env(safe-area-inset-bottom,0px))]">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}

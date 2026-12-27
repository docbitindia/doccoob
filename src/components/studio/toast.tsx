import { AlertCircle, CheckCircle2, Info, X, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";

export type ToastKind = "success" | "error" | "info";
export type ToastInput = { message: string; hint?: string; kind?: ToastKind };
type ToastItem = ToastInput & { id: number };
const EVENT_NAME = "docbit:toast";
let nextToastId = 0;

export function showToast(input: string | ToastInput, kind: ToastKind = "success", hint?: string) {
  if (typeof window === "undefined") return;
  const detail: ToastInput = typeof input === "string" ? { message: input, kind, hint } : input;
  window.dispatchEvent(new CustomEvent<ToastInput>(EVENT_NAME, { detail }));
}

export function ToastViewport() {
  const [items, setItems] = useState<ToastItem[]>([]);
  useEffect(() => {
    const receive = (event: Event) => {
      const detail = (event as CustomEvent<ToastInput>).detail;
      if (!detail?.message) return;
      const item = { ...detail, id: ++nextToastId };
      setItems((current) => [...current.slice(-3), item]);
      window.setTimeout(() => setItems((current) => current.filter((entry) => entry.id !== item.id)), 4800);
    };
    window.addEventListener(EVENT_NAME, receive);
    return () => window.removeEventListener(EVENT_NAME, receive);
  }, []);

  return (
    <div aria-live="polite" aria-relevant="additions" className="pointer-events-none fixed inset-x-0 bottom-20 z-[100] lg:bottom-5 flex flex-col items-center gap-2 px-3 pb-safe">
      {items.map((item) => {
        const Icon: LucideIcon = item.kind === "error" ? AlertCircle : item.kind === "info" ? Info : CheckCircle2;
        const tone = item.kind === "error" ? "text-destructive" : item.kind === "info" ? "text-muted-foreground" : "text-emerald-600 dark:text-emerald-400";
        return (
          <div key={item.id} role={item.kind === "error" ? "alert" : "status"} className="docbit-toast pointer-events-auto flex w-full max-w-sm items-start gap-2.5 rounded-xl border border-border bg-card px-3.5 py-3 text-sm text-foreground shadow-panel">
            <Icon className={`mt-0.5 size-4 shrink-0 ${tone}`} aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold leading-5">{item.message}</p>
              {item.hint ? <p className="mt-0.5 text-xs leading-4 text-muted-foreground">{item.hint}</p> : null}
            </div>
            <button type="button" aria-label="Dismiss notification" onClick={() => setItems((current) => current.filter((entry) => entry.id !== item.id))} className="-mr-1 -mt-1 grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground">
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

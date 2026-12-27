import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";

const MONTHS = Array.from({ length: 12 }, (_, month) => new Date(2024, month, 1).toLocaleString("en", { month: "long" }));
const DAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

function isoDate(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function parseDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return isoDate(date) === value ? date : null;
}

export function DatePicker({ value, onChange, label }: { value: string; onChange: (value: string) => void; label: string }) {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => new Date());
  const [position, setPosition] = useState({ left: 0, top: 0, width: 300 });
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const today = isoDate(new Date());
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const offset = (new Date(year, monthIndex, 1).getDay() + 6) % 7;
  const count = new Date(year, monthIndex + 1, 0).getDate();

  useEffect(() => {
    if (!open) return;
    function place() {
      const rect = trigger.current?.getBoundingClientRect();
      if (!rect) return;
      const width = Math.min(304, window.innerWidth - 16);
      const height = panel.current?.offsetHeight ?? 330;
      const below = window.innerHeight - rect.bottom;
      setPosition({ width, left: Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)), top: below >= height + 8 ? rect.bottom + 4 : Math.max(8, rect.top - height - 4) });
    }
    function outside(event: PointerEvent) {
      if (!trigger.current?.contains(event.target as Node) && !panel.current?.contains(event.target as Node)) setOpen(false);
    }
    function keyDown(event: KeyboardEvent) {
      if (event.key === "Escape") { setOpen(false); trigger.current?.focus(); }
    }
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", keyDown);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", keyDown);
    };
  }, [open, monthIndex, year]);

  function choose(date: string) {
    onChange(date);
    setOpen(false);
    trigger.current?.focus();
  }

  const currentYear = new Date().getFullYear();
  const firstYear = Math.min(currentYear - 100, year);
  const lastYear = Math.max(currentYear + 20, year);
  return <>
    <button ref={trigger} type="button" aria-label={label} aria-haspopup="dialog" aria-expanded={open} onClick={() => {
      if (!open) setMonth(parseDate(value) ?? new Date());
      setOpen((state) => !state);
    }} className="flex h-10 w-full items-center justify-between gap-3 rounded-lg border border-input bg-card px-3 text-left text-sm shadow-sm hover:border-muted-foreground/50 focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/25 pointer-coarse:h-11">
      <span className={value ? "text-foreground" : "text-muted-foreground"}>{parseDate(value)?.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) ?? "Choose a date"}</span>
      <CalendarDays className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    </button>
    {open ? createPortal(<div ref={panel} role="dialog" aria-label={`${label} calendar`} style={{ position: "fixed", ...position, maxHeight: "calc(100dvh - 16px)", zIndex: 75 }} className="overflow-y-auto rounded-2xl border border-border bg-popover p-3 text-popover-foreground shadow-xl">
      <div className="mb-3 flex items-center gap-1">
        <button type="button" aria-label="Previous month" onClick={() => setMonth(new Date(year, monthIndex - 1, 1))} className="grid size-8 shrink-0 place-items-center rounded-lg hover:bg-muted"><ChevronLeft className="size-4"/></button>
        <select aria-label="Month" value={monthIndex} onChange={(event) => setMonth(new Date(year, Number(event.target.value), 1))} className="min-w-0 flex-1 rounded-lg bg-muted px-1 py-1.5 text-sm font-medium">{MONTHS.map((name, index) => <option key={name} value={index}>{name}</option>)}</select>
        <select aria-label="Year" value={year} onChange={(event) => setMonth(new Date(Number(event.target.value), monthIndex, 1))} className="rounded-lg bg-muted px-1 py-1.5 text-sm font-medium">{Array.from({ length: lastYear - firstYear + 1 }, (_, index) => firstYear + index).map((item) => <option key={item} value={item}>{item}</option>)}</select>
        <button type="button" aria-label="Next month" onClick={() => setMonth(new Date(year, monthIndex + 1, 1))} className="grid size-8 shrink-0 place-items-center rounded-lg hover:bg-muted"><ChevronRight className="size-4"/></button>
      </div>
      <div className="grid grid-cols-7 gap-0.5 text-center">
        {DAYS.map((day) => <span key={day} className="py-1 text-xs font-medium text-muted-foreground">{day}</span>)}
        {Array.from({ length: offset }, (_, index) => <span key={`empty-${index}`} />)}
        {Array.from({ length: count }, (_, index) => {
          const date = isoDate(new Date(year, monthIndex, index + 1));
          return <button key={date} type="button" aria-label={date} aria-pressed={value === date} onClick={() => choose(date)} className={`grid aspect-square place-items-center rounded-lg text-sm tabular-nums ${value === date ? "bg-primary font-semibold text-primary-foreground" : date === today ? "bg-accent font-semibold text-accent-foreground" : "hover:bg-muted"}`}>{index + 1}</button>;
        })}
      </div>
      <div className="mt-3 flex justify-between border-t border-border pt-2">
        <button type="button" onClick={() => choose("")} className="rounded-lg px-2 py-1.5 text-xs font-medium text-muted-foreground hover:bg-muted">Clear</button>
        <button type="button" onClick={() => choose(today)} className="rounded-lg px-2 py-1.5 text-xs font-semibold text-primary hover:bg-muted">Today</button>
      </div>
    </div>, document.body) : null}
  </>;
}

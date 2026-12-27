import * as Dialog from "@radix-ui/react-dialog";
import * as Menu from "@radix-ui/react-dropdown-menu";
import * as Switch from "@radix-ui/react-switch";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Download, Search } from "lucide-react";
import { Children, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes, useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";
import { Button } from "./button";
export { Button };

const fieldClass =
  "h-10 w-full rounded-lg border border-input bg-card px-3 text-sm text-foreground shadow-sm placeholder:text-muted-foreground transition-[border-color,box-shadow,background-color] hover:border-muted-foreground/50 focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:opacity-50 pointer-coarse:h-11";

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cn(fieldClass, props.className)} />;
}

export function TextArea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      {...props}
      className={cn(
        "min-h-20 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground transition-colors hover:border-muted-foreground/40 focus-visible:border-ring focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
        props.className,
      )}
    />
  );
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement> & { inline?: boolean }) {
  const { inline = false, ...selectProps } = props;
  const [open, setOpen] = useState(false), [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null), trigger = useRef<HTMLButtonElement>(null), menu = useRef<HTMLDivElement>(null);
  const [menuPlacement, setMenuPlacement] = useState<{ left: number; top: number; width: number; maxHeight: number } | null>(null);
  const options = Children.toArray(selectProps.children).flatMap((child) => {
    if (typeof child !== "object" || child === null || !("props" in child)) return [];
    const option = child as React.ReactElement<{ value?: string; children?: ReactNode; disabled?: boolean }>;
    if (option.type !== "option") return [];
    return [{ value: String(option.props.value ?? ""), label: String(option.props.children ?? ""), disabled: !!option.props.disabled }];
  });
  const selected = options.find((option) => option.value === String(selectProps.value ?? selectProps.defaultValue ?? ""));
  useEffect(() => {
    if (!open) return;
    const place = () => {
      if (inline) return;
      const rect = trigger.current?.getBoundingClientRect();
      if (!rect) return;
      const below = window.innerHeight - rect.bottom - 12, above = rect.top - 12;
      const maxHeight = Math.min(256, Math.max(above, below));
      const openBelow = below >= Math.min(180, 256) || below >= above;
      const width = Math.min(Math.max(rect.width, 176), window.innerWidth - 16);
      const left = Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8));
      setMenuPlacement({ left, top: openBelow ? rect.bottom + 4 : Math.max(8, rect.top - maxHeight - 4), width, maxHeight });
    };
    const close = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node) && !menu.current?.contains(event.target as Node)) setOpen(false); };
    place();
    if (!inline) { window.addEventListener("resize", place); window.addEventListener("scroll", place, true); }
    document.addEventListener("pointerdown", close);
    return () => { window.removeEventListener("resize", place); window.removeEventListener("scroll", place, true); document.removeEventListener("pointerdown", close); };
  }, [open, inline]);
  const choose = (index: number) => {
    const option = options[index];
    if (!option || option.disabled) return;
    selectProps.onChange?.({ target: { value: option.value } } as React.ChangeEvent<HTMLSelectElement>);
    setOpen(false); trigger.current?.focus();
  };
  const menuContent = <div ref={menu} role="listbox" aria-label={selectProps["aria-label"]} style={inline ? undefined : { position: "fixed", left: menuPlacement?.left, top: menuPlacement?.top, width: menuPlacement?.width, maxHeight: menuPlacement?.maxHeight, zIndex: 90 }} className={cn("overflow-y-auto rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-[0_12px_32px_-8px_rgba(15,23,42,.4)] ring-1 ring-black/10", inline ? "absolute left-0 right-0 top-full z-30 mt-1 max-h-60" : "")}>{options.map((option, index) => { const isSelected = String(selectProps.value ?? "") === option.value; return <button key={`${option.value}-${index}`} type="button" role="option" aria-selected={isSelected} disabled={option.disabled} onMouseEnter={() => setActive(index)} onClick={() => choose(index)} className={cn("flex min-h-10 w-full items-center justify-between gap-2 rounded-lg px-3 text-left text-sm", active === index ? "bg-accent text-accent-foreground" : "text-foreground hover:bg-muted", option.disabled && "opacity-50")}><span className="min-w-0 flex-1 truncate">{option.label}</span>{isSelected && <Check aria-hidden="true" className="size-4 shrink-0 text-primary" />}</button>; })}</div>;
  return <div ref={root} className="relative min-w-0">
    <button ref={trigger} id={selectProps.id} type="button" aria-label={selectProps["aria-label"]} aria-haspopup="listbox" aria-expanded={open} disabled={selectProps.disabled} onClick={() => { setActive(Math.max(0, options.findIndex((option) => option.value === String(selectProps.value ?? "")))); setOpen((value) => !value); }} onKeyDown={(event) => { if (event.key === "ArrowDown") { event.preventDefault(); if (!open) setOpen(true); else setActive((i) => Math.min(options.length - 1, i + 1)); } if (event.key === "ArrowUp") { event.preventDefault(); setActive((i) => Math.max(0, i - 1)); } if (event.key === "Enter" && open) { event.preventDefault(); choose(active); } if (event.key === "Escape") setOpen(false); }} className={cn(fieldClass, "flex items-center justify-between gap-2 text-left", selectProps.className)}><span className="min-w-0 flex-1 truncate">{selected?.label ?? options[0]?.label ?? "Choose…"}</span><ChevronDown aria-hidden="true" className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")}/></button>
    {open && (inline ? menuContent : menuPlacement ? createPortal(menuContent, document.body) : null)}
  </div>;
}

export function SearchableSelect({ id, value, options, onValueChange, placeholder = "Choose an option", searchPlaceholder = "Search…", ariaLabel, disabled = false, className, triggerClassName, inline = false }: { id?: string; value: string; options: { value: string; label: string }[]; onValueChange: (value: string) => void; placeholder?: string; searchPlaceholder?: string; ariaLabel: string; disabled?: boolean; className?: string; triggerClassName?: string; inline?: boolean }) {
  const [open, setOpen] = useState(false), [query, setQuery] = useState(""), [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null), menu = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null);
  const [position, setPosition] = useState<{ left: number; top: number; width: number; maxHeight: number } | null>(null);
  const filtered = options.filter((option) => option.label.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const selected = options.find((option) => option.value === value)?.label ?? "";
  useEffect(() => {
    if (!open) return;
    const place = () => {
      if (inline) return;
      const rect = root.current?.getBoundingClientRect();
      if (!rect) return;
      const below = window.innerHeight - rect.bottom - 12, above = rect.top - 12;
      const height = Math.min(280, Math.max(below, above));
      setPosition({ left: rect.left, top: below >= Math.min(220, 280) || below >= above ? rect.bottom + 5 : Math.max(8, rect.top - height - 5), width: rect.width, maxHeight: height });
    };
    place(); input.current?.focus();
    const close = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node) && !menu.current?.contains(event.target as Node)) setOpen(false); };
    if (!inline) { window.addEventListener("resize", place); window.addEventListener("scroll", place, true); }
    document.addEventListener("pointerdown", close);
    return () => { window.removeEventListener("resize", place); window.removeEventListener("scroll", place, true); document.removeEventListener("pointerdown", close); };
  }, [open, inline]);
  function keyDown(event: React.KeyboardEvent) { if (event.key === "Escape") { setOpen(false); return; } if (event.key === "ArrowDown") { event.preventDefault(); setActive((index) => Math.min(filtered.length - 1, index + 1)); } if (event.key === "ArrowUp") { event.preventDefault(); setActive((index) => Math.max(0, index - 1)); } if (event.key === "Enter" && filtered[active]) { event.preventDefault(); onValueChange(filtered[active].value); setOpen(false); setQuery(""); } }
  const menuContent = <div ref={menu} style={inline ? undefined : { position: "fixed", left: position?.left, top: position?.top, width: position?.width, maxHeight: position?.maxHeight, zIndex: 90 }} className={cn("overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-[0_12px_32px_-8px_rgba(15,23,42,.35)] ring-1 ring-black/5", inline ? "absolute left-0 right-0 top-full z-30 mt-1" : "")}>
    <div className="flex items-center gap-2 border-b border-border bg-card px-3"><Search className="size-4 shrink-0 text-muted-foreground"/><input ref={input} value={query} onChange={(event) => { setQuery(event.target.value); setActive(0); }} placeholder={searchPlaceholder} aria-label={`${ariaLabel} search`} className="h-10 min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"/></div>
    <div role="listbox" aria-label={ariaLabel} className="overflow-y-auto p-1" style={{ maxHeight: inline ? 220 : Math.max(100, (position?.maxHeight ?? 280) - 44) }}>{filtered.length ? filtered.map((option, index) => <button key={option.value} type="button" role="option" aria-selected={option.value === value} onMouseEnter={() => setActive(index)} onClick={() => { onValueChange(option.value); setOpen(false); setQuery(""); }} className={cn("flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-sm", index === active ? "bg-accent text-accent-foreground" : "text-foreground hover:bg-muted")}><span className="min-w-0 flex-1 truncate">{option.label}</span>{option.value === value && <Check aria-hidden="true" className="size-4 shrink-0 text-primary"/>}</button>) : <p className="px-3 py-4 text-center text-sm text-muted-foreground">No matches found</p>}</div>
  </div>;
  return <div ref={root} className={cn("relative min-w-0", className)} onKeyDown={keyDown}>
    <button id={id} type="button" aria-label={ariaLabel} aria-haspopup="listbox" aria-expanded={open} disabled={disabled} onClick={() => setOpen((state) => !state)} className={cn(fieldClass, "flex items-center justify-between gap-2 text-left", disabled && "cursor-not-allowed opacity-50", triggerClassName)}><span className={cn("truncate", !selected && "text-muted-foreground")}>{selected || placeholder}</span><ChevronDown aria-hidden="true" className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")}/></button>
    {open && (inline ? menuContent : position ? createPortal(menuContent, document.body) : null)}
  </div>;
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[0.8rem] font-medium text-foreground">{label}</span>
      {children}
      {hint ? <span className="text-xs leading-relaxed text-muted-foreground">{hint}</span> : null}
    </label>
  );
}

export function Toggle({
  checked,
  onCheckedChange,
  label,
  description,
  disabled = false,
}: {
  checked: boolean;
  onCheckedChange: (value: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
}) {
  return (
    <label className={cn("flex min-h-9 items-center justify-between gap-3 rounded-lg px-1 pointer-coarse:min-h-11", disabled && "cursor-not-allowed opacity-50")}>
      <span className="min-w-0">
        <span className="block text-sm font-medium text-foreground">{label}</span>
        {description ? <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">{description}</span> : null}
      </span>
      <Switch.Root
        checked={checked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
        className="relative h-5 w-9 shrink-0 rounded-full bg-muted transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background data-[state=checked]:bg-emerald-600 disabled:cursor-not-allowed"
      >
        <Switch.Thumb className="block size-4 translate-x-0.5 rounded-full bg-card shadow-sm transition-transform duration-150 data-[state=checked]:translate-x-[1.125rem]" />
      </Switch.Root>
    </label>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className="flex min-w-0 max-w-full rounded-lg bg-muted p-1">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            "min-h-8 min-w-0 flex-1 truncate whitespace-nowrap rounded-md px-2 text-[0.78rem] pointer-coarse:min-h-10 sm:text-[0.8rem] font-medium transition-[background-color,color,box-shadow] duration-150",
            value === option.value ? "bg-card text-foreground shadow-sm ring-1 ring-border" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function Modal({
  open,
  onOpenChange,
  title,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  children: ReactNode;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fade-in fixed inset-0 z-[70] bg-slate-950/40 backdrop-blur-[2px]" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-[80] max-h-[85dvh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl border border-border bg-card p-4 shadow-panel">
          <Dialog.Title className="text-base font-semibold text-foreground">{title}</Dialog.Title>
          <div className="mt-3">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function ExportMenu({ onPick, disabled, label = "Export As", compact = false }: { onPick: (kind: "csv" | "xlsx" | "json") => void; disabled?: boolean; label?: string; compact?: boolean }) {
  return (
    <Menu.Root>
      <Menu.Trigger asChild>
        <Button variant={compact ? "ghost" : "outline"} disabled={disabled} className={compact ? "h-8 shrink-0 gap-1.5 px-1.5 text-xs font-medium" : "shrink-0 gap-1.5 pr-2.5"}>
          {compact ? <Download aria-hidden="true" className="size-4" /> : null}
          {label}
          {!compact ? <ChevronDown aria-hidden="true" className="size-4 text-muted-foreground" /> : null}
        </Button>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content align="end" sideOffset={8} className="z-50 min-w-44 rounded-lg border border-border bg-popover p-1 shadow-panel">
          {(
            [
              ["csv", "CSV"],
              ["xlsx", "Excel workbook"],
              ["json", "JSON"],
            ] as const
          ).map(([kind, label]) => (
            <Menu.Item
              key={kind}
              onSelect={() => onPick(kind)}
              className="flex h-9 cursor-pointer items-center rounded-md px-3 text-sm pointer-coarse:h-11 text-foreground outline-none data-[highlighted]:bg-muted"
            >
              {label}
            </Menu.Item>
          ))}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}

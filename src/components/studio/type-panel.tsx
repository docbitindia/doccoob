import { useMemo, useState } from "react";
import { Database } from "lucide-react";

import { detectColumnType, conversionWarning, previewConversion, DEFAULT_CONVERSION_OPTIONS, CONVERTIBLE_TYPES } from "@/lib/docbit/column-types.ts";
import { typeLabel } from "@/lib/docbit/format.ts";
import type { Column, ColumnType, DataRow } from "@/lib/docbit/types.ts";
import { Button, Field, Modal, Segmented, Select } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { useStudio } from "@/store/studio";

/**
 * Column type manager: detection with confidence, identifier protection,
 * conversion preview and explicit confirmation before any stored value changes.
 */
export function TypeManagerPanel() {
  const dataset = useStudio((s) => s.dataset);
  const dateOrder = useStudio((s) => s.dateOrder);
  const convertColumnType = useStudio((s) => s.convertColumnType);
  const [focus, setFocus] = useState("");
  const [conversion, setConversion] = useState<{ column: Column; target: ColumnType } | null>(null);
  if (!dataset) return null;
  const sourceColumns = dataset.columns.filter((column) => !column.calculated);
  const activeId = sourceColumns.some((column) => column.id === focus) ? focus : sourceColumns[0]?.id ?? "";
  const column = sourceColumns.find((item) => item.id === activeId);
  return (
    <div className="flex flex-col gap-3">
      <Field label="Column">
        <Select value={activeId} onChange={(event) => setFocus(event.target.value)} aria-label="Column to inspect">
          {sourceColumns.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </Select>
      </Field>
      {column ? <ColumnTypeCard key={column.id} column={column} dateOrder={dateOrder} onConvert={(target) => setConversion({ column, target })} /> : null}
      <div className="rounded-xl border border-border p-3">
        <p className="flex items-center gap-2 text-xs font-semibold text-foreground"><Database className="size-3.5" /> All columns</p>
        <ul className="mt-2 flex flex-col gap-1">
          {sourceColumns.map((item) => {
            const detection = detectColumnType(dataset.rows, item, dateOrder);
            return (
              <li key={item.id} className="flex items-center justify-between gap-2 rounded-lg bg-muted/50 px-2.5 py-1.5 text-xs">
                <button type="button" className="min-w-0 flex-1 truncate text-left font-medium text-foreground" onClick={() => setFocus(item.id)}>{item.name}</button>
                <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold", detection.identifier ? "bg-amber-500/10 text-amber-700 dark:text-amber-300" : "bg-muted text-muted-foreground")}>
                  {typeLabel(item.type)} · {Math.round(detection.confidence * 100)}%{detection.identifier ? " · ID-like" : ""}
                </span>
              </li>
            );
          })}
        </ul>
        <p className="mt-2 text-[11px] text-muted-foreground">Identifier-like values (e.g. 00125) stay Text so leading zeros are never lost.</p>
      </div>

      {conversion ? (
        <ConversionModal
          column={conversion.column}
          target={conversion.target}
          rows={dataset.rows}
          dateOrder={dateOrder}
          onClose={() => setConversion(null)}
          onConfirm={() => {
            const outcome = convertColumnType(conversion.column.id, conversion.target);
            setConversion(null);
            return outcome;
          }}
        />
      ) : null}
    </div>
  );
}

function ColumnTypeCard({ column, dateOrder, onConvert }: { column: Column; dateOrder: "dmy" | "mdy"; onConvert: (target: ColumnType) => void }) {
  const dataset = useStudio((s) => s.dataset);
  const updateColumn = useStudio((s) => s.updateColumn);
  const [target, setTarget] = useState<ColumnType>(column.type);
  const detection = useMemo(() => (dataset ? detectColumnType(dataset.rows, column, dateOrder) : null), [dataset, column, dateOrder]);
  if (!dataset || !detection) return null;
  const invalidCount = detection.identifier ? 0 : detection.invalidCount;
  return (
    <div className="rounded-xl border border-border p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-foreground">{column.name}</span>
        <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">{typeLabel(column.type)} · {Math.round(detection.confidence * 100)}% confidence</span>
      </div>
      {detection.identifier ? <p className="mt-2 rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">These values look like identifiers (leading zeros). Keep the column as Text so 00125 does not become 125.</p> : null}
      {column.type === "mixed" || detection.type === "mixed" ? (
        <p className="mt-2 rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
          Mixed value kinds: {detection.mixedKinds.map(typeLabel).join(", ")}. Pick one type below; values that do not fit stay unchanged and are reported.
        </p>
      ) : null}
      {invalidCount > 0 ? <p className="mt-2 text-xs text-muted-foreground">{invalidCount.toLocaleString("en-US")} value(s) do not fit {typeLabel(detection.type)}.</p> : null}
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <Field label="Convert to">
          <Select value={target} onChange={(event) => setTarget(event.target.value as ColumnType)} aria-label={`Convert ${column.name} to`}>
            {CONVERTIBLE_TYPES.map((type) => <option key={type} value={type}>{typeLabel(type)}</option>)}
          </Select>
        </Field>
        <div className="flex items-end">
          <Button className="w-full" disabled={target === column.type} onClick={() => onConvert(target)}>Review conversion…</Button>
        </div>
      </div>
      {column.calculated ? <p className="mt-2 text-xs text-muted-foreground">Calculated columns derive their type from their results.</p> : null}
      {column.type !== detection.type && !detection.identifier ? (
        <Button variant="ghost" size="sm" className="mt-1" onClick={() => updateColumn(column.id, { type: detection.type })}>
          Use the detected type ({typeLabel(detection.type)}) — changes sorting/format only
        </Button>
      ) : null}
    </div>
  );
}

function ConversionModal({ column, target, rows, dateOrder, onClose, onConfirm }: {
  column: Column;
  target: ColumnType;
  rows: DataRow[];
  dateOrder: "dmy" | "mdy";
  onClose: () => void;
  onConfirm: () => unknown;
}) {
  const [percentMode, setPercentMode] = useState<"suffix" | "ratio">(DEFAULT_CONVERSION_OPTIONS.percentMode);
  const conversion = useMemo(() => previewConversion(rows, column, target, { dateOrder, percentMode }), [rows, column, target, dateOrder, percentMode]);
  const warning = conversionWarning(column, target, detectColumnType(rows, column, dateOrder));
  const sample = useMemo(() => {
    const out: { before: string; after: string }[] = [];
    for (const row of rows) {
      if (out.length >= 6) break;
      if (!conversion.edits.has(row.id)) continue;
      out.push({ before: String(row.cells[column.id] ?? ""), after: String(conversion.edits.get(row.id) ?? "") });
    }
    return out;
  }, [rows, column, conversion]);
  return (
    <Modal open onOpenChange={(open) => !open && onClose()} title={`Convert “${column.name}” to ${typeLabel(target)}`}>
      <p className="text-sm text-muted-foreground">
        {conversion.changedCount.toLocaleString("en-US")} value(s) change · {conversion.errors.length.toLocaleString("en-US")} stay unchanged because they do not fit.
      </p>
      {warning ? <p className="mt-2 rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">{warning}</p> : null}
      {target === "number" && column.type !== "number" ? (
        <div className="mt-2">
          <Field label="Percent values like 15% become">
            <Segmented label="Percent interpretation" value={percentMode} onChange={setPercentMode} options={[{ value: "suffix", label: "15 (with % format)" }, { value: "ratio", label: "0.15 (ratio)" }]} />
          </Field>
        </div>
      ) : null}
      {sample.length ? (
        <div className="mt-3 overflow-hidden rounded-lg border border-border">
          <table className="w-full text-left text-xs">
            <thead className="bg-muted/70 text-muted-foreground"><tr><th className="px-2.5 py-1.5 font-medium">Before</th><th className="px-2.5 py-1.5 font-medium">After</th></tr></thead>
            <tbody className="divide-y divide-border">
              {sample.map((item, index) => (
                <tr key={index}><td className="px-2.5 py-1.5 text-muted-foreground"><code>{item.before}</code></td><td className="px-2.5 py-1.5 text-foreground"><code>{item.after}</code></td></tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {conversion.errors.length ? (
        <details className="mt-3 rounded-lg border border-border px-3 py-2">
          <summary className="cursor-pointer text-xs font-medium text-foreground">Values that will stay unchanged ({conversion.errors.length})</summary>
          <ul className="mt-2 flex flex-col gap-1">
            {conversion.errors.slice(0, 10).map((error) => (
              <li key={error.rowId} className="text-xs text-muted-foreground"><code className="text-foreground">{error.value}</code> — {error.reason}</li>
            ))}
          </ul>
        </details>
      ) : null}
      <p className="mt-3 text-xs text-muted-foreground">This conversion is recorded in the preparation history and can be undone.</p>
      <div className="mt-3 flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button disabled={!conversion.changedCount && !conversion.errors.length && column.type !== target} onClick={() => { onConfirm(); }}>Apply conversion</Button>
      </div>
    </Modal>
  );
}

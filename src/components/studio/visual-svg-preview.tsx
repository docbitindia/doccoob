import { useMemo } from "react";
import type { Column, DataRow, ReportVisual } from "@/lib/docbit/types.ts";
import { formatCompactMetric, resolveVisualData } from "@/lib/docbit/pdf-visuals.ts";

function trunc(text: string, max: number) {
  return text.length > max ? `${text.slice(0, Math.max(1, max - 1))}…` : text;
}

function arcPath(cx: number, cy: number, outerR: number, innerR: number, startRad: number, endRad: number): string {
  const span = Math.min(Math.PI * 1.999, Math.max(0.005, endRad - startRad));
  const large = span > Math.PI ? 1 : 0;
  const x1 = cx + Math.cos(startRad) * outerR;
  const y1 = cy + Math.sin(startRad) * outerR;
  const x2 = cx + Math.cos(startRad + span) * outerR;
  const y2 = cy + Math.sin(startRad + span) * outerR;
  if (innerR <= 0.5) {
    return `M ${cx} ${cy} L ${x1} ${y1} A ${outerR} ${outerR} 0 ${large} 1 ${x2} ${y2} Z`;
  }
  const ix1 = cx + Math.cos(startRad + span) * innerR;
  const iy1 = cy + Math.sin(startRad + span) * innerR;
  const ix2 = cx + Math.cos(startRad) * innerR;
  const iy2 = cy + Math.sin(startRad) * innerR;
  return `M ${x1} ${y1} A ${outerR} ${outerR} 0 ${large} 1 ${x2} ${y2} L ${ix1} ${iy1} A ${innerR} ${innerR} 0 ${large} 0 ${ix2} ${iy2} Z`;
}

export function VisualSvgPreview({
  visual,
  rows,
  columns,
  brandColor,
}: {
  visual: ReportVisual;
  rows: readonly DataRow[];
  columns: readonly Column[];
  brandColor?: string;
}) {
  const data = useMemo(
    () => resolveVisualData(visual, rows, columns, brandColor),
    [visual, rows, columns, brandColor],
  );

  const primary = data.kind === "empty" ? (brandColor || "#0062D0") : data.paletteHex[0]!;

  return (
    <div className="rounded-xl border border-border bg-card p-3.5 sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border pb-2.5">
        <div className="min-w-0 flex-1">
          <h4 className="truncate text-sm font-semibold text-foreground">{data.title}</h4>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">{data.subtitle}</p>
        </div>
        <span className="shrink-0 text-[11px] font-medium text-muted-foreground tabular-nums">
          {visual.span === "full" ? "Full width" : "Half width"}
        </span>
      </div>

      <div className="mt-3">
        {data.kind === "empty" ? (
          <div className="grid h-44 place-items-center rounded-lg border border-dashed border-border bg-muted/20 px-4 text-center text-xs text-muted-foreground">
            {data.reason}
          </div>
        ) : data.kind === "category" && data.type === "bar" ? (
          <svg viewBox="0 0 420 176" className="h-44 w-full" role="img" aria-label={data.title}>
            {(() => {
              const items = data.items;
              const minV = Math.min(0, data.minValue);
              const maxV = Math.max(0, data.maxValue) || 1;
              const span = Math.max(1e-6, maxV - minV);
              const lx = 50, rx = 410, ty = 16, by = 148;
              const h = by - ty, w = rx - lx;
              const zeroY = ty + h * (maxV / span);
              const slotW = w / items.length;
              const barW = Math.min(34, Math.max(10, slotW * 0.58));
              return (
                <>
                  {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                    const v = minV + span * t;
                    const y = ty + h * ((maxV - v) / span);
                    return (
                      <g key={t}>
                        <line x1={lx} y1={y} x2={rx} y2={y} stroke="currentColor" strokeOpacity={Math.abs(v) < 1e-9 ? 0.22 : 0.08} />
                        <text x={lx - 6} y={y + 3} textAnchor="end" className="fill-muted-foreground text-[9px] tabular-nums">
                          {formatCompactMetric(v, data.format, data.isCount)}
                        </text>
                      </g>
                    );
                  })}
                  {items.map((item, idx) => {
                    const cx = lx + idx * slotW + slotW / 2;
                    const valY = ty + h * ((maxV - item.value) / span);
                    const bh = Math.max(2, Math.abs(zeroY - valY));
                    const color = item.value < 0 ? "#dc2626" : data.paletteHex[idx % Math.min(3, data.paletteHex.length)]!;
                    return (
                      <g key={`${item.label}-${idx}`}>
                        <rect
                          x={cx - barW / 2}
                          y={item.value >= 0 ? valY : zeroY}
                          width={barW}
                          height={bh}
                          rx={3}
                          fill={color}
                        >
                          <title>{`${item.label}: ${item.formattedValue}`}</title>
                        </rect>
                        {visual.showValues !== false ? (
                          <text x={cx} y={(item.value >= 0 ? valY - 4 : zeroY + bh + 10)} textAnchor="middle" className="fill-foreground text-[9px] font-semibold tabular-nums">
                            {trunc(item.formattedValue, 9)}
                          </text>
                        ) : null}
                        <text x={cx} y={by + 14} textAnchor="middle" className="fill-muted-foreground text-[9px]">
                          {trunc(item.label, Math.max(5, Math.floor(slotW / 6)))}
                        </text>
                      </g>
                    );
                  })}
                </>
              );
            })()}
          </svg>
        ) : data.kind === "category" && data.type === "horizontal_bar" ? (
          <div className="space-y-2 py-1">
            {data.items.slice(0, 6).map((item, idx) => {
              const maxAbs = Math.max(1e-6, ...data.items.map((i) => Math.abs(i.value)));
              const pct = Math.max(3, (Math.abs(item.value) / maxAbs) * 100);
              const color = data.paletteHex[idx % data.paletteHex.length]!;
              return (
                <div key={`${item.label}-${idx}`} className="grid grid-cols-[1.4rem_minmax(0,5.5rem)_minmax(0,1fr)_auto] items-center gap-2 text-xs sm:grid-cols-[1.5rem_minmax(0,8.5rem)_minmax(0,1fr)_auto]">
                  <span className="font-mono text-[10px] font-semibold text-muted-foreground tabular-nums">{String(idx + 1).padStart(2, "0")}</span>
                  <span className="truncate text-foreground">{item.label}</span>
                  <div className="h-2.5 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: color }} />
                  </div>
                  <span className="font-semibold text-foreground tabular-nums">{item.formattedValue}</span>
                </div>
              );
            })}
          </div>
        ) : data.kind === "category" && (data.type === "donut" || data.type === "pie") ? (
          <div className="grid grid-cols-1 items-center gap-4 py-1 sm:grid-cols-[148px_minmax(0,1fr)]">
            <svg viewBox="0 0 140 140" className="size-36 justify-self-center" role="img" aria-label={data.title}>
              {(() => {
                const absTotal = Math.max(1e-6, data.items.reduce((s, i) => s + Math.abs(i.value), 0));
                const isDonut = data.type === "donut";
                let angle = -Math.PI / 2;
                return (
                  <>
                    {data.items.map((item, idx) => {
                      const slice = (Math.abs(item.value) / absTotal) * Math.PI * 2;
                      const d = arcPath(70, 70, 62, isDonut ? 36 : 0, angle, angle + slice);
                      angle += slice;
                      return (
                        <path key={`${item.label}-${idx}`} d={d} fill={data.paletteHex[idx % data.paletteHex.length]} stroke="var(--color-card)" strokeWidth={1.6}>
                          <title>{`${item.label}: ${item.formattedValue} (${item.sharePct.toFixed(1)}%)`}</title>
                        </path>
                      );
                    })}
                    {isDonut ? (
                      <>
                        <text x={70} y={64} textAnchor="middle" className="fill-muted-foreground text-[8px] font-medium">TOTAL</text>
                        <text x={70} y={78} textAnchor="middle" className="fill-foreground text-[11px] font-bold tabular-nums">{trunc(data.formattedTotal, 10)}</text>
                      </>
                    ) : null}
                  </>
                );
              })()}
            </svg>
            <div className="min-w-0 space-y-1.5">
              {data.items.slice(0, 6).map((item, idx) => (
                <div key={`${item.label}-${idx}`} className="flex items-center justify-between gap-2 text-xs">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="size-2.5 shrink-0 rounded-sm" style={{ backgroundColor: data.paletteHex[idx % data.paletteHex.length] }} />
                    <span className="truncate text-foreground">{item.label}</span>
                  </span>
                  <span className="shrink-0 font-semibold text-foreground tabular-nums">
                    {item.formattedValue} <span className="font-normal text-muted-foreground">({item.sharePct.toFixed(0)}%)</span>
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : data.kind === "category" && data.type === "waterfall" ? (
          <svg viewBox="0 0 420 176" className="h-44 w-full" role="img" aria-label={data.title}>
            {(() => {
              let running = 0;
              const steps = data.items.map((item) => {
                const start = running;
                const end = running + item.value;
                running = end;
                return { label: item.label, formatted: item.formattedValue, value: item.value, start, end, isTotal: false };
              });
              steps.push({ label: "Net", formatted: data.formattedTotal, value: running, start: 0, end: running, isTotal: true });
              const allY = [0, ...steps.flatMap((s) => [s.start, s.end])];
              const minV = Math.min(...allY), maxV = Math.max(...allY) === minV ? minV + 1 : Math.max(...allY);
              const span = maxV - minV;
              const lx = 50, rx = 410, ty = 16, by = 148;
              const h = by - ty, w = rx - lx;
              const yOf = (v: number) => ty + h * ((maxV - v) / span);
              const slotW = w / steps.length;
              const barW = Math.min(32, Math.max(10, slotW * 0.56));
              return (
                <>
                  {[0, 0.5, 1].map((t) => {
                    const v = minV + span * t;
                    const y = yOf(v);
                    return (
                      <g key={t}>
                        <line x1={lx} y1={y} x2={rx} y2={y} stroke="currentColor" strokeOpacity={0.09} />
                        <text x={lx - 6} y={y + 3} textAnchor="end" className="fill-muted-foreground text-[9px] tabular-nums">{formatCompactMetric(v, data.format, data.isCount)}</text>
                      </g>
                    );
                  })}
                  {steps.map((s, idx) => {
                    const cx = lx + idx * slotW + slotW / 2;
                    const yTop = yOf(Math.max(s.start, s.end));
                    const yBot = yOf(Math.min(s.start, s.end));
                    const bh = Math.max(2, yBot - yTop);
                    const fill = s.isTotal ? "#10213E" : s.value >= 0 ? "#0D9488" : "#DC2626";
                    return (
                      <g key={`${s.label}-${idx}`}>
                        <rect x={cx - barW / 2} y={yTop} width={barW} height={bh} rx={2.5} fill={fill} />
                        <text x={cx} y={yTop - 4} textAnchor="middle" className="fill-foreground text-[8.5px] font-semibold tabular-nums">{trunc(s.formatted, 8)}</text>
                        <text x={cx} y={by + 14} textAnchor="middle" className="fill-muted-foreground text-[9px]">{trunc(s.label, 8)}</text>
                      </g>
                    );
                  })}
                </>
              );
            })()}
          </svg>
        ) : data.kind === "grouped_bar" ? (
          <svg viewBox="0 0 420 176" className="h-44 w-full" role="img" aria-label={data.title}>
            {(() => {
              const { categories, seriesNames, matrix, maxValue } = data.series;
              const lx = 48, rx = 410, ty = 22, by = 148;
              const h = by - ty, w = rx - lx;
              const groupW = w / categories.length;
              const barW = Math.max(4, Math.min(16, (groupW * 0.72) / seriesNames.length));
              return (
                <>
                  {seriesNames.map((name, sIdx) => (
                    <g key={name} transform={`translate(${lx + sIdx * 92}, 4)`}>
                      <rect width={8} height={8} rx={2} fill={data.paletteHex[sIdx % data.paletteHex.length]} />
                      <text x={12} y={7.5} className="fill-foreground text-[9px]">{trunc(name, 12)}</text>
                    </g>
                  ))}
                  {[0, 0.5, 1].map((t) => {
                    const v = maxValue * t;
                    const y = ty + h * (1 - t);
                    return (
                      <g key={t}>
                        <line x1={lx} y1={y} x2={rx} y2={y} stroke="currentColor" strokeOpacity={0.09} />
                        <text x={lx - 6} y={y + 3} textAnchor="end" className="fill-muted-foreground text-[9px] tabular-nums">{formatCompactMetric(v, data.format, data.isCount)}</text>
                      </g>
                    );
                  })}
                  {categories.map((cat, cIdx) => {
                    const center = lx + cIdx * groupW + groupW / 2;
                    const totalW = barW * seriesNames.length + 2 * (seriesNames.length - 1);
                    return (
                      <g key={`${cat}-${cIdx}`}>
                        {seriesNames.map((_, sIdx) => {
                          const v = Math.max(0, matrix[sIdx]?.[cIdx] ?? 0);
                          const bh = (v / maxValue) * h;
                          return (
                            <rect
                              key={sIdx}
                              x={center - totalW / 2 + sIdx * (barW + 2)}
                              y={ty + h - bh}
                              width={barW}
                              height={Math.max(1.5, bh)}
                              rx={2}
                              fill={data.paletteHex[sIdx % data.paletteHex.length]}
                            />
                          );
                        })}
                        <text x={center} y={by + 14} textAnchor="middle" className="fill-muted-foreground text-[9px]">{trunc(cat, 9)}</text>
                      </g>
                    );
                  })}
                </>
              );
            })()}
          </svg>
        ) : data.kind === "trend" ? (
          <svg viewBox="0 0 420 176" className="h-44 w-full" role="img" aria-label={data.title}>
            {(() => {
              const pts = data.points;
              const minV = Math.min(data.minValue, 0 < data.minValue && data.minValue < data.maxValue * 0.25 ? 0 : data.minValue);
              const maxV = data.maxValue === minV ? minV + 1 : data.maxValue;
              const span = maxV - minV;
              const lx = 50, rx = 408, ty = 22, by = 148;
              const h = by - ty, w = rx - lx;
              const coords = pts.map((p, i) => [
                lx + (pts.length === 1 ? w / 2 : (w * i) / (pts.length - 1)),
                ty + h * (1 - (p.value - minV) / span),
              ] as const);
              const polyStr = coords.map(([x, y]) => `${x},${y}`).join(" ");
              const areaStr = `${lx},${by} ${polyStr} ${coords[coords.length - 1]![0]},${by}`;
              const avgY = ty + h * (1 - (data.avgValue - minV) / span);
              return (
                <>
                  {data.deltaPct !== null ? (
                    <text x={rx} y={12} textAnchor="end" className="text-[9.5px] font-semibold tabular-nums" fill={data.deltaPct < 0 ? "#dc2626" : primary}>
                      {`${data.deltaPct >= 0 ? "+" : ""}${data.deltaPct.toFixed(1)}% · Avg ${formatCompactMetric(data.avgValue, data.format, data.isCount)}`}
                    </text>
                  ) : null}
                  {[0, 0.5, 1].map((t) => {
                    const v = minV + span * t;
                    const y = ty + h * (1 - t);
                    return (
                      <g key={t}>
                        <line x1={lx} y1={y} x2={rx} y2={y} stroke="currentColor" strokeOpacity={0.09} />
                        <text x={lx - 6} y={y + 3} textAnchor="end" className="fill-muted-foreground text-[9px] tabular-nums">{formatCompactMetric(v, data.format, data.isCount)}</text>
                      </g>
                    );
                  })}
                  <line x1={lx} y1={avgY} x2={rx} y2={avgY} stroke="currentColor" strokeOpacity={0.25} strokeDasharray="3 3" />
                  {data.type === "area" ? <polygon points={areaStr} fill={primary} fillOpacity={0.16} /> : null}
                  <polyline points={polyStr} fill="none" stroke={primary} strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" />
                  {pts.length <= 24 ? coords.map(([cx, cy], idx) => (
                    <circle key={idx} cx={cx} cy={cy} r={2.8} fill="var(--color-card)" stroke={primary} strokeWidth={1.6}>
                      <title>{`${pts[idx]!.label}: ${pts[idx]!.formattedValue}`}</title>
                    </circle>
                  )) : null}
                  <text x={lx} y={by + 14} textAnchor="start" className="fill-muted-foreground text-[9px]">{trunc(pts[0]!.label, 12)}</text>
                  <text x={rx} y={by + 14} textAnchor="end" className="fill-muted-foreground text-[9px]">{trunc(pts[pts.length - 1]!.label, 12)}</text>
                </>
              );
            })()}
          </svg>
        ) : data.kind === "scatter" ? (
          <svg viewBox="0 0 420 176" className="h-44 w-full" role="img" aria-label={data.title}>
            {(() => {
              const lx = 50, rx = 408, ty = 20, by = 148;
              const h = by - ty, w = rx - lx;
              const xSpan = Math.max(1e-6, data.xMax - data.xMin);
              const ySpan = Math.max(1e-6, data.yMax - data.yMin);
              return (
                <>
                  {data.regression ? (
                    <text x={rx} y={12} textAnchor="end" className="fill-muted-foreground text-[9px] font-semibold tabular-nums">
                      {`r = ${data.regression.r.toFixed(2)} · R² = ${data.regression.r2.toFixed(2)}`}
                    </text>
                  ) : null}
                  {[0, 0.5, 1].map((t) => {
                    const yv = data.yMin + ySpan * t;
                    const y = ty + h * (1 - t);
                    return (
                      <g key={t}>
                        <line x1={lx} y1={y} x2={rx} y2={y} stroke="currentColor" strokeOpacity={0.09} />
                        <text x={lx - 6} y={y + 3} textAnchor="end" className="fill-muted-foreground text-[9px] tabular-nums">{formatCompactMetric(yv, data.yFormat)}</text>
                      </g>
                    );
                  })}
                  {visual.showTrendline !== false && data.regression ? (() => {
                    const { slope, intercept } = data.regression;
                    const y1v = Math.max(data.yMin, Math.min(data.yMax, slope * data.xMin + intercept));
                    const y2v = Math.max(data.yMin, Math.min(data.yMax, slope * data.xMax + intercept));
                    return (
                      <line
                        x1={lx}
                        y1={ty + h * (1 - (y1v - data.yMin) / ySpan)}
                        x2={rx}
                        y2={ty + h * (1 - (y2v - data.yMin) / ySpan)}
                        stroke="currentColor"
                        strokeOpacity={0.45}
                        strokeWidth={1.4}
                        strokeDasharray="4 3"
                      />
                    );
                  })() : null}
                  {data.points.map((p, idx) => (
                    <circle
                      key={idx}
                      cx={lx + ((p.x - data.xMin) / xSpan) * w}
                      cy={ty + h * (1 - (p.y - data.yMin) / ySpan)}
                      r={3}
                      fill={primary}
                      fillOpacity={0.65}
                      stroke={primary}
                    />
                  ))}
                  <text x={lx} y={by + 14} textAnchor="start" className="fill-muted-foreground text-[9px] tabular-nums">{formatCompactMetric(data.xMin, data.xFormat)}</text>
                  <text x={(lx + rx) / 2} y={by + 14} textAnchor="middle" className="fill-muted-foreground text-[9px]">{trunc(data.xLabel, 18)}</text>
                  <text x={rx} y={by + 14} textAnchor="end" className="fill-muted-foreground text-[9px] tabular-nums">{formatCompactMetric(data.xMax, data.xFormat)}</text>
                </>
              );
            })()}
          </svg>
        ) : data.kind === "histogram" ? (
          <svg viewBox="0 0 420 176" className="h-44 w-full" role="img" aria-label={data.title}>
            {(() => {
              const lx = 38, rx = 410, ty = 20, by = 148;
              const h = by - ty, w = rx - lx;
              const maxC = Math.max(1, data.maxBinCount);
              const slotW = w / data.bins.length;
              const barW = Math.max(6, slotW - 3);
              const firstFrom = data.bins[0]!.from;
              const lastTo = data.bins[data.bins.length - 1]!.to;
              const meanX = lastTo > firstFrom ? lx + ((data.mean - firstFrom) / (lastTo - firstFrom)) * w : null;
              return (
                <>
                  <text x={rx} y={12} textAnchor="end" className="fill-muted-foreground text-[9px] font-semibold tabular-nums">
                    {`Mean ${formatCompactMetric(data.mean, data.format)} · Median ${formatCompactMetric(data.median, data.format)}`}
                  </text>
                  {[0, 0.5, 1].map((t) => {
                    const y = ty + h * (1 - t);
                    return (
                      <g key={t}>
                        <line x1={lx} y1={y} x2={rx} y2={y} stroke="currentColor" strokeOpacity={0.09} />
                        <text x={lx - 6} y={y + 3} textAnchor="end" className="fill-muted-foreground text-[9px] tabular-nums">{Math.round(maxC * t)}</text>
                      </g>
                    );
                  })}
                  {data.bins.map((bin, idx) => {
                    const bx = lx + idx * slotW + (slotW - barW) / 2;
                    const bh = (bin.count / maxC) * h;
                    return (
                      <g key={idx}>
                        <rect x={bx} y={ty + h - bh} width={barW} height={Math.max(1, bh)} rx={2} fill={primary}>
                          <title>{`${bin.label}: ${bin.count} records`}</title>
                        </rect>
                        {(idx === 0 || idx === data.bins.length - 1 || idx % Math.ceil(data.bins.length / 4) === 0) ? (
                          <text x={bx + barW / 2} y={by + 14} textAnchor="middle" className="fill-muted-foreground text-[9px] tabular-nums">{bin.label}</text>
                        ) : null}
                      </g>
                    );
                  })}
                  {meanX !== null ? <line x1={meanX} y1={ty} x2={meanX} y2={by} stroke="currentColor" strokeOpacity={0.6} strokeDasharray="3 3" /> : null}
                </>
              );
            })()}
          </svg>
        ) : data.kind === "gauge" ? (
          <div className="flex h-44 flex-col items-center justify-center">
            <svg viewBox="0 0 220 128" className="h-32 w-56" role="img" aria-label={data.title}>
              {(() => {
                const pct = Math.max(0, Math.min(100, data.attainmentPct));
                return (
                  <>
                    <path d={arcPath(110, 108, 86, 60, Math.PI, Math.PI * 2)} className="fill-muted" />
                    {pct > 0.5 ? (
                      <path d={arcPath(110, 108, 86, 60, Math.PI, Math.PI + (Math.PI * pct) / 100)} fill={primary} />
                    ) : null}
                    <text x={110} y={92} textAnchor="middle" className="fill-foreground text-[22px] font-bold tabular-nums">{`${data.attainmentPct.toFixed(0)}%`}</text>
                    <text x={110} y={108} textAnchor="middle" className="fill-muted-foreground text-[9px] font-medium">OF TARGET</text>
                  </>
                );
              })()}
            </svg>
            <div className="flex items-center gap-4 text-xs tabular-nums">
              <span className="font-semibold text-foreground">Actual: {data.formattedActual}</span>
              <span className="text-muted-foreground">Target: {data.formattedTarget}</span>
            </div>
          </div>
        ) : data.kind === "kpi_sparkline" ? (
          <div className="flex h-44 flex-col justify-between py-1">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-3xl font-bold tracking-tight text-foreground tabular-nums">{data.headline}</span>
              {data.deltaPct !== null ? (
                <span className={`text-xs font-semibold tabular-nums ${data.deltaPct < 0 ? "text-destructive" : "text-emerald-600 dark:text-emerald-400"}`}>
                  {`${data.deltaPct >= 0 ? "+" : ""}${data.deltaPct.toFixed(1)}%`}
                </span>
              ) : null}
            </div>
            <svg viewBox="0 0 320 64" className="h-16 w-full" preserveAspectRatio="none" aria-hidden="true">
              {data.sparkline.length >= 2 ? (() => {
                const minV = Math.min(...data.sparkline), maxV = Math.max(...data.sparkline);
                const span = Math.max(1e-6, maxV - minV);
                const coords = data.sparkline.map((v, i) => [
                  (312 * i) / (data.sparkline.length - 1) + 4,
                  58 - ((v - minV) / span) * 48,
                ] as const);
                const poly = coords.map(([x, y]) => `${x},${y}`).join(" ");
                return (
                  <>
                    <polygon points={`4,62 ${poly} 316,62`} fill={primary} fillOpacity={0.14} />
                    <polyline points={poly} fill="none" stroke={primary} strokeWidth={2.2} strokeLinejoin="round" />
                  </>
                );
              })() : null}
            </svg>
            <div className="flex items-center justify-between border-t border-border pt-2 text-[11px] text-muted-foreground tabular-nums">
              <span>Min: <strong className="text-foreground">{data.minLabel}</strong></span>
              <span>Avg: <strong className="text-foreground">{data.avgLabel}</strong></span>
              <span>Max: <strong className="text-foreground">{data.maxLabel}</strong></span>
            </div>
            {data.note ? <p className="text-[11px] leading-snug text-muted-foreground">{data.note}</p> : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

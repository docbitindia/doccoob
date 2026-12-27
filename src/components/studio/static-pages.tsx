import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Mail } from "lucide-react";

import { Button } from "@/components/ui/primitives";
import { MAX_UPLOAD_LABEL } from "@/lib/docbit/limits.ts";
import { cn } from "@/lib/utils";

import { AdUnit } from "./ad-unit";
import { CONTACT_EMAIL, PublicFooter } from "./public-footer";
import { navigateToPage, parsePageHash, type StaticPage } from "./static-page-nav";
export { navigateToPage, parsePageHash, type StaticPage };

/* --------------------------------- Shell -------------------------------- */

function splitSectionLabel(label: string): { num: string | null; text: string } {
  const match = /^(\d+)\.\s*(.+)$/.exec(label.trim());
  if (!match) return { num: null, text: label };
  return { num: match[1], text: match[2] };
}

function useActiveSection(sections: { id: string; label: string }[], page: StaticPage) {
  const [activeId, setActiveId] = useState(sections[0]?.id ?? "");
  const lockUntilRef = useRef(0);

  const effectiveActiveId = sections.some((section) => section.id === activeId)
    ? activeId
    : (sections[0]?.id ?? "");

  useEffect(() => {
    lockUntilRef.current = 0;
    setActiveId(sections[0]?.id ?? "");
    // Reset only when switching documentation pages.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

  useEffect(() => {
    if (sections.length === 0) return;
    let rafId = 0;

    const syncFromScroll = () => {
      if (Date.now() < lockUntilRef.current) return;
      const firstId = sections[0]?.id ?? "";
      const lastId = sections[sections.length - 1]?.id ?? firstId;

      if (window.scrollY <= 80) {
        setActiveId(firstId);
        return;
      }

      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 28) {
        setActiveId(lastId);
        return;
      }

      const readingLine = window.innerWidth >= 1024 ? 132 : 168;
      let currentId = firstId;
      for (const section of sections) {
        const element = document.getElementById(section.id);
        if (!element) continue;
        if (element.getBoundingClientRect().top <= readingLine) {
          currentId = section.id;
        }
      }
      setActiveId(currentId);
    };

    const scheduleSync = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        syncFromScroll();
      });
    };

    syncFromScroll();
    window.addEventListener("scroll", scheduleSync, { passive: true });
    window.addEventListener("resize", scheduleSync, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", scheduleSync);
      window.removeEventListener("resize", scheduleSync);
    };
  }, [sections]);

  const jumpToSection = (id: string) => {
    lockUntilRef.current = Date.now() + 750;
    setActiveId(id);
    const target = document.getElementById(id);
    if (!target) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
  };

  return { activeId: effectiveActiveId, jumpToSection };
}

function PageShell({
  page,
  onBack,
  eyebrow,
  title,
  lead,
  meta,
  sections,
  children,
}: {
  page: StaticPage;
  onBack: () => void;
  eyebrow: string;
  title: string;
  lead: string;
  meta?: string;
  sections: { id: string; label: string }[];
  children: ReactNode;
}) {
  const { activeId, jumpToSection } = useActiveSection(sections, page);
  const activeIndex = Math.max(0, sections.findIndex((section) => section.id === activeId));

  return (
    <div className="marketing-page mx-auto w-full min-w-0 max-w-6xl overflow-x-clip pt-4 pb-[max(3rem,env(safe-area-inset-bottom))] sm:pt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-border bg-card px-3.5 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back to home
        </button>
        {meta ? <p className="text-xs text-muted-foreground">{meta}</p> : null}
      </div>

      <header className="marketing-page-header mt-5">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-ring">{eyebrow}</p>
        <h1 className="mt-2.5 text-2xl font-semibold tracking-tight text-foreground sm:text-4xl lg:leading-[1.12] [text-wrap:balance]">
          {title}
        </h1>
        <p className="mt-3 max-w-3xl text-sm leading-7 text-muted-foreground sm:text-base">{lead}</p>
      </header>

      <div className={cn("mt-8", sections.length > 0 && "lg:grid lg:grid-cols-[16rem_minmax(0,1fr)] lg:items-start lg:gap-8 xl:grid-cols-[16.5rem_minmax(0,1fr)] xl:gap-10")}>
        {sections.length > 0 ? (
          <aside className="hidden lg:sticky lg:top-6 lg:block">
            <div className="rounded-2xl border border-border bg-card/95 p-3 shadow-[var(--shadow-panel)] backdrop-blur-md">
              <div className="flex items-center justify-between gap-2 border-b border-border/80 px-2.5 pb-2.5 pt-1">
                <span className="text-[0.7rem] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                  On this page
                </span>
                <span className="text-xs font-semibold tabular-nums text-muted-foreground">
                  {String(activeIndex + 1).padStart(2, "0")}/{String(sections.length).padStart(2, "0")}
                </span>
              </div>

              <nav aria-label="On this page" className="mt-2 flex flex-col gap-1">
                {sections.map((section) => {
                  const { num, text } = splitSectionLabel(section.label);
                  const isActive = activeId === section.id;
                  return (
                    <a
                      key={section.id}
                      href={`#${section.id}`}
                      aria-current={isActive ? "location" : undefined}
                      onClick={(event) => {
                        event.preventDefault();
                        jumpToSection(section.id);
                      }}
                      className={cn(
                        "docbit-page-nav-link group flex min-h-10 items-baseline gap-2.5 rounded-xl border px-3 py-2 text-[0.8125rem] leading-5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        isActive
                          ? "is-active font-semibold"
                          : "border-transparent font-medium text-muted-foreground hover:bg-muted/70 hover:text-foreground",
                      )}
                    >
                      {num ? (
                        <span
                          className={cn(
                            "w-5 shrink-0 text-[0.72rem] font-semibold tabular-nums",
                            isActive ? "text-ring" : "text-muted-foreground/80 group-hover:text-foreground",
                          )}
                        >
                          {num}
                        </span>
                      ) : null}
                      <span className="min-w-0 flex-1">{text}</span>
                    </a>
                  );
                })}
              </nav>

              <div className="mt-3 border-t border-border/80 pt-3">
                <Button
                  type="button"
                  onClick={onBack}
                  className="w-full justify-between rounded-xl px-3.5 text-xs font-semibold"
                >
                  Open workspace
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </Button>
              </div>
            </div>
          </aside>
        ) : null}

        <div className="min-w-0 space-y-10">{children}</div>
      </div>

      {page === "about" || page === "features" ? (
        <div className="mt-10">
          <AdUnit key={page} />
        </div>
      ) : null}
      <PublicFooter onBack={onBack} />
    </div>
  );
}

function EditorialSection({
  id,
  number,
  title,
  summary,
  children,
}: {
  id: string;
  number: string;
  title: string;
  summary?: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-24 border-t border-border pt-7 first:border-t-0 first:pt-0 lg:scroll-mt-8">
      <div className="flex items-baseline gap-3">
        <span className="shrink-0 text-xs font-semibold tabular-nums text-primary">{number}</span>
        <h2 className="min-w-0 text-xl font-semibold tracking-tight text-foreground sm:text-2xl">{title}</h2>
      </div>
      {summary ? <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">{summary}</p> : null}
      <div className="mt-5 min-w-0 space-y-4 text-sm leading-7 text-muted-foreground">{children}</div>
    </section>
  );
}

/* --------------------------------- About -------------------------------- */

export function AboutPage({ onBack }: { onBack: () => void }) {
  const sections = [
    { id: "purpose", label: "01. Purpose & focus" },
    { id: "architecture", label: "02. Local architecture" },
    { id: "principles", label: "03. Design standards" },
    { id: "audience", label: "04. Who builds with DocBit" },
    { id: "contact", label: "05. Contact & feedback" },
  ];

  return (
    <PageShell
      page="about"
      onBack={onBack}
      eyebrow="About DocBit"
      title="A local-first workspace built for clean tabular deliverables"
      lead="DocBit exists to turn raw exported files into readable spreadsheets and faithful vector PDF reports directly inside your browser—without scripts, sign-ups, or server file uploads."
      sections={sections}
    >
      <EditorialSection
        id="purpose"
        number="01"
        title="Why DocBit exists"
        summary="Spreadsheet exports are rarely ready for distribution straight out of an ERP, CRM, or database."
      >
        <p className="max-w-3xl">
          Operational reports often arrive with extra leading whitespace, duplicate rows, ambiguous dates, mixed types, or columns nobody needs on paper. Traditional spreadsheets force teams to write brittle formulas for basic cleanup, while quick web PDF converters require uploading sensitive files to external servers and produce flat rasterized tables.
        </p>
        <p className="max-w-3xl">
          DocBit closes that gap by unifying inspection, non-destructive cleaning, grouping, calculation, and vector PDF layout in a calm visual interface anyone on desktop or mobile can operate immediately.
        </p>
      </EditorialSection>

      <EditorialSection
        id="architecture"
        number="02"
        title="How local browser execution works"
        summary="Every calculation and file transformation executes inside your browser tab and dedicated Web Workers."
      >
        <div className="overflow-x-auto border-y border-border">
          <table className="w-full border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-foreground">
                <th className="px-4 py-3 font-semibold">Pipeline stage</th>
                <th className="px-4 py-3 font-semibold">Where it runs</th>
                <th className="px-4 py-3 font-semibold">What happens to your file</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              <tr>
                <td className="px-4 py-3 font-medium text-foreground">File parsing (CSV, XLSX, JSON)</td>
                <td className="px-4 py-3">Parse Web Worker</td>
                <td className="px-4 py-3">Streamed and coerced in memory on your device</td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-medium text-foreground">Clean, filter, sort &amp; quality scan</td>
                <td className="px-4 py-3">Processing Web Worker</td>
                <td className="px-4 py-3">Non-destructive passes with reversible history</td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-medium text-foreground">PDF &amp; Report Elements rendering</td>
                <td className="px-4 py-3">PDF Web Worker</td>
                <td className="px-4 py-3">Vector PDF composed locally and saved straight to downloads</td>
              </tr>
            </tbody>
          </table>
        </div>
      </EditorialSection>

      <EditorialSection
        id="principles"
        number="03"
        title="Product standards"
      >
        <dl className="divide-y divide-border border-y border-border">
          {[
            [
              "Privacy by execution model",
              "Your spreadsheet rows and generated PDF bytes are never uploaded to DocBit application servers for processing.",
            ],
            [
              "Reversible by default",
              "Preparation rules, filters, sorts, and grouping transform a view without mutating your underlying import. Cell edits and structure changes remain undoable.",
            ],
            [
              "Faithful vector output",
              "The PDF you preview inside PDF Generation—typography, page breaks, subtotals, branding, and Report Elements—is the exact binary document you download.",
            ],
          ].map(([term, desc]) => (
            <div key={term} className="grid gap-1.5 py-4 sm:grid-cols-[14rem_minmax(0,1fr)] sm:gap-6">
              <dt className="font-semibold text-foreground">{term}</dt>
              <dd className="text-sm leading-6 text-muted-foreground">{desc}</dd>
            </div>
          ))}
        </dl>
      </EditorialSection>

      <EditorialSection id="audience" number="04" title="Who uses DocBit">
        <p className="max-w-3xl">
          DocBit is designed for operations analysts, small-business owners, finance leads, project coordinators, educators, and administrators who regularly turn CSV or Excel exports into client-facing status packets, ledgers, or audit records.
        </p>
      </EditorialSection>

      <EditorialSection id="contact" number="05" title="Development & contact">
        <p className="max-w-3xl">
          DocBit is built and maintained as a focused productivity product. If you spot an edge case with a file format or need an additional report capability, reach out directly.
        </p>
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <a
            href={`mailto:${CONTACT_EMAIL}`}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-border bg-card px-4 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-muted"
          >
            <Mail className="size-4" aria-hidden="true" />
            {CONTACT_EMAIL}
          </a>
          <button
            type="button"
            onClick={() => navigateToPage("feedback")}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Share product feedback <ArrowRight className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      </EditorialSection>
    </PageShell>
  );
}

/* ------------------------------- Features ------------------------------- */

type FeatureCategory = "all" | "grid" | "clean" | "arrange" | "report";

const FEATURE_GROUPS: {
  id: Exclude<FeatureCategory, "all">;
  number: string;
  title: string;
  summary: string;
  items: { name: string; spec: string; detail: string }[];
}[] = [
  {
    id: "grid",
    number: "01",
    title: "Import & Data Grid",
    summary: "Fast intake and spreadsheet editing built to stay responsive on large datasets.",
    items: [
      {
        name: "Multi-format intake",
        spec: `XLSX · XLS · XLSM · CSV · TSV · JSON · up to ${MAX_UPLOAD_LABEL}`,
        detail: "Choose individual Excel worksheets on import, start with a blank table, or drop delimited text files processed in a background chunked parser.",
      },
      {
        name: "Type inference & identifier protection",
        spec: "Text · Number · Date · Boolean · URL · Mixed",
        detail: "Automatically detects column types while protecting leading-zero codes (ZIP codes, IDs, SKUs) as text unless overridden.",
      },
      {
        name: "2D virtualized table viewport",
        spec: "Row + Column windowing",
        detail: "Renders only visible rows and columns smoothly for 50k–200k+ record files without freezing scroll, search, or typing.",
      },
      {
        name: "Desktop & touch editing",
        spec: "Inline formula bar · Mobile bottom sheet",
        detail: "Edit cells with keyboard navigation, cut/copy/paste/shift, two-finger pinch zoom on touch devices, and full undo/redo history.",
      },
    ],
  },
  {
    id: "clean",
    number: "02",
    title: "Data Quality & Cleaning",
    summary: "Surface anomalies early and apply non-destructive preparation rules.",
    items: [
      {
        name: "Automatic quality scan",
        spec: "4 severity classes",
        detail: "Detects missing values, duplicate records, invalid dates/numbers, inconsistent text casing or spelling, and suspicious outliers with sample jumps.",
      },
      {
        name: "Standardization pipeline",
        spec: "Previewable · Reversible",
        detail: "Trim leading/trailing whitespace, collapse repeated spaces, apply upper/lower/title case, normalize DMY/MDY dates, and format phone numbers.",
      },
      {
        name: "Missing values & deduplication",
        spec: "Zero · Mean · Median · Mode · Fill · Remove",
        detail: "Handle blank cells per column or flag exact, column-keyed, or fuzzy duplicate records with explicit keep rules (first, last, or most complete).",
      },
      {
        name: "Multi-rule Find & Replace",
        spec: "Exact · Contains · Starts · Ends · Regex · Mapping",
        detail: "Chain ordered replacement rules targeting specific columns or the whole table, including multi-pair value mapping tables.",
      },
    ],
  },
  {
    id: "arrange",
    number: "03",
    title: "Arrange & Calculated Fields",
    summary: "Shape the active report dataset with live formulas, filters, and nested totals.",
    items: [
      {
        name: "Visual multi-condition filtering",
        spec: "AND / OR · Saved presets",
        detail: "Filter text, numbers, dates, booleans, and lists with explicit rules for whether missing values are included.",
      },
      {
        name: "Multi-column sorting",
        spec: "Smart natural · Literal · Custom priority",
        detail: "Stack multiple sort rules with control over alphanumeric ordering, case sensitivity, and blank placement (first or last).",
      },
      {
        name: "Nested grouping & totals",
        spec: "Up to 5 group levels · 10 aggregations",
        detail: "Organize rows by shared categories (including date-by-day grouping) and compute subtotals and grand totals (count, distinct, sum, avg, median, stddev).",
      },
      {
        name: "Calculated formula columns",
        spec: "Visual builder + formula bar",
        detail: "Create derived numeric or logical columns referencing source columns (with circular/order linting) that recalculate alongside updates.",
      },
    ],
  },
  {
    id: "report",
    number: "04",
    title: "Report Elements & Exports",
    summary: "Design executive vector PDFs and clean data exports directly in the browser.",
    items: [
      {
        name: "Report Elements visual suite",
        spec: "12 vector visual types · Up to 16 per PDF",
        detail: "Render crisp Column bar, Ranked bars, Grouped bar, Line trend, Area chart, Donut, Pie, Waterfall, Histogram, Scatter plot, Target gauge, and KPI sparkline.",
      },
      {
        name: "Brand identity & header controls",
        spec: "Logo · Color · Phone · 9 social platforms",
        detail: "Upload a PNG or JPG logo, choose from 5 header layouts and 8 color presets, add summary KPI cards, and attach clickable website and social links.",
      },
      {
        name: "Precision print geometry",
        spec: "A4 · Letter · 6–16 pt · Single or Sectioned",
        detail: "Auto-orientation, narrow/standard/wide margins, repeating column headers, collapsed-group mode, and multi-section horizontal splitting for wide tables.",
      },
      {
        name: "Multi-format exports",
        spec: "PDF · XLSX · CSV · JSON",
        detail: "Generate vector PDFs off-thread with a live document preview, or export clean CSV (with formula-injection protection), multi-sheet Excel, or JSON.",
      },
    ],
  },
];

export function FeaturesPage({ onBack }: { onBack: () => void }) {
  const [category, setCategory] = useState<FeatureCategory>("all");

  const visibleGroups = category === "all" ? FEATURE_GROUPS : FEATURE_GROUPS.filter((group) => group.id === category);
  const sections = [
    ...visibleGroups.map((group) => ({ id: group.id, label: `${group.number}. ${group.title}` })),
    { id: "specs", label: "05. Technical specifications" },
  ];

  return (
    <PageShell
      page="features"
      onBack={onBack}
      eyebrow="Product Capabilities"
      title="Everything included in the DocBit workspace"
      lead="Inspect, standardize, calculate, and compose vector PDF deliverables without formulas or server uploads."
      sections={sections}
    >
      {/* Interactive category filter */}
      <div className="rounded-2xl border border-border bg-card/90 p-3 shadow-sm backdrop-blur-sm">
        <p className="text-xs font-semibold text-foreground">Filter by workspace stage</p>
        <div role="tablist" aria-label="Filter features by workspace stage" className="mt-2 flex flex-wrap gap-1 rounded-xl bg-muted/75 p-1">
          {[
            { id: "all", label: "All stages" },
            { id: "grid", label: "01. Import & Grid" },
            { id: "clean", label: "02. Clean & Scan" },
            { id: "arrange", label: "03. Arrange & Calculate" },
            { id: "report", label: "04. Report & Export" },
          ].map((tab) => {
            const active = category === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCategory(tab.id as FeatureCategory)}
                className={cn(
                  "min-h-9 shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-[background-color,color,box-shadow] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-10",
                  active
                    ? "bg-card text-foreground shadow-sm ring-1 ring-border"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {visibleGroups.map((group) => (
        <EditorialSection key={group.id} id={group.id} number={group.number} title={group.title} summary={group.summary}>
          <dl className="divide-y divide-border border-y border-border">
            {group.items.map((item) => (
              <div key={item.name} className="grid gap-2 py-4 sm:grid-cols-[15rem_minmax(0,1fr)] sm:gap-6">
                <dt className="min-w-0">
                  <span className="block text-sm font-semibold text-foreground">{item.name}</span>
                  <span className="mt-0.5 block text-xs font-medium text-primary">{item.spec}</span>
                </dt>
                <dd className="text-sm leading-6 text-muted-foreground">{item.detail}</dd>
              </div>
            ))}
          </dl>
        </EditorialSection>
      ))}

      <EditorialSection id="specs" number="05" title="Technical specifications" summary="Supported input/output limits and rendering controls.">
        <div className="overflow-x-auto border-y border-border">
          <table className="w-full border-collapse text-left text-xs sm:text-sm">
            <tbody className="divide-y divide-border">
              {[
                ["Import file types", "Excel (.xlsx, .xls, .xlsm), CSV, TSV, JSON"],
                ["Maximum file size", `${MAX_UPLOAD_LABEL} (200,000+ delimited rows supported via streaming parser)`],
                ["Column types", "Text, Number, Date (ISO, DMY, MDY), Boolean, URL, Mixed, Empty"],
                ["Report Elements", "12 vector visual types · Up to 16 active visuals per PDF (before or after table)"],
                ["PDF page & typography", "A4, Letter · Auto/Portrait/Landscape · Narrow/Standard/Wide margins · 6–16 pt text"],
                ["Export formats", "Vector PDF, Multi-sheet Excel (.xlsx), RFC CSV (formula-safe), JSON"],
              ].map(([key, value]) => (
                <tr key={key}>
                  <th scope="row" className="w-44 px-4 py-3 font-semibold text-foreground sm:w-56">
                    {key}
                  </th>
                  <td className="px-4 py-3 tabular-nums text-muted-foreground">{value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </EditorialSection>
    </PageShell>
  );
}

/* -------------------------------- Terms -------------------------------- */

const TERMS_CLAUSES = [
  {
    id: "service",
    title: "The service",
    paragraphs: [
      "DocBit is a free, browser-based workspace for preparing structured data and generating PDF reports without requiring an account.",
      "The application and website are provided “as is” and “as available”, without warranties of any kind, whether express, implied, or statutory.",
    ],
  },
  {
    id: "data",
    title: "Local file handling",
    paragraphs: [
      "DocBit processes your selected files locally inside your browser. Your imported files, datasets, and generated PDF reports are not uploaded to DocBit application servers.",
      "Where advertising partners are active, third-party ad networks may use cookies or similar technologies under their own policies.",
    ],
  },
  {
    id: "use",
    title: "Acceptable use & content responsibility",
    paragraphs: [
      "You agree to use DocBit solely for lawful purposes and only with data you are authorized to inspect, transform, and share.",
      "You remain solely responsible for verifying permissions, protecting sensitive records on your own device, and complying with laws applicable to your datasets.",
    ],
  },
  {
    id: "advice",
    title: "Verification & no professional advice",
    paragraphs: [
      "Generated spreadsheets, calculations, summary cards, charts, and PDF documents depend directly on the source values and configurations you choose.",
      "Outputs from DocBit do not constitute financial, accounting, legal, medical, or regulatory advice. Review figures, formulas, and page layouts before relying on or distributing any report.",
    ],
  },
  {
    id: "liability",
    title: "Limitation of liability",
    paragraphs: [
      "To the fullest extent permitted by applicable law, DocBit and its contributors shall not be liable for any direct, indirect, incidental, special, or consequential damages, or loss of data or business interruption, arising out of your use or inability to use the application.",
    ],
  },
  {
    id: "changes",
    title: "Updates to DocBit & these terms",
    paragraphs: [
      "DocBit is actively improved over time; tools and interface behavior may be added, modified, or refined.",
      "We may revise these Terms of Use occasionally. The “Last updated” date reflects the latest version, and continued use of DocBit after revisions constitutes acceptance of the updated terms.",
    ],
  },
  {
    id: "contact",
    title: "Contact",
    paragraphs: [],
  },
];

export function TermsPage({ onBack }: { onBack: () => void }) {
  const updated = "23 December 2026";
  const sections = TERMS_CLAUSES.map((clause, index) => ({
    id: clause.id,
    label: `${String(index + 1).padStart(2, "0")}. ${clause.title}`,
  }));

  return (
    <PageShell
      page="terms"
      onBack={onBack}
      eyebrow="Legal Documentation"
      title="Terms of Use"
      lead="These terms govern your access to and use of the DocBit web application and public site at docbit.in."
      meta={`Last updated: ${updated}`}
      sections={sections}
    >
      <div className="max-w-3xl divide-y divide-border border-y border-border">
        {TERMS_CLAUSES.map((clause, index) => (
          <section key={clause.id} id={clause.id} className="scroll-mt-24 lg:scroll-mt-8 py-6">
            <div className="flex items-baseline gap-3">
              <span className="shrink-0 text-xs font-semibold tabular-nums text-primary">
                {String(index + 1).padStart(2, "0")}
              </span>
              <h2 className="text-base font-semibold text-foreground sm:text-lg">{clause.title}</h2>
            </div>
            <div className="mt-2.5 space-y-3 text-sm leading-7 text-muted-foreground">
              {clause.paragraphs.map((text) => (
                <p key={text}>{text}</p>
              ))}
              {clause.id === "contact" ? (
                <p>
                  Questions regarding DocBit or these terms can be sent to{" "}
                  <a className="font-medium text-primary underline" href={`mailto:${CONTACT_EMAIL}`}>
                    {CONTACT_EMAIL}
                  </a>
                  .
                </p>
              ) : null}
            </div>
          </section>
        ))}
      </div>
    </PageShell>
  );
}

/* ------------------------------- Privacy ------------------------------- */

export function PrivacyPage({ onBack }: { onBack: () => void }) {
  const updated = "23 December 2026";
  const sections = [
    { id: "summary", label: "Data handling summary" },
    { id: "scope", label: "01. Scope & controller" },
    { id: "files", label: "02. Files & local storage" },
    { id: "hosting", label: "03. Hosting & delivery logs" },
    { id: "advertising", label: "04. Advertising & cookies" },
    { id: "choices", label: "05. Consent & browser controls" },
    { id: "changes", label: "06. Policy updates" },
    { id: "contact", label: "07. Contact" },
  ];

  return (
    <PageShell
      page="privacy"
      onBack={onBack}
      eyebrow="Legal Documentation"
      title="Privacy Policy"
      lead="How DocBit handles files locally in your browser and interacts with hosting and advertising services on docbit.in."
      meta={`Last updated: ${updated}`}
      sections={sections}
    >
      <section id="summary" className="scroll-mt-24 lg:scroll-mt-8">
        <h2 className="text-lg font-semibold text-foreground">Data handling at a glance</h2>
        <div className="mt-3 overflow-x-auto border-y border-border">
          <table className="w-full border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-foreground">
                <th className="px-4 py-3 font-semibold">Category</th>
                <th className="px-4 py-3 font-semibold">Where stored / processed</th>
                <th className="px-4 py-3 font-semibold">Sent to DocBit servers?</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-muted-foreground">
              <tr>
                <td className="px-4 py-3 font-medium text-foreground">Imported files &amp; PDF exports</td>
                <td className="px-4 py-3">In-browser memory &amp; Web Workers</td>
                <td className="px-4 py-3 font-medium text-foreground">No — stays on your device</td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-medium text-foreground">Theme &amp; UI preferences</td>
                <td className="px-4 py-3">Browser localStorage</td>
                <td className="px-4 py-3 font-medium text-foreground">No — local browser only</td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-medium text-foreground">Page request telemetry</td>
                <td className="px-4 py-3">CDN &amp; hosting edge infrastructure</td>
                <td className="px-4 py-3">Standard HTTP request metadata (IP, URL, UA)</td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-medium text-foreground">Public page ads (when enabled)</td>
                <td className="px-4 py-3">Google AdSense partners</td>
                <td className="px-4 py-3">Handled via Google ad tags &amp; cookies</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <div className="max-w-3xl divide-y divide-border border-y border-border">
        <section id="scope" className="scroll-mt-24 lg:scroll-mt-8 py-6">
          <div className="flex items-baseline gap-3">
            <span className="shrink-0 text-xs font-semibold tabular-nums text-primary">01</span>
            <h2 className="text-base font-semibold text-foreground sm:text-lg">Scope &amp; applicability</h2>
          </div>
          <div className="mt-2.5 space-y-3 text-sm leading-7 text-muted-foreground">
            <p>
              This policy applies to the DocBit website and browser application at docbit.in. DocBit does not require user registration or accounts for spreadsheet preparation and PDF generation.
            </p>
            <p>
              For privacy questions, contact{" "}
              <a className="font-medium text-primary underline" href={`mailto:${CONTACT_EMAIL}`}>
                {CONTACT_EMAIL}
              </a>
              .
            </p>
          </div>
        </section>

        <section id="files" className="scroll-mt-24 lg:scroll-mt-8 py-6">
          <div className="flex items-baseline gap-3">
            <span className="shrink-0 text-xs font-semibold tabular-nums text-primary">02</span>
            <h2 className="text-base font-semibold text-foreground sm:text-lg">Your files &amp; browser storage</h2>
          </div>
          <div className="mt-2.5 space-y-3 text-sm leading-7 text-muted-foreground">
            <p>
              When you choose an Excel, CSV, TSV, or JSON file, DocBit parses, transforms, and renders PDFs locally inside your browser. Neither source spreadsheet cells nor exported documents are transmitted to DocBit application servers.
            </p>
            <p>
              Your active spreadsheet data stays in browser memory during the open session; browser storage (localStorage) is used on your device solely for your light/dark appearance preference and interface banner dismissals.
            </p>
          </div>
        </section>

        <section id="hosting" className="scroll-mt-24 lg:scroll-mt-8 py-6">
          <div className="flex items-baseline gap-3">
            <span className="shrink-0 text-xs font-semibold tabular-nums text-primary">03</span>
            <h2 className="text-base font-semibold text-foreground sm:text-lg">Website hosting &amp; security operations</h2>
          </div>
          <div className="mt-2.5 space-y-3 text-sm leading-7 text-muted-foreground">
            <p>
              DocBit is served via web hosting and content-delivery infrastructure. When your browser fetches static pages or assets, hosting providers automatically process standard technical metadata such as IP address, requested URL, timestamp, browser/OS header, and diagnostic security logs to serve pages reliably and prevent abuse.
            </p>
          </div>
        </section>

        <section id="advertising" className="scroll-mt-24 lg:scroll-mt-8 py-6">
          <div className="flex items-baseline gap-3">
            <span className="shrink-0 text-xs font-semibold tabular-nums text-primary">04</span>
            <h2 className="text-base font-semibold text-foreground sm:text-lg">Google AdSense, cookies &amp; third-party vendors</h2>
          </div>
          <div className="mt-2.5 space-y-3 text-sm leading-7 text-muted-foreground">
            <p>
              Public documentation pages on DocBit may display advertisements delivered by Google AdSense. Google and authorized third-party ad technology vendors may set or read cookies, web beacons, IP addresses, or device identifiers when ads load. Workspace application screens do not render manual ad slots.
            </p>
            <p>
              These technologies measure ad delivery, prevent invalid traffic, cap ad frequency, and—subject to your consent and regional rules—personalize ads.
            </p>
            <p>
              Review{" "}
              <a className="font-medium text-primary underline" href="https://policies.google.com/technologies/partner-sites" target="_blank" rel="noopener noreferrer">
                how Google uses information from partner sites
              </a>
              , adjust personalization in{" "}
              <a className="font-medium text-primary underline" href="https://www.google.com/settings/ads" target="_blank" rel="noopener noreferrer">
                Google Ads Settings
              </a>
              , manage industry choices via{" "}
              <a className="font-medium text-primary underline" href="https://www.aboutads.info/choices/" target="_blank" rel="noopener noreferrer">
                YourAdChoices
              </a>
              , or inspect{" "}
              <a className="font-medium text-primary underline" href="https://support.google.com/adsense/answer/9012903" target="_blank" rel="noopener noreferrer">
                Google AdSense certified ad technology partners
              </a>
              .
            </p>
          </div>
        </section>

        <section id="choices" className="scroll-mt-24 lg:scroll-mt-8 py-6">
          <div className="flex items-baseline gap-3">
            <span className="shrink-0 text-xs font-semibold tabular-nums text-primary">05</span>
            <h2 className="text-base font-semibold text-foreground sm:text-lg">Cookies, consent &amp; user controls</h2>
          </div>
          <div className="mt-2.5 space-y-3 text-sm leading-7 text-muted-foreground">
            <p>
              You can clear site data or disable third-party cookies in browser settings at any time. Blocking ad scripts may hide advertising without affecting DocBit's local spreadsheet and PDF generation tools.
            </p>
            <p>
              Where regional privacy regulations require explicit ad consent, a Google-certified Consent Management Platform integrated with the IAB Transparency and Consent Framework governs available ad choices.
            </p>
          </div>
        </section>

        <section id="changes" className="scroll-mt-24 lg:scroll-mt-8 py-6">
          <div className="flex items-baseline gap-3">
            <span className="shrink-0 text-xs font-semibold tabular-nums text-primary">06</span>
            <h2 className="text-base font-semibold text-foreground sm:text-lg">Policy updates</h2>
          </div>
          <div className="mt-2.5 text-sm leading-7 text-muted-foreground">
            <p>
              We update this policy whenever product capabilities, browser storage behavior, advertising configurations, or legal obligations change. The revision date at the top indicates the latest effective version.
            </p>
          </div>
        </section>

        <section id="contact" className="scroll-mt-24 lg:scroll-mt-8 py-6">
          <div className="flex items-baseline gap-3">
            <span className="shrink-0 text-xs font-semibold tabular-nums text-primary">07</span>
            <h2 className="text-base font-semibold text-foreground sm:text-lg">Contact</h2>
          </div>
          <div className="mt-2.5 text-sm leading-7 text-muted-foreground">
            <p>
              For privacy inquiries or data-handling questions, email{" "}
              <a className="font-medium text-primary underline" href={`mailto:${CONTACT_EMAIL}`}>
                {CONTACT_EMAIL}
              </a>
              .
            </p>
          </div>
        </section>
      </div>
    </PageShell>
  );
}

/* ------------------------------ Feedback ------------------------------ */

const FEEDBACK_FORM_EMBED_URL = "https://docs.google.com/forms/d/e/1FAIpQLSdwzNBhThdsV-VKPV2tZG4YRXCn8U35S1hZ4HxoalAD20oz_g/viewform?embedded=true";

export function FeedbackPage({ onBack }: { onBack: () => void }) {
  return (
    <PageShell
      page="feedback"
      onBack={onBack}
      eyebrow="Product Feedback"
      title="Share your feedback"
      lead="Report a spreadsheet import edge case, suggest a new Report Element, or tell us how DocBit fits your workflow."
      sections={[]}
    >
      <div className="overflow-hidden rounded-2xl border border-border bg-card">
        <iframe
          title="DocBit feedback form"
          src={FEEDBACK_FORM_EMBED_URL}
          className="block min-h-[880px] w-full bg-background sm:min-h-[960px]"
          frameBorder="0"
          marginHeight={0}
          marginWidth={0}
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
        >
          Loading feedback form…
        </iframe>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4 text-xs text-muted-foreground">
        <span>Having trouble with the embedded form? Send your note directly instead.</span>
        <a href={`mailto:${CONTACT_EMAIL}`} className="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline">
          <Mail className="size-3.5" aria-hidden="true" /> {CONTACT_EMAIL}
        </a>
      </div>
    </PageShell>
  );
}

import { DOCBIT_LOGO, DOCBIT_SOCIAL_LINKS } from "./launch-brand.ts";
export type Cell = string | number | boolean | null;

export type ColumnType = "text" | "number" | "date" | "boolean" | "url" | "empty" | "mixed";

export type FileFormat = "csv" | "tsv" | "xlsx" | "xls" | "xlsm" | "json" | "sample";

export type SampleId = "sales" | "exams" | "inventory";

/* ---------------------------------------------------------------------------
 * Preparation configuration (Clean tool)
 *
 * Preparation is a config-driven, non-destructive transformation stage: the
 * imported dataset is never mutated. Every operation is reversible because
 * turning the configuration off (or undoing the configuration change through
 * the preparation history) restores the previous result.
 * ------------------------------------------------------------------------- */

export type TextCaseMode = "none" | "upper" | "lower" | "title";
export type PhoneStyle = "compact" | "spaced";
export type DuplicateMode = "off" | "exact" | "columns" | "similar";
export type DuplicateKeep = "first" | "last" | "fewest_missing" | "most_complete";
export type SimilarTolerance = "low" | "medium" | "high";

export type MissingStrategy =
  | "custom"
  | "zero"
  | "mean"
  | "median"
  | "mode"
  | "forward_fill"
  | "backward_fill"
  | "remove_rows"
  | "leave";

export type MissingFillRule = { strategy: MissingStrategy; value?: Cell };
export type MissingDetection = { useStandardMarkers: boolean; customMarkers: string[] };

export type PreparationConfig = {
  version: 2;
  text: { trim: boolean; collapseSpaces: boolean; caseMode: TextCaseMode; columnIds: string[] };
  dates: { normalize: boolean; order: "dmy" | "mdy"; columnIds: string[] };
  phones: { enabled: boolean; style: PhoneStyle; columnIds: string[] };
  missing: { detection: MissingDetection; fills: Record<string, MissingFillRule> };
  duplicates: { mode: DuplicateMode; columnIds: string[]; keep: DuplicateKeep; tolerance: SimilarTolerance };
};

export type PreparationStats = {
  trimmedValues: number;
  caseChanges: number;
  normalizedDates: number;
  standardizedPhones: number;
  filledMissing: number;
  rowsRemovedForMissing: number;
  duplicatesRemoved: number;
  recordsAffected: number;
};

export type ColumnFormat = {
  decimals: number;
  thousands: boolean;
  decimal: "dot" | "comma";
  currency: string;
  percent: "none" | "suffix" | "ratio";
  negative: "minus" | "parens";
  datePattern: "iso" | "dmy" | "mdy" | "long" | "datetime" | "custom";
  dateCustom: string;
  textCase: "none" | "upper" | "lower" | "title";
  textTrim: boolean;
  boolStyle: "text" | "check";
  boolTrue: string;
  boolFalse: string;
  urlStyle: "full" | "path" | "domain";
};

export type Column = {
  id: string;
  sourceName: string;
  name: string;
  type: ColumnType;
  typeLocked: boolean;
  included: boolean;
  align: "left" | "center" | "right";
  width: number;
  emptyDisplay: string;
  format: ColumnFormat;
  calculated?: { formula: string };
};

export type DataRow = {
  id: string;
  cells: Record<string, Cell>;
  structural: boolean;
  /** Original row position and structural meaning when imported from a document. */
  sourceRow?: number;
  sourceKind?: "separator" | "group-heading" | "subtotal" | "grand-total" | "repeated-header";
  /** Keeps a newly inserted blank row beside its anchor in transformed table views until it is edited. */
  viewAnchorId?: string;
};

export type FileMeta = {
  fileName: string;
  format: FileFormat;
  size: number;
  importedAt: string;
  headerRow: number;
  /** A merged or single-cell report title found above the detected column header. */
  documentTitle?: string;
  sheetName: string;
  sheetNames?: string[];
  delimiter: string;
  duplicateInSample: number;
  structuralCount: number;
  sampleId: SampleId | "";
  notes: string[];
};

export type Dataset = {
  columns: Column[];
  rows: DataRow[];
  meta: FileMeta;
};

export type FilterOp =
  | "eq"
  | "neq"
  | "contains"
  | "not_contains"
  | "starts"
  | "ends"
  | "gt"
  | "lt"
  | "gte"
  | "lte"
  | "between"
  | "date_eq"
  | "date_before"
  | "date_after"
  | "date_between"
  | "bool_true"
  | "bool_false"
  | "empty"
  | "not_empty"
  | "in_list"
  | "not_in_list";

export type FilterCondition = {
  id: string;
  columnId: string;
  op: FilterOp;
  value: string;
  value2: string;
  /**
   * Explicit missing-value behaviour for this condition. When false (the
   * default), a missing cell (blank, whitespace-only, or a configured marker)
   * never satisfies a value condition — including negations such as
   * "does not equal". When true, missing cells are treated as matching.
   */
  includeMissing?: boolean;
};

export type FilterState = {
  logic: "and" | "or";
  conditions: FilterCondition[];
};

/** A named, saved filter configuration the user can reapply. */
export type FilterPreset = { id: string; name: string; filters: FilterState };

export type SortDirection = "asc" | "desc";

export type SortRule = {
  id: string;
  columnId: string;
  direction: SortDirection;
  /** Where missing values land regardless of direction. Default: last. */
  empty?: "last" | "first";
  /** Text comparison behaviour. Default "default" is the app-wide collator (accent-sensitive, case-insensitive). */
  caseMode?: "default" | "insensitive" | "sensitive";
  /**
   * "smart" (default) compares by the column's data type with natural text
   * ordering; "natural" forces alphanumeric ordering for text; "literal"
   * compares raw code points.
   */
  mode?: "smart" | "natural" | "literal";
  /** Explicit value order for "custom" priority lists (smart mode ignores it unless provided). */
  customOrder?: string[];
};

export type ReplaceMatchMode = "contains" | "exact" | "starts" | "ends" | "regex";

export type ReplaceMappingEntry = { from: string; to: string };

export type ReplaceRule = {
  id: string;
  find: string;
  replace: string;
  columnId: string;
  caseSensitive: boolean;
  wholeCell: boolean;
  /** Matching mode. Legacy rules without it behave as: wholeCell ? exact : contains. */
  matchMode?: ReplaceMatchMode;
  /** Disabled rules are kept in the list but skipped by the engine and previews. */
  enabled?: boolean;
  /** Multi-value mapping table; overrides find/replace for this rule when non-empty. */
  mapping?: ReplaceMappingEntry[];
};

export type AggOp = "count" | "count_values" | "distinct_count" | "sum" | "avg" | "min" | "max" | "median" | "range" | "stddev";

export type Agg = {
  id: string;
  columnId: string | null;
  op: AggOp;
};

/** Grouping fields used by Arrange → Group. Related summary-row settings are persisted in TotalsConfig. */
export type GroupConfig = {
  columnIds: string[];
  dateModes?: Record<string, "day" | "timestamp">;
};

/** Subtotal and grand-total behavior configured alongside grouping in Arrange → Group. */
export type TotalsConfig = {
  showSubtotals: boolean;
  showGrandTotal: boolean;
  includeRecordCount: boolean;
  /** One numeric aggregation per selected numeric column. */
  aggs: Agg[];
  subtotalLabel: string;
  grandLabel: string;
};

export type ReportPreset = "ink" | "slate" | "forest" | "executive" | "editorial" | "minimal" | "academic" | "elegant";
export type PdfOutputMode = "table" | "professional";
export type ReportHeaderStyle = "corporate" | "editorial" | "minimal" | "executive" | "custom";
export type PdfContentBlock = "summary" | "kpis" | "findings" | "dataset";

export type ReportSocialPlatform = "website" | "instagram" | "facebook" | "linkedin" | "x" | "youtube" | "whatsapp" | "github" | "tiktok";
export type ReportSocialLink = { id: string; platform: ReportSocialPlatform; url: string };
export type ReportSummaryMode = "custom" | "automatic";
export type ReportSummaryOperation = "row_count" | "count_values" | "distinct_count" | "sum" | "average" | "minimum" | "maximum" | "top_group";
export type ReportSummaryCard = {
  id: string;
  label: string;
  value: string;
  mode?: ReportSummaryMode;
  operation?: ReportSummaryOperation;
  columnId?: string | null;
  groupByColumnId?: string | null;
  direction?: "asc" | "desc";
};

export type ReportVisualType =
  | "bar"
  | "horizontal_bar"
  | "grouped_bar"
  | "line"
  | "area"
  | "donut"
  | "pie"
  | "scatter"
  | "histogram"
  | "waterfall"
  | "gauge"
  | "kpi_sparkline";

export type ReportVisualPalette = "brand" | "ocean" | "emerald" | "executive" | "amber" | "editorial";
export type ReportVisualAgg = "sum" | "average" | "count" | "minimum" | "maximum" | "median";
export type ReportVisualSpan = "half" | "full";
export type ReportVisualDateGranularity = "auto" | "day" | "week" | "month" | "quarter" | "year";

export type ReportVisual = {
  id: string;
  type: ReportVisualType;
  title: string;
  subtitle?: string;
  enabled: boolean;
  span: ReportVisualSpan;
  palette: ReportVisualPalette;
  categoryColumnId?: string | null;
  valueColumnId?: string | null;
  seriesColumnId?: string | null;
  operation?: ReportVisualAgg;
  sort?: "desc" | "asc" | "natural";
  limit?: number;
  targetValue?: number | null;
  dateGranularity?: ReportVisualDateGranularity;
  showValues?: boolean;
  showTrendline?: boolean;
  note?: string;
};

export type ReportConfig = {
  paper: "a4" | "letter";
  orientation: "auto" | "portrait" | "landscape";
  /** Render group sections collapsed (headings and subtotals only) in the PDF. Independent of the workspace. */
  pdfGroupsCollapsed?: boolean;
  /** "single-page" keeps one custom-width page; "sections" splits very wide tables across standard pages. */
  wideLayout?: "single-page" | "sections";
  /** Optional for compatibility with workspaces saved before margin controls existed. */
  pageMargin?: "narrow" | "standard" | "wide";
  density: "compact" | "comfortable";
  fontSize: number;
  title: string;
  subtitle: string;
  organizationName: string;
  /** Short brand descriptor displayed beneath the organization name. */
  brandingDescription?: string;
  /** Brand identity accent, independent from the table header preset. */
  brandColor?: string;
  showReportingPeriod?: boolean;
  showRecordCount?: boolean;
  showReference?: boolean;
  /**
   * The single summary-card bar; maximum six cards. Each card is either a custom
   * detail (label + value) or an automatic insight (mode "automatic" with an
   * operation + column), mixed freely in one list.
   */
  summaryCards?: ReportSummaryCard[];
  /** Configured data visuals (charts, graphs, gauges, KPIs) rendered in the PDF. */
  visuals?: ReportVisual[];
  /** Placement of the visual analytics section relative to the data table. */
  visualsPosition?: "before_table" | "after_table";
  /** Optional heading above the visual analytics section in the PDF. */
  visualsSectionTitle?: string;
  reportingPeriod: string;
  documentReference: string;
  headerStyle: ReportHeaderStyle;
  logoDataUrl: string;
  logoAlt: string;
  logoScale: "small" | "medium" | "large";
  headerText: string;
  phoneNumber?: string;
  socialLinks?: ReportSocialLink[];
  reportingPeriodLabel?: string;
  recordCountLabel?: string;
  /** Optional creator/owner metadata card. */
  createdBy?: string;
  createdByLabel?: string;
  referenceLabel?: string;
  footerText: string;
  headerBg: string;
  headerFg: string;
  band: boolean;
  bandBg: string;
  groupBg: string;
  groupFg: string;
  totalBg: string;
  totalFg: string;
  grandBg: string;
  grandFg: string;
  border: boolean;
  borderColor: string;
  rowNumbers: boolean;
  repeatHeader: boolean;
  showDate: boolean;
  pageNumbers: boolean;
  wrap: boolean;
  filename: string;
  preset: ReportPreset;
  /** Independent on/off control for the report header block (first-page header and running page headers). */
  includeHeader: boolean;
  /** Render the complete branded header on every page or only page one. */
  headerPages?: "all" | "first";
  includeExecutiveSummary: boolean;
  includeKpis: boolean;
  includeFindings: boolean;
  /** Order of the main content blocks in generated PDFs. Missing/legacy values use the default order. */
  contentOrder?: PdfContentBlock[];
};

export type ToolId =
  | "overview"
  | "columns"
  | "filter"
  | "sort"
  | "clean"
  | "formula"
  | "groups"
  | "format"
  | "report";

export type Issue = {
  level: "error" | "warning";
  message: string;
};

export type Metric = {
  columnId: string | null;
  op: AggOp;
  value: number | null;
};

export type ViewItem =
  /** `key` is a stable, type-aware path key; `label` is display text only. */
  | { kind: "group"; key: string; depth: number; label: string; count: number }
  | { kind: "row"; key: string; row: DataRow; n: number }
  | { kind: "total"; key: string; depth: number; variant: "sub" | "grand"; label: string; metrics: Metric[] }
  /** Structural spacing between sibling groups. Never a dataset record. */
  | { kind: "separator"; key: string; depth: number };

export type GroupSummary = {
  label: string;
  depth: number;
  count: number;
  metrics: { columnId: string | null; columnName: string; op: AggOp; value: number | null }[];
};

export type ProcessResult = {
  columns: Column[];
  included: Column[];
  rows: DataRow[];
  view: ViewItem[];
  sourceRecords: number;
  formulaErrors: Record<string, string>;
  replacementHits: number;
  /** Statistics of the preparation (cleaning) stage, computed while applying it. */
  preparationStats: PreparationStats;
  /** Records that pass filters + search. */
  matchCount: number;
  /** Source records removed by filters, search and preparation exclusions. */
  excludedCount: number;
  summaries: GroupSummary[];
  grand: Metric[];
  /** Keys of every group in the full (expanded) view, for Expand/Collapse all. */
  groupKeys: string[];
};

/* ---------------------------------------------------------------------------
 * Data quality engine (Overview). Issues are observations with an explicit
 * severity class; they never modify the dataset by themselves.
 * ------------------------------------------------------------------------- */

export type QualitySeverity = "error" | "warning" | "anomaly" | "info";

export type QualityIssueType =
  | "missing_values"
  | "duplicate_records"
  | "invalid_dates"
  | "invalid_numbers"
  | "mixed_types"
  | "inconsistent_text"
  | "empty_column"
  | "outliers"
  | "repeated_identifiers"
  | "suspicious_values"
  | "whitespace_only"
  | "leading_zero_risk";

export type QualitySampleCell = { rowId: string; columnId: string; value: string };

export type QualityAction =
  | { kind: "open"; tool: ToolId }
  | { kind: "preparation"; label: string; patch: Partial<PreparationConfig> };

export type QualityIssue = {
  /** Stable identity (type + column + coarse fingerprint) used for dismissal. */
  id: string;
  type: QualityIssueType;
  severity: QualitySeverity;
  columnId: string | null;
  columnName?: string;
  rowsAffected: number;
  description: string;
  suggestion: string;
  /** 0–1; present where the detection is probabilistic. */
  confidence?: number;
  sample?: QualitySampleCell[];
  action?: QualityAction;
};

export function uid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-3)}`;
}

export function emptyFilters(): FilterState {
  return { logic: "and", conditions: [] };
}

export const MAX_GROUP_LEVELS = 5;

export function defaultGroups(): GroupConfig {
  return { columnIds: ["", ""] };
}

export function defaultTotals(): TotalsConfig {
  return {
    showSubtotals: false,
    showGrandTotal: false,
    includeRecordCount: false,
    aggs: [],
    subtotalLabel: "Subtotal",
    grandLabel: "Grand total",
  };
}

export const REPORT_PRESETS: Record<
  ReportPreset,
  Pick<
    ReportConfig,
    "headerBg" | "headerFg" | "bandBg" | "groupBg" | "groupFg" | "totalBg" | "totalFg" | "grandBg" | "grandFg"
  >
> = {
  ink: {
    headerBg: "#1C1F23",
    headerFg: "#F6F5F2",
    bandBg: "#F3F2EF",
    groupBg: "#E6EEF3",
    groupFg: "#1C3344",
    totalBg: "#E8E6E1",
    totalFg: "#1C1F23",
    grandBg: "#1C1F23",
    grandFg: "#F6F5F2",
  },
  slate: {
    headerBg: "#3D5A73",
    headerFg: "#F6F5F2",
    bandBg: "#F3F2EF",
    groupBg: "#E6EEF3",
    groupFg: "#1C3344",
    totalBg: "#E8E6E1",
    totalFg: "#1C1F23",
    grandBg: "#3D5A73",
    grandFg: "#F6F5F2",
  },
  forest: {
    headerBg: "#243F38",
    headerFg: "#F4F7F5",
    bandBg: "#F3F2EF",
    groupBg: "#E5EEEA",
    groupFg: "#1C3330",
    totalBg: "#E7EEEA",
    totalFg: "#1C1F23",
    grandBg: "#243F38",
    grandFg: "#F4F7F5",
  },
  executive: {
    headerBg: "#172B4D",
    headerFg: "#FFFFFF",
    bandBg: "#F1F4F8",
    groupBg: "#E3EAF4",
    groupFg: "#172B4D",
    totalBg: "#E8EDF5",
    totalFg: "#172B4D",
    grandBg: "#172B4D",
    grandFg: "#FFFFFF",
  },
  editorial: {
    headerBg: "#7A3E32",
    headerFg: "#FFFFFF",
    bandBg: "#F7F1EA",
    groupBg: "#F1E4D8",
    groupFg: "#5A3028",
    totalBg: "#EFE3D8",
    totalFg: "#2B2522",
    grandBg: "#7A3E32",
    grandFg: "#FFFFFF",
  },
  minimal: {
    headerBg: "#3B454D",
    headerFg: "#FFFFFF",
    bandBg: "#F6F7F8",
    groupBg: "#E9EEF1",
    groupFg: "#35424B",
    totalBg: "#E8ECEF",
    totalFg: "#20262B",
    grandBg: "#3B454D",
    grandFg: "#FFFFFF",
  },
  academic: {
    headerBg: "#254B66",
    headerFg: "#FFFFFF",
    bandBg: "#F0F4F7",
    groupBg: "#E1EAF0",
    groupFg: "#254B66",
    totalBg: "#E8EEF2",
    totalFg: "#1E2932",
    grandBg: "#254B66",
    grandFg: "#FFFFFF",
  },
  elegant: {
    headerBg: "#66513F",
    headerFg: "#FFFFFF",
    bandBg: "#F7F3ED",
    groupBg: "#EEE5D9",
    groupFg: "#554331",
    totalBg: "#EEE7DC",
    totalFg: "#2A241E",
    grandBg: "#66513F",
    grandFg: "#FFFFFF",
  },
};

export function stripExt(name: string): string {
  return name.replace(/\.[^.]+$/, "");
}

export function defaultReport(fileName = "Report"): ReportConfig {
  const title = (stripExt(fileName) || "Report").slice(0, 120);
  return {
    paper: "a4",
    orientation: "auto",
    pageMargin: "standard",
    density: "comfortable",
    fontSize: 9,
    title,
    subtitle: "",
    organizationName: "DocBit",
    brandingDescription: "Generate PDFs from Excel, CSV & JSON",
    brandColor: "#0062D0",
    showReportingPeriod: true,
    showRecordCount: true,
    showReference: true,
    // Summary cards are entirely user-managed; start with an empty bar.
    summaryCards: [],
    visuals: [],
    visualsPosition: "before_table",
    visualsSectionTitle: "Visual insights",
    reportingPeriod: "",
    documentReference: "+91 0123456789",
    headerStyle: "corporate",
    logoDataUrl: DOCBIT_LOGO,
    logoAlt: "DocBit",
    logoScale: "medium",
    headerText: "",
    phoneNumber: "",
    socialLinks: DOCBIT_SOCIAL_LINKS.map((link) => ({ ...link })),
    reportingPeriodLabel: "Reporting period",
    recordCountLabel: "Records",
    createdBy: "Inayat",
    createdByLabel: "Created by",
    referenceLabel: "Enquiry",
    footerText: "",
    ...REPORT_PRESETS.ink,
    band: true,
    border: true,
    borderColor: "#D9D6CF",
    rowNumbers: false,
    repeatHeader: true,
    // The generated date is on by default; users can turn it off per report.
    showDate: true,
    pageNumbers: true,
    wrap: true,
    filename: `${title} report.pdf`,
    preset: "ink",
    includeHeader: true,
    headerPages: "first",
    includeExecutiveSummary: false,
    includeKpis: false,
    includeFindings: false,
    contentOrder: ["kpis", "dataset"],
  };
}

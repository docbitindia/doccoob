import { defaultPreparation } from "./cleaning.ts";
import { defaultFormat } from "./format.ts";
import { resolveVisualData } from "./pdf-visuals.ts";
import { processDataset } from "./process.ts";
import { datasetFromRecords } from "./table.ts";
import {
  REPORT_PRESETS,
  defaultGroups,
  defaultTotals,
  defaultReport,
  emptyFilters,
  type Cell,
  type Column,
  type Dataset,
  type FilterPreset,
  type FilterState,
  type GroupConfig,
  type PreparationConfig,
  type TotalsConfig,
  type ReplaceRule,
  type ReportConfig,
  type ReportSummaryCard,
  type ReportVisual,
  type SampleId,
  type SortRule,
} from "./types.ts";

export type PresetPatch = {
  dataset: Dataset;
  filters: FilterState;
  sorts: SortRule[];
  replacements: ReplaceRule[];
  groups: GroupConfig;
  totals: TotalsConfig;
  report: ReportConfig;
};

function rng(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function iso(dayOffset: number): string {
  const dt = new Date(Date.UTC(2026, 0, 6 + dayOffset));
  return dt.toISOString().slice(0, 10);
}

function pick<T>(rand: () => number, list: readonly T[]): T {
  return list[Math.floor(rand() * list.length)] as T;
}

export function buildSample(id: SampleId): Dataset {
  if (id === "sales") return salesSample();
  if (id === "exams") return examSample();
  return inventorySample();
}

function salesSample(): Dataset {
  const rand = rng(2026);
  const reps: Record<string, readonly string[]> = {
    Kashmir: ["Aisha Dar", "Rohit Bhat", "Meher Lone"],
    Delhi: ["Anika Shah", "Vikram Sethi"],
    Mumbai: ["Neel Joshi", "Sara Kamat"],
    Bengaluru: ["Dev Iyer", "Priya Rao"],
    Jaipur: ["Imran Qureshi", "Lata Menon"],
    Kochi: ["Arun Nair", "Diya Thomas"],
  };
  const regions = Object.keys(reps);
  const catalog = [
    { product: "Pashmina shawl", category: "Textiles", price: 2400 },
    { product: "Saffron, 2g", category: "Grocery", price: 420 },
    { product: "Walnut kernel, 500g", category: "Grocery", price: 360 },
    { product: "Copper samovar", category: "Home", price: 3200 },
    { product: "Notebook set", category: "Stationery", price: 180 },
    { product: "Desk lamp", category: "Home", price: 1450 },
    { product: "Green tea, 100g", category: "Grocery", price: 260 },
    { product: "Wool cap", category: "Textiles", price: 890 },
  ] as const;
  const notes = ["", "", "Gift wrap", "Priority desk", "Repeat customer", ""];
  const records: Record<string, Cell>[] = [];
  for (let i = 0; i < 140; i += 1) {
    const region = rand() < 0.36 ? "Kashmir" : pick(rand, regions.slice(1));
    const item = pick(rand, catalog);
    const statusRoll = rand();
    let status = statusRoll < 0.55 ? "Closed" : statusRoll < 0.78 ? "Pending" : "In Progress";
    if (status === "Pending" && rand() < 0.45) status = "pending";
    records.push({
      Date: iso(i % 48),
      Region: region,
      Representative: pick(rand, reps[region] ?? ["Aisha Dar"]),
      Product: item.product,
      Category: item.category,
      Quantity: i === 17 || i === 90 ? null : 1 + Math.floor(rand() * 8),
      "Unit Price": item.price,
      Status: status,
      Notes: pick(rand, notes),
    });
  }
  records.push({ ...records[0] });
  return datasetFromRecords(records, { fileName: "Kashmir sales sample", sampleId: "sales" });
}

function examSample(): Dataset {
  const rand = rng(42);
  const departments = ["Science", "Commerce", "Arts"] as const;
  const subjects: Record<string, readonly string[]> = {
    Science: ["Physics", "Chemistry", "Biology"],
    Commerce: ["Accounts", "Economics", "Business"],
    Arts: ["History", "Literature", "Geography"],
  };
  const students = ["Amina", "Bilal", "Chen", "Diya", "Farhan", "Gauri", "Harsh", "Iqra", "Jatin", "Kavya", "Leela", "Mohit"];
  const records: Record<string, Cell>[] = [];
  students.forEach((student, s) => {
    const department = departments[s % departments.length] ?? "Science";
    for (const subject of subjects[department] ?? []) {
      const absent = rand() < 0.08;
      records.push({
        "Exam date": iso((s * 3 + records.length) % 20),
        Student: student,
        Department: department,
        Subject: subject,
        "Obtained marks": absent ? null : 35 + Math.floor(rand() * 65),
        "Total marks": 100,
        Attendance: absent ? "No" : "Yes",
      });
    }
  });
  return datasetFromRecords(records, { fileName: "Exam results sample", sampleId: "exams" });
}

function inventorySample(): Dataset {
  const rand = rng(7);
  const tree = [
    { category: "Pantry", sub: "Staples", product: "Rice, 5kg", cost: 420, price: 540 },
    { category: "Pantry", sub: "Staples", product: "Wheat flour, 5kg", cost: 210, price: 280 },
    { category: "Pantry", sub: "Tea", product: "Green tea, 100g", cost: 160, price: 260 },
    { category: "Stationery", sub: "Paper", product: "Notebook set", cost: 90, price: 180 },
    { category: "Stationery", sub: "Paper", product: "Exam pad", cost: 40, price: 75 },
    { category: "Home", sub: "Lighting", product: "Desk lamp", cost: 890, price: 1450 },
    { category: "Home", sub: "Kitchen", product: "Copper samovar", cost: 2100, price: 3200 },
    { category: "Textiles", sub: "Winter", product: "Wool cap", cost: 420, price: 890 },
  ] as const;
  const warehouses = ["Srinagar", "Delhi", "Pune"] as const;
  const records: Record<string, Cell>[] = [];
  tree.forEach((item, index) => {
    warehouses.forEach((warehouse, w) => {
      const roll = rand();
      const status = roll < 0.15 ? "ok" : roll < 0.3 ? "Low" : roll < 0.4 ? "OK" : "In stock";
      records.push({
        SKU: `DB-${String(index + 1).padStart(3, "0")}-${w + 1}`,
        Product: item.product,
        Category: item.category,
        Subcategory: item.sub,
        Warehouse: warehouse,
        Quantity: Math.floor(rand() * 80),
        "Purchase cost": item.cost,
        "Selling price": item.price,
        Status: status,
        "Supplier URL": `https://example.com/suppliers/${item.category.toLowerCase()}`,
      });
    });
  });
  return datasetFromRecords(records, { fileName: "Warehouse stock sample", sampleId: "inventory" });
}

function findColumn(dataset: Dataset, name: string): Column | undefined {
  const key = name.toLowerCase();
  return dataset.columns.find((column) => column.name.toLowerCase() === key);
}

export function presetFor(id: SampleId, dataset: Dataset): PresetPatch | null {
  if (id === "sales") return kashmirPreset(dataset);
  if (id === "exams") return examPreset(dataset);
  return inventoryPreset(dataset);
}

function kashmirPreset(dataset: Dataset): PresetPatch | null {
  const region = findColumn(dataset, "Region");
  const status = findColumn(dataset, "Status");
  const rep = findColumn(dataset, "Representative");
  const date = findColumn(dataset, "Date");
  const price = findColumn(dataset, "Unit Price");
  const qty = findColumn(dataset, "Quantity");
  if (!region || !status || !rep || !date || !price || !qty) return null;
  const revenue: Column = {
    id: "calc_revenue",
    sourceName: "Revenue",
    name: "Revenue",
    type: "number",
    typeLocked: true,
    included: true,
    align: "left",
    width: 140,
    emptyDisplay: "",
    format: { ...defaultFormat(), decimals: 0, thousands: true, currency: "₹" },
    calculated: { formula: "[Quantity] * [Unit Price]" },
  };
  const columns = dataset.columns
    .filter((column) => column.id !== revenue.id)
    .map((column) => {
      if (column.id === price.id) return { ...column, format: { ...column.format, currency: "₹", decimals: 0, thousands: true } };
      if (column.id === qty.id) return { ...column, format: { ...column.format, decimals: 0, thousands: true } };
      return column;
    });
  columns.push(revenue);
  const report = defaultReport("Kashmir sales");
  report.title = "Kashmir sales above ₹1,000";
  report.subtitle = "Filtered, calculated, and grouped on this device";
  report.filename = "Kashmir sales report.pdf";
  report.orientation = "landscape";
  return {
    dataset: { ...dataset, columns },
    filters: {
      logic: "and",
      conditions: [
        { id: "f_region", columnId: region.id, op: "eq", value: "Kashmir", value2: "" },
        { id: "f_revenue", columnId: revenue.id, op: "gt", value: "1000", value2: "" },
      ],
    },
    sorts: [{ id: "s_date", columnId: date.id, direction: "asc" }],
    replacements: [
      {
        id: "p_status",
        find: "Pending",
        replace: "In Progress",
        columnId: status.id,
        caseSensitive: false,
        wholeCell: true,
      },
    ],
    groups: { ...defaultGroups(), columnIds: [rep.id, ""] },
    totals: {
      ...defaultTotals(),
      showSubtotals: true,
      showGrandTotal: true,
      includeRecordCount: true,
      aggs: [{ id: "a_sum", columnId: revenue.id, op: "sum" }],
    },
    report,
  };
}

function examPreset(dataset: Dataset): PresetPatch | null {
  const obtained = findColumn(dataset, "Obtained marks");
  const total = findColumn(dataset, "Total marks");
  const department = findColumn(dataset, "Department");
  if (!obtained || !total || !department) return null;
  const percentage: Column = {
    id: "calc_percentage",
    sourceName: "Percentage",
    name: "Percentage",
    type: "number",
    typeLocked: true,
    included: true,
    align: "left",
    width: 130,
    emptyDisplay: "",
    format: { ...defaultFormat(), decimals: 1, thousands: false, percent: "suffix" },
    calculated: { formula: "([Obtained marks] / [Total marks]) * 100" },
  };
  const report = defaultReport("Exam results");
  report.title = "Results by department";
  report.subtitle = "Percentage is calculated from obtained and total marks";
  report.filename = "Exam results report.pdf";
  return {
    dataset: { ...dataset, columns: [...dataset.columns.filter((column) => column.id !== percentage.id), percentage] },
    filters: emptyFilters(),
    sorts: [],
    replacements: [],
    groups: { ...defaultGroups(), columnIds: [department.id, ""] },
    totals: {
      ...defaultTotals(),
      showSubtotals: true,
      showGrandTotal: true,
      includeRecordCount: true,
      aggs: [{ id: "a_avg", columnId: percentage.id, op: "avg" }],
    },
    report,
  };
}

function inventoryPreset(dataset: Dataset): PresetPatch | null {
  const status = findColumn(dataset, "Status");
  const category = findColumn(dataset, "Category");
  const sub = findColumn(dataset, "Subcategory");
  const qty = findColumn(dataset, "Quantity");
  if (!status || !category || !sub || !qty) return null;
  const report = defaultReport("Warehouse stock");
  report.title = "Stock by category";
  report.subtitle = "Status labels cleaned before grouping";
  report.filename = "Warehouse stock report.pdf";
  report.orientation = "landscape";
  const replacement: ReplaceRule = {
    id: "p_ok",
    find: "ok",
    replace: "OK",
    columnId: status.id,
    caseSensitive: false,
    wholeCell: true,
  };
  return {
    dataset,
    filters: emptyFilters(),
    sorts: [],
    replacements: [replacement],
    groups: { ...defaultGroups(), columnIds: [category.id, sub.id] },
    totals: {
      ...defaultTotals(),
      showSubtotals: true,
      showGrandTotal: true,
      includeRecordCount: true,
      aggs: [{ id: "a_qty", columnId: qty.id, op: "sum" }],
    },
    report,
  };
}

export const SAMPLE_CARDS: { id: SampleId; title: string; detail: string; preset: string }[] = [
  {
    id: "sales",
    title: "Sales ledger",
    detail: "Regions, prices, and messy status labels. Includes the Kashmir example.",
    preset: "Open the Kashmir report",
  },
  {
    id: "exams",
    title: "Exam results",
    detail: "Marks by department, ready for a percentage column and subtotals.",
    preset: "Add percentages",
  },
  {
    id: "inventory",
    title: "Warehouse stock",
    detail: "Categories, costs, and a supplier link. Status values need a cleanup.",
    preset: "Summarize stock",
  },
];

export type ShowcasePreset = PresetPatch & {
  originalRows: Dataset["rows"];
  originalColumns: Dataset["columns"];
  preparation: PreparationConfig;
  filterPresets: FilterPreset[];
};

/** Pre-prepared Q1 Operations & Revenue workspace with nested groups, formulas, KPIs, and Report Elements. */
export function buildShowcaseSamplePreset(): ShowcasePreset {
  const regions = [
    { name: "North", reps: ["M. Patel", "E. Brooks"], slug: "north", unitBias: 14 },
    { name: "West", reps: ["S. Chen", "K. Tanaka"], slug: "west", unitBias: 11 },
    { name: "South", reps: ["A. Gomez", "D. Alvarez"], slug: "south", unitBias: 9 },
    { name: "East", reps: ["R. Nair", "L. Okafor"], slug: "east", unitBias: 10 },
  ] as const;
  const categories = [
    { name: "Cloud Services", price: 1450, costRatio: 0.42 },
    { name: "Enterprise Hardware", price: 2200, costRatio: 0.58 },
    { name: "Advisory & Support", price: 950, costRatio: 0.34 },
  ] as const;
  const tiers = ["Enterprise", "Mid-Market", "Growth"] as const;

  const records: Record<string, Cell>[] = [];
  let idx = 0;
  for (let monthOffset = 0; monthOffset < 3; monthOffset += 1) {
    for (const region of regions) {
      for (let c = 0; c < categories.length; c += 1) {
        const category = categories[c]!;
        const day = 4 + ((idx * 3) % 24);
        const dt = new Date(Date.UTC(2026, monthOffset, day)).toISOString().slice(0, 10);
        const units = region.unitBias + ((idx * 3 + c * 5) % 14);
        const gross = units * category.price;
        const cost = Math.round((gross * category.costRatio) / 50) * 50;
        const rep = region.reps[idx % region.reps.length]!;
        const tier = tiers[(idx + c) % tiers.length]!;
        const status = idx % 7 === 0 ? "approved" : idx % 3 === 0 ? "Approved" : "Paid";
        records.push({
          Date: dt,
          Region: region.name,
          Category: category.name,
          "Account Owner": rep,
          "Client Tier": tier,
          Units: units,
          "Unit Price": category.price,
          Cost: cost,
          Status: status,
          Verified: idx % 5 !== 0,
          "Portal Link": `https://ops.docbit.app/regions/${region.slug}/${c + 1}`,
        });
        idx += 1;
      }
    }
  }

  const baseDataset = datasetFromRecords(records, {
    fileName: "Operations_Q1_Sample.xlsx",
    format: "sample",
  });
  const originalRows = baseDataset.rows;
  const originalColumns = baseDataset.columns;

  const dateCol = findColumn(baseDataset, "Date")!;
  const regionCol = findColumn(baseDataset, "Region")!;
  const categoryCol = findColumn(baseDataset, "Category")!;
  const ownerCol = findColumn(baseDataset, "Account Owner")!;
  const tierCol = findColumn(baseDataset, "Client Tier")!;
  const unitsCol = findColumn(baseDataset, "Units")!;
  const unitPriceCol = findColumn(baseDataset, "Unit Price")!;
  const costCol = findColumn(baseDataset, "Cost")!;
  const statusCol = findColumn(baseDataset, "Status")!;

  const revenueCol: Column = {
    id: "calc_revenue",
    sourceName: "Revenue",
    name: "Revenue",
    type: "number",
    typeLocked: true,
    included: true,
    align: "right",
    width: 132,
    emptyDisplay: "",
    format: { ...defaultFormat(), decimals: 0, thousands: true, currency: "$" },
    calculated: { formula: "[Units] * [Unit Price]" },
  };
  const marginCol: Column = {
    id: "calc_margin",
    sourceName: "Net Margin",
    name: "Net Margin",
    type: "number",
    typeLocked: true,
    included: true,
    align: "right",
    width: 136,
    emptyDisplay: "",
    format: { ...defaultFormat(), decimals: 0, thousands: true, currency: "$" },
    calculated: { formula: "[Revenue] - [Cost]" },
  };

  const columns = baseDataset.columns.map((column) => {
    if (column.id === unitPriceCol.id || column.id === costCol.id) {
      return {
        ...column,
        align: "right" as const,
        format: { ...column.format, decimals: 0, thousands: true, currency: "$" },
      };
    }
    if (column.id === unitsCol.id) {
      return {
        ...column,
        align: "right" as const,
        format: { ...column.format, decimals: 0, thousands: true },
      };
    }
    return column;
  });
  columns.push(revenueCol, marginCol);

  const dataset: Dataset = { ...baseDataset, columns };
  const filters = emptyFilters();
  const sorts: SortRule[] = [{ id: "sort_q1_date", columnId: dateCol.id, direction: "asc" }];
  const replacements: ReplaceRule[] = [
    {
      id: "rep_q1_status",
      find: "approved",
      replace: "Approved",
      columnId: statusCol.id,
      caseSensitive: false,
      wholeCell: true,
      matchMode: "exact",
      enabled: true,
    },
  ];
  const groups: GroupConfig = { columnIds: [regionCol.id, categoryCol.id] };
  const totals: TotalsConfig = {
    showSubtotals: true,
    showGrandTotal: true,
    includeRecordCount: true,
    aggs: [
      { id: "agg_rev_sum", columnId: revenueCol.id, op: "sum" },
      { id: "agg_margin_sum", columnId: marginCol.id, op: "sum" },
      { id: "agg_units_sum", columnId: unitsCol.id, op: "sum" },
    ],
    subtotalLabel: "Subtotal",
    grandLabel: "Grand total",
  };
  const basePrep = defaultPreparation();
  const preparation: PreparationConfig = {
    ...basePrep,
    text: { ...basePrep.text, trim: true, collapseSpaces: true },
  };
  const filterPresets: FilterPreset[] = [
    {
      id: "fp_enterprise",
      name: "Enterprise tier",
      filters: {
        logic: "and",
        conditions: [{ id: "fc_ent", columnId: tierCol.id, op: "eq", value: "Enterprise", value2: "" }],
      },
    },
    {
      id: "fp_high_rev",
      name: "Deals above $25k",
      filters: {
        logic: "and",
        conditions: [{ id: "fc_rev", columnId: revenueCol.id, op: "gt", value: "25000", value2: "" }],
      },
    },
  ];

  // Evaluate formulas & cleanups so sample Report Elements resolve accurately out of the box.
  const processed = processDataset(dataset, {
    filters,
    sorts,
    replacements,
    groups,
    totals,
    search: "",
    includeStructural: false,
    preparation,
  });

  const candidateVisuals: ReportVisual[] = [
    {
      id: "vis_sample_kpi",
      type: "kpi_sparkline",
      title: "Q1 Revenue Pulse",
      subtitle: "Cumulative trajectory across reporting dates",
      enabled: true,
      span: "half",
      palette: "brand",
      categoryColumnId: dateCol.id,
      valueColumnId: revenueCol.id,
      operation: "sum",
      dateGranularity: "month",
      showValues: true,
    },
    {
      id: "vis_sample_gauge",
      type: "gauge",
      title: "Net Margin Target Attainment",
      subtitle: "Target: $450,000 quarterly net margin",
      enabled: true,
      span: "half",
      palette: "emerald",
      valueColumnId: marginCol.id,
      operation: "sum",
      targetValue: 450000,
      showValues: true,
    },
    {
      id: "vis_sample_bar",
      type: "bar",
      title: "Revenue by Region",
      enabled: true,
      span: "half",
      palette: "brand",
      categoryColumnId: regionCol.id,
      valueColumnId: revenueCol.id,
      operation: "sum",
      sort: "desc",
      limit: 6,
      showValues: true,
    },
    {
      id: "vis_sample_donut",
      type: "donut",
      title: "Revenue Share by Category",
      enabled: true,
      span: "half",
      palette: "ocean",
      categoryColumnId: categoryCol.id,
      valueColumnId: revenueCol.id,
      operation: "sum",
      sort: "desc",
      limit: 6,
      showValues: true,
    },
    {
      id: "vis_sample_grouped",
      type: "grouped_bar",
      title: "Regional Revenue by Category",
      enabled: true,
      span: "full",
      palette: "executive",
      categoryColumnId: regionCol.id,
      valueColumnId: revenueCol.id,
      seriesColumnId: categoryCol.id,
      operation: "sum",
      sort: "desc",
      limit: 6,
      showValues: true,
    },
    {
      id: "vis_sample_line",
      type: "line",
      title: "Monthly Revenue vs Net Margin Flow",
      enabled: true,
      span: "full",
      palette: "brand",
      categoryColumnId: dateCol.id,
      valueColumnId: revenueCol.id,
      operation: "sum",
      dateGranularity: "month",
      showValues: true,
    },
    {
      id: "vis_sample_hbar",
      type: "horizontal_bar",
      title: "Top Account Owners by Net Margin",
      enabled: true,
      span: "half",
      palette: "editorial",
      categoryColumnId: ownerCol.id,
      valueColumnId: marginCol.id,
      operation: "sum",
      sort: "desc",
      limit: 8,
      showValues: true,
    },
    {
      id: "vis_sample_waterfall",
      type: "waterfall",
      title: "Regional Net Margin Contribution",
      enabled: true,
      span: "half",
      palette: "emerald",
      categoryColumnId: regionCol.id,
      valueColumnId: marginCol.id,
      operation: "sum",
      sort: "natural",
      limit: 6,
      showValues: true,
    },
  ];

  const visuals = candidateVisuals.filter(
    (visual) => resolveVisualData(visual, processed.rows, processed.included, "#0062D0").kind !== "empty",
  );

  const summaryCards: ReportSummaryCard[] = [
    { id: "sc_rows", label: "Records", value: "", mode: "automatic", operation: "row_count" },
    { id: "sc_rev", label: "Total Revenue", value: "", mode: "automatic", operation: "sum", columnId: revenueCol.id },
    { id: "sc_margin", label: "Net Margin", value: "", mode: "automatic", operation: "sum", columnId: marginCol.id },
    {
      id: "sc_top_region",
      label: "Top Region",
      value: "",
      mode: "automatic",
      operation: "top_group",
      columnId: revenueCol.id,
      groupByColumnId: regionCol.id,
      direction: "desc",
    },
  ];

  const report: ReportConfig = {
    ...defaultReport("Operations Q1 Sample"),
    ...REPORT_PRESETS.executive,
    preset: "executive",
    brandColor: "#0062D0",
    orientation: "landscape",
    title: "Q1 Operations & Revenue Report",
    subtitle: "Regional subtotals, net margin formulas, and visual insights",
    organizationName: "Acme Operations",
    brandingDescription: "Regional Operations & Financial Reporting",
    reportingPeriod: "Q1 2026 (Jan – Mar)",
    documentReference: "OPS-2026-Q1",
    createdBy: "Operations Analytics",
    footerText: "Prepared in DocBit · Sample executive dataset",
    filename: "Operations Q1 Report.pdf",
    summaryCards,
    visuals,
    visualsPosition: "before_table",
    visualsSectionTitle: "Executive visual insights",
  };

  return {
    dataset,
    originalRows,
    originalColumns,
    filters,
    filterPresets,
    sorts,
    replacements,
    preparation,
    groups,
    totals,
    report,
  };
}

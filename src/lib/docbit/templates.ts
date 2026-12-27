import type { Column, ColumnType, ProcessResult } from "./types.ts";

export type ReportTemplateId =
  | "executive" | "financial" | "sales" | "inventory" | "academic"
  | "research" | "attendance" | "survey" | "operations" | "data" | "custom";

export type TemplateField = {
  id: string;
  label: string;
  required: boolean;
  acceptedTypes: ColumnType[];
  description: string;
  suggestedNames: string[];
};

export type ReportTemplate = {
  id: ReportTemplateId;
  name: string;
  description: string;
  category: "business" | "professional";
  fields: TemplateField[];
  preferredTools: string[];
  defaultSections: Array<"summary" | "kpis" | "table" | "findings">;
};

const text = ["text", "mixed"] as ColumnType[];
const numeric = ["number", "mixed"] as ColumnType[];
const dates = ["date", "text", "mixed"] as ColumnType[];

export const REPORT_TEMPLATES: ReportTemplate[] = [
  { id: "data", name: "Data-only PDF", description: "Create a clean PDF directly from your dataset without report sections or analysis.", category: "professional", fields: [], preferredTools: ["overview", "columns", "filter", "sort", "clean", "format", "report"], defaultSections: ["table"] },
  { id: "executive", name: "Executive Report", description: "A concise overview of organizational or project performance.", category: "business", fields: [{ id: "category", label: "Category or department", required: false, acceptedTypes: text, description: "Optional grouping dimension.", suggestedNames: ["department", "category", "team", "region"] }, { id: "value", label: "Primary metric", required: false, acceptedTypes: numeric, description: "A numeric measure for summary and comparison.", suggestedNames: ["revenue", "amount", "total", "score", "value"] }], preferredTools: ["overview", "columns", "filter", "groups", "report"], defaultSections: ["summary", "kpis", "table", "findings"] },
  { id: "financial", name: "Financial Report", description: "Analyze financial amounts, expenses, balances and periods.", category: "business", fields: [{ id: "amount", label: "Financial amount", required: true, acceptedTypes: numeric, description: "The amount used for financial calculations.", suggestedNames: ["amount", "revenue", "sales", "income", "expense", "cost", "profit", "balance"] }, { id: "date", label: "Transaction date", required: false, acceptedTypes: dates, description: "Optional date for period analysis.", suggestedNames: ["date", "transaction date", "month", "period"] }, { id: "category", label: "Account or category", required: false, acceptedTypes: text, description: "Optional account, category or department.", suggestedNames: ["account", "category", "type", "department"] }], preferredTools: ["columns", "clean", "formula", "filter", "groups", "report"], defaultSections: ["summary", "kpis", "table", "findings"] },
  { id: "sales", name: "Sales Report", description: "Understand sales performance across products, regions and periods.", category: "business", fields: [{ id: "sales_value", label: "Sales value", required: true, acceptedTypes: numeric, description: "Revenue or sales amount.", suggestedNames: ["revenue", "sales", "amount", "total", "value"] }, { id: "date", label: "Sales date", required: false, acceptedTypes: dates, description: "Optional date for trend analysis.", suggestedNames: ["date", "order date", "sale date", "month"] }, { id: "category", label: "Product, region or representative", required: false, acceptedTypes: text, description: "Optional comparison dimension.", suggestedNames: ["product", "region", "category", "representative", "salesperson"] }], preferredTools: ["clean", "formula", "filter", "sort", "groups", "report"], defaultSections: ["summary", "kpis", "table", "findings"] },
  { id: "inventory", name: "Inventory Report", description: "Review stock quantities, products and inventory value.", category: "business", fields: [{ id: "product", label: "Product or item", required: true, acceptedTypes: text, description: "Identifies the stock item.", suggestedNames: ["product", "item", "sku", "item name"] }, { id: "quantity", label: "Stock quantity", required: false, acceptedTypes: numeric, description: "Optional available quantity.", suggestedNames: ["quantity", "stock", "units", "available"] }, { id: "value", label: "Stock value", required: false, acceptedTypes: numeric, description: "Optional value or cost.", suggestedNames: ["value", "cost", "price", "amount"] }], preferredTools: ["columns", "clean", "formula", "filter", "groups", "report"], defaultSections: ["summary", "kpis", "table", "findings"] },
  { id: "academic", name: "Academic Report", description: "Present grades, attendance, assessments and academic results.", category: "professional", fields: [{ id: "subject", label: "Student or subject", required: false, acceptedTypes: text, description: "Optional student, subject or class identifier.", suggestedNames: ["student", "name", "subject", "class", "course"] }, { id: "score", label: "Score or result", required: false, acceptedTypes: numeric, description: "Optional numeric assessment result.", suggestedNames: ["score", "marks", "grade", "result", "percentage"] }], preferredTools: ["clean", "filter", "sort", "groups", "report"], defaultSections: ["summary", "kpis", "table"] },
  { id: "research", name: "Research Report", description: "Summarize research datasets and descriptive statistics.", category: "professional", fields: [{ id: "measure", label: "Measured variable", required: false, acceptedTypes: numeric, description: "Optional numeric variable for statistical summaries.", suggestedNames: ["measurement", "value", "score", "response"] }, { id: "group", label: "Group or cohort", required: false, acceptedTypes: text, description: "Optional grouping variable.", suggestedNames: ["group", "cohort", "category", "segment"] }], preferredTools: ["clean", "formula", "filter", "groups", "format", "report"], defaultSections: ["summary", "kpis", "table", "findings"] },
  { id: "attendance", name: "Attendance Report", description: "Review attendance, absence and participation records.", category: "professional", fields: [{ id: "person", label: "Person or participant", required: false, acceptedTypes: text, description: "Optional participant identifier.", suggestedNames: ["name", "student", "employee", "person"] }, { id: "status", label: "Attendance status", required: false, acceptedTypes: text, description: "Optional status such as present or absent.", suggestedNames: ["status", "attendance", "present", "absence"] }, { id: "date", label: "Attendance date", required: false, acceptedTypes: dates, description: "Optional date for period analysis.", suggestedNames: ["date", "day", "session"] }], preferredTools: ["clean", "filter", "groups", "report"], defaultSections: ["summary", "kpis", "table"] },
  { id: "survey", name: "Survey Report", description: "Summarize survey responses and response distributions.", category: "professional", fields: [{ id: "response", label: "Response field", required: false, acceptedTypes: text, description: "Optional answer or response field.", suggestedNames: ["response", "answer", "feedback", "choice"] }, { id: "segment", label: "Respondent segment", required: false, acceptedTypes: text, description: "Optional demographic or cohort grouping.", suggestedNames: ["segment", "group", "region", "category"] }], preferredTools: ["clean", "filter", "groups", "format", "report"], defaultSections: ["summary", "kpis", "table", "findings"] },
  { id: "operations", name: "Operations Report", description: "Track operational activity, volumes and service metrics.", category: "business", fields: [{ id: "activity", label: "Activity or process", required: false, acceptedTypes: text, description: "Optional process identifier.", suggestedNames: ["activity", "process", "task", "operation"] }, { id: "metric", label: "Operational metric", required: false, acceptedTypes: numeric, description: "Optional volume, duration or quantity.", suggestedNames: ["volume", "duration", "quantity", "count", "value"] }], preferredTools: ["clean", "formula", "filter", "sort", "groups", "report"], defaultSections: ["summary", "kpis", "table", "findings"] },
];

export function getReportTemplate(id: ReportTemplateId): ReportTemplate {
  return REPORT_TEMPLATES.find((template) => template.id === id) ?? REPORT_TEMPLATES[0]!;
}

export function suggestTemplateMappings(template: ReportTemplate, columns: Column[]): Record<string, string> {
  const mappings: Record<string, string> = {};
  for (const field of template.fields) {
    const match = columns.find((column) => field.acceptedTypes.includes(column.type) && field.suggestedNames.some((name) => column.name.toLowerCase().includes(name)));
    if (match) mappings[field.id] = match.id;
  }
  return mappings;
}

export function validateTemplate(template: ReportTemplate, columns: Column[]) {
  const mappings = suggestTemplateMappings(template, columns);
  const missingRequired = template.fields.filter((field) => field.required && !mappings[field.id]);
  const incompatible = template.fields.filter((field) => mappings[field.id] && !field.acceptedTypes.includes(columns.find((column) => column.id === mappings[field.id])!.type));
  return { mappings, missingRequired, incompatible, compatible: missingRequired.length === 0 && incompatible.length === 0 };
}

/** Validate explicit user-selected field mappings without silently substituting another column. */
export function validateTemplateMappings(
  template: ReportTemplate,
  columns: Column[],
  mappings: Record<string, string>,
) {
  const unknownFields = Object.keys(mappings).filter((fieldId) => !template.fields.some((field) => field.id === fieldId));
  const missingRequired = template.fields.filter((field) => field.required && !mappings[field.id]);
  const missingColumns = template.fields.filter((field) => mappings[field.id] && !columns.some((column) => column.id === mappings[field.id]));
  const incompatible = template.fields.filter((field) => {
    const column = columns.find((item) => item.id === mappings[field.id]);
    return Boolean(column && !field.acceptedTypes.includes(column.type));
  });
  const duplicateColumns = template.fields.filter((field, index) => {
    const id = mappings[field.id];
    return Boolean(id && template.fields.slice(0, index).some((prior) => mappings[prior.id] === id));
  });
  return {
    mappings,
    missingRequired,
    missingColumns,
    incompatible,
    duplicateColumns,
    unknownFields,
    compatible: missingRequired.length === 0 && missingColumns.length === 0 && incompatible.length === 0 && duplicateColumns.length === 0 && unknownFields.length === 0,
  };
}

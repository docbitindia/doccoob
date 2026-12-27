import type { ToolId } from "./types.ts";

/** Primary destinations in the approved DocBit V8 workspace. */
export type PrimarySection = "overview" | "organize" | "pdf-report";
export type OverviewView = "summary" | "data";
export type OrganizeCategory = "arrange" | "clean" | "calculate";
/** PDF Studio is the only PDF destination; data formatting stays in the data workspace. */
export type PdfReportView = "generate";

export type WorkspaceNavigation = {
  primarySection: PrimarySection;
  overviewView: OverviewView;
  organizeCategory: OrganizeCategory;
  pdfReportView: PdfReportView;
};

export const INITIAL_WORKSPACE_NAVIGATION: WorkspaceNavigation = {
  primarySection: "overview",
  overviewView: "summary",
  organizeCategory: "arrange",
  pdfReportView: "generate",
};

/**
 * Canonical direct destinations shown in the V8 workspace navigation.
 * The older section/view state below remains as an internal compatibility
 * adapter while existing processing and report panels are migrated.
 */
export const WORKSPACE_NAVIGATION = [
  { id: "overview", label: "Overview", description: "Review dataset summary." },
  { id: "arrange", label: "Arrange", description: "Filter, sort and group records.", legacyTools: ["filter", "sort", "groups"] },
  { id: "clean", label: "Clean", description: "Clean and standardize values.", legacyTools: ["clean"] },
  { id: "calculate", label: "Calculate", description: "Create calculated columns.", legacyTools: ["formula"] },
  { id: "generate-pdf", label: "PDF Studio", description: "Design and generate a professional PDF in the visual editor.", legacyTools: ["report"] },
] as const;

export type LegacyToolRoute = WorkspaceNavigation & { tool: ToolId };

/** Maps the existing tool panels into their approved V8 destination. */
export function routeForLegacyTool(tool: ToolId): LegacyToolRoute {
  switch (tool) {
    case "overview":
      return { ...INITIAL_WORKSPACE_NAVIGATION, primarySection: "overview", overviewView: "summary", tool };
    case "columns":
      return { ...INITIAL_WORKSPACE_NAVIGATION, primarySection: "overview", overviewView: "data", tool };
    case "filter":
    case "sort":
    case "groups":
      return { ...INITIAL_WORKSPACE_NAVIGATION, primarySection: "organize", organizeCategory: "arrange", tool };
    case "clean":
      return { ...INITIAL_WORKSPACE_NAVIGATION, primarySection: "organize", organizeCategory: "clean", tool };
    case "formula":
      return { ...INITIAL_WORKSPACE_NAVIGATION, primarySection: "organize", organizeCategory: "calculate", tool };
    case "format":
      return { ...INITIAL_WORKSPACE_NAVIGATION, primarySection: "overview", overviewView: "data", tool };
    case "report":
      return { ...INITIAL_WORKSPACE_NAVIGATION, primarySection: "pdf-report", pdfReportView: "generate", tool };
  }
}

export function legacyToolForNavigation(navigation: WorkspaceNavigation): ToolId {
  switch (navigation.primarySection) {
    case "overview":
      return navigation.overviewView === "data" ? "columns" : "overview";
    case "organize":
      switch (navigation.organizeCategory) {
        case "arrange": return "filter";
        case "clean": return "clean";
        case "calculate": return "formula";
      }
    case "pdf-report":
      // Legacy report settings now route directly to the unified visual PDF Studio.
      return "report";
  }
}

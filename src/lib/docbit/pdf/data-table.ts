import type { ProcessResult, ReportConfig } from "../types.ts";
import { defaultReport } from "../types.ts";

export type DataTablePdfOptions = Pick<ReportConfig,
  | "paper" | "orientation" | "fontSize" | "rowNumbers" | "filename"
  | "density" | "headerBg" | "headerFg" | "band" | "bandBg"
  | "border" | "borderColor" | "repeatHeader" | "pageNumbers" | "wrap"
>;

/**
 * Compatibility entry point for table-only exports. It deliberately delegates
 * to the canonical renderer so orientation, pagination, column sizing, fonts,
 * margins and artifact validation cannot drift between PDF output paths.
 */
export async function renderDataTablePdf(
  result: ProcessResult,
  options: Partial<DataTablePdfOptions> = {},
): Promise<Blob> {
  const { renderPdf } = await import("./renderer.ts");
  const report: ReportConfig = {
    ...defaultReport(options.filename?.replace(/\.pdf$/i, "") || "Data report"),
    ...options,
    includeHeader: false,
    includeKpis: false,
    includeExecutiveSummary: false,
    includeFindings: false,
    orientation: options.orientation ?? "auto",
    headerPages: "first",
  };
  return renderPdf(result, report);
}

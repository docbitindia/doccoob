const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
export const MAX_PDF_BASENAME = 120;

/**
 * Returns a filesystem-safe PDF download name with a stable fallback:
 * invalid characters, control/format characters and path separators are
 * replaced, the .pdf extension appears exactly once, reserved device names are
 * neutralised and the base name is length-limited.
 */
export function pdfDownloadFilename(value: string): string {
  let base = String(value ?? "").normalize("NFC").trim();
  // Strip any run of trailing .pdf extensions so the final name has exactly one.
  while (/\.pdf\s*$/i.test(base)) base = base.replace(/\.pdf\s*$/i, "").trimEnd();
  base = base
    .replace(/[<>:"/\\|?*\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, "-")
    .replace(/\s+/g, " ")
    .replace(/^[.\s]+|[.\s]+$/g, "")
    .slice(0, MAX_PDF_BASENAME)
    .replace(/[.\s]+$/g, "");
  if (!base || RESERVED.test(base)) base = base ? `${base}-file` : "docbit-report";
  return `${base}.pdf`;
}

/** Hard limits for a free, in-browser tool. Everything is checked before a file is read. */
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_UPLOAD_LABEL = "5 MB";
/** Largest logo file a user may choose. The single source for validation and for the limit shown in the UI. */
export const MAX_LOGO_BYTES = 3 * 1024 * 1024; // 3 MB
export const MAX_LOGO_LABEL = "3 MB";
/** Logos are resampled to fit this many pixels so the PDF never embeds an oversized image. */
export const LOGO_MAX_DIMENSION = 512;

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

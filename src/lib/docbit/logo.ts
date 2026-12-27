import { LOGO_MAX_DIMENSION, MAX_LOGO_BYTES, MAX_LOGO_LABEL } from "./limits.ts";

export const LOGO_TYPES = ["image/png", "image/jpeg"] as const;

export function validateLogoFile(file: { type: string; size: number }): string | null {
  if (!(LOGO_TYPES as readonly string[]).includes(file.type)) return `Choose a PNG or JPG logo up to ${MAX_LOGO_LABEL}.`;
  if (file.size > MAX_LOGO_BYTES) return `This logo is larger than the ${MAX_LOGO_LABEL} limit. Choose a smaller PNG or JPG.`;
  return null;
}

/** Scale (never up) so the longest side fits within `max` pixels. */
export function fitWithin(width: number, height: number, max = LOGO_MAX_DIMENSION): { width: number; height: number; scaled: boolean } {
  const longest = Math.max(width, height);
  if (!(longest > max) || !(width > 0) || !(height > 0)) return { width, height, scaled: false };
  const ratio = max / longest;
  return { width: Math.max(1, Math.round(width * ratio)), height: Math.max(1, Math.round(height * ratio)), scaled: true };
}

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => (typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("The selected logo could not be read.")));
    reader.onerror = () => reject(new Error("The selected logo could not be read."));
    reader.readAsDataURL(blob);
  });
}

/**
 * Reads a logo as a data URL. Oversized bitmaps are resampled; PNG stays PNG
 * so transparency is preserved, JPEG stays JPEG. Falls back to the original
 * bytes when canvas decoding is unavailable.
 */
export async function prepareLogoDataUrl(file: File): Promise<string> {
  const original = await readAsDataUrl(file);
  try {
    if (typeof createImageBitmap !== "function" || typeof document === "undefined") return original;
    const bitmap = await createImageBitmap(file);
    const fit = fitWithin(bitmap.width, bitmap.height);
    if (!fit.scaled) { bitmap.close?.(); return original; }
    const canvas = document.createElement("canvas");
    canvas.width = fit.width;
    canvas.height = fit.height;
    const context = canvas.getContext("2d");
    if (!context) { bitmap.close?.(); return original; }
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, fit.width, fit.height);
    bitmap.close?.();
    const resized = file.type === "image/png" ? canvas.toDataURL("image/png") : canvas.toDataURL("image/jpeg", 0.9);
    return resized.length < original.length ? resized : original;
  } catch {
    return original;
  }
}

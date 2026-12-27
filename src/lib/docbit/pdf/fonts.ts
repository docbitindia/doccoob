import type { jsPDF } from "jspdf";

type FontDoc = jsPDF & {
  addFileToVFS: (filename: string, data: string) => void;
  addFont: (filename: string, family: string, style: string) => void;
};

let fontPromise: Promise<[string, string] | null> | null = null;

function toBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length)));
  }
  return btoa(binary);
}

async function loadFont(path: string): Promise<string> {
  const response = await fetch(path, { credentials: "same-origin", cache: "force-cache" });
  if (!response.ok) throw new Error(`Could not load PDF font: ${path}`);
  return toBase64(await response.arrayBuffer());
}

/** Loads locally bundled, OFL-licensed Lato fonts. No third-party request is made. */
export async function registerPdfFonts(doc: jsPDF): Promise<boolean> {
  fontPromise ??= Promise.all([loadFont("/fonts/Lato-Regular.ttf"), loadFont("/fonts/Lato-Bold.ttf")])
    .then(([regular, bold]) => [regular, bold] as [string, string])
    .catch(() => null);
  const fonts = await fontPromise;
  if (!fonts) return false;
  const target = doc as FontDoc;
  target.addFileToVFS("Lato-Regular.ttf", fonts[0]);
  target.addFont("Lato-Regular.ttf", "Lato", "normal");
  target.addFileToVFS("Lato-Bold.ttf", fonts[1]);
  target.addFont("Lato-Bold.ttf", "Lato", "bold");
  return true;
}

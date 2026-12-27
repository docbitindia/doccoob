/**
 * Module resolution hook for the Node test runner: maps the "@/" alias used by
 * the application source (e.g. "@/lib/docbit/process.ts") to files under src/,
 * so store-level tests can run with plain `node --test`.
 */
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const srcRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "src");

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith("@/")) {
    const base = path.join(srcRoot, specifier.slice(2));
    const candidates = [base + ".ts", base + ".tsx", path.join(base, "index.ts"), base];
    for (const candidate of candidates) {
      try {
        return await nextResolve(pathToFileURL(candidate).href, context);
      } catch {
        // Try the next candidate shape.
      }
    }
  }
  return nextResolve(specifier, context);
}

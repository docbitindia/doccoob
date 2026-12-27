/**
 * Applies Google's documented nonce-based strict CSP to HTML responses.
 * Only developer-controlled tags carrying the build-time placeholder receive
 * a nonce. The function deliberately does not authorize arbitrary script tags.
 */
export default async function adsenseCsp(_request: Request, context: { next: () => Promise<Response> }) {
  const response = await context.next();
  const contentType = response.headers.get("content-type") ?? "";

  // Only HTML is rewritten. Assets, downloads and empty responses pass through.
  if (!contentType.toLowerCase().includes("text/html") || response.body === null) {
    return response;
  }

  const bytes = crypto.getRandomValues(new Uint8Array(18));
  const nonce = btoa(String.fromCharCode(...bytes));
  const html = await response.text();

  // Explicit placeholders are placed only in trusted build-controlled HTML.
  // Unmarked scripts, including injected markup, are never automatically trusted.
  const nonceHtml = html.replaceAll('nonce="__CSP_NONCE__"', `nonce="${nonce}"`);

  const headers = new Headers(response.headers);
  headers.delete("content-length");
  headers.delete("content-encoding");
  headers.delete("etag");
  headers.delete("last-modified");

  // Remove any upstream policy before applying exactly one mode. This matters
  // because multiple enforced CSP headers are cumulative, not alternatives.
  headers.delete("Content-Security-Policy");
  headers.delete("Content-Security-Policy-Report-Only");

  const runtime = globalThis as typeof globalThis & {
    Netlify?: { env?: { get?: (name: string) => string | undefined } };
  };
  const requestedMode = runtime.Netlify?.env?.get?.("CSP_MODE");
  const deployContext = runtime.Netlify?.env?.get?.("CONTEXT");
  // Never let a broadly-scoped environment variable accidentally disable the
  // enforced policy on the production site.
  const reportOnly = requestedMode === "report-only"
    && (deployContext === "deploy-preview" || deployContext === "branch-deploy");

  const reportUrl = new URL("/csp-report", _request.url).toString();
  const policy = [
    "default-src 'self'",
    `script-src 'nonce-${nonce}' 'unsafe-inline' 'strict-dynamic' https:`,
    "style-src 'self' 'unsafe-inline' https:",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data: https:",
    "connect-src 'self' https:",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    // AdSense creates bootstrap frames with an empty URL (about:blank). 'self',
    // blob: and https: never match that empty target, so strict Chrome builds
    // log "Framing '' violates ... frame-src". Authorize the local scheme.
    "frame-src 'self' blob: https: about:",
    "frame-ancestors 'none'",
    `report-uri ${reportUrl}`,
    "report-to csp-endpoint",
  ].join("; ");

  headers.set(
    reportOnly ? "Content-Security-Policy-Report-Only" : "Content-Security-Policy",
    policy,
  );
  headers.set("Reporting-Endpoints", `csp-endpoint="${reportUrl}"`);

  // A nonce is unique per response, so HTML must not be reused from a shared cache.
  headers.set("Cache-Control", "no-store");

  return new Response(nonceHtml, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export const config = {
  path: "/*",
  excludedPath: [
    "/assets/*",
    "/fonts/*",
    "/docbit-brand/*",
    "/ads.txt",
    "/csp-report",
    "/*.js",
    "/*.css",
    "/*.png",
    "/*.jpg",
    "/*.jpeg",
    "/*.webp",
    "/*.svg",
    "/*.ico",
    "/*.woff",
    "/*.woff2",
    "/*.map",
    "/*.json",
    "/*.webmanifest",
  ],
};

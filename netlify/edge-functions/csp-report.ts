/** Receives legacy CSP reports and modern Reporting API CSP violation reports. */
const MAX_REPORT_BYTES = 16_384;

async function readBodyLimited(request: Request, limit: number): Promise<string> {
  if (request.body === null) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) {
        await reader.cancel();
        throw new Error("CSP report exceeds size limit");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(combined);
}

function clean(value: unknown): string {
  return String(value ?? "").split(/[?#]/, 1)[0].slice(0, 300);
}

function normalizeReports(payload: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(payload)) return payload.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object");
  if (!payload || typeof payload !== "object") return [];
  const record = payload as Record<string, unknown>;
  if (record["csp-report"] && typeof record["csp-report"] === "object") {
    return [{ type: "csp-violation", body: record["csp-report"] }];
  }
  return [record];
}

export default async function cspReport(request: Request) {
  if (request.method !== "POST") {
    return new Response(null, { status: 405, headers: { Allow: "POST", "Cache-Control": "no-store" } });
  }

  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(declaredLength) && declaredLength > MAX_REPORT_BYTES) {
    return new Response(null, { status: 413, headers: { "Cache-Control": "no-store" } });
  }

  try {
    const raw = await readBodyLimited(request, MAX_REPORT_BYTES);
    const payload: unknown = JSON.parse(raw);
    for (const item of normalizeReports(payload)) {
      const body = (item.body && typeof item.body === "object"
        ? item.body
        : item["csp-report"] && typeof item["csp-report"] === "object"
          ? item["csp-report"]
          : item) as Record<string, unknown>;

      // Log only bounded directive/URL metadata; never log cookies, headers or IPs.
      console.log("CSP violation", JSON.stringify({
        type: clean(item.type),
        directive: clean(body.effectiveDirective ?? body["effective-directive"] ?? body["violated-directive"]),
        blocked: clean(body.blockedURL ?? body["blocked-uri"]),
        page: clean(body.documentURL ?? body["document-uri"]),
        source: clean(body.sourceFile ?? body["source-file"]),
        disposition: clean(body.disposition),
      }));
    }
  } catch (error) {
    if (error instanceof Error && error.message === "CSP report exceeds size limit") {
      return new Response(null, { status: 413, headers: { "Cache-Control": "no-store" } });
    }
    // Malformed or empty reports are ignored; do not create a reporting loop.
  }

  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}

export const config = { path: "/csp-report" };

import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import adsenseCsp from "../netlify/edge-functions/adsense-csp.ts";
import cspReport from "../netlify/edge-functions/csp-report.ts";

const htmlResponse = (body, headers = {}) => new Response(body, {
  headers: { "content-type": "text/html; charset=utf-8", ...headers },
});

async function runCsp(html, headers = {}) {
  return adsenseCsp(new Request("https://docbit.test/"), {
    next: async () => htmlResponse(html, headers),
  });
}

test("nonce policy authorizes only explicitly marked script tags", async () => {
  const response = await runCsp([
    '<script nonce="__CSP_NONCE__" src="/assets/app.js"></script>',
    '<script nonce="__CSP_NONCE__" src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"></script>',
    '<script src="https://attacker.invalid/injected.js"></script>',
  ].join(""));
  const body = await response.text();
  const policy = response.headers.get("content-security-policy");
  const nonce = policy?.match(/'nonce-([^']+)'/)?.[1];

  assert.ok(nonce, "CSP contains a nonce source");
  // The nonce is base64 and can contain regex metacharacters such as '+'.
  const noncePattern = new RegExp(`nonce="${nonce.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "g");
  assert.equal((body.match(noncePattern) ?? []).length, 2);
  assert.match(body, /<script src="https:\/\/attacker\.invalid\/injected\.js"><\/script>/);
  assert.doesNotMatch(body, /__CSP_NONCE__/);
  assert.match(policy, /'strict-dynamic'/);
  assert.doesNotMatch(policy, /'unsafe-eval'/);
  assert.doesNotMatch(policy, /script-src[^;]*\bhttp:/);
  assert.equal(response.headers.get("cache-control"), "no-store");
});

test("frame policy authorizes AdSense bootstrap frames and https ad frames", async () => {
  const response = await runCsp("<html></html>");
  const policy = response.headers.get("content-security-policy") ?? "";
  const frameSrc = policy.match(/frame-src ([^;]+);/)?.[1] ?? "";
  // Empty-URL (about:blank) frames created by the AdSense loader must be allowed.
  assert.match(frameSrc, /about:/);
  // The real ad frames are HTTPS and must remain allowed.
  assert.match(frameSrc, /https:/);
  // Removing frame-src entirely would fall back to default-src 'self' and block ads.
  assert.doesNotMatch(policy, /default-src 'self';.*frame-src 'self';/);
});

test("nonce changes for every HTML response", async () => {
  const first = await runCsp('<script nonce="__CSP_NONCE__"></script>');
  const second = await runCsp('<script nonce="__CSP_NONCE__"></script>');
  const nonceOf = (response) => response.headers.get("content-security-policy")?.match(/'nonce-([^']+)'/)?.[1];
  assert.ok(nonceOf(first));
  assert.ok(nonceOf(second));
  assert.notEqual(nonceOf(first), nonceOf(second));
});

test("report-only mode removes an upstream enforced CSP instead of stacking policies", async () => {
  const previous = globalThis.Netlify;
  globalThis.Netlify = { env: { get: (name) => ({ CSP_MODE: "report-only", CONTEXT: "deploy-preview" })[name] } };
  try {
    const response = await runCsp("<html></html>", { "content-security-policy": "default-src 'none'" });
    assert.equal(response.headers.get("content-security-policy"), null);
    assert.ok(response.headers.get("content-security-policy-report-only"));
    assert.equal(response.headers.get("reporting-endpoints"), 'csp-endpoint="https://docbit.test/csp-report"');
  } finally {
    if (previous === undefined) delete globalThis.Netlify;
    else globalThis.Netlify = previous;
  }
});

test("report-only cannot disable enforcement on production", async () => {
  const previous = globalThis.Netlify;
  globalThis.Netlify = { env: { get: (name) => ({ CSP_MODE: "report-only", CONTEXT: "production" })[name] } };
  try {
    const response = await runCsp("<html></html>");
    assert.ok(response.headers.get("content-security-policy"));
    assert.equal(response.headers.get("content-security-policy-report-only"), null);
  } finally {
    if (previous === undefined) delete globalThis.Netlify;
    else globalThis.Netlify = previous;
  }
});

test("non-HTML responses pass through without nonce rewriting", async () => {
  const original = new Response("asset", { headers: { "content-type": "text/javascript" } });
  const response = await adsenseCsp(new Request("https://docbit.test/assets/app.js"), { next: async () => original });
  assert.equal(await response.text(), "asset");
  assert.equal(response.headers.get("content-security-policy"), null);
});

test("CSP report endpoint accepts legacy and modern report formats", async () => {
  const lines = [];
  const originalLog = console.log;
  console.log = (...args) => lines.push(args.join(" "));
  try {
    const legacy = await cspReport(new Request("https://docbit.test/csp-report", {
      method: "POST",
      headers: { "content-type": "application/csp-report" },
      body: JSON.stringify({ "csp-report": { "effective-directive": "frame-src", "blocked-uri": "https://ads.test/frame?secret=1", "document-uri": "https://docbit.test/privacy?token=2" } }),
    }));
    const modern = await cspReport(new Request("https://docbit.test/csp-report", {
      method: "POST",
      headers: { "content-type": "application/reports+json" },
      body: JSON.stringify([{ type: "csp-violation", body: { effectiveDirective: "script-src", blockedURL: "https://bad.test/x?secret=3", documentURL: "https://docbit.test/" } }]),
    }));
    assert.equal(legacy.status, 204);
    assert.equal(modern.status, 204);
    assert.equal(lines.length, 2);
    assert.doesNotMatch(lines.join(" "), /secret|token/);
    assert.match(lines.join(" "), /frame-src/);
    assert.match(lines.join(" "), /script-src/);
  } finally {
    console.log = originalLog;
  }
});

test("CSP report endpoint enforces body limit even without Content-Length", async () => {
  const response = await cspReport(new Request("https://docbit.test/csp-report", {
    method: "POST",
    body: "x".repeat(16_385),
  }));
  assert.equal(response.status, 413);
});


test("AdSense loader is statically present in the trusted HTML head", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const headStart = html.indexOf("<head>");
  const headEnd = html.indexOf("</head>");
  const head = headStart >= 0 && headEnd > headStart
    ? html.slice(headStart, headEnd)
    : "";
  assert.ok(head, "HTML has a head element");
  assert.equal(
    head.split("pagead2.googlesyndication.com/pagead/js/adsbygoogle.js").length - 1,
    1,
  );
  assert.ok(head.includes('nonce="__CSP_NONCE__"'));
  assert.ok(head.includes("client=ca-pub-1726334397181608"));
});

test("AdSense loader is not stripped from the SPA shell or dynamically injected by AdUnit", async () => {
  const prerender = await readFile(new URL("./prerender-seo.mjs", import.meta.url), "utf8");
  const component = await readFile(new URL("../src/components/studio/ad-unit.tsx", import.meta.url), "utf8");
  assert.ok(!prerender.includes("adsbygoogle\\\\.js"));
  assert.ok(prerender.includes("Keep the static AdSense loader in the shell"));
  assert.ok(!component.includes("document.createElement"));
  assert.ok(component.includes("script[src^="));
  assert.ok(component.includes("window.adsbygoogle"));
});

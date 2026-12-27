import { createServer } from "vite";
import { renderToString } from "react-dom/server";
import { createElement } from "react";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const origin = "https://docbit.in";
const escape = (value) => value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");
const template = await readFile("dist/index.html", "utf8");
const assetFiles = await readdir("dist/assets").catch(() => []);
const fontPreloads = assetFiles
  .filter((file) => /^ibm-plex-sans-latin-(400|500|600)-normal-.*\.woff2$/.test(file))
  .sort()
  .map((file) => `<link rel="preload" as="font" type="font/woff2" href="/assets/${file}" crossorigin />`)
  .join("\n    ");
const server = await createServer({ server: { middlewareMode: true }, appType: "custom" });
try {
  const { DocBitApp } = await server.ssrLoadModule("/src/components/studio/app.tsx");
  const { publicPages } = await server.ssrLoadModule("/src/lib/page-seo.ts");
  for (const [path, page] of Object.entries(publicPages)) {
    const url = origin + path;
    const markup = renderToString(createElement(DocBitApp, { initialPath: path }));
    const structured = path === "/" ? {
      "@context": "https://schema.org", "@type": "WebApplication",
      name: "DocBit", url, description: page.description, applicationCategory: "BusinessApplication",
      operatingSystem: "Web browser", isAccessibleForFree: true, image: origin + "/og.jpg",
    } : { "@context": "https://schema.org", "@type": "WebPage", name: page.title, url, description: page.description };
    const html = template
      .replace(/<title>.*?<\/title>/s, `<title>${escape(page.title)}</title>`)
      .replace(/<meta\s+name="description"[\s\S]*?\/>/, `<meta name="description" content="${escape(page.description)}" />`)
      .replace(/(<meta property="og:title" content=")[^"]*(")/, `$1${escape(page.title)}$2`)
      .replace(/(<meta\s+property="og:description"\s+content=")[^"]*(")/, `$1${escape(page.description)}$2`)
      .replace('<div id="root"><div id="boot">DocBit</div></div>', `<div id="root">${markup}</div>`)
      .replace("</head>", `${fontPreloads ? `${fontPreloads}\n    ` : ""}<link rel="canonical" href="${url}" />
    <meta property="og:url" content="${url}" />
    <meta name="twitter:title" content="${escape(page.title)}" />
    <meta name="twitter:description" content="${escape(page.description)}" />
    <link rel="describedby" href="/llms.txt" />
    <link rel="ard" href="/.well-known/ard.json" />
    <script nonce="__CSP_NONCE__" type="application/ld+json">${JSON.stringify(structured).replaceAll("<", "\\u003c")}</script>
  </head>`);
    const file = path === "/" ? "index.html" : `${path.slice(1)}.html`;
    await writeFile(resolve("dist", file), html);
  }
  // Keep the static AdSense loader in the shell so SPA navigation from a workspace route to public About/Features pages can initialize manual slots. Workspace screens render no ad slots; keep Auto ads disabled in AdSense.
  const shell = template.replace("</head>", '<meta name="robots" content="noindex, follow" />\n</head>');
  await writeFile(resolve("dist", "app-shell.html"), shell);
  await writeFile(resolve("dist", "404.html"), '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>Page not found | DocBit</title></head><body><main><h1>Page not found</h1><p><a href="/">Return to DocBit</a></p></main></body></html>');
} finally {
  await server.close();
}

import { useEffect } from "react";

export const publicPages: Record<string, { title: string; description: string }> = {
  "/": { title: "DocBit - Spreadsheet to PDF Report in Seconds.", description: "Edit, organize and clean Excel, CSV, TSV and JSON data, then generate professional PDF reports. Privacy-focused, Browser-based processing, and no account required." },
  "/about": { title: "About DocBit", description: "Learn about DocBit, its data preparation workspace and its approach to professional PDF reporting." },
  "/features": { title: "DocBit Features — Data Preparation and PDF Reports", description: "Explore spreadsheet editing, data cleaning, filtering, grouping, calculations and PDF report generation." },
  "/terms": { title: "DocBit Terms of Use", description: "Read the terms governing use of DocBit's data preparation and PDF reporting tools." },
  "/privacy": { title: "DocBit Privacy Policy", description: "Learn how DocBit processes files locally in your browser and uses Google AdSense advertising technologies." },
  "/feedback": { title: "Share Feedback — DocBit", description: "Share feedback, report a problem or suggest a feature to help improve DocBit." },
};

export function usePageSeo(path: string) {
  useEffect(() => {
    const normalized = path.replace(/\/$/, "") || "/";
    const page = publicPages[normalized];
    const meta = (selector: string, attributes: Record<string, string>, content: string) => {
      let element = document.head.querySelector<HTMLMetaElement>(selector);
      if (!element) {
        element = document.createElement("meta");
        Object.entries(attributes).forEach(([key, value]) => element!.setAttribute(key, value));
        document.head.appendChild(element);
      }
      element.content = content;
      return element;
    };
    if (!page) {
      meta('meta[name="robots"]', { name: "robots" }, "noindex, follow");
      document.head.querySelector('link[rel="canonical"]')?.remove();
      document.head.querySelector('script[type="application/ld+json"]')?.remove();
      return;
    }
    document.head.querySelector('meta[name="robots"]')?.remove();
    document.title = page.title;
    meta('meta[name="description"]', { name: "description" }, page.description);
    meta('meta[property="og:title"]', { property: "og:title" }, page.title);
    meta('meta[property="og:description"]', { property: "og:description" }, page.description);
    meta('meta[name="twitter:title"]', { name: "twitter:title" }, page.title);
    meta('meta[name="twitter:description"]', { name: "twitter:description" }, page.description);
    const url = "https://docbit.in" + normalized;
    meta('meta[property="og:url"]', { property: "og:url" }, url);
    let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.rel = "canonical";
      document.head.appendChild(canonical);
    }
    canonical.href = url;
    let structured = document.head.querySelector<HTMLScriptElement>('script[type="application/ld+json"]');
    if (!structured) {
      structured = document.createElement("script");
      structured.type = "application/ld+json";
      document.head.appendChild(structured);
    }
    structured.textContent = JSON.stringify(normalized === "/" ? {
      "@context": "https://schema.org", "@type": "WebApplication", name: "DocBit",
      url, description: page.description, applicationCategory: "BusinessApplication",
      operatingSystem: "Web browser", isAccessibleForFree: true, image: "https://docbit.in/og.jpg",
    } : { "@context": "https://schema.org", "@type": "WebPage", name: page.title, url, description: page.description });
  }, [path]);
}

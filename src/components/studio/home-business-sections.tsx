import {
  ArrowRight,
  ArrowUp,
  ChevronDown,
} from "lucide-react";

import { AdUnit } from "./ad-unit";
import { FourStagePipelineSection } from "./four-stage-pipeline";
import { navigateToPage } from "./static-page-nav";

const HOME_FAQS = [
  {
    question: "Why use DocBit?",
    answer:
      "Turn raw Excel, CSV, TSV, or JSON data into clean, branded vector PDF reports in seconds. DocBit combines spreadsheet cleaning, formula calculations, charts, and custom report styling inside one fast, privacy-first browser workspace with no sign-up required.",
  },
  {
    question: "Are my spreadsheets uploaded to a server?",
    answer:
      "No. File parsing, cleaning, formula calculations, quality scanning, and PDF generation run directly inside your browser via background Web Workers. Your spreadsheet contents never leave your device.",
  },
  {
    question: "Can I add charts and KPI metrics to my PDF?",
    answer:
      "Yes. Report Elements supports 12 vector visual types—including bar, grouped bar, line, area, donut, pie, waterfall, histogram, scatter, target gauge, and KPI sparkline—placed before or after your data table.",
  },
  {
    question: "How does DocBit handle wide tables and large datasets?",
    answer:
      "The grid virtualizes rows and columns and runs parsing and transformations off the main thread. For PDF output, auto-fit scaling or multi-section wide-table printing with repeating column headers keeps dense tables readable.",
  },
];

export function HomeBusinessSections() {
  function scrollToStart() {
    document.getElementById("start")?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  return (
    <div className="w-full">
      {/* 1. Four-Stage Sequential Pipeline Showcase */}
      <FourStagePipelineSection />

      {/* 2. Applied Workflows Band */}
      <section
        aria-labelledby="teams-title"
        className="home-cv-section relative mt-0 mb-8 w-full overflow-hidden pt-14 pb-11 sm:mt-0 sm:mb-12 sm:pt-20 sm:pb-16"
      >
        <div className="relative mx-auto grid w-full max-w-6xl gap-10 px-4 sm:px-7 md:grid-cols-[0.9fr_1.1fr] md:items-center lg:px-10">
          <div className="min-w-0 max-w-xl">
            <h2 id="teams-title" className="text-2xl font-semibold tracking-tight text-foreground sm:text-4xl [text-wrap:balance]">
              Designed for recurring exports and clean deliverables
            </h2>
            <p className="mt-4 max-w-md text-sm leading-7 text-muted-foreground sm:text-base">
              Keep your logo, contact links, table typography, and vector summaries consistent across every operational, financial, or audit handoff.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => navigateToPage("features")}
                className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                Explore capabilities <ArrowRight className="size-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => navigateToPage("about")}
                className="inline-flex min-h-11 items-center px-3 py-2 text-sm font-medium text-ring transition-colors hover:text-foreground hover:underline"
              >
                Architecture &amp; privacy
              </button>
            </div>
          </div>

          <div className="min-w-0 divide-y divide-border border-y border-border">
            {[
              {
                number: "01",
                title: "Operations & service queues",
                flow: "XLSX / CSV · Grouped Status PDF",
                text: "Filter open tickets, group records by team or priority, and attach ranked bar summaries above the table.",
              },
              {
                number: "02",
                title: "Finance & regional ledgers",
                flow: "CSV / XLSX · Branded Financial PDF",
                text: "Standardize currency and date formatting, compute net margin formulas, and include waterfall or trend visuals.",
              },
              {
                number: "03",
                title: "Inventory & administrative audits",
                flow: "JSON / CSV · Clean Workbook + PDF",
                text: "Deduplicate records, fix inconsistent casing, and export both a clean spreadsheet and an executive PDF copy.",
              },
            ].map((item) => (
              <div key={item.title} className="py-5 first:pt-4 last:pb-4">
                <div className="flex items-start gap-3.5">
                  <span className="mt-0.5 shrink-0 text-xs font-semibold tabular-nums tracking-wider text-ring">{item.number}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h3 className="text-base font-semibold text-foreground">{item.title}</h3>
                      <span className="text-xs text-muted-foreground">{item.flow}</span>
                    </div>
                    <p className="mt-1.5 text-sm leading-6 text-muted-foreground">{item.text}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 3. Concise Technical Reference & FAQ */}
      <section aria-labelledby="faq-title" className="home-cv-section mx-auto w-full max-w-6xl px-4 pt-0 pb-10 sm:px-7 sm:pb-14 lg:px-10">
        <div className="grid min-w-0 gap-10 lg:grid-cols-12 lg:items-start">
          <div className="min-w-0 lg:col-span-5">
            <h2 id="faq-title" className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl [text-wrap:balance]">
              Quick reference &amp; answers
            </h2>
            <p className="mt-2.5 max-w-md text-sm leading-6 text-muted-foreground">
              Everything runs locally inside your browser—review supported formats, privacy details, and workspace limits before starting.
            </p>

            <dl className="mt-6 divide-y divide-border border-y border-border">
              {[
                ["Import formats", "XLSX, XLS, XLSM, CSV, TSV, JSON"],
                ["PDF export options", "A4 · Letter · Single-page or split wide tables"],
                ["Header branding", "Custom logo · Phone · Website · 9 social links"],
                ["Data handling", "Client-side workers · zero server file upload"],
              ].map(([term, detail]) => (
                <div key={term} className="flex items-baseline justify-between gap-4 py-3 text-xs">
                  <dt className="shrink-0 font-medium text-muted-foreground">{term}</dt>
                  <dd className="text-right font-semibold text-foreground">{detail}</dd>
                </div>
              ))}
            </dl>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={scrollToStart}
                className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Back to Upload <ArrowUp className="size-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => navigateToPage("feedback")}
                className="inline-flex min-h-10 items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground hover:underline"
              >
                Share product feedback
              </button>
            </div>
          </div>

          <div className="min-w-0 divide-y divide-border border-y border-border lg:col-span-7">
            {HOME_FAQS.map(({ question, answer }, index) => (
              <details key={question} className="group" open={index === 0}>
                <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 py-4 text-left text-sm font-semibold text-foreground marker:content-none [&::-webkit-details-marker]:hidden">
                  <span>{question}</span>
                  <ChevronDown
                    className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-180"
                    aria-hidden="true"
                  />
                </summary>
                <p className="pb-4 pr-6 text-sm leading-6 text-muted-foreground">{answer}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <div className="mx-auto w-full max-w-6xl px-4 sm:px-7 lg:px-10">
        <AdUnit />
      </div>
    </div>
  );
}

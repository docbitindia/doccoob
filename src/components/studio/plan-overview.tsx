import { ArrowLeft, ArrowRight, Check, FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/primitives";
import { PublicFooter } from "./public-footer";

const features = [
  "Import Excel, CSV, TSV and JSON files",
  "Edit, clean, filter, sort and group records",
  "Generate fully branded PDF reports",
  "Export prepared data as Excel, CSV or JSON",
  "Process files locally in your browser — no data upload",
];

export function PlansPage({ onBack }: { onBack: () => void }) {
  return <main className="marketing-page mx-auto w-full max-w-6xl pt-4 pb-[max(3rem,env(safe-area-inset-bottom))] sm:pt-6">
    <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted">
      <ArrowLeft className="size-4" /> Back to home
    </button>
    <header className="marketing-page-header mt-6">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-ring">Plans</p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">Simple access. Professional PDF reports.</h1><p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">DocBit is in beta. Use the browser-based workspace to prepare structured data and generate reports at no cost, with no account required.</p>
    </header>
    <div className="mt-8">
    <article className="rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-8">
      <div className="flex items-center justify-between">
        <span className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary"><FileSpreadsheet className="size-5" /></span>
        <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">Available</span>
      </div>
      <h2 className="mt-4 text-2xl font-semibold text-foreground">Beta access</h2>
      <p className="mt-1 text-sm text-muted-foreground">Free to use while DocBit is in beta. No login or account required.</p>
      <p className="mt-3 text-xs leading-5 text-muted-foreground">Beta limits apply to supported file sizes and data volume. A future production release may introduce optional accounts, a dashboard, cloud processing and paid plans; these are not available in the current beta.</p>
      <ul className="mt-5 space-y-3 border-t border-border pt-5">
        {features.map((feature) => <li key={feature} className="flex gap-2 text-sm text-foreground"><Check className="size-4 shrink-0 text-primary" />{feature}</li>)}
      </ul>
      <Button className="mt-6" onClick={onBack}>Get started <ArrowRight className="size-4" /></Button>
    </article>
    </div>
    <PublicFooter onBack={onBack} />
  </main>;
}

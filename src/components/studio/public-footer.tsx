import { ArrowRight, Instagram, Mail, Youtube } from "lucide-react";
import { navigateToPage, type StaticPage } from "./static-page-nav";

export const CONTACT_EMAIL = "docbit.app@gmail.com";

function FooterNavLink({ page, label, muted = false }: { page: StaticPage; label: string; muted?: boolean }) {
  return (
    <a
      href={`/${page}`}
      onClick={(event) => {
        if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
          event.preventDefault();
          navigateToPage(page);
        }
      }}
      className={
        muted
          ? "whitespace-nowrap text-xs text-muted-foreground transition-colors hover:text-foreground hover:underline"
          : "whitespace-nowrap text-sm font-medium text-foreground/85 transition-colors hover:text-foreground hover:underline"
      }
    >
      {label}
    </a>
  );
}

export function PublicFooter({ onBack }: { onBack?: () => void }) {
  return (
    <footer className="home-cv-section mx-auto mt-2 w-full max-w-6xl text-sm text-muted-foreground">
      <div className="grid gap-8 md:grid-cols-[1.2fr_1fr_auto] md:items-start">
        <div className="min-w-0">
          <a href="/" aria-label="DocBit home">
            <picture>
              <source srcSet="/docbit-brand/docbit-logo-transparent.webp" type="image/webp" />
              <img
                src="/docbit-brand/docbit-logo-transparent.png"
                alt="DocBit"
                width={96}
                height={32}
                decoding="async"
                loading="lazy"
                className="desk-wordmark h-8 w-auto object-contain"
              />
            </picture>
          </a>
          <p className="mt-2.5 max-w-sm text-sm leading-6 text-muted-foreground">
            Prepare spreadsheets, CSV, TSV, and JSON files in your browser and generate branded PDF reports.
          </p>
        </div>

        <nav aria-label="Footer navigation" className="grid grid-cols-2 gap-x-8 sm:w-fit sm:gap-x-10">
          <div className="flex flex-col gap-2.5">
            <FooterNavLink page="feedback" label="Feedback" />
            <FooterNavLink page="features" label="Features" />
            <FooterNavLink page="about" label="About" />
          </div>
          <div className="flex flex-col gap-2.5">
            <FooterNavLink page="terms" label="Terms and Conditions" />
            <FooterNavLink page="privacy" label="Privacy Policy" />
          </div>
        </nav>

        <div className="flex flex-wrap items-center gap-2 md:justify-end">
          <a
            href={`mailto:${CONTACT_EMAIL}`}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-border bg-card px-3.5 font-medium text-foreground transition-colors hover:bg-muted"
          >
            <Mail className="size-4" aria-hidden="true" />
            Contact
          </a>
          <a
            href="https://instagram.com/docbit.in"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="DocBit on Instagram"
            title="Instagram"
            className="grid size-10 place-items-center rounded-lg border border-border bg-card text-foreground transition-colors hover:bg-muted"
          >
            <Instagram className="size-4" aria-hidden="true" />
          </a>
          <a
            href="https://www.youtube.com/@Doc-Bit"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="DocBit on YouTube"
            title="YouTube"
            className="grid size-10 place-items-center rounded-lg border border-border bg-card text-foreground transition-colors hover:bg-muted"
          >
            <Youtube className="size-4" aria-hidden="true" />
          </a>
        </div>
      </div>

      <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4 text-xs">
        <span>© {new Date().getFullYear()} DocBit. All rights reserved.</span>
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline"
          >
            Back to home <ArrowRight className="size-3.5" aria-hidden="true" />
          </button>
        )}
      </div>
    </footer>
  );
}

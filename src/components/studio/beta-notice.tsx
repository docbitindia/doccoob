export function BetaNotice() {
  return (
    <aside className="beta-notice" aria-label="Beta status notice">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-foreground">We&apos;re building something better.</p>
        <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
          DocBit is currently in beta. We&apos;re continuously improving the experience ahead of our full production release.
        </p>
      </div>
      <div className="beta-code-window" aria-hidden="true">
        <div className="beta-code-chrome">
          <i />
          <i />
          <i />
        </div>
        <div className="beta-code-lines">
          <i />
          <i />
          <i />
        </div>
      </div>
    </aside>
  );
}


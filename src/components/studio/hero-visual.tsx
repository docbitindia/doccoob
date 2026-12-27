import { Fragment, useEffect, useRef, type CSSProperties, type RefObject } from "react";
import { Globe, Instagram, Youtube } from "lucide-react";

/**
 * Homepage hero animation system.
 *
 * Two pieces:
 *  - HeroBackdrop: ambient aurora blobs + drifting data motes behind the whole hero.
 *  - HeroVisual: a living "data pipeline" scene — source files stream packets along
 *    wires into a processing core, which composes a PDF report that assembles row by
 *    row, finishes with a quality stamp, then resets. One seamless 9s loop.
 *
 * Performance rules:
 *  - Only transform / opacity animations (plus tiny SVG dash offsets).
 *  - SMIL animateMotion packets, paused via svg.pauseAnimations() when the hero is
 *    off-screen or the tab is hidden (CSS pauses everything else).
 *  - prefers-reduced-motion swaps the whole scene to a static composed state.
 */

const WIRES = {
  excel: "M186 70 C 238 70 254 126 288 172",
  csv: "M186 200 C 234 200 252 200 302 200",
  json: "M186 330 C 238 330 254 274 288 228",
  out: "M302 200 C 344 200 368 200 404 200",
} as const;

interface PacketSpec {
  path: string;
  fill: string;
  halo: string;
  dur: number;
  begin: number;
}

const PACKETS: PacketSpec[] = [
  // Intake: Excel (green)
  { path: WIRES.excel, fill: "#22c55e", halo: "rgba(34,197,94,.32)", dur: 2.7, begin: -0.2 },
  { path: WIRES.excel, fill: "#22c55e", halo: "rgba(34,197,94,.32)", dur: 2.7, begin: -1.15 },
  { path: WIRES.excel, fill: "#22c55e", halo: "rgba(34,197,94,.32)", dur: 2.7, begin: -2.05 },
  // Intake: CSV (blue)
  { path: WIRES.csv, fill: "#38bdf8", halo: "rgba(56,189,248,.32)", dur: 2.3, begin: -0.75 },
  { path: WIRES.csv, fill: "#38bdf8", halo: "rgba(56,189,248,.32)", dur: 2.3, begin: -1.5 },
  { path: WIRES.csv, fill: "#38bdf8", halo: "rgba(56,189,248,.32)", dur: 2.3, begin: -2.15 },
  // Intake: JSON (amber)
  { path: WIRES.json, fill: "#fbbf24", halo: "rgba(251,191,36,.32)", dur: 2.9, begin: -0.45 },
  { path: WIRES.json, fill: "#fbbf24", halo: "rgba(251,191,36,.32)", dur: 2.9, begin: -1.45 },
  { path: WIRES.json, fill: "#fbbf24", halo: "rgba(251,191,36,.32)", dur: 2.9, begin: -2.35 },
  // Output: composed report streaming into the PDF card (brand blue)
  { path: WIRES.out, fill: "#7cd6ff", halo: "rgba(124,214,255,.35)", dur: 1.6, begin: -0.2 },
  { path: WIRES.out, fill: "#7cd6ff", halo: "rgba(124,214,255,.35)", dur: 1.6, begin: -1.0 },
];

const MOTES = [
  { left: "7%", size: 5, delay: -2, duration: 17, drift: -30 },
  { left: "18%", size: 4, delay: -9, duration: 21, drift: 22 },
  { left: "31%", size: 3, delay: -5, duration: 15, drift: -16 },
  { left: "47%", size: 4, delay: -12, duration: 19, drift: 28 },
  { left: "62%", size: 5, delay: -3, duration: 16, drift: -24 },
  { left: "74%", size: 3, delay: -14, duration: 22, drift: 18 },
  { left: "86%", size: 4, delay: -7, duration: 18, drift: -20 },
  { left: "95%", size: 3, delay: -16, duration: 23, drift: 26 },
] as const;

/** Ambient layer rendered behind the entire hero section. */
export function HeroBackdrop() {
  const backdropRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = backdropRef.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => el.toggleAttribute("data-paused", document.hidden || reduce.matches);
    sync();
    document.addEventListener("visibilitychange", sync);
    reduce.addEventListener("change", sync);
    return () => {
      document.removeEventListener("visibilitychange", sync);
      reduce.removeEventListener("change", sync);
    };
  }, []);

  return (
    <div ref={backdropRef} className="hero-backdrop" aria-hidden="true">
      <span className="hero-blob hero-blob-a" />
      <span className="hero-blob hero-blob-b" />
      <span className="hero-blob hero-blob-c" />
      {MOTES.map((mote, index) => (
        <span
          key={index}
          className="hero-mote"
          style={{
            left: mote.left,
            width: mote.size,
            height: mote.size,
            animationDelay: `${mote.delay}s`,
            animationDuration: `${mote.duration}s`,
            "--drift": `${mote.drift}px`,
          } as CSSProperties}
        />
      ))}
    </div>
  );
}

const WORDS = ["From", "raw", "data", "to"] as const;

/** Headline split into words so each can join the entrance choreography. */
export function HeroHeadline() {
  return (
    <>
      {WORDS.map((word, index) => (
        <Fragment key={word}>
          <span className="hero-word" style={{ "--i": index } as CSSProperties}>{word}</span>{" "}
        </Fragment>
      ))}
      <span className="hero-word hero-word-accent" style={{ "--i": WORDS.length } as CSSProperties}>ready-to-share.</span>
    </>
  );
}

function SourceCard({ kind, mark, name, meta, children }: {
  kind: string;
  mark: string;
  name: string;
  meta: string;
  children: React.ReactNode;
}) {
  return (
    <div className={`hero-source-pos hero-source-pos-${kind}`}>
      <div className={`hero-source hero-source-${kind}`}>
        <div className="source-top">
          <span className="source-mark">{mark}</span>
          <span className="source-name">{name}</span>
        </div>
        <div className="source-body">{children}</div>
        <div className="source-meta">{meta}</div>
      </div>
    </div>
  );
}

function ReportCard() {
  return (
    <div className="hero-report-pos">
      <div className="hero-report">
        <div className="report-head">
          <span className="report-mark">PDF</span>
          <span className="report-brand">DocBit</span>
          <span className="report-socials" aria-hidden="true">
            <Globe />
            <Instagram />
            <Youtube />
          </span>
        </div>
        <span className="report-title" />
        <span className="report-sub" />
        <div className="report-rows">
          {Array.from({ length: 8 }, (_, index) => index + 1).map((row) => (
            <div key={row} className={`report-row report-row-${row}`}>
              <i className="cell cell-a" /><i className="cell cell-b" /><i className="cell cell-c" />
            </div>
          ))}
        </div>
        <div className="report-total"><i /><i /></div>
        <span className="report-flash" />
      </div>
    </div>
  );
}

/** The animated pipeline stage that sits in the hero grid's visual column. */
export function HeroVisual() {
  const stageRef = useRef<HTMLDivElement>(null);
  useHeroAmbient(stageRef);

  return (
    <div ref={stageRef} className="hero-stage" aria-hidden="true">
      <span className="hero-orbit hero-orbit-a" />
      <span className="hero-orbit hero-orbit-b" />

      <svg className="hero-wires" viewBox="0 0 560 400" preserveAspectRatio="none" fill="none">
        <path className="wire wire-excel" d={WIRES.excel} />
        <path className="wire wire-csv" d={WIRES.csv} />
        <path className="wire wire-json" d={WIRES.json} />
        <path className="wire wire-out" d={WIRES.out} />
        {PACKETS.map((packet, index) => (
          <g key={index}>
            <circle className="packet-halo" r="8.5" fill={packet.halo}>
              <animateMotion dur={`${packet.dur}s`} begin={`${packet.begin}s`} repeatCount="indefinite" path={packet.path} />
            </circle>
            <circle className="packet" r="3.5" fill={packet.fill}>
              <animateMotion dur={`${packet.dur}s`} begin={`${packet.begin}s`} repeatCount="indefinite" path={packet.path} />
            </circle>
          </g>
        ))}
      </svg>

      <SourceCard kind="excel" mark="X" name="Workbook.xlsx" meta="12 columns · 1,842 rows">
        <div className="mini-grid">
          {[0, 1, 2, 3, 4, 5].map((cell) => <i key={cell} className={cell < 3 ? "hg hg-head" : "hg"} />)}
        </div>
      </SourceCard>
      <SourceCard kind="csv" mark="CSV" name="Orders.csv" meta="9 columns · 3,075 rows">
        <div className="mono-lines">
          <span>id,region,total</span>
          <span>1042,west,386.50</span>
        </div>
      </SourceCard>
      <SourceCard kind="json" mark="{ }" name="Metrics.json" meta="7 fields · 964 records">
        <div className="mono-lines">
          <span>{'{ "quarter": "Q1" }'}</span>
          <span>{'"score": 98.2'}</span>
        </div>
      </SourceCard>

      <div className="hero-core-pos">
        <div className="hero-core">
          <span className="core-pulse core-pulse-a" />
          <span className="core-pulse core-pulse-b" />
          <span className="core-dash" />
          <span className="core-ring" />
          <div className="core-chip">
            <svg className="core-glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="4.5" width="15.5" height="15" rx="2.6" />
              <path d="M3 9.4h15.5" />
              <path d="M9.2 9.4v10.1" />
              <path d="M16.2 3.2l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z" fill="currentColor" stroke="none" />
            </svg>
          </div>
        </div>
      </div>

      <ReportCard />
    </div>
  );
}

/**
 * Ambient lifecycle for the hero: pauses every animation while the hero is
 * off-screen or the tab is hidden, and drives a gentle pointer parallax on
 * fine-pointer devices (desktop only, disabled for reduced motion).
 */
function useHeroAmbient(stageRef: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const hero = stage.closest(".hero-visual-section");
    const wires = stage.querySelector("svg.hero-wires");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");

    let inView = true;
    let frame = 0;
    let pointerX = 0;
    let pointerY = 0;
    let cachedRect: DOMRect | null = null;

    const invalidateRect = () => {
      cachedRect = null;
    };

    const applyPause = () => {
      const paused = !inView || document.hidden || reduce.matches;
      if (hero) hero.toggleAttribute("data-paused", paused);
      if (wires instanceof SVGSVGElement) {
        if (paused) wires.pauseAnimations();
        else wires.unpauseAnimations();
      }
    };

    const observer = new IntersectionObserver((entries) => {
      inView = entries[0]?.isIntersecting ?? true;
      applyPause();
    }, { threshold: 0 });
    observer.observe(stage);
    document.addEventListener("visibilitychange", applyPause);
    reduce.addEventListener("change", applyPause);
    applyPause();

    const schedule = (clientX: number, clientY: number) => {
      pointerX = clientX;
      pointerY = clientY;
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (!stageRef.current) return;
        const rect = (cachedRect ??= stage.getBoundingClientRect());
        if (!rect.width || !rect.height) return;
        const x = Math.max(-1, Math.min(1, ((pointerX - rect.left) / rect.width) * 2 - 1));
        const y = Math.max(-1, Math.min(1, ((pointerY - rect.top) / rect.height) * 2 - 1));
        stage.style.setProperty("--px", x.toFixed(3));
        stage.style.setProperty("--py", y.toFixed(3));
      });
    };
    const reset = () => {
      if (frame) { cancelAnimationFrame(frame); frame = 0; }
      stage.style.setProperty("--px", "0");
      stage.style.setProperty("--py", "0");
    };
    const onMove = (event: Event) => {
      const point = event as PointerEvent;
      schedule(point.clientX, point.clientY);
    };

    // Parallax tracks the whole hero so the scene reacts across the entire section.
    const parallaxHost = hero ?? stage;
    let resizeObserver: ResizeObserver | null = null;
    if (finePointer.matches && !reduce.matches) {
      parallaxHost.addEventListener("pointermove", onMove, { passive: true });
      parallaxHost.addEventListener("pointerleave", reset, { passive: true });
      window.addEventListener("scroll", invalidateRect, { passive: true });
      if (typeof ResizeObserver !== "undefined") {
        resizeObserver = new ResizeObserver(invalidateRect);
        resizeObserver.observe(stage);
      }
    }

    return () => {
      observer.disconnect();
      resizeObserver?.disconnect();
      document.removeEventListener("visibilitychange", applyPause);
      reduce.removeEventListener("change", applyPause);
      parallaxHost.removeEventListener("pointermove", onMove);
      parallaxHost.removeEventListener("pointerleave", reset);
      window.removeEventListener("scroll", invalidateRect);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [stageRef]);
}

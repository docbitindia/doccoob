import { useEffect, useRef } from "react";

declare global {
  interface Window {
    adsbygoogle?: { push: (...options: Record<string, never>[]) => unknown };
  }
}

const CLIENT = "ca-pub-1726334397181608";

/** A responsive manual ad unit. The AdSense loader is in the trusted HTML head. */
export function AdUnit() {
  const slot = useRef<HTMLModElement>(null);

  useEffect(() => {
    const ins = slot.current;
    if (!ins) return;

    let cancelled = false;
    let resizeObserver: ResizeObserver | null = null;
    let io: IntersectionObserver | null = null;
    let fallbackTimer = 0;

    const tryInitializeSlot = () => {
      if (cancelled || !ins.isConnected) return true;
      if (ins.hasAttribute("data-adsbygoogle-status") || ins.dataset.adQueued === "true") return true;

      // Defer initialization until the container has a measurable width so
      // AdSense does not throw `No slot size for availableWidth=0`.
      if (ins.getBoundingClientRect().width <= 0) return false;

      // Never create a second loader dynamically. If the static trusted loader
      // is missing or un-nonced, collapse cleanly without throwing.
      const loader = document.querySelector<HTMLScriptElement>(
        'script[src^="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"]',
      );
      if (!loader || !(loader.nonce || loader.getAttribute("nonce"))) {
        ins.setAttribute("data-ad-status", "unfilled");
        return true;
      }

      ins.dataset.adQueued = "true";
      try {
        const queue: Record<string, never>[] = [];
        (window.adsbygoogle ??= queue).push({});
      } catch {
        ins.setAttribute("data-ad-status", "unfilled");
      }
      return true;
    };

    const startSlot = () => {
      if (cancelled) return;
      io?.disconnect();
      io = null;
      if (fallbackTimer) {
        window.clearTimeout(fallbackTimer);
        fallbackTimer = 0;
      }
      if (tryInitializeSlot()) return;
      if (typeof ResizeObserver !== "undefined") {
        resizeObserver = new ResizeObserver(() => {
          if (tryInitializeSlot()) resizeObserver?.disconnect();
        });
        resizeObserver.observe(ins);
      }
    };

    if (typeof IntersectionObserver !== "undefined") {
      io = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) startSlot();
        },
        { rootMargin: "450px 0px" },
      );
      io.observe(ins);
      fallbackTimer = window.setTimeout(startSlot, 3500);
    } else {
      fallbackTimer = window.setTimeout(startSlot, 0);
    }

    return () => {
      cancelled = true;
      if (fallbackTimer) window.clearTimeout(fallbackTimer);
      io?.disconnect();
      resizeObserver?.disconnect();
    };
  }, []);

  return (
    <aside aria-label="Advertisement" className="manual-ad-unit">
      <p className="mb-2 text-center text-xs text-muted-foreground">Advertisement</p>
      <ins
        ref={slot}
        className="adsbygoogle"
        style={{ display: "block" }}
        data-ad-client={CLIENT}
        data-ad-slot="3138731700"
        data-ad-format="auto"
        data-full-width-responsive="true"
      />
    </aside>
  );
}

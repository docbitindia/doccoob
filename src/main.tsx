import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { DocBitApp } from "@/components/studio/app";
import { ErrorBoundary } from "@/components/error-boundary";
import { applyAppTheme, getAppTheme } from "@/lib/theme";
import { captureInstallPrompt } from "@/lib/install-prompt";

import "./styles.css";
import "./marketing.css";

// Register the install listeners BEFORE the first render: Chrome dispatches
// beforeinstallprompt a few milliseconds after load, and listeners attached
// later miss it, so the custom banner would never appear.
captureInstallPrompt();
applyAppTheme(getAppTheme());

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <DocBitApp />
    </ErrorBoundary>
  </StrictMode>,
);

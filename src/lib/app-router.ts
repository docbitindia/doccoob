export type WorkspacePage = "edit" | "arrange" | "clean" | "calculate" | "pdf-generation";
export type AppRoute = { kind: "home" | "static"; page?: "about" | "features" | "terms" | "privacy" | "plans" | "feedback" } | { kind: "workspace"; slug: string; page: WorkspacePage };

const pages = new Set<WorkspacePage>(["edit", "arrange", "clean", "calculate", "pdf-generation"]);
const listeners = new Set<() => void>();
let listening = false;

function emit() { for (const listener of listeners) listener(); }
function onPopState() { emit(); }

export function subscribeRoute(listener: () => void) {
  listeners.add(listener);
  if (!listening && typeof window !== "undefined") {
    window.addEventListener("popstate", onPopState);
    listening = true;
  }
  return () => {
    listeners.delete(listener);
    if (listening && listeners.size === 0) {
      window.removeEventListener("popstate", onPopState);
      listening = false;
    }
  };
}

export function currentPath() { return typeof window === "undefined" ? "/" : window.location.pathname; }

export function navigate(path: string, options: { replace?: boolean } = {}) {
  if (typeof window === "undefined") return;
  const next = path.startsWith("/") ? path : `/${path}`;
  if (next === window.location.pathname) return;
  if (options.replace) window.history.replaceState(null, "", next);
  else window.history.pushState(null, "", next);
  emit();
}

export function parseRoute(path = currentPath()): AppRoute {
  const parts = path.split("/").filter(Boolean).map((part) => decodeURIComponent(part));
  if (!parts.length) return { kind: "home" };
  if (["about", "features", "terms", "privacy", "plans", "feedback"].includes(parts[0]!)) return { kind: "static", page: parts[0] as "about" | "features" | "terms" | "privacy" | "plans" | "feedback" };
  if (parts[0] === "workspace" && parts.length === 3 && pages.has(parts[2] as WorkspacePage)) return { kind: "workspace", slug: parts[1]!, page: parts[2] as WorkspacePage };
  if (parts.length === 2 && pages.has(parts[1] as WorkspacePage)) return { kind: "workspace", slug: parts[0]!, page: parts[1] as WorkspacePage };
  return { kind: "home" };
}

export function workspaceSlug(fileName: string) {
  const base = fileName.replace(/\.[^.]+$/, "");
  return base.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "") || "workspace";
}

export function workspacePath(fileName: string, page: WorkspacePage) {
  return `/${encodeURIComponent(workspaceSlug(fileName))}/${page}`;
}

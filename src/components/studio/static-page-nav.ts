import { navigate, parseRoute } from "@/lib/app-router";

export type StaticPage = "about" | "features" | "terms" | "privacy" | "plans" | "feedback";

export function parsePageHash(): StaticPage | null {
  const route = parseRoute();
  return route.kind === "static" ? route.page ?? null : null;
}

export function navigateToPage(page: StaticPage | null) {
  navigate(page ? `/${page}` : "/");
}

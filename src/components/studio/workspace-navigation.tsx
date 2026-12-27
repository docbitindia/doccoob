import { Calculator, FileChartColumn, ListFilter, Pencil, Sparkles } from "lucide-react";
import { useSyncExternalStore } from "react";

import { currentPath, navigate, parseRoute, subscribeRoute, workspacePath, type WorkspacePage } from "@/lib/app-router";
import { cn } from "@/lib/utils";
import { useStudio } from "@/store/studio";
import { commitActiveCellBeforeNavigation } from "./cell-edit-navigation";

const DESTINATIONS: { id: WorkspacePage; label: string; icon: typeof Pencil }[] = [
  { id: "edit", label: "Edit", icon: Pencil },
  { id: "arrange", label: "Arrange", icon: ListFilter },
  { id: "clean", label: "Clean", icon: Sparkles },
  { id: "calculate", label: "Calculate", icon: Calculator },
  { id: "pdf-generation", label: "PDF", icon: FileChartColumn },
];

export function WorkspaceNavigation({ desktop }: { desktop: boolean }) {
  const dataset = useStudio((state) => state.dataset);
  const pathname = useSyncExternalStore(subscribeRoute, currentPath, () => "/");
  const route = parseRoute(pathname);
  const active = route.kind === "workspace" ? route.page : "edit";
  const mobileDestinations = DESTINATIONS;
  function select(destination: WorkspacePage) {
    if (!dataset || !commitActiveCellBeforeNavigation()) return;
    navigate(workspacePath(dataset.meta.fileName, destination));
  }
  if (desktop) return (
    <nav id="workspace-navigation" aria-label="Workspace navigation" className="docbit-desktop-sidebar">
      <p className="docbit-nav-eyebrow">Workspace</p>
      {DESTINATIONS.map(({ id, label, icon: Icon }) => (
        <button key={id} type="button" aria-current={active === id ? "page" : undefined} onClick={() => select(id)} className={cn("docbit-nav-destination", active === id && "is-active")}>
          <Icon aria-hidden="true" className="size-[1.05rem] shrink-0" /><span>{label}</span>
        </button>
      ))}
    </nav>
  );
  return (
    <nav id="workspace-navigation" aria-label="Primary workspace navigation" className="docbit-mobile-bottom-nav">
      {mobileDestinations.map(({ id, label, icon: Icon }) => (
        <button key={id} type="button" aria-label={label} aria-current={active === id ? "page" : undefined} onClick={() => select(id)} className={cn("docbit-mobile-primary", active === id && "is-active")}>
          <span className="docbit-mobile-primary-icon"><Icon aria-hidden="true" className="size-[1.1rem]" /></span>
        </button>
      ))}
    </nav>
  );
}

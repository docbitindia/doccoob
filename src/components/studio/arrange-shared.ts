import { useStudio } from "@/store/studio";

import { arrangeColumnOptions, arrangeOptionLabel, hiddenColumnCount } from "@/lib/docbit/arrange-columns.ts";

export { arrangeColumnOptions, arrangeOptionLabel, hiddenColumnCount };

export type ArrangeColumnOption = ReturnType<typeof arrangeColumnOptions>[number];

/** Shared Arrange column list: hidden columns stay out unless opted in or already in use. */
export function useArrangeColumns() {
  const dataset = useStudio((s) => s.dataset);
  const showHidden = useStudio((s) => s.arrangeShowHidden);
  const filters = useStudio((s) => s.filters);
  const sorts = useStudio((s) => s.sorts);
  const groups = useStudio((s) => s.groups);
  const inUse = [...filters.conditions.map((c) => c.columnId), ...sorts.map((r) => r.columnId), ...groups.columnIds].filter(Boolean);
  return dataset ? arrangeColumnOptions(dataset.columns, { showHidden, inUse }) : [];
}

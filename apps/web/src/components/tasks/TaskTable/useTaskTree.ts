import { useCallback, useMemo, useState, type Dispatch, type SetStateAction } from "react";
import {
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type Row,
  type SortingState,
} from "@tanstack/react-table";
import type { Task } from "../../../api/types.ts";
import type { TreeRowInfo } from "./DesktopTable.tsx";
import { orderTaskTree } from "./orderTaskTree.ts";
import { toggleInSet } from "./utils.ts";

const idCollator = new Intl.Collator(undefined, { numeric: true });

/**
 * Column sorting only supplies the tie-breaker for siblings the dependency order leaves
 * free, so it runs over every task; filters and folds only hide rows afterwards.
 */
export function useTaskTree(
  tasks: Task[],
  filteredTasks: Task[],
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- column value types differ per accessor
  columns: ColumnDef<Task, any>[],
  sorting: SortingState,
  setSorting: Dispatch<SetStateAction<SortingState>>,
  globalFilter: string,
  setGlobalFilter: Dispatch<SetStateAction<string>>,
) {
  const tasksById = useMemo(
    () => [...tasks].sort((a, b) => idCollator.compare(a.id, b.id)),
    [tasks],
  );
  const table = useReactTable({
    data: tasksById,
    columns,
    getRowId: (task) => task.id,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });
  const sortedRows = table.getRowModel().rows;

  const matchTable = useReactTable({
    data: filteredTasks,
    columns,
    getRowId: (task) => task.id,
    state: { globalFilter },
    onGlobalFilterChange: setGlobalFilter,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });
  const matchRows = matchTable.getRowModel().rows;

  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const toggleCollapsed = useCallback((id: string) => setCollapsed((prev) => toggleInSet(prev, id)), []);

  const order = useMemo(() => {
    const rank = new Map(sortedRows.map((row, i) => [row.id, i]));
    return orderTaskTree(tasks, (a, b) => rank.get(a)! - rank.get(b)!);
  }, [tasks, sortedRows]);

  const { rows, tree } = useMemo(
    () => buildTreeRows(order, sortedRows, new Set(matchRows.map((row) => row.id)), collapsed),
    [order, sortedRows, matchRows, collapsed],
  );
  return { table, rows, tree, visibleCount: matchRows.length, toggleCollapsed };
}

/**
 * Turns the whole-tracker order into the rows to show. `order` is computed before
 * this runs, so hiding rows never moves the rest.
 */
export function buildTreeRows(
  order: ReturnType<typeof orderTaskTree>,
  sortedRows: Row<Task>[],
  matches: Set<string>,
  collapsed: Set<string>,
) {
  const byId = new Map(sortedRows.map((row) => [row.id, row]));

  // A match keeps its whole ancestor path as context.
  const shown = new Set<string>();
  const path: string[] = [];
  for (const { id, depth } of order.rows) {
    path.length = depth;
    path[depth] = id;
    if (matches.has(id)) path.forEach((ancestor) => shown.add(ancestor));
  }

  const visible = order.rows.filter((row) => shown.has(row.id));
  const tree = new Map<string, TreeRowInfo>();
  const rows: Row<Task>[] = [];
  const seenLevels = new Set<string | null>();
  let hiddenBelow: number | null = null;
  path.length = 0;
  visible.forEach(({ id, depth }, i) => {
    if (hiddenBelow !== null) {
      if (depth > hiddenBelow) return;
      hiddenBelow = null;
    }
    path.length = depth;
    path[depth] = id;
    const level = depth === 0 ? null : path[depth - 1];
    const firstOfLevel = !seenLevels.has(level);
    seenLevels.add(level);
    const expandable = (visible[i + 1]?.depth ?? 0) > depth;
    const expanded = !collapsed.has(id);
    if (expandable && !expanded) hiddenBelow = depth;
    tree.set(id, {
      depth,
      expandable,
      expanded,
      warnings: firstOfLevel ? order.warnings.filter((w) => w.parent === level) : [],
    });
    rows.push(byId.get(id)!);
  });
  return { rows, tree };
}

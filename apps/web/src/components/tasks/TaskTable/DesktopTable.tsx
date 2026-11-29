import { flexRender, type Table, type Row } from "@tanstack/react-table";
import { useNavigate } from "react-router-dom";
import { KeyboardList } from "../../shared/KeyboardList.tsx";
import { Fragment } from "react";
import type { Task } from "../../../api/types.ts";
import type { TreeOrderWarning } from "./orderTaskTree.ts";

export interface TreeRowInfo {
  depth: number;
  expandable: boolean;
  expanded: boolean;
  /** Order warnings for the level this row opens; shown just above it. */
  warnings: TreeOrderWarning[];
}

const INDENT_REM = 1.25;

const pairText = (pair: { prerequisite: string; dependent: string }) =>
  `${pair.prerequisite} → ${pair.dependent}`;

function TreeWarning({ warning }: { warning: TreeOrderWarning }) {
  const conflict = warning.kind === "conflict";
  return (
    <div
      role="note"
      aria-label={conflict ? "Order conflict" : "Ancestor depends on descendant"}
      className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-700 dark:bg-amber-900/20 dark:text-amber-200"
    >
      <p>
        {conflict
          ? `Dependencies ask for opposite orders among ${warning.branches.join(", ")}; they are shown in sort order.`
          : `${warning.parent} depends on its own descendant, so it is still shown first.`}
      </p>
      <ul className="mt-1 font-mono">
        {warning.pairs.map((pair) => (
          <li key={pairText(pair)}>{pairText(pair)}</li>
        ))}
      </ul>
      <p className="mt-1 text-amber-700 dark:text-amber-300">prerequisite → dependent</p>
    </div>
  );
}

interface DesktopTableProps {
  table: Table<Task>;
  rows: Row<Task>[];
  columns: { length: number };
  clearFilters: () => void;
  /** Tree layout per task ID; without it rows render flat. */
  tree?: Map<string, TreeRowInfo>;
  onToggle?: (id: string) => void;
}

export function DesktopTable({ table, rows, columns, clearFilters, tree, onToggle }: DesktopTableProps) {
  const navigate = useNavigate();
  const visibleCount = rows.length;

  return (
    <KeyboardList
      className="hidden sm:block overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-700"
      role="grid"
      aria-label="Task list"
      itemCount={visibleCount}
      onActivate={(index) => {
        const task = rows[index]?.original;
        if (task) navigate(`/tasks/${task.id}`);
      }}
    >
      {(focusedRowIndex) => (
        <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
          <thead className="bg-gray-50 dark:bg-gray-800">
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id}>
                {hg.headers.map((header) => {
                  const sorted = header.column.getIsSorted();
                  return (
                    <th
                      key={header.id}
                      onClick={header.column.getToggleSortingHandler()}
                      aria-sort={
                        sorted === "asc"
                          ? "ascending"
                          : sorted === "desc"
                            ? "descending"
                            : "none"
                      }
                      className={`px-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider cursor-pointer select-none ${(header.column.columnDef.meta as Record<string, string>)?.className ?? ""}`}
                    >
                      <div className="flex items-center gap-1">
                        {flexRender(
                          header.column.columnDef.header,
                          header.getContext(),
                        )}
                        {{ asc: " ^", desc: " v" }[sorted as string] ?? ""}
                      </div>
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody className="bg-white divide-y divide-gray-200 dark:bg-gray-800 dark:divide-gray-700">
            {visibleCount === 0 ? (
              <tr>
                <td
                  colSpan={columns.length}
                  className="px-4 py-8 text-center text-sm text-gray-500 dark:text-gray-400"
                >
                  No tasks match your filters.{" "}
                  <button
                    onClick={clearFilters}
                    className="text-blue-600 hover:underline dark:text-blue-400"
                  >
                    Clear filters
                  </button>
                </td>
              </tr>
            ) : (
              rows.map((row, idx) => {
                const info = tree?.get(row.original.id);
                return (
                  <Fragment key={row.id}>
                    {info?.warnings.map((warning, w) => (
                      <tr key={`warning-${w}`}>
                        <td colSpan={columns.length} className="px-4 py-2">
                          <div style={{ marginLeft: `${info.depth * INDENT_REM}rem` }}>
                            <TreeWarning warning={warning} />
                          </div>
                        </td>
                      </tr>
                    ))}
                    <tr
                      id={`task-row-${idx}`}
                      aria-selected={idx === focusedRowIndex}
                      aria-level={info ? info.depth + 1 : undefined}
                      aria-expanded={info?.expandable ? info.expanded : undefined}
                      className={`hover:bg-gray-50 dark:hover:bg-gray-700 ${idx === focusedRowIndex ? "ring-2 ring-inset ring-blue-500" : ""}`}
                    >
                      {row.getVisibleCells().map((cell, c) => {
                        const content = flexRender(cell.column.columnDef.cell, cell.getContext());
                        return (
                          <td key={cell.id} className={`px-4 py-3 text-sm ${(cell.column.columnDef.meta as Record<string, string>)?.className ?? ""}`}>
                            {info && c === 0 ? (
                              <div className="flex items-center gap-1" style={{ paddingLeft: `${info.depth * INDENT_REM}rem` }}>
                                {info.expandable ? (
                                  <button
                                    type="button"
                                    aria-label={`${info.expanded ? "Collapse" : "Expand"} ${row.original.id}`}
                                    aria-expanded={info.expanded}
                                    onClick={() => onToggle?.(row.original.id)}
                                    onKeyDown={(e) => e.stopPropagation()}
                                    className="w-4 text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-100"
                                  >
                                    {info.expanded ? "▾" : "▸"}
                                  </button>
                                ) : (
                                  <span className="inline-block w-4" aria-hidden="true" />
                                )}
                                {content}
                              </div>
                            ) : (
                              content
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  </Fragment>
                );
              })
            )}
          </tbody>
        </table>
      )}
    </KeyboardList>
  );
}

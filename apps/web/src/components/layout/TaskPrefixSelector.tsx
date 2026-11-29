import { useEffect, useMemo } from "react";
import { useProject } from "../../hooks/use-project.ts";
import { useTasks } from "../../hooks/use-tasks.ts";
import { taskPrefixOf, useTaskPrefix } from "../../hooks/use-task-prefix.tsx";

export function TaskPrefixSelector() {
  const { project } = useProject();
  const { prefix, setPrefix } = useTaskPrefix();
  // Options come from the whole source: no phase, status, search, group or prefix cut.
  const { data: tasks } = useTasks(undefined, project);

  const prefixes = useMemo(() => {
    const found = new Set<string>();
    for (const task of tasks ?? []) {
      const p = taskPrefixOf(task.id);
      if (p) found.add(p);
    }
    return [...found].sort();
  }, [tasks]);

  // Return to All prefixes if the selection vanished from this source.
  useEffect(() => {
    if (prefix && tasks && !prefixes.includes(prefix)) setPrefix(null);
  }, [prefix, prefixes, tasks, setPrefix]);

  return (
    <div className="flex items-center gap-2">
      <label
        htmlFor="task-prefix-selector"
        className="text-xs font-medium text-gray-500 dark:text-gray-400"
      >
        Task ID prefix
      </label>
      <select
        id="task-prefix-selector"
        value={prefix ?? ""}
        onChange={(e) => setPrefix(e.target.value || null)}
        className="px-2 py-1 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-gray-400 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200"
      >
        <option value="">All prefixes</option>
        {prefixes.map((p) => (
          <option key={p} value={p}>
            {p.slice(0, -1)}
          </option>
        ))}
      </select>
    </div>
  );
}

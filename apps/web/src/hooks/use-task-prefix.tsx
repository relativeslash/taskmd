import { createContext, useContext, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useProject } from "./use-project.ts";

// A prefixed id is letters, one hyphen, digits and nothing else. The prefix is
// the letters plus the hyphen, e.g. "TMD-012" -> "TMD-". Stored ids are never
// rewritten; anything else (009, a3f9x2, WEB2-001, TMD-009-extra) has no prefix.
const PREFIXED_ID = /^([A-Za-z]+-)\d+$/;

export function taskPrefixOf(id: string): string | null {
  return PREFIXED_ID.exec(id)?.[1] ?? null;
}

/** null means All prefixes. Comparison is case-sensitive. */
export function matchesTaskPrefix(id: string, prefix: string | null): boolean {
  return prefix === null || taskPrefixOf(id) === prefix;
}

interface TaskPrefixState {
  prefix: string | null;
  setPrefix: (value: string | null) => void;
}

const TaskPrefixContext = createContext<TaskPrefixState | null>(null);

/** Holds the selection above the routes so it survives navigation. */
export function TaskPrefixProvider({ children }: { children: ReactNode }) {
  const { project } = useProject();
  const [selection, setSelection] = useState<{ project: string | null; prefix: string | null }>({
    project,
    prefix: null,
  });

  // A prefix belongs to one source: any Project change, including back to local, resets it.
  if (selection.project !== project) {
    setSelection({ project, prefix: null });
  }

  const value = useMemo<TaskPrefixState>(
    () => ({
      prefix: selection.project === project ? selection.prefix : null,
      setPrefix: (next) => setSelection({ project, prefix: next }),
    }),
    [project, selection],
  );

  return <TaskPrefixContext.Provider value={value}>{children}</TaskPrefixContext.Provider>;
}

export function useTaskPrefix(): TaskPrefixState {
  const value = useContext(TaskPrefixContext);
  if (!value) throw new Error("useTaskPrefix must be used within a TaskPrefixProvider");
  return value;
}

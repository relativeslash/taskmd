import useSWR from "swr";
import { fetcher } from "../api/client.ts";
import type { ValidationResult } from "../api/types.ts";
import { matchesTaskPrefix } from "./use-task-prefix.tsx";

export function useValidate(phase?: string | null, project?: string | null) {
  const params = new URLSearchParams();
  if (phase) params.set("phase", phase);
  if (project) params.set("project", project);
  const qs = params.toString();
  return useSWR<ValidationResult>(`/api/validate${qs ? `?${qs}` : ""}`, fetcher);
}

/**
 * Shows a subset of findings from a result that already validated the whole
 * source. Findings without a task id are source-wide and always stay. Counts
 * are recomputed from the findings still shown.
 */
export function filterValidationByPrefix(
  result: ValidationResult,
  prefix: string | null,
): ValidationResult {
  if (prefix === null) return result;
  const issues = result.issues.filter((i) => !i.task_id || matchesTaskPrefix(i.task_id, prefix));
  const count = (level: string) => issues.filter((i) => i.level === level).length;
  return { ...result, issues, errors: count("error"), warnings: count("warning"), advisories: count("advisory") };
}

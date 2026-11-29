import useSWR from "swr";
import { fetcher } from "../api/client.ts";
import type { Stats } from "../api/types.ts";

export function useStats(phase?: string | null, project?: string | null, prefix?: string | null) {
  const params = new URLSearchParams();
  if (phase) params.set("phase", phase);
  if (project) params.set("project", project);
  if (prefix) params.set("prefix", prefix);
  const qs = params.toString();
  return useSWR<Stats>(`/api/stats${qs ? `?${qs}` : ""}`, fetcher);
}

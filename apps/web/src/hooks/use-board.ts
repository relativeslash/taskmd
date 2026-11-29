import useSWR from "swr";
import { fetcher } from "../api/client.ts";
import type { BoardGroup } from "../api/types.ts";

export function useBoard(groupBy: string = "status", phase?: string | null, project?: string | null, prefix?: string | null) {
  const params = new URLSearchParams();
  params.set("groupBy", groupBy);
  if (phase) params.set("phase", phase);
  if (project) params.set("project", project);
  if (prefix) params.set("prefix", prefix);
  return useSWR<BoardGroup[]>(`/api/board?${params}`, fetcher);
}

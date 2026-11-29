import type { GraphData } from "../../api/types.ts";
import { matchesTaskPrefix } from "../../hooks/use-task-prefix.tsx";

export function findMatchedNodeIds(data: GraphData, query: string): Set<string> {
  if (query === "") return new Set();
  const q = query.toLowerCase();
  return new Set(
    data.nodes
      .filter((n) => n.id.toLowerCase().includes(q) || n.title.toLowerCase().includes(q))
      .map((n) => n.id),
  );
}

export function filterGraphByStatus(data: GraphData, selectedStatuses: Set<string>): GraphData {
  if (selectedStatuses.size === 0) return data;

  const visibleNodes = data.nodes.filter((n) => selectedStatuses.has(n.status));
  const visibleIds = new Set(visibleNodes.map((n) => n.id));
  const visibleEdges = data.edges.filter((e) => visibleIds.has(e.from) && visibleIds.has(e.to));

  return { nodes: visibleNodes, edges: visibleEdges, cycles: data.cycles };
}

/** Keeps matches, their ancestors, and the other end of each dependency touching them. */
export function filterGraphByPrefix(data: GraphData, prefix: string | null): GraphData {
  if (prefix === null) return data;

  const parentOf = new Map(data.nodes.map((n) => [n.id, n.parent]));
  const kept = new Set<string>();
  for (const node of data.nodes) {
    if (!matchesTaskPrefix(node.id, prefix)) continue;
    for (let id: string | undefined = node.id; id !== undefined && parentOf.has(id) && !kept.has(id); id = parentOf.get(id)) {
      kept.add(id);
    }
  }

  const edges = data.edges.filter((e) => kept.has(e.from) || kept.has(e.to));
  const external = new Set(edges.flatMap((e) => [e.from, e.to]));
  // An external endpoint is detached from its parent so folding never hides it.
  const nodes = data.nodes.flatMap((n) =>
    kept.has(n.id) ? [n] : external.has(n.id) ? [{ ...n, parent: undefined }] : [],
  );
  return { nodes, edges, cycles: data.cycles };
}

import type { GraphData, GraphEdge, GraphNode } from "../../api/types.ts";

export interface ProjectedDependency extends GraphEdge {
  /** Present only when more than one dependency is combined. */
  count?: number;
  /** Original prerequisite → dependent task pairs drawn by this arrow. */
  pairs: GraphEdge[];
}

export interface ProjectedGraph {
  nodes: GraphNode[];
  /** Parent → immediate child, between visible tasks. */
  containment: GraphEdge[];
  dependencies: ProjectedDependency[];
}

export function projectGraph(data: GraphData, collapsed: ReadonlySet<string>): ProjectedGraph {
  const parentOf = new Map(data.nodes.map((n) => [n.id, n.parent]));

  // The topmost collapsed ancestor hides everything below it, so it is the nearest visible one.
  const shownAs = (id: string): string => {
    let shown = id;
    const seen = new Set([id]);
    for (let p = parentOf.get(id); p !== undefined && parentOf.has(p) && !seen.has(p); p = parentOf.get(p)) {
      seen.add(p);
      if (collapsed.has(p)) shown = p;
    }
    return shown;
  };

  const nodes = data.nodes.filter((n) => shownAs(n.id) === n.id);
  const containment = nodes
    .filter((n) => n.parent !== undefined && parentOf.has(n.parent))
    .map((n) => ({ from: n.parent as string, to: n.id }));

  const arrows = new Map<string, ProjectedDependency>();
  for (const { from: prerequisite, to: dependent } of data.edges) {
    if (!parentOf.has(prerequisite) || !parentOf.has(dependent)) continue;
    const from = shownAs(prerequisite);
    const to = shownAs(dependent);
    if (from === to) continue;
    const key = JSON.stringify([from, to]);
    const pair = { from: prerequisite, to: dependent };
    const arrow = arrows.get(key);
    if (arrow) arrow.pairs.push(pair);
    else arrows.set(key, { from, to, pairs: [pair] });
  }
  const dependencies = [...arrows.values()].map((a) =>
    a.pairs.length > 1 ? { ...a, count: a.pairs.length } : a,
  );

  return { nodes, containment, dependencies };
}

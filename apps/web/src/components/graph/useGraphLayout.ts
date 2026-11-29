import { useMemo } from "react";
import dagre from "dagre";
import type { Node, Edge } from "@xyflow/react";
import type { GraphData } from "../../api/types.ts";
import { projectGraph } from "./projectGraph.ts";

export const NODE_WIDTH = 200;
export const NODE_HEIGHT = 60;

const NO_FOLDS: ReadonlySet<string> = new Set();
const CONTAINMENT_DASH = "6 4";

/** Containment outweighs dependencies, so a cycle is broken on a dependency and a parent stays above its child. */
const CONTAINMENT_WEIGHT = 1000;

export function computeGraphLayout(
  data: GraphData,
  collapsed: ReadonlySet<string> = NO_FOLDS,
): { nodes: Node[]; edges: Edge[] } {
  if (data.nodes.length === 0) {
    return { nodes: [], edges: [] };
  }

  const { nodes: shown, containment, dependencies } = projectGraph(data, collapsed);
  const parents = new Set(data.nodes.flatMap((n) => (n.parent !== undefined ? [n.parent] : [])));

  const g = new dagre.graphlib.Graph({ multigraph: true });
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({ rankdir: "TB", ranksep: 100, nodesep: 50, acyclicer: "greedy" });

  for (const node of shown) {
    g.setNode(node.id, { width: NODE_WIDTH, height: NODE_HEIGHT });
  }
  for (const edge of containment) {
    g.setEdge(edge.from, edge.to, { weight: CONTAINMENT_WEIGHT }, "containment");
  }
  for (const edge of dependencies) {
    g.setEdge(edge.from, edge.to, {}, "dependency");
  }

  dagre.layout(g);

  const nodes: Node[] = shown.map((node) => {
    const pos = g.node(node.id);
    const expandable = parents.has(node.id);
    return {
      id: node.id,
      type: "task",
      position: { x: pos.x - NODE_WIDTH / 2, y: pos.y - NODE_HEIGHT / 2 },
      data: {
        label: node.title,
        status: node.status,
        priority: node.priority,
        taskId: node.id,
        ...(expandable && { expandable: true, expanded: !collapsed.has(node.id) }),
      },
    };
  });

  const edges: Edge[] = [
    ...containment.map((edge) => ({
      id: `containment:${edge.from}->${edge.to}`,
      source: edge.from,
      target: edge.to,
      type: "smoothstep",
      markerEnd: { type: "arrowclosed" as const },
      style: { strokeDasharray: CONTAINMENT_DASH },
      ariaLabel: `${edge.from} contains ${edge.to}`,
      data: { kind: "containment" },
    })),
    ...dependencies.map((edge) => ({
      id: `dependency:${edge.from}->${edge.to}`,
      source: edge.from,
      target: edge.to,
      type: "smoothstep",
      markerEnd: { type: "arrowclosed" as const },
      ariaLabel: `${edge.from} must be done before ${edge.to}`,
      ...(edge.count !== undefined && { label: String(edge.count) }),
      data: { kind: "dependency", pairs: edge.pairs, count: edge.count },
    })),
  ];

  return { nodes, edges };
}

export function useGraphLayout(data: GraphData | undefined, collapsed: ReadonlySet<string> = NO_FOLDS) {
  return useMemo(() => {
    if (!data) {
      return { nodes: [] as Node[], edges: [] as Edge[] };
    }
    return computeGraphLayout(data, collapsed);
  }, [data, collapsed]);
}

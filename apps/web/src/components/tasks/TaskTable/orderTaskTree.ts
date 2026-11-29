export interface TreeItem {
  id: string;
  parent?: string | null;
  dependencies?: string[] | null;
}

export interface TreeRow {
  id: string;
  depth: number;
}

export interface DependencyPair {
  prerequisite: string;
  dependent: string;
}

export type TreeOrderWarning =
  /** Sibling branches under `parent` (null for the roots) that no order can satisfy. */
  | { kind: "conflict"; parent: string | null; branches: string[]; pairs: DependencyPair[] }
  /** `parent` depends on its own descendant; the parent is still shown first. */
  | { kind: "ancestor"; parent: string; pairs: DependencyPair[] };

interface BranchEdge {
  from: string;
  to: string;
  pair: DependencyPair;
}

const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const pairText = (pair: DependencyPair) => `${pair.prerequisite} ${pair.dependent}`;

/**
 * Orders tasks for the tree table: preorder rows with each branch contiguous.
 * A dependency orders the two sibling branches where its endpoints' paths first diverge;
 * `comparePeers` breaks ties among siblings that are free to appear in either order.
 */
export function orderTaskTree(
  items: TreeItem[],
  comparePeers: (a: string, b: string) => number,
): { rows: TreeRow[]; warnings: TreeOrderWarning[] } {
  const known = new Set(items.map((item) => item.id));
  const recorded = new Map(
    items.map((item) => [item.id, item.parent && known.has(item.parent) ? item.parent : null]),
  );
  // Broken references and parent cycles have their own diagnostics; such tasks show as roots.
  const onParentCycle = (id: string) => {
    const seen = new Set<string>();
    for (let p = recorded.get(id); p && !seen.has(p); p = recorded.get(p)) {
      if (p === id) return true;
      seen.add(p);
    }
    return false;
  };
  const parentOf = new Map(
    items.map((item) => [item.id, onParentCycle(item.id) ? null : recorded.get(item.id)!]),
  );

  const children = new Map<string | null, string[]>();
  for (const [id, parent] of parentOf) children.set(parent, [...(children.get(parent) ?? []), id]);

  const path = (id: string): string[] => {
    const parent = parentOf.get(id);
    return parent ? [...path(parent), id] : [id];
  };

  const edges = new Map<string | null, BranchEdge[]>();
  const ancestorPairs = new Map<string, DependencyPair[]>();
  for (const item of items) {
    for (const prerequisite of item.dependencies ?? []) {
      if (!parentOf.has(prerequisite)) continue;
      const pair = { prerequisite, dependent: item.id };
      const p = path(prerequisite);
      const d = path(item.id);
      let i = 0;
      while (i < p.length && i < d.length && p[i] === d[i]) i++;
      if (i === p.length) continue;
      if (i === d.length) {
        ancestorPairs.set(item.id, [...(ancestorPairs.get(item.id) ?? []), pair]);
        continue;
      }
      const level = i === 0 ? null : p[i - 1];
      edges.set(level, [...(edges.get(level) ?? []), { from: p[i], to: d[i], pair }]);
    }
  }

  const warnings: TreeOrderWarning[] = [];

  const orderLevel = (parent: string | null): string[] => {
    const siblings = children.get(parent) ?? [];
    const levelEdges = edges.get(parent) ?? [];
    const next = new Map(siblings.map((id) => [id, new Set<string>()]));
    for (const edge of levelEdges) next.get(edge.from)!.add(edge.to);

    // ponytail: reachability per sibling is O(n·e) per level; use Tarjan if levels grow large.
    const reach = new Map(
      siblings.map((start) => {
        const seen = new Set<string>();
        const stack = [start];
        while (stack.length > 0) {
          for (const to of next.get(stack.pop()!)!) {
            if (seen.has(to)) continue;
            seen.add(to);
            stack.push(to);
          }
        }
        return [start, seen];
      }),
    );
    const sameGroup = (a: string, b: string) => reach.get(a)!.has(b) && reach.get(b)!.has(a);

    const grouped = new Set<string>();
    for (const id of siblings) {
      if (grouped.has(id) || !reach.get(id)!.has(id)) continue;
      const branches = siblings.filter((other) => sameGroup(id, other));
      branches.forEach((b) => grouped.add(b));
      const pairs = levelEdges
        .filter((e) => branches.includes(e.from) && branches.includes(e.to))
        .map((e) => e.pair)
        .sort((a, b) => byText(pairText(a), pairText(b)));
      warnings.push({ kind: "conflict", parent, branches: branches.sort(byText), pairs });
    }

    const waiting = new Map(siblings.map((id) => [id, 0]));
    const satisfiable = levelEdges.filter((e) => !sameGroup(e.from, e.to));
    for (const edge of satisfiable) waiting.set(edge.to, waiting.get(edge.to)! + 1);

    const ordered: string[] = [];
    let ready = siblings.filter((id) => waiting.get(id) === 0);
    // ponytail: linear scan per pick is O(n²) per level; switch to a heap if levels grow large.
    while (ready.length > 0) {
      const pick = ready.reduce((best, id) => (comparePeers(id, best) < 0 ? id : best));
      ready = ready.filter((id) => id !== pick);
      ordered.push(pick);
      for (const edge of satisfiable) {
        if (edge.from !== pick) continue;
        const n = waiting.get(edge.to)! - 1;
        waiting.set(edge.to, n);
        if (n === 0) ready.push(edge.to);
      }
    }
    return ordered;
  };

  const rows: TreeRow[] = [];
  const place = (parent: string | null, depth: number) => {
    for (const id of orderLevel(parent)) {
      rows.push({ id, depth });
      const pairs = ancestorPairs.get(id);
      if (pairs) warnings.push({ kind: "ancestor", parent: id, pairs });
      place(id, depth + 1);
    }
  };
  place(null, 0);
  return { rows, warnings };
}

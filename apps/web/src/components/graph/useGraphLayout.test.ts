import { describe, it, expect } from "vitest";
import { renderHook } from "@testing-library/react";
import { computeGraphLayout, useGraphLayout, NODE_WIDTH, NODE_HEIGHT } from "./useGraphLayout.ts";
import type { GraphData, GraphEdge, GraphNode } from "../../api/types.ts";

describe("computeGraphLayout", () => {
  it("returns empty arrays for empty data", () => {
    const data: GraphData = { nodes: [], edges: [] };
    const result = computeGraphLayout(data);
    expect(result.nodes).toEqual([]);
    expect(result.edges).toEqual([]);
  });

  it("positions a single node", () => {
    const data: GraphData = {
      nodes: [{ id: "1", title: "Task 1", status: "pending" }],
      edges: [],
    };
    const result = computeGraphLayout(data);
    expect(result.nodes).toHaveLength(1);
    expect(result.nodes[0].id).toBe("1");
    expect(result.nodes[0].type).toBe("task");
    expect(result.nodes[0].data).toEqual({
      label: "Task 1",
      status: "pending",
      priority: undefined,
      taskId: "1",
    });
    expect(result.nodes[0].position.x).toBeTypeOf("number");
    expect(result.nodes[0].position.y).toBeTypeOf("number");
  });

  it("lays out multiple nodes with edges", () => {
    const data: GraphData = {
      nodes: [
        { id: "1", title: "Parent", status: "completed" },
        { id: "2", title: "Child A", status: "pending" },
        { id: "3", title: "Child B", status: "pending" },
      ],
      edges: [
        { from: "1", to: "2" },
        { from: "1", to: "3" },
      ],
    };

    const result = computeGraphLayout(data);

    expect(result.nodes).toHaveLength(3);
    expect(result.edges).toHaveLength(2);

    // Parent should be above children (smaller y in TB layout)
    const parent = result.nodes.find((n) => n.id === "1")!;
    const childA = result.nodes.find((n) => n.id === "2")!;
    const childB = result.nodes.find((n) => n.id === "3")!;
    expect(parent.position.y).toBeLessThan(childA.position.y);
    expect(parent.position.y).toBeLessThan(childB.position.y);

    // Children should be at the same y level
    expect(childA.position.y).toBe(childB.position.y);
  });

  it("maps edges with correct source/target and type", () => {
    const data: GraphData = {
      nodes: [
        { id: "a", title: "A", status: "pending" },
        { id: "b", title: "B", status: "pending" },
      ],
      edges: [{ from: "a", to: "b" }],
    };

    const result = computeGraphLayout(data);
    expect(result.edges).toHaveLength(1);
    expect(result.edges[0]).toMatchObject({
      id: "dependency:a->b",
      source: "a",
      target: "b",
      type: "smoothstep",
    });
  });

  it("exports NODE_WIDTH and NODE_HEIGHT constants", () => {
    expect(NODE_WIDTH).toBe(200);
    expect(NODE_HEIGHT).toBe(60);
  });
});

describe("useGraphLayout", () => {
  it("returns empty arrays when data is undefined", () => {
    const { result } = renderHook(() => useGraphLayout(undefined));
    expect(result.current.nodes).toEqual([]);
    expect(result.current.edges).toEqual([]);
  });

  it("computes layout when data is provided", () => {
    const data: GraphData = {
      nodes: [{ id: "1", title: "Task 1", status: "pending" }],
      edges: [],
    };
    const { result } = renderHook(() => useGraphLayout(data));
    expect(result.current.nodes).toHaveLength(1);
    expect(result.current.nodes[0].id).toBe("1");
  });
});

// Worked fixture from "Task hierarchy and dependency views".
const fx: GraphNode[] = [
  { id: "FX-01", title: "Write billing guide", status: "pending", parent: "FX-04" },
  { id: "FX-02", title: "Send invoice", status: "pending", parent: "FX-05" },
  { id: "FX-03", title: "Define address", status: "pending", parent: "FX-07" },
  { id: "FX-04", title: "Billing", status: "pending" },
  { id: "FX-05", title: "Invoicing", status: "pending", parent: "FX-04" },
  { id: "FX-06", title: "Accounts", status: "pending" },
  { id: "FX-07", title: "Account profile", status: "pending", parent: "FX-06" },
];
const fxEdges: GraphEdge[] = [
  { from: "FX-02", to: "FX-01" },
  { from: "FX-03", to: "FX-02" },
];
const receipt: GraphNode = { id: "FX-08", title: "Send receipt", status: "pending", parent: "FX-05" };

const fxData = (nodes: GraphNode[] = [], edges: GraphEdge[] = []): GraphData => ({
  nodes: [...fx, ...nodes],
  edges: [...fxEdges, ...edges],
});
const none = new Set<string>();
const arrow = (r: ReturnType<typeof computeGraphLayout>, kind: string) =>
  r.edges.filter((e) => e.data?.kind === kind).map((e) => `${e.source}>${e.target}`).sort();
const y = (r: ReturnType<typeof computeGraphLayout>, id: string) =>
  r.nodes.find((n) => n.id === id)!.position.y;

describe("computeGraphLayout with parents", () => {
  it("draws every expanded parent above its children", () => {
    const r = computeGraphLayout(fxData(), none);
    for (const n of fx.filter((n) => n.parent)) {
      expect(y(r, n.parent!)).toBeLessThan(y(r, n.id));
    }
  });

  it("draws containment as dashed parent → child and dependencies as solid prerequisite → dependent", () => {
    const r = computeGraphLayout(fxData(), none);
    expect(arrow(r, "containment")).toEqual([
      "FX-04>FX-01", "FX-04>FX-05", "FX-05>FX-02", "FX-06>FX-07", "FX-07>FX-03",
    ]);
    expect(arrow(r, "dependency")).toEqual(["FX-02>FX-01", "FX-03>FX-02"]);
    for (const e of r.edges) {
      const dashed = Boolean(e.style?.strokeDasharray);
      expect(dashed).toBe(e.data?.kind === "containment");
    }
  });

  it("keeps a parent above its child when the parent needs the child", () => {
    const r = computeGraphLayout(fxData([], [{ from: "FX-02", to: "FX-05" }]), none);
    expect(y(r, "FX-05")).toBeLessThan(y(r, "FX-02"));
    expect(arrow(r, "dependency")).toContain("FX-02>FX-05");
    expect(arrow(r, "containment")).toContain("FX-05>FX-02");
  });

  it("draws containment and dependency separately when a child needs its parent", () => {
    const r = computeGraphLayout(fxData([], [{ from: "FX-05", to: "FX-02" }]), none);
    expect(arrow(r, "containment")).toContain("FX-05>FX-02");
    expect(arrow(r, "dependency")).toContain("FX-05>FX-02");
    expect(new Set(r.edges.map((e) => e.id)).size).toBe(r.edges.length);
  });

  it("marks parents expandable, including a bug with children, and leaves leaves plain", () => {
    const bug: GraphNode = { id: "FX-12", title: "Fix tax rounding", status: "completed", parent: "FX-05" };
    const leaf: GraphNode = { id: "FX-13", title: "Add rounding test", status: "completed", parent: "FX-12" };
    const r = computeGraphLayout(fxData([bug, leaf]), new Set(["FX-12"]));
    const data = (id: string) => r.nodes.find((n) => n.id === id)!.data;
    expect(data("FX-12")).toMatchObject({ expandable: true, expanded: false });
    expect(data("FX-05")).toMatchObject({ expandable: true, expanded: true });
    expect(data("FX-01").expandable).toBeUndefined();
    expect(r.nodes.map((n) => n.id)).not.toContain("FX-13");
  });

  it("folds each parent independently", () => {
    const accountsOnly = computeGraphLayout(fxData(), new Set(["FX-06"]));
    expect(accountsOnly.nodes.map((n) => n.id).sort()).toEqual(
      ["FX-01", "FX-02", "FX-04", "FX-05", "FX-06"],
    );
    expect(arrow(accountsOnly, "dependency")).toEqual(["FX-02>FX-01", "FX-06>FX-02"]);

    const billingOnly = computeGraphLayout(fxData(), new Set(["FX-04"]));
    expect(billingOnly.nodes.map((n) => n.id).sort()).toEqual(
      ["FX-03", "FX-04", "FX-06", "FX-07"],
    );
    expect(arrow(billingOnly, "dependency")).toEqual(["FX-03>FX-04"]);
  });

  it("shows a parent-only graph and expanding restores the child endpoints", () => {
    const folded = computeGraphLayout(fxData(), new Set(["FX-04", "FX-06"]));
    expect(folded.nodes.map((n) => n.id).sort()).toEqual(["FX-04", "FX-06"]);
    expect(arrow(folded, "containment")).toEqual([]);
    expect(arrow(folded, "dependency")).toEqual(["FX-06>FX-04"]);

    const expanded = computeGraphLayout(fxData(), none);
    expect(arrow(expanded, "dependency")).toEqual(["FX-02>FX-01", "FX-03>FX-02"]);
  });

  it("shows a count on a combined arrow and keeps its original task pairs", () => {
    const r = computeGraphLayout(fxData([receipt], [{ from: "FX-03", to: "FX-08" }]), new Set(["FX-04"]));
    const combined = r.edges.find((e) => e.source === "FX-03" && e.target === "FX-04")!;
    expect(combined.label).toBe("2");
    expect(combined.data?.count).toBe(2);
    expect(combined.data?.pairs).toEqual([
      { from: "FX-03", to: "FX-02" },
      { from: "FX-03", to: "FX-08" },
    ]);
  });

  it("shows no count on a single-pair arrow", () => {
    const r = computeGraphLayout(fxData(), new Set(["FX-04"]));
    const single = r.edges.find((e) => e.data?.kind === "dependency")!;
    expect(single.label).toBeUndefined();
    expect(single.data?.pairs).toEqual([{ from: "FX-03", to: "FX-02" }]);
  });

  it("draws containment for a parent-only project with no dependencies", () => {
    const r = computeGraphLayout({ nodes: fx, edges: [] }, none);
    expect(r.nodes).toHaveLength(7);
    expect(arrow(r, "dependency")).toEqual([]);
    expect(arrow(r, "containment")).toHaveLength(5);
  });
});

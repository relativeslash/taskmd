import { describe, it, expect } from "vitest";
import { projectGraph } from "./projectGraph.ts";
import type { GraphData, GraphEdge, GraphNode } from "../../api/types.ts";

// Worked fixture from "Task hierarchy and dependency views".
const baseNodes: GraphNode[] = [
  { id: "FX-01", title: "Write billing guide", status: "pending", parent: "FX-04" },
  { id: "FX-02", title: "Send invoice", status: "pending", parent: "FX-05" },
  { id: "FX-03", title: "Define address", status: "pending", parent: "FX-07" },
  { id: "FX-04", title: "Billing", status: "pending" },
  { id: "FX-05", title: "Invoicing", status: "pending", parent: "FX-04" },
  { id: "FX-06", title: "Accounts", status: "pending" },
  { id: "FX-07", title: "Account profile", status: "pending", parent: "FX-06" },
];
const baseEdges: GraphEdge[] = [
  { from: "FX-02", to: "FX-01" },
  { from: "FX-03", to: "FX-02" },
];

function fixture(extraNodes: GraphNode[] = [], extraEdges: GraphEdge[] = []): GraphData {
  return { nodes: [...baseNodes, ...extraNodes], edges: [...baseEdges, ...extraEdges] };
}

const sendReceipt: GraphNode = { id: "FX-08", title: "Send receipt", status: "pending", parent: "FX-05" };

const ids = (nodes: GraphNode[]) => nodes.map((n) => n.id).sort();

describe("projectGraph fold matrix (FX-03 → FX-02 and FX-02 → FX-01)", () => {
  it("Accounts and Billing collapsed: Accounts → Billing only", () => {
    const g = projectGraph(fixture(), new Set(["FX-06", "FX-04"]));
    expect(ids(g.nodes)).toEqual(["FX-04", "FX-06"]);
    expect(g.containment).toEqual([]);
    expect(g.dependencies).toEqual([
      { from: "FX-06", to: "FX-04", pairs: [{ from: "FX-03", to: "FX-02" }] },
    ]);
  });

  it("a collapsed parent inside a collapsed branch still projects onto the outer one", () => {
    const g = projectGraph(fixture(), new Set(["FX-06", "FX-07", "FX-04", "FX-05"]));
    expect(ids(g.nodes)).toEqual(["FX-04", "FX-06"]);
    expect(g.dependencies.map(({ from, to }) => `${from}→${to}`)).toEqual(["FX-06→FX-04"]);
  });

  it("Accounts expanded to the task, Billing collapsed: Define address → Billing", () => {
    const g = projectGraph(fixture(), new Set(["FX-04"]));
    expect(ids(g.nodes)).toEqual(["FX-03", "FX-04", "FX-06", "FX-07"]);
    expect(g.dependencies).toEqual([
      { from: "FX-03", to: "FX-04", pairs: [{ from: "FX-03", to: "FX-02" }] },
    ]);
  });

  it("Accounts expanded to the task, Billing expanded only to the feature: Define address → Invoicing", () => {
    const g = projectGraph(fixture(), new Set(["FX-05"]));
    expect(g.dependencies).toHaveLength(2);
    expect(g.dependencies).toEqual(
      expect.arrayContaining([
        { from: "FX-03", to: "FX-05", pairs: [{ from: "FX-03", to: "FX-02" }] },
        { from: "FX-05", to: "FX-01", pairs: [{ from: "FX-02", to: "FX-01" }] },
      ]),
    );
  });

  it("both expanded to the task: Define address → Send invoice, with dashed containment kept apart", () => {
    const g = projectGraph(fixture(), new Set());
    expect(ids(g.nodes)).toEqual(["FX-01", "FX-02", "FX-03", "FX-04", "FX-05", "FX-06", "FX-07"]);
    expect(g.dependencies).toHaveLength(2);
    expect(g.dependencies).toEqual(
      expect.arrayContaining([
        { from: "FX-03", to: "FX-02", pairs: [{ from: "FX-03", to: "FX-02" }] },
        { from: "FX-02", to: "FX-01", pairs: [{ from: "FX-02", to: "FX-01" }] },
      ]),
    );
    expect(g.containment).toHaveLength(5);
    expect(g.containment).toEqual(
      expect.arrayContaining([
        { from: "FX-06", to: "FX-07" },
        { from: "FX-07", to: "FX-03" },
        { from: "FX-04", to: "FX-05" },
        { from: "FX-04", to: "FX-01" },
        { from: "FX-05", to: "FX-02" },
      ]),
    );
  });
});

describe("projectGraph self-loops", () => {
  it("does not draw a dependency wholly inside a collapsed branch", () => {
    const g = projectGraph(fixture(), new Set(["FX-04"]));
    expect(g.dependencies.map(({ from, to }) => `${from}→${to}`)).toEqual(["FX-03→FX-04"]);
  });

  it("does not draw a dependency between a collapsed parent and its own descendant", () => {
    const data = fixture([], [{ from: "FX-02", to: "FX-05" }]);
    const g = projectGraph(data, new Set(["FX-05"]));
    expect(g.dependencies.map(({ from, to }) => `${from}→${to}`).sort()).toEqual([
      "FX-03→FX-05",
      "FX-05→FX-01",
    ]);
  });
});

describe("projectGraph aggregation (extension 1)", () => {
  const data = fixture([sendReceipt], [{ from: "FX-03", to: "FX-08" }]);

  it("combines Define address → Send invoice and → Send receipt into Define address → Billing with count 2", () => {
    const g = projectGraph(data, new Set(["FX-04"]));
    expect(g.dependencies).toEqual([
      {
        from: "FX-03",
        to: "FX-04",
        count: 2,
        pairs: [
          { from: "FX-03", to: "FX-02" },
          { from: "FX-03", to: "FX-08" },
        ],
      },
    ]);
  });

  it("combines them into Define address → Invoicing with count 2 when only Invoicing is collapsed", () => {
    const g = projectGraph(data, new Set(["FX-05"]));
    const arrow = g.dependencies.find((d) => d.from === "FX-03");
    expect(arrow).toEqual({
      from: "FX-03",
      to: "FX-05",
      count: 2,
      pairs: [
        { from: "FX-03", to: "FX-02" },
        { from: "FX-03", to: "FX-08" },
      ],
    });
  });

  it("draws two ordinary arrows without a count when fully expanded", () => {
    const g = projectGraph(data, new Set());
    const fromAddress = g.dependencies.filter((d) => d.from === "FX-03");
    expect(fromAddress).toHaveLength(2);
    expect(fromAddress).toEqual(
      expect.arrayContaining([
        { from: "FX-03", to: "FX-02", pairs: [{ from: "FX-03", to: "FX-02" }] },
        { from: "FX-03", to: "FX-08", pairs: [{ from: "FX-03", to: "FX-08" }] },
      ]),
    );
  });
});

describe("projectGraph opposite directions (extension 3)", () => {
  it("keeps Accounts → Billing and Billing → Accounts separate, plus Billing → Support", () => {
    const data = fixture(
      [
        { id: "FX-09", title: "Link payment method", status: "pending", parent: "FX-07" },
        { id: "FX-10", title: "Support", status: "pending" },
        { id: "FX-11", title: "Publish help article", status: "pending", parent: "FX-10" },
      ],
      [
        { from: "FX-01", to: "FX-09" },
        { from: "FX-01", to: "FX-11" },
      ],
    );
    const g = projectGraph(data, new Set(["FX-04", "FX-06", "FX-10"]));
    expect(g.dependencies).toHaveLength(3);
    expect(g.dependencies).toEqual(
      expect.arrayContaining([
        { from: "FX-06", to: "FX-04", pairs: [{ from: "FX-03", to: "FX-02" }] },
        { from: "FX-04", to: "FX-06", pairs: [{ from: "FX-01", to: "FX-09" }] },
        { from: "FX-04", to: "FX-10", pairs: [{ from: "FX-01", to: "FX-11" }] },
      ]),
    );
  });
});

describe("projectGraph containment beside dependencies (extension 4)", () => {
  it("draws Invoicing → Send invoice as both containment and dependency when Send invoice needs Invoicing", () => {
    const data = fixture([], [{ from: "FX-05", to: "FX-02" }]);
    const g = projectGraph(data, new Set());
    expect(g.containment).toContainEqual({ from: "FX-05", to: "FX-02" });
    expect(g.dependencies).toContainEqual({
      from: "FX-05",
      to: "FX-02",
      pairs: [{ from: "FX-05", to: "FX-02" }],
    });
  });

  it("draws Send invoice → Invoicing solid beside Invoicing → Send invoice dashed when Invoicing needs Send invoice", () => {
    const data = fixture([], [{ from: "FX-02", to: "FX-05" }]);
    const g = projectGraph(data, new Set());
    expect(g.containment).toContainEqual({ from: "FX-05", to: "FX-02" });
    expect(g.dependencies).toContainEqual({
      from: "FX-02",
      to: "FX-05",
      pairs: [{ from: "FX-02", to: "FX-05" }],
    });
  });
});

describe("projectGraph view state", () => {
  it("re-expanding restores the real endpoints and leaves the input unchanged", () => {
    const data = fixture();
    const before = JSON.parse(JSON.stringify(data));
    const collapsed = new Set(["FX-04", "FX-06"]);
    projectGraph(data, collapsed);
    const g = projectGraph(data, new Set());
    expect(data).toEqual(before);
    expect([...collapsed].sort()).toEqual(["FX-04", "FX-06"]);
    expect(g.dependencies.flatMap((d) => d.pairs)).toEqual(expect.arrayContaining(baseEdges));
    expect(g.dependencies.map(({ from, to }) => ({ from, to }))).toEqual(
      expect.arrayContaining(baseEdges),
    );
  });

  it("returns containment edges for a parent-only tree", () => {
    const g = projectGraph({ nodes: baseNodes, edges: [] }, new Set());
    expect(g.dependencies).toEqual([]);
    expect(g.containment).toHaveLength(5);
  });

  it("does not draw a dependency whose endpoint is not a graph node", () => {
    const edges = [{ from: "FX-99", to: "FX-02" }, ...baseEdges];
    const g = projectGraph({ nodes: baseNodes, edges }, new Set(["FX-04"]));
    expect(g.dependencies.map(({ from, to }) => `${from}→${to}`)).toEqual(["FX-03→FX-04"]);
  });
});

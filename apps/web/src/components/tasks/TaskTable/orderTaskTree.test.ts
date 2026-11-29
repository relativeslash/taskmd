import { describe, it, expect } from "vitest";
import { orderTaskTree, type TreeItem, type TreeRow } from "./orderTaskTree.ts";

const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const reverseId = (a: string, b: string) => byId(b, a);

/** Rows as indented IDs, like the outlines in the design note. */
const outline = (rows: TreeRow[]) => rows.map((r) => "  ".repeat(r.depth) + r.id);
const roots = (rows: TreeRow[]) => rows.filter((r) => r.depth === 0).map((r) => r.id);

// Worked fixture from the "Task hierarchy and dependency views" design.
const TITLES: Record<string, string> = {
  "FX-01": "Write billing guide", "FX-02": "Send invoice", "FX-03": "Define address",
  "FX-04": "Billing", "FX-05": "Invoicing", "FX-06": "Accounts", "FX-07": "Account profile",
  "FX-08": "Send receipt", "FX-09": "Link payment method", "FX-10": "Support",
  "FX-11": "Publish help article",
};
const byTitle = (a: string, b: string) => TITLES[a].localeCompare(TITLES[b]);
const byTitleDesc = (a: string, b: string) => byTitle(b, a);

const base = (): TreeItem[] => [
  { id: "FX-01", parent: "FX-04", dependencies: ["FX-02"] },
  { id: "FX-02", parent: "FX-05", dependencies: ["FX-03"] },
  { id: "FX-03", parent: "FX-07" },
  { id: "FX-04" },
  { id: "FX-05", parent: "FX-04" },
  { id: "FX-06" },
  { id: "FX-07", parent: "FX-06" },
];
const withReceipt = (): TreeItem[] => [
  ...base(),
  { id: "FX-08", parent: "FX-05", dependencies: ["FX-03"] },
];
const withConflict = (): TreeItem[] => [
  ...base(),
  { id: "FX-09", parent: "FX-07", dependencies: ["FX-01"] },
  { id: "FX-10" },
  { id: "FX-11", parent: "FX-10", dependencies: ["FX-01"] },
];
const withDeps = (id: string, deps: string[]) =>
  base().map((item) => (item.id === id ? { ...item, dependencies: deps } : item));

const BASE_OUTLINE = [
  "FX-06", "  FX-07", "    FX-03", "FX-04", "  FX-05", "    FX-02", "  FX-01",
];

describe("orderTaskTree", () => {
  it("orders the base fixture by projected prerequisites", () => {
    const result = orderTaskTree(base(), byId);
    expect(outline(result.rows)).toEqual(BASE_OUTLINE);
    expect(result.warnings).toEqual([]);
  });

  it("reverses ID order at root, feature and leaf levels when prerequisites require it", () => {
    const items: TreeItem[] = [
      { id: "T-3", parent: "T-1", dependencies: ["T-5"] },
      { id: "T-5", parent: "T-4", dependencies: ["T-6"] },
      { id: "T-1" },
      { id: "T-7", parent: "T-2" },
      { id: "T-6", parent: "T-4", dependencies: ["T-7"] },
      { id: "T-2" },
      { id: "T-4", parent: "T-1" },
    ];
    const result = orderTaskTree(items, byId);
    expect(outline(result.rows)).toEqual([
      "T-2", "  T-7", "T-1", "  T-4", "    T-6", "    T-5", "  T-3",
    ]);
    expect(result.warnings).toEqual([]);
  });

  it("keeps stable ID order for unconstrained siblings", () => {
    expect(outline(orderTaskTree(withReceipt(), byId).rows)).toEqual([
      "FX-06", "  FX-07", "    FX-03", "FX-04", "  FX-05", "    FX-02", "    FX-08", "  FX-01",
    ]);
  });

  it("lets a satisfiable constraint beat a descending title sort", () => {
    const result = orderTaskTree(withReceipt(), byTitleDesc);
    expect(outline(result.rows)).toEqual([
      "FX-06", "  FX-07", "    FX-03", "FX-04", "  FX-05", "    FX-08", "    FX-02", "  FX-01",
    ]);
    expect(result.warnings).toEqual([]);
  });

  it("calls the comparator only among eligible siblings", () => {
    const calls: string[] = [];
    orderTaskTree(withReceipt(), (a, b) => {
      calls.push([a, b].sort().join(" "));
      return byId(a, b);
    });
    expect(new Set(calls)).toEqual(new Set(["FX-02 FX-08"]));
  });

  const conflictWarning = {
    kind: "conflict",
    parent: null,
    branches: ["FX-04", "FX-06"],
    pairs: [
      { prerequisite: "FX-01", dependent: "FX-09" },
      { prerequisite: "FX-03", dependent: "FX-02" },
    ],
  };

  it("shows a conflicting root group intact in ID order and names the original pairs", () => {
    const result = orderTaskTree(withConflict(), byId);
    expect(outline(result.rows)).toEqual([
      "FX-04", "  FX-05", "    FX-02", "  FX-01",
      "FX-06", "  FX-07", "    FX-03", "    FX-09",
      "FX-10", "  FX-11",
    ]);
    expect(result.warnings).toEqual([conflictWarning]);
  });

  it("lets a sort reorder a conflicting group but not the group's outside constraint", () => {
    const result = orderTaskTree(withConflict(), byTitle);
    expect(roots(result.rows)).toEqual(["FX-06", "FX-04", "FX-10"]);
    expect(result.warnings).toEqual([conflictWarning]);
  });

  it("keeps Support after Billing even when the comparator would put it first", () => {
    const supportFirst = (a: string, b: string) =>
      a === "FX-10" ? -1 : b === "FX-10" ? 1 : byId(a, b);
    expect(roots(orderTaskTree(withConflict(), supportFirst).rows)).toEqual([
      "FX-04", "FX-10", "FX-06",
    ]);
  });

  it("reports a three-way projected conflict by its original pairs without a task cycle", () => {
    const items: TreeItem[] = [
      { id: "A" }, { id: "B" }, { id: "C" }, { id: "D" }, { id: "E" },
      { id: "A1", parent: "A" },
      { id: "A2", parent: "A", dependencies: ["C2"] },
      { id: "B1", parent: "B", dependencies: ["A1"] },
      { id: "B2", parent: "B" },
      { id: "C1", parent: "C", dependencies: ["B2"] },
      { id: "C2", parent: "C" },
      { id: "D1", parent: "D", dependencies: ["B1"] },
    ];
    const result = orderTaskTree(items, reverseId);
    expect(outline(result.rows)).toEqual([
      "E", "C", "  C2", "  C1", "B", "  B2", "  B1", "D", "  D1", "A", "  A2", "  A1",
    ]);
    expect(result.warnings).toEqual([
      {
        kind: "conflict",
        parent: null,
        branches: ["A", "B", "C"],
        pairs: [
          { prerequisite: "A1", dependent: "B1" },
          { prerequisite: "B2", dependent: "C1" },
          { prerequisite: "C2", dependent: "A2" },
        ],
      },
    ]);
  });

  it("reports an opposing conflict at its parent and leaves other levels alone", () => {
    const items: TreeItem[] = [
      { id: "P" },
      { id: "Q" },
      { id: "P-1", parent: "P" },
      { id: "P-1a", parent: "P-1", dependencies: ["P-2a"] },
      { id: "P-2", parent: "P" },
      { id: "P-2a", parent: "P-2" },
      { id: "P-2b", parent: "P-2", dependencies: ["P-1b"] },
      { id: "P-1b", parent: "P-1" },
      { id: "Q-1", parent: "Q", dependencies: ["P-1b"] },
    ];
    const result = orderTaskTree(items, reverseId);
    expect(outline(result.rows)).toEqual([
      "P", "  P-2", "    P-2b", "    P-2a", "  P-1", "    P-1b", "    P-1a", "Q", "  Q-1",
    ]);
    expect(result.warnings).toEqual([
      {
        kind: "conflict",
        parent: "P",
        branches: ["P-1", "P-2"],
        pairs: [
          { prerequisite: "P-1b", dependent: "P-2b" },
          { prerequisite: "P-2a", dependent: "P-1a" },
        ],
      },
    ]);
  });

  it("keeps an ancestor above the descendant it depends on and names the pair", () => {
    const result = orderTaskTree(withDeps("FX-05", ["FX-02"]), byId);
    expect(outline(result.rows)).toEqual(BASE_OUTLINE);
    expect(result.warnings).toEqual([
      { kind: "ancestor", parent: "FX-05", pairs: [{ prerequisite: "FX-02", dependent: "FX-05" }] },
    ]);
  });

  it("treats a descendant that needs its own ancestor as already satisfied", () => {
    const result = orderTaskTree(withDeps("FX-02", ["FX-03", "FX-05"]), byId);
    expect(outline(result.rows)).toEqual(BASE_OUTLINE);
    expect(result.warnings).toEqual([]);
  });

  it("shows every ID once despite a missing parent or a parent cycle", () => {
    const items: TreeItem[] = [
      { id: "M", parent: "missing", dependencies: ["unknown", "M"] },
      { id: "X", parent: "Y" },
      { id: "Y", parent: "X" },
      { id: "Z", parent: "X", dependencies: ["M"] },
    ];
    const result = orderTaskTree(items, byId);
    expect(outline(result.rows)).toEqual(["M", "X", "  Z", "Y"]);
    expect(result.warnings).toEqual([]);
  });
});

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, act } from "@testing-library/react";
import { createGraphData, createGraphNode } from "../test-utils/fixtures.ts";

vi.mock("../hooks/use-graph.ts", () => ({ useGraph: vi.fn() }));
vi.mock("../hooks/use-phase.tsx", () => ({ usePhase: () => ({ phase: null }) }));
vi.mock("../hooks/use-project.ts", () => ({ useProject: () => ({ project: null }) }));
let selectedPrefix: string | null = null;
vi.mock("../hooks/use-task-prefix.tsx", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../hooks/use-task-prefix.tsx")>()),
  useTaskPrefix: () => ({ prefix: selectedPrefix, setPrefix: vi.fn() }),
}));
vi.mock("@xyflow/react", () => ({
  ReactFlowProvider: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("../components/graph/GraphFilters.tsx", () => ({ GraphFilters: () => null }));
vi.mock("../components/graph/GraphSearch.tsx", () => ({ GraphSearch: () => null }));
vi.mock("../components/graph/GraphLegend.tsx", () => ({ GraphLegend: () => null }));

// Real filtering, layout and projection: only the React Flow canvas and the stats line are replaced.
let capturedStatsProps: { visibleCount?: number } = {};
vi.mock("../components/graph/GraphStats.tsx", () => ({
  GraphStats: (props: { visibleCount: number }) => {
    capturedStatsProps = props;
    return null;
  },
}));
let capturedGraphViewProps: Record<string, unknown> = {};
vi.mock("../components/graph/GraphView.tsx", () => ({
  GraphView: (props: Record<string, unknown>) => {
    capturedGraphViewProps = props;
    return <div data-testid="graph-view">GraphView</div>;
  },
}));

import { useGraph } from "../hooks/use-graph.ts";
import { GraphPage } from "./GraphPage.tsx";
const mockUseGraph = vi.mocked(useGraph);

describe("GraphPage task ID prefix", () => {
  // Worked example from the "Task ID prefix filtering" design: CON-003 blocks TMD-012.
  const source = createGraphData({
    nodes: [
      createGraphNode({ id: "009", title: "Inbox" }),
      createGraphNode({ id: "CON-001", title: "Concordance" }),
      createGraphNode({ id: "CON-002", title: "Profile", parent: "CON-001" }),
      createGraphNode({ id: "CON-003", title: "Blocker", parent: "CON-002" }),
      createGraphNode({ id: "CON-004", title: "Unrelated", parent: "CON-001" }),
      createGraphNode({ id: "TMD-009", title: "Prefix filter" }),
      createGraphNode({ id: "TMD-012", title: "External endpoint", parent: "CON-002" }),
      createGraphNode({ id: "TMD-020", title: "Eligible note", parent: "TMD-009" }),
    ],
    edges: [{ from: "CON-003", to: "TMD-012" }],
  });
  type ShownNode = { id: string; data: { taskId: string } };
  const shown = () => (capturedGraphViewProps.nodes as ShownNode[]).map((n) => n.id).sort();
  const arrows = () =>
    (capturedGraphViewProps.edges as { source: string; target: string; data: { kind: string } }[])
      .filter((e) => e.data.kind === "dependency")
      .map((e) => `${e.source}>${e.target}`);
  const toggle = (id: string) => act(() => (capturedGraphViewProps.onToggleFold as (id: string) => void)(id));

  beforeEach(() => {
    selectedPrefix = "TMD-";
    mockUseGraph.mockReturnValue({ data: source, error: undefined, isLoading: false, mutate: vi.fn(), isValidating: false });
  });

  it("keeps ancestor context and labels the external blocker with its full id", () => {
    render(<GraphPage />);
    expect(shown()).toEqual(["CON-001", "CON-002", "CON-003", "TMD-009", "TMD-012", "TMD-020"]);
    const blocker = (capturedGraphViewProps.nodes as ShownNode[]).find((n) => n.id === "CON-003");
    expect(blocker?.data.taskId).toBe("CON-003");
    expect(arrows()).toEqual(["CON-003>TMD-012"]);
    expect(capturedStatsProps.visibleCount).toBe(3);
  });

  it("keeps the external blocker and its arrow when the blocked task's ancestors collapse", () => {
    render(<GraphPage />);
    toggle("CON-002");
    expect(shown()).toEqual(["CON-001", "CON-002", "CON-003", "TMD-009", "TMD-020"]);
    expect(arrows()).toEqual(["CON-003>CON-002"]);

    toggle("CON-001");
    expect(shown()).toEqual(["CON-001", "CON-003", "TMD-009", "TMD-020"]);
    expect(arrows()).toEqual(["CON-003>CON-001"]);

    toggle("CON-001");
    toggle("CON-002");
    expect(arrows()).toEqual(["CON-003>TMD-012"]);
  });

  it("restores the unfiltered graph when the prefix is cleared", () => {
    const { rerender } = render(<GraphPage />);
    expect(shown()).not.toContain("009");
    selectedPrefix = null;
    rerender(<GraphPage />);
    expect(shown()).toEqual(["009", "CON-001", "CON-002", "CON-003", "CON-004", "TMD-009", "TMD-012", "TMD-020"]);
    expect(arrows()).toEqual(["CON-003>TMD-012"]);
    expect(capturedStatsProps.visibleCount).toBe(8);
  });
});

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, act } from "@testing-library/react";
import { createGraphData, createGraphNode } from "../test-utils/fixtures.ts";

vi.mock("../hooks/use-graph.ts", () => ({ useGraph: vi.fn() }));
vi.mock("../hooks/use-phase.tsx", () => ({ usePhase: () => ({ phase: null }) }));
vi.mock("../hooks/use-project.ts", () => ({ useProject: () => ({ project: null }) }));
vi.mock("../hooks/use-task-prefix.tsx", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../hooks/use-task-prefix.tsx")>()),
  useTaskPrefix: () => ({ prefix: null, setPrefix: vi.fn() }),
}));
vi.mock("@xyflow/react", () => ({
  ReactFlowProvider: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("../components/graph/GraphFilters.tsx", () => ({ GraphFilters: () => null }));
vi.mock("../components/graph/GraphStats.tsx", () => ({ GraphStats: () => null }));
vi.mock("../components/graph/GraphSearch.tsx", () => ({ GraphSearch: () => null }));
vi.mock("../components/graph/GraphLegend.tsx", () => ({ GraphLegend: () => null }));

// Real layout and projection: only the React Flow canvas is replaced.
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

describe("GraphPage folding parents", () => {
describe("folding parents", () => {
  // FX-04 Billing > FX-05 Invoicing > FX-02 Send invoice, FX-06 Accounts > FX-07 Account profile > FX-03 Define address
  const fold = createGraphData({
    nodes: [
      createGraphNode({ id: "FX-01", title: "Write billing guide", parent: "FX-04" }),
      createGraphNode({ id: "FX-02", title: "Send invoice", parent: "FX-05" }),
      createGraphNode({ id: "FX-03", title: "Define address", parent: "FX-07" }),
      createGraphNode({ id: "FX-04", title: "Billing" }),
      createGraphNode({ id: "FX-05", title: "Invoicing", parent: "FX-04" }),
      createGraphNode({ id: "FX-06", title: "Accounts" }),
      createGraphNode({ id: "FX-07", title: "Account profile", parent: "FX-06" }),
    ],
    edges: [
      { from: "FX-02", to: "FX-01" },
      { from: "FX-03", to: "FX-02" },
    ],
  });
  const shown = () => (capturedGraphViewProps.nodes as { id: string }[]).map((n) => n.id).sort();
  const arrows = () =>
    (capturedGraphViewProps.edges as { source: string; target: string; data: { kind: string } }[])
      .filter((e) => e.data.kind === "dependency")
      .map((e) => `${e.source}>${e.target}`)
      .sort();
  const toggle = (id: string) => act(() => (capturedGraphViewProps.onToggleFold as (id: string) => void)(id));

  beforeEach(() => {
    mockUseGraph.mockReturnValue({
      data: fold,
      error: undefined,
      isLoading: false,
      mutate: vi.fn(),
      isValidating: false,
    });
  });

  it("starts fully expanded", () => {
    render(<GraphPage />);
    expect(shown()).toHaveLength(7);
    expect(arrows()).toEqual(["FX-02>FX-01", "FX-03>FX-02"]);
  });

  it("collapses and expands each parent independently, and restores child endpoints", () => {
    render(<GraphPage />);
    toggle("FX-04");
    expect(shown()).toEqual(["FX-03", "FX-04", "FX-06", "FX-07"]);
    expect(arrows()).toEqual(["FX-03>FX-04"]);

    toggle("FX-06");
    expect(shown()).toEqual(["FX-04", "FX-06"]);
    expect(arrows()).toEqual(["FX-06>FX-04"]);

    toggle("FX-04");
    expect(shown()).toEqual(["FX-01", "FX-02", "FX-04", "FX-05", "FX-06"]);
    expect(arrows()).toEqual(["FX-02>FX-01", "FX-06>FX-02"]);

    toggle("FX-06");
    expect(shown()).toHaveLength(7);
    expect(arrows()).toEqual(["FX-02>FX-01", "FX-03>FX-02"]);
  });

  it("keeps the graph visible when only parents remain and no task data changes", () => {
    const before = JSON.parse(JSON.stringify(fold));
    render(<GraphPage />);
    toggle("FX-04");
    toggle("FX-06");
    expect(screen.getByTestId("graph-view")).toBeInTheDocument();
    expect(shown()).toEqual(["FX-04", "FX-06"]);
    expect(fold).toEqual(before);
    toggle("FX-04");
    toggle("FX-06");
  });
});
});

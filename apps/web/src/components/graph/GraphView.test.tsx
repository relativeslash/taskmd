import { describe, it, expect, vi } from "vitest";
import { screen, fireEvent } from "@testing-library/react";

const mockNavigate = vi.fn();

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual("react-router-dom");
  return { ...actual, useNavigate: () => mockNavigate };
});
interface MockNode { id: string; data?: { label?: string; taskId?: string; onToggle?: (id: string) => void } }
interface MockEdge { id: string }
vi.mock("@xyflow/react", () => ({
  ReactFlow: ({ nodes, edges, onNodeClick, onEdgeClick, children }: { nodes: MockNode[]; edges: MockEdge[]; onNodeClick?: (e: React.MouseEvent, n: MockNode) => void; onEdgeClick?: (e: React.MouseEvent, edge: MockEdge) => void; children?: React.ReactNode }) => (
    <div data-testid="react-flow" data-nodes={nodes.length} data-edges={edges.length}>
      {nodes.map((n: MockNode) => (
        <div key={n.id} data-testid={`node-${n.id}`} onClick={(e) => onNodeClick?.(e, n)}>
          {n.data?.label}
          <button data-testid={`fold-${n.id}`} onClick={() => n.data?.onToggle?.(n.id)} />
        </div>
      ))}
      {edges.map((edge: MockEdge) => (
        <div key={edge.id} data-testid={`edge-${edge.id}`} onClick={(e) => onEdgeClick?.(e, edge)} />
      ))}
      {children}
    </div>
  ),
  Panel: ({ children }: { children: React.ReactNode }) => <div data-testid="panel">{children}</div>,
  Controls: () => <div data-testid="controls" />,
  Background: () => <div data-testid="background" />,
  BackgroundVariant: { Dots: "dots" },
}));
vi.mock("../../hooks/use-theme.ts", () => ({
  useTheme: () => ({ theme: "light", toggle: vi.fn() }),
}));
vi.mock("./TaskNode.tsx", () => ({ TaskNode: () => null }));

import { GraphView } from "./GraphView.tsx";
import { renderWithProviders } from "../../test-utils/render.ts";

describe("GraphView", () => {
  it("shows 'No tasks to display' when nodes is empty", () => {
    renderWithProviders(<GraphView nodes={[]} edges={[]} />);
    expect(screen.getByText("No tasks to display")).toBeInTheDocument();
  });

  it("renders ReactFlow when nodes exist", () => {
    const nodes = [
      { id: "1", position: { x: 0, y: 0 }, data: { label: "Task A", taskId: "001" } },
      { id: "2", position: { x: 100, y: 0 }, data: { label: "Task B", taskId: "002" } },
    ];
    const edges = [{ id: "e1-2", source: "1", target: "2" }];
    renderWithProviders(<GraphView nodes={nodes} edges={edges} />);
    expect(screen.getByTestId("react-flow")).toBeInTheDocument();
    expect(screen.getByTestId("react-flow")).toHaveAttribute("data-nodes", "2");
    expect(screen.getByTestId("react-flow")).toHaveAttribute("data-edges", "1");
  });

  it("renders controls and background", () => {
    const nodes = [{ id: "1", position: { x: 0, y: 0 }, data: { label: "Task A", taskId: "001" } }];
    renderWithProviders(<GraphView nodes={nodes} edges={[]} />);
    expect(screen.getByTestId("controls")).toBeInTheDocument();
    expect(screen.getByTestId("background")).toBeInTheDocument();
  });

  it("navigates to task detail on node click", () => {
    const nodes = [{ id: "1", position: { x: 0, y: 0 }, data: { label: "Task A", taskId: "001" } }];
    renderWithProviders(<GraphView nodes={nodes} edges={[]} />);
    fireEvent.click(screen.getByTestId("node-1"));
    expect(mockNavigate).toHaveBeenCalledWith("/tasks/001");
  });

  it("decorates nodes with highlighted/dimmed when search is active", () => {
    const nodes = [
      { id: "1", position: { x: 0, y: 0 }, data: { label: "Task A", taskId: "001" } },
      { id: "2", position: { x: 100, y: 0 }, data: { label: "Task B", taskId: "002" } },
    ];
    const matchedNodeIds = new Set(["1"]);
    renderWithProviders(
      <GraphView nodes={nodes} edges={[]} searchActive={true} matchedNodeIds={matchedNodeIds} />,
    );
    const flow = screen.getByTestId("react-flow");
    expect(flow).toBeInTheDocument();
    // Both nodes should be rendered
    expect(screen.getByTestId("node-1")).toBeInTheDocument();
    expect(screen.getByTestId("node-2")).toBeInTheDocument();
  });

  it("does not decorate nodes when search is not active", () => {
    const nodes = [
      { id: "1", position: { x: 0, y: 0 }, data: { label: "Task A", taskId: "001" } },
    ];
    const matchedNodeIds = new Set(["1"]);
    renderWithProviders(
      <GraphView nodes={nodes} edges={[]} searchActive={false} matchedNodeIds={matchedNodeIds} />,
    );
    expect(screen.getByTestId("react-flow")).toHaveAttribute("data-nodes", "1");
  });

  it("passes the fold callback to every node", () => {
    const onToggleFold = vi.fn();
    const nodes = [{ id: "FX-04", position: { x: 0, y: 0 }, data: { label: "Billing", taskId: "FX-04" } }];
    renderWithProviders(<GraphView nodes={nodes} edges={[]} onToggleFold={onToggleFold} />);
    fireEvent.click(screen.getByTestId("fold-FX-04"));
    expect(onToggleFold).toHaveBeenCalledWith("FX-04");
  });

  describe("combined dependency inspection", () => {
    const nodes = [
      { id: "FX-03", position: { x: 0, y: 0 }, data: { label: "Define address", taskId: "FX-03" } },
      { id: "FX-04", position: { x: 0, y: 100 }, data: { label: "Billing", taskId: "FX-04" } },
    ];
    const pairs = [
      { from: "FX-03", to: "FX-02" },
      { from: "FX-03", to: "FX-08" },
    ];
    const combined = {
      id: "dependency:FX-03->FX-04",
      source: "FX-03",
      target: "FX-04",
      data: { kind: "dependency", count: 2, pairs },
    };
    const single = {
      id: "dependency:FX-06->FX-04",
      source: "FX-06",
      target: "FX-04",
      data: { kind: "dependency", pairs: [{ from: "FX-03", to: "FX-02" }] },
    };

    it("lists the original task pairs when a counted arrow is clicked", () => {
      renderWithProviders(<GraphView nodes={nodes} edges={[combined]} />);
      expect(screen.queryByText("FX-03 → FX-08")).not.toBeInTheDocument();
      fireEvent.click(screen.getByTestId(`edge-${combined.id}`));
      expect(screen.getByText("FX-03 → FX-02")).toBeInTheDocument();
      expect(screen.getByText("FX-03 → FX-08")).toBeInTheDocument();
    });

    it("offers a keyboard-reachable button per counted arrow", () => {
      renderWithProviders(<GraphView nodes={nodes} edges={[combined, single]} />);
      expect(screen.getAllByRole("button", { name: /^FX-\d+ → FX-\d+ \(2 dependencies\)$/ })).toHaveLength(1);
      fireEvent.click(screen.getByRole("button", { name: "FX-03 → FX-04 (2 dependencies)" }));
      expect(screen.getByText("FX-03 → FX-08")).toBeInTheDocument();
    });

    it("lists the pair of a single dependency when clicked, and ignores containment", () => {
      const containment = { id: "containment:FX-04->FX-03", source: "FX-04", target: "FX-03", data: { kind: "containment" } };
      renderWithProviders(<GraphView nodes={nodes} edges={[single, containment]} />);
      fireEvent.click(screen.getByTestId(`edge-${containment.id}`));
      expect(screen.queryByRole("list")).not.toBeInTheDocument();
      fireEvent.click(screen.getByTestId(`edge-${single.id}`));
      expect(screen.getByText("FX-03 → FX-02")).toBeInTheDocument();
    });

    it("closes the inspector", () => {
      renderWithProviders(<GraphView nodes={nodes} edges={[combined]} />);
      fireEvent.click(screen.getByTestId(`edge-${combined.id}`));
      fireEvent.click(screen.getByRole("button", { name: "Close task pairs" }));
      expect(screen.queryByText("FX-03 → FX-08")).not.toBeInTheDocument();
    });
  });
});

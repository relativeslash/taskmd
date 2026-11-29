import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

vi.mock("@xyflow/react", () => ({
  Handle: ({ type, position }: { type: string; position: string }) => (
    <div data-testid={`handle-${type}`} data-position={position} />
  ),
  Position: { Top: "top", Bottom: "bottom" },
  memo: (fn: unknown) => fn,
}));

import { TaskNode } from "./TaskNode.tsx";

describe("TaskNode", () => {
  it("renders task ID and label", () => {
    render(
      <TaskNode
        data={{ taskId: "042", label: "Implement feature", status: "pending" }}
      />,
    );

    expect(screen.getByText("042")).toBeInTheDocument();
    expect(screen.getByText("Implement feature")).toBeInTheDocument();
  });

  it("renders target and source handles", () => {
    render(
      <TaskNode
        data={{ taskId: "001", label: "Task", status: "pending" }}
      />,
    );

    const target = screen.getByTestId("handle-target");
    const source = screen.getByTestId("handle-source");

    expect(target).toHaveAttribute("data-position", "top");
    expect(source).toHaveAttribute("data-position", "bottom");
  });

  it("marks the node as highlighted when highlighted", () => {
    const { container } = render(
      <TaskNode
        data={{ taskId: "001", label: "Task", status: "pending", highlighted: true }}
      />,
    );

    expect(container.querySelector('[data-highlighted="true"]')).toBeInTheDocument();
  });

  it("marks the node as dimmed when dimmed", () => {
    const { container } = render(
      <TaskNode
        data={{ taskId: "001", label: "Task", status: "pending", dimmed: true }}
      />,
    );

    expect(container.querySelector('[data-dimmed="true"]')).toBeInTheDocument();
  });

  it("exposes the task priority for critical priority", () => {
    const { container } = render(
      <TaskNode
        data={{ taskId: "001", label: "Task", status: "pending", priority: "critical" }}
      />,
    );

    expect(container.querySelector('[data-priority="critical"]')).toBeInTheDocument();
  });

  it("has no fold control for a task without children", () => {
    render(<TaskNode data={{ taskId: "001", label: "Task", status: "pending" }} />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("offers to collapse an expanded parent", () => {
    const onToggle = vi.fn();
    render(
      <TaskNode
        data={{ taskId: "FX-04", label: "Billing", status: "pending", expandable: true, expanded: true, onToggle }}
      />,
    );
    const button = screen.getByRole("button", { name: "Collapse FX-04" });
    expect(button).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(button);
    expect(onToggle).toHaveBeenCalledWith("FX-04");
  });

  it("offers to expand a collapsed parent", () => {
    render(
      <TaskNode
        data={{ taskId: "FX-04", label: "Billing", status: "pending", expandable: true, expanded: false }}
      />,
    );
    expect(screen.getByRole("button", { name: "Expand FX-04" })).toHaveAttribute("aria-expanded", "false");
  });

  it("does not let the fold control reach the node's own click handler", () => {
    const onClick = vi.fn();
    render(
      <div onClick={onClick}>
        <TaskNode
          data={{ taskId: "FX-04", label: "Billing", status: "pending", expandable: true, expanded: true, onToggle: vi.fn() }}
        />
      </div>,
    );
    fireEvent.click(screen.getByRole("button"));
    expect(onClick).not.toHaveBeenCalled();
  });
});

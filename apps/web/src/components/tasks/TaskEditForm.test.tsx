import { beforeEach, describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TaskEditForm } from "./TaskEditForm.tsx";
import type { Task } from "../../api/types.ts";

let allTasks: Task[] = [];
vi.mock("../../hooks/use-tasks.ts", () => ({
  useTasks: () => ({ data: allTasks }),
}));

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: "001",
    title: "Test task",
    status: "pending",
    priority: "medium",
    effort: "small",
    type: "feature",
    dependencies: null,
    tags: ["backend", "api"],
    phase: "",
    group: "cli",
    owner: "alice",
    parent: "010",
    created: "2026-01-01",
    body: "Some body text",
    file_path: "tasks/cli/001-test.md",
    ...overrides,
  };
}

describe("TaskEditForm", () => {
  beforeEach(() => {
    allTasks = [];
  });

  it("renders initial form state matching task props", () => {
    const task = makeTask();
    render(
      <TaskEditForm task={task} onSave={vi.fn()} onCancel={vi.fn()} error={null} />,
    );

    expect(screen.getByDisplayValue("Test task")).toBeInTheDocument();
    expect(screen.getByDisplayValue("pending")).toBeInTheDocument();
    expect(screen.getByDisplayValue("medium")).toBeInTheDocument();
    expect(screen.getByDisplayValue("small")).toBeInTheDocument();
    expect(screen.getByDisplayValue("feature")).toBeInTheDocument();
    expect(screen.getByDisplayValue("alice")).toBeInTheDocument();
    expect(screen.getByDisplayValue("010")).toBeInTheDocument();
    expect(screen.getByDisplayValue("backend, api")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Some body text")).toBeInTheDocument();
  });

  it("shows error message when error prop is provided", () => {
    render(
      <TaskEditForm task={makeTask()} onSave={vi.fn()} onCancel={vi.fn()} error="Something failed" />,
    );
    expect(screen.getByText("Something failed")).toBeInTheDocument();
  });

  it("does not show error message when error is null", () => {
    render(
      <TaskEditForm task={makeTask()} onSave={vi.fn()} onCancel={vi.fn()} error={null} />,
    );
    expect(screen.queryByText("Something failed")).not.toBeInTheDocument();
  });

  it("calls onCancel when no changes are made and form is submitted", async () => {
    const onCancel = vi.fn();
    const onSave = vi.fn();
    render(
      <TaskEditForm task={makeTask()} onSave={onSave} onCancel={onCancel} error={null} />,
    );

    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onCancel).toHaveBeenCalledOnce();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("calls onSave with only changed fields", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const task = makeTask();
    render(
      <TaskEditForm task={task} onSave={onSave} onCancel={vi.fn()} error={null} />,
    );

    const titleInput = screen.getByDisplayValue("Test task");
    await userEvent.clear(titleInput);
    await userEvent.type(titleInput, "Updated title");

    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(onSave).toHaveBeenCalledWith({ title: "Updated title" });
  });

  it("detects tag changes correctly", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <TaskEditForm task={makeTask()} onSave={onSave} onCancel={vi.fn()} error={null} />,
    );

    const tagsInput = screen.getByDisplayValue("backend, api");
    await userEvent.clear(tagsInput);
    await userEvent.type(tagsInput, "frontend, ui");

    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(onSave).toHaveBeenCalledWith({ tags: ["frontend", "ui"] });
  });

  it("shows 'Saving...' and disables buttons during save", async () => {
    let resolvePromise: () => void;
    const savePromise = new Promise<void>((resolve) => {
      resolvePromise = resolve;
    });
    const onSave = vi.fn().mockReturnValue(savePromise);

    render(
      <TaskEditForm task={makeTask()} onSave={onSave} onCancel={vi.fn()} error={null} />,
    );

    // Make a change so onSave is called
    const titleInput = screen.getByDisplayValue("Test task");
    await userEvent.clear(titleInput);
    await userEvent.type(titleInput, "New");

    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    // While saving
    expect(screen.getByText("Saving...")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Saving..." })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();

    // Resolve
    resolvePromise!();
    await savePromise;
  });

  it("calls onCancel when Cancel button is clicked", async () => {
    const onCancel = vi.fn();
    render(
      <TaskEditForm task={makeTask()} onSave={vi.fn()} onCancel={onCancel} error={null} />,
    );

    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it("handles null tags in task", () => {
    render(
      <TaskEditForm task={makeTask({ tags: null })} onSave={vi.fn()} onCancel={vi.fn()} error={null} />,
    );
    // Tags input should be empty
    expect(screen.getByPlaceholderText("e.g. backend, api, feature")).toHaveValue("");
  });

  it("handles empty body in task", () => {
    render(
      <TaskEditForm task={makeTask({ body: "" })} onSave={vi.fn()} onCancel={vi.fn()} error={null} />,
    );
    expect(screen.getByLabelText("Body (Markdown)")).toHaveValue("");
  });

  describe("parent advisory", () => {
    it("advises, naming the parent and its type, for a parent that is not an epic or feature", () => {
      allTasks = [makeTask({ id: "010", type: "bug", parent: "" })];
      render(
        <TaskEditForm task={makeTask({ parent: "010" })} onSave={vi.fn()} onCancel={vi.fn()} error={null} />,
      );

      const advisory = screen.getByRole("note");
      expect(advisory).toHaveTextContent("010");
      expect(advisory).toHaveTextContent("bug");
    });

    it.each(["epic", "feature"])("gives no advisory for a %s parent", (type) => {
      allTasks = [makeTask({ id: "010", type, parent: "" })];
      render(
        <TaskEditForm task={makeTask({ parent: "010" })} onSave={vi.fn()} onCancel={vi.fn()} error={null} />,
      );

      expect(screen.queryByRole("note")).not.toBeInTheDocument();
    });

    it("gives no advisory for an unknown parent, which keeps its own diagnostic", () => {
      render(
        <TaskEditForm task={makeTask({ parent: "999" })} onSave={vi.fn()} onCancel={vi.fn()} error={null} />,
      );

      expect(screen.queryByRole("note")).not.toBeInTheDocument();
    });

    it("follows the parent field as it is edited", async () => {
      allTasks = [
        makeTask({ id: "010", type: "feature", parent: "" }),
        makeTask({ id: "020", type: "bug", parent: "" }),
      ];
      render(
        <TaskEditForm task={makeTask({ parent: "010" })} onSave={vi.fn()} onCancel={vi.fn()} error={null} />,
      );
      expect(screen.queryByRole("note")).not.toBeInTheDocument();

      const parentInput = screen.getByLabelText("Parent");
      await userEvent.clear(parentInput);
      await userEvent.type(parentInput, "020");

      expect(screen.getByRole("note")).toHaveTextContent("bug");
    });

    it("does not block a save, and an unrelated edit keeps the parent and type", async () => {
      allTasks = [makeTask({ id: "010", type: "bug", parent: "" })];
      const onSave = vi.fn().mockResolvedValue(undefined);
      render(
        <TaskEditForm task={makeTask({ parent: "010" })} onSave={onSave} onCancel={vi.fn()} error={null} />,
      );

      const body = screen.getByLabelText("Body (Markdown)");
      await userEvent.type(body, " more");
      await userEvent.click(screen.getByRole("button", { name: "Save" }));

      expect(onSave).toHaveBeenCalledWith({ body: "Some body text more" });
    });
  });
});

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { TasksPage } from "./TasksPage.tsx";
import { createTask } from "../test-utils/index.ts";

vi.mock("../hooks/use-tasks.ts", () => ({
  useTasks: vi.fn(),
}));

vi.mock("../hooks/use-phase.tsx", () => ({
  usePhase: () => ({ phase: null, setPhase: vi.fn() }),
}));

vi.mock("../hooks/use-project.ts", () => ({
  useProject: () => ({ project: null, setProject: vi.fn() }),
}));

let selectedPrefix: string | null = null;
vi.mock("../hooks/use-task-prefix.tsx", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../hooks/use-task-prefix.tsx")>()),
  useTaskPrefix: () => ({ prefix: selectedPrefix, setPrefix: vi.fn() }),
}));

import { useTasks } from "../hooks/use-tasks.ts";
const mockUseTasks = vi.mocked(useTasks);

beforeEach(() => {
  selectedPrefix = null;
});

function renderWithRouter() {
  return render(
    <MemoryRouter>
      <TasksPage />
    </MemoryRouter>,
  );
}

describe("TasksPage", () => {
  it("renders loading state", () => {
    mockUseTasks.mockReturnValue({
      data: undefined,
      error: undefined,
      isLoading: true,
      mutate: vi.fn(),
      isValidating: false,
    });
    renderWithRouter();
    expect(screen.getByRole("status", { name: /loading/i })).toBeInTheDocument();
  });

  it("renders error state", () => {
    mockUseTasks.mockReturnValue({
      data: undefined,
      error: new Error("Server error"),
      isLoading: false,
      mutate: vi.fn(),
      isValidating: false,
    });
    renderWithRouter();
    expect(screen.getByText("Something went wrong")).toBeInTheDocument();
  });

  it("renders empty state when data is empty array", () => {
    mockUseTasks.mockReturnValue({
      data: [],
      error: undefined,
      isLoading: false,
      mutate: vi.fn(),
      isValidating: false,
    });
    renderWithRouter();
    expect(screen.getByText(/No tasks found/)).toBeInTheDocument();
  });

  it("renders TaskTable when data is available", () => {
    mockUseTasks.mockReturnValue({
      data: [createTask(), createTask()],
      error: undefined,
      isLoading: false,
      mutate: vi.fn(),
      isValidating: false,
    });
    renderWithRouter();
    expect(screen.getByRole("grid")).toBeInTheDocument();
    expect(screen.getByText("Showing 2 of 2 tasks")).toBeInTheDocument();
  });

  it("calls mutate when retry is clicked in error state", () => {
    const mockMutate = vi.fn();
    mockUseTasks.mockReturnValue({
      data: undefined,
      error: new Error("Server error"),
      isLoading: false,
      mutate: mockMutate,
      isValidating: false,
    });
    renderWithRouter();
    fireEvent.click(screen.getByText("Retry"));
    expect(mockMutate).toHaveBeenCalled();
  });
});

describe("TasksPage task ID prefix", () => {
  // Worked example from the "Task ID prefix filtering" design: CON-003 blocks TMD-012.
  const source = [
    createTask({ id: "009", title: "Inbox" }),
    createTask({ id: "CON-001", title: "Concordance", type: "epic" }),
    createTask({ id: "CON-002", title: "Profile", type: "feature", parent: "CON-001" }),
    createTask({ id: "CON-003", title: "Blocker", type: "improvement", parent: "CON-002" }),
    createTask({ id: "CON-004", title: "Unrelated", type: "chore", parent: "CON-001" }),
    createTask({ id: "TMD-009", title: "Prefix filter", type: "feature" }),
    createTask({ id: "TMD-012", title: "External endpoint", type: "improvement", parent: "CON-002", dependencies: ["CON-003"] }),
    createTask({ id: "TMD-020", title: "Eligible note", type: "docs", parent: "TMD-009" }),
  ];

  /** Rendered desktop rows as indented IDs (depth from aria-level). */
  const outline = () =>
    [...screen.getByRole("grid").querySelectorAll("tr[id^='task-row-']")].map(
      (tr) => "  ".repeat(Number(tr.getAttribute("aria-level")) - 1) + tr.querySelector("td a")!.textContent,
    );

  beforeEach(() => {
    mockUseTasks.mockReturnValue({ data: source, error: undefined, isLoading: false, mutate: vi.fn(), isValidating: false });
  });

  it("keeps non-matching ancestors as uncounted context and hides other tasks", () => {
    selectedPrefix = "TMD-";
    renderWithRouter();
    expect(outline()).toEqual(["CON-001", "  CON-002", "    TMD-012", "TMD-009", "  TMD-020"]);
    expect(screen.getByText("Showing 3 of 8 tasks")).toBeInTheDocument();
  });

  it("restores the unfiltered tree when the prefix is cleared", () => {
    selectedPrefix = "TMD-";
    const { rerender } = renderWithRouter();
    expect(outline()).toHaveLength(5);
    selectedPrefix = null;
    rerender(<MemoryRouter><TasksPage /></MemoryRouter>);
    expect(outline()).toEqual([
      "009", "CON-001", "  CON-002", "    CON-003", "    TMD-012", "  CON-004", "TMD-009", "  TMD-020",
    ]);
    expect(screen.getByText("Showing 8 of 8 tasks")).toBeInTheDocument();
  });
});

import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import { BoardPage } from "./BoardPage.tsx";
import { createBoardTask, createBoardGroup, renderWithProviders } from "../test-utils/index.ts";

// One TMD task and two CON tasks in the same phase, served unfiltered.
const mixed = [
  createBoardGroup({
    group: "pending",
    tasks: [
      createBoardTask({ id: "TMD-001", title: "Mine", status: "pending", phase: "alpha" }),
      createBoardTask({ id: "CON-001", title: "Other A", status: "pending", phase: "alpha" }),
    ],
  }),
  createBoardGroup({
    group: "completed",
    tasks: [createBoardTask({ id: "CON-002", title: "Other B", status: "completed", phase: "alpha" })],
  }),
];

const mockUseBoard = vi.fn();
let mockPrefix: string | null = null;

vi.mock("../hooks/use-board.ts", () => ({
  useBoard: (...args: unknown[]) => {
    mockUseBoard(...args);
    return { data: mixed, error: undefined, isLoading: false, mutate: vi.fn() };
  },
}));

vi.mock("../hooks/use-task-prefix.tsx", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../hooks/use-task-prefix.tsx")>()),
  useTaskPrefix: () => ({ prefix: mockPrefix, setPrefix: vi.fn() }),
}));

vi.mock("../hooks/use-phase.tsx", () => ({ usePhase: () => ({ phase: null }) }));
vi.mock("../hooks/use-project.ts", () => ({ useProject: () => ({ project: null }) }));
vi.mock("../hooks/use-config.ts", () => ({
  useConfig: () => ({ readonly: false, phases: [], efforts: ["small", "medium", "large"] }),
}));
vi.mock("../api/client.ts", () => ({ updateTask: vi.fn() }));

describe("BoardPage task ID prefix", () => {
  beforeEach(() => {
    mockUseBoard.mockClear();
    mockPrefix = null;
  });

  it("passes the prefix to the board request", () => {
    mockPrefix = "TMD-";
    renderWithProviders(<BoardPage />);
    expect(mockUseBoard).toHaveBeenCalledWith("status", null, null, "TMD-");
  });

  it("shows only matching cards and counts, with zero for an empty column", () => {
    mockPrefix = "TMD-";
    renderWithProviders(<BoardPage />);
    expect(screen.getByText("Mine")).toBeInTheDocument();
    expect(screen.queryByText("Other A")).not.toBeInTheDocument();
    expect(screen.queryByText("Other B")).not.toBeInTheDocument();
    expect(screen.getByRole("group", { name: "pending" })).toHaveTextContent("(1)");
    expect(screen.getByRole("group", { name: "completed" })).toHaveTextContent("(0)");
  });

  it("keeps every column at zero when no task matches", () => {
    mockPrefix = "ZZZ-";
    renderWithProviders(<BoardPage />);
    expect(screen.getByRole("group", { name: "pending" })).toHaveTextContent("(0)");
    expect(screen.getByRole("group", { name: "completed" })).toHaveTextContent("(0)");
  });

  it("restores all cards and counts under All prefixes", () => {
    renderWithProviders(<BoardPage />);
    expect(mockUseBoard).toHaveBeenCalledWith("status", null, null, null);
    expect(screen.getByText("Other B")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "pending" })).toHaveTextContent("(2)");
    expect(screen.getByRole("group", { name: "completed" })).toHaveTextContent("(1)");
  });
});

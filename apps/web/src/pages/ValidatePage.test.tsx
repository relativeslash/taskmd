import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ValidatePage } from "./ValidatePage.tsx";
import { createValidationResult, createValidationIssue } from "../test-utils/index.ts";

vi.mock("../hooks/use-validate.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../hooks/use-validate.ts")>()),
  useValidate: vi.fn(),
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

import { useValidate } from "../hooks/use-validate.ts";
const mockUseValidate = vi.mocked(useValidate);

function renderPage() {
  return render(
    <MemoryRouter>
      <ValidatePage />
    </MemoryRouter>,
  );
}

// One whole-source result: a TMD missing dependency, a CON-only error, a CON
// warning, and a source-wide error. CON-003 exists, so TMD-012 -> CON-003 has no finding.
function mixedResult() {
  return createValidationResult({
    errors: 3,
    warnings: 1,
    issues: [
      createValidationIssue({ level: "error", task_id: "TMD-012", message: "missing dependency TMD-099" }),
      createValidationIssue({ level: "error", task_id: "CON-004", message: "con-only problem" }),
      createValidationIssue({ level: "warning", task_id: "CON-004", message: "con-only warning" }),
      createValidationIssue({ level: "error", task_id: undefined, message: "source-wide cycle" }),
    ],
  });
}

function mockResult(data: ReturnType<typeof mixedResult>) {
  mockUseValidate.mockReturnValue({
    data,
    error: undefined,
    isLoading: false,
    mutate: vi.fn(),
    isValidating: false,
  });
}

function count(label: string) {
  return screen.getByText(label).nextElementSibling?.textContent;
}

describe("ValidatePage", () => {
  it("renders loading state", () => {
    mockUseValidate.mockReturnValue({
      data: undefined,
      error: undefined,
      isLoading: true,
      mutate: vi.fn(),
      isValidating: false,
    });
    renderPage();
    expect(screen.getByRole("status", { name: /loading/i })).toBeInTheDocument();
  });

  it("renders error state", () => {
    mockUseValidate.mockReturnValue({
      data: undefined,
      error: new Error("Server error"),
      isLoading: false,
      mutate: vi.fn(),
      isValidating: false,
    });
    renderPage();
    expect(screen.getByText("Something went wrong")).toBeInTheDocument();
  });

  it("renders ValidateView when data is available", () => {
    mockUseValidate.mockReturnValue({
      data: createValidationResult(),
      error: undefined,
      isLoading: false,
      mutate: vi.fn(),
      isValidating: false,
    });
    renderPage();
    expect(screen.getByText("All tasks are valid")).toBeInTheDocument();
  });

  describe("task ID prefix", () => {
    afterEach(() => {
      selectedPrefix = null;
    });

    it("requests the unfiltered source, whatever the prefix", () => {
      selectedPrefix = "TMD-";
      mockResult(mixedResult());
      renderPage();
      expect(mockUseValidate).toHaveBeenLastCalledWith(null, null);
    });

    it("shows matching and source-wide findings and hides other prefixes", () => {
      selectedPrefix = "TMD-";
      mockResult(mixedResult());
      renderPage();
      expect(screen.getByText("missing dependency TMD-099")).toBeInTheDocument();
      expect(screen.getByText("source-wide cycle")).toBeInTheDocument();
      expect(screen.queryByText("con-only problem")).not.toBeInTheDocument();
      expect(screen.queryByText("con-only warning")).not.toBeInTheDocument();
    });

    it("marks a source-wide finding as not attached to a task", () => {
      selectedPrefix = "TMD-";
      mockResult(mixedResult());
      renderPage();
      expect(screen.getByText("Source-wide")).toBeInTheDocument();
      expect(screen.getAllByRole("link")).toHaveLength(1);
    });

    it("counts only the findings still shown", () => {
      selectedPrefix = "TMD-";
      mockResult(mixedResult());
      renderPage();
      expect(count("Errors")).toBe("2");
      expect(count("Warnings")).toBe("0");
    });

    it("shows only source-wide findings when the prefix has none of its own", () => {
      selectedPrefix = "XYZ-";
      mockResult(mixedResult());
      renderPage();
      expect(screen.getByText("source-wide cycle")).toBeInTheDocument();
      expect(count("Errors")).toBe("1");
    });

    it("restores every finding with All prefixes", () => {
      selectedPrefix = null;
      mockResult(mixedResult());
      renderPage();
      expect(screen.getByText("con-only problem")).toBeInTheDocument();
      expect(screen.queryByText("Source-wide")).not.toBeInTheDocument();
      expect(count("Errors")).toBe("3");
      expect(count("Warnings")).toBe("1");
    });
  });

  it("calls mutate when retry is clicked in error state", () => {
    const mockMutate = vi.fn();
    mockUseValidate.mockReturnValue({
      data: undefined,
      error: new Error("Server error"),
      isLoading: false,
      mutate: mockMutate,
      isValidating: false,
    });
    renderPage();
    fireEvent.click(screen.getByText("Retry"));
    expect(mockMutate).toHaveBeenCalled();
  });
});

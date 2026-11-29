import { describe, it, expect } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import type { Task } from "../../api/types.ts";
import { TaskTable } from "./TaskTable.tsx";

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: "001",
    title: "Test task",
    status: "pending",
    priority: "medium",
    effort: "small",
    type: "feature",
    dependencies: null,
    tags: null,
    phase: "",
    group: "",
    owner: "",
    parent: "",
    created: "2026-01-01",
    body: "",
    file_path: "tasks/001-test.md",
    ...overrides,
  };
}

function renderWithRouter(ui: React.ReactElement) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

// Worked fixture from the "Task hierarchy and dependency views" design. IDs are in
// reverse prerequisite order, so a plain ID sort would put dependents first.
const FX: Record<string, Partial<Task>> = {
  "FX-01": { title: "Write billing guide", type: "docs", parent: "FX-04", dependencies: ["FX-02"] },
  "FX-02": { title: "Send invoice", type: "", parent: "FX-05", dependencies: ["FX-03"] },
  "FX-03": { title: "Define address", type: "", parent: "FX-07" },
  "FX-04": { title: "Billing", type: "epic" },
  "FX-05": { title: "Invoicing", type: "feature", parent: "FX-04" },
  "FX-06": { title: "Accounts", type: "epic" },
  "FX-07": { title: "Account profile", type: "feature", parent: "FX-06" },
  "FX-08": { title: "Send receipt", type: "", parent: "FX-05", dependencies: ["FX-03"] },
  "FX-09": { title: "Link payment method", type: "", parent: "FX-07", dependencies: ["FX-01"] },
  "FX-10": { title: "Support", type: "epic" },
  "FX-11": { title: "Publish help article", type: "docs", parent: "FX-10", dependencies: ["FX-01"] },
  "FX-12": { title: "Fix tax rounding", type: "bug", parent: "FX-05" },
  "FX-13": { title: "Add rounding test", type: "", parent: "FX-12" },
};
const fx = (...ids: string[]) =>
  ids.map((id) => makeTask({ id, status: "pending", priority: "", effort: "", ...FX[id] }));
const BASE = ["FX-01", "FX-02", "FX-03", "FX-04", "FX-05", "FX-06", "FX-07"];

/** Rendered desktop rows as indented IDs (depth from aria-level). */
function outline() {
  const grid = screen.getByRole("grid");
  return [...grid.querySelectorAll("tr[id^='task-row-']")].map(
    (tr) => "  ".repeat(Number(tr.getAttribute("aria-level")) - 1) + tr.querySelector("td a")!.textContent,
  );
}
const sortByTitle = async (times: number) => {
  const user = userEvent.setup();
  for (let i = 0; i < times; i++) await user.click(screen.getByRole("columnheader", { name: /Title/ }));
};

describe("TaskTable tree", () => {
  it("indents rows by dependency-ordered branch", () => {
    renderWithRouter(<TaskTable tasks={fx(...BASE)} />);
    expect(outline()).toEqual(["FX-06", "  FX-07", "    FX-03", "FX-04", "  FX-05", "    FX-02", "  FX-01"]);
    expect(screen.getByText("Showing 7 of 7 tasks")).toBeInTheDocument();
  });

  it("keeps reverse-ID prerequisites ahead after a column sort and reorders free siblings", async () => {
    renderWithRouter(<TaskTable tasks={fx(...BASE, "FX-08")} />);
    expect(outline().slice(-3)).toEqual(["    FX-02", "    FX-08", "  FX-01"]);

    await sortByTitle(2); // title descending
    // Billing, Write billing guide and Send invoice would sort first; prerequisites still win.
    expect(outline()).toEqual([
      "FX-06", "  FX-07", "    FX-03", "FX-04", "  FX-05", "    FX-08", "    FX-02", "  FX-01",
    ]);
  });

  it("hides and restores a subtree when its parent is toggled", async () => {
    const user = userEvent.setup();
    renderWithRouter(<TaskTable tasks={fx(...BASE)} />);
    await user.click(screen.getByRole("button", { name: "Collapse FX-06" }));
    expect(outline()).toEqual(["FX-06", "FX-04", "  FX-05", "    FX-02", "  FX-01"]);
    expect(screen.getByRole("button", { name: "Expand FX-06" })).toHaveAttribute("aria-expanded", "false");

    await user.click(screen.getByRole("button", { name: "Expand FX-06" }));
    expect(outline()).toEqual(["FX-06", "  FX-07", "    FX-03", "FX-04", "  FX-05", "    FX-02", "  FX-01"]);
  });

  it("lets a bug parent expand and collapse its children", async () => {
    const user = userEvent.setup();
    renderWithRouter(<TaskTable tasks={fx("FX-04", "FX-05", "FX-12", "FX-13")} />);
    expect(outline()).toEqual(["FX-04", "  FX-05", "    FX-12", "      FX-13"]);
    await user.click(screen.getByRole("button", { name: "Collapse FX-12" }));
    expect(outline()).toEqual(["FX-04", "  FX-05", "    FX-12"]);
  });

  it("has no toggle on leaves and no per-row parent-type badge", () => {
    renderWithRouter(<TaskTable tasks={fx("FX-04", "FX-05", "FX-12", "FX-13")} />);
    expect(screen.queryByRole("button", { name: /FX-13/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/not an epic or feature/i)).not.toBeInTheDocument();
  });

  it("warns about both directed pairs of a cross-epic conflict without duplicating rows", () => {
    renderWithRouter(<TaskTable tasks={fx(...BASE, "FX-09", "FX-10", "FX-11")} />);
    expect(outline()).toEqual([
      "FX-04", "  FX-05", "    FX-02", "  FX-01",
      "FX-06", "  FX-07", "    FX-03", "    FX-09",
      "FX-10", "  FX-11",
    ]);
    const warning = screen.getByRole("note", { name: /order conflict/i });
    expect(warning).toHaveTextContent("FX-04");
    expect(warning).toHaveTextContent("FX-06");
    expect(warning).toHaveTextContent("FX-03 → FX-02");
    expect(warning).toHaveTextContent("FX-01 → FX-09");
    expect(within(warning).queryByText("FX-11")).not.toBeInTheDocument();
    expect(screen.getAllByRole("note")).toHaveLength(1);
  });

  it("lets a column sort reorder a conflicting group but not a satisfiable constraint", async () => {
    renderWithRouter(<TaskTable tasks={fx(...BASE, "FX-09", "FX-10", "FX-11")} />);
    await sortByTitle(1); // title ascending
    const roots = outline().filter((line) => !line.startsWith(" "));
    expect(roots).toEqual(["FX-06", "FX-04", "FX-10"]);
    expect(screen.getByRole("note", { name: /order conflict/i })).toHaveTextContent("FX-01 → FX-09");
  });

  it("names an ancestor that depends on its descendant", () => {
    const tasks = fx(...BASE).map((t) => (t.id === "FX-05" ? { ...t, dependencies: ["FX-02"] } : t));
    renderWithRouter(<TaskTable tasks={tasks} />);
    expect(outline()).toEqual(["FX-06", "  FX-07", "    FX-03", "FX-04", "  FX-05", "    FX-02", "  FX-01"]);
    expect(screen.getByRole("note", { name: /ancestor/i })).toHaveTextContent("FX-02 → FX-05");
  });
});

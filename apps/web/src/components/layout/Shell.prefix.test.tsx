import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Link, Route, Routes } from "react-router-dom";
import { SWRConfig, useSWRConfig } from "swr";
import { Shell } from "./Shell.tsx";
import { matchesTaskPrefix, useTaskPrefix } from "../../hooks/use-task-prefix.tsx";
import { useTasks } from "../../hooks/use-tasks.ts";
import { createTask } from "../../test-utils/fixtures.ts";

// Real Shell, real selectors, real hooks; only the network is replaced.
const LOCAL = [
  createTask({ id: "TMD-012", phase: "p1" }),
  createTask({ id: "CON-003", phase: "p2" }),
  createTask({ id: "009", phase: "p1" }),
];
const ALPHA = [createTask({ id: "WEB-002" }), createTask({ id: "ABC-001" }), createTask({ id: "TMD-007" })];

let localTasks = LOCAL;
let registry: { id: string; name: string; path: string }[] = [];

function respond(body: unknown) {
  return Promise.resolve({ ok: true, json: () => Promise.resolve(body) } as Response);
}

function fakeFetch(input: RequestInfo | URL) {
  const url = new URL(String(input), "http://localhost");
  if (url.pathname === "/api/projects") return respond(registry);
  if (url.pathname === "/api/config") {
    return respond({ readonly: false, version: "1", phases: [{ id: "p1", name: "One", description: "" }] });
  }
  if (url.pathname === "/api/tasks") {
    const source = url.searchParams.get("project") === "alpha" ? ALPHA : localTasks;
    const phase = url.searchParams.get("phase");
    return respond(phase ? source.filter((t) => t.phase === phase) : source);
  }
  return respond([]);
}

function Page({ name }: { name: string }) {
  const { prefix } = useTaskPrefix();
  const { data } = useTasks(null, null);
  const { mutate } = useSWRConfig();
  return (
    <div>
      <p data-testid="page">{name}</p>
      <p data-testid="prefix">{prefix ?? "none"}</p>
      <p data-testid="matches">{(data ?? []).filter((t) => matchesTaskPrefix(t.id, prefix)).map((t) => t.id).join(",")}</p>
      <Link to="/board">go board</Link>
      <button onClick={() => mutate("/api/tasks")}>refresh</button>
    </div>
  );
}

function renderShell(entry = "/tasks") {
  return render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <MemoryRouter initialEntries={[entry]}>
        <Shell>
          <Routes>
            <Route path="/tasks" element={<Page name="tasks" />} />
            <Route path="/board" element={<Page name="board" />} />
          </Routes>
        </Shell>
      </MemoryRouter>
    </SWRConfig>,
  );
}

const prefixSelect = () => screen.getByLabelText("Task ID prefix") as HTMLSelectElement;
const optionLabels = () => Array.from(prefixSelect().options).map((o) => o.textContent);
const optionValues = () => Array.from(prefixSelect().options).map((o) => o.value);

describe("Shell task ID prefix control", () => {
  beforeEach(() => {
    localStorage.clear();
    localTasks = LOCAL;
    registry = [];
    vi.stubGlobal("fetch", vi.fn(fakeFetch));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("offers TMD and CON from every local task even when a phase hides CON", async () => {
    renderShell("/tasks?phase=p1");
    await waitFor(() => expect(optionLabels()).toEqual(["All prefixes", "CON", "TMD"]));
    expect(optionValues()).toEqual(["", "CON-", "TMD-"]);
    // Discovery asked for the whole source, not the phase-narrowed one.
    expect(vi.mocked(fetch).mock.calls.some(([u]) => String(u) === "/api/tasks")).toBe(true);
  });

  it("keeps the stored prefix across navigation and leaves full ids intact", async () => {
    renderShell();
    await waitFor(() => expect(optionLabels()).toContain("TMD"));
    fireEvent.change(prefixSelect(), { target: { value: "TMD-" } });
    expect(screen.getByTestId("prefix")).toHaveTextContent("TMD-");
    expect(screen.getByTestId("matches")).toHaveTextContent("TMD-012");

    fireEvent.click(screen.getByText("go board"));
    expect(screen.getByTestId("page")).toHaveTextContent("board");
    expect(screen.getByTestId("prefix")).toHaveTextContent("TMD-");
    expect(screen.getByTestId("matches").textContent).toBe("TMD-012");
    expect(prefixSelect().value).toBe("TMD-");
  });

  it("clears back to All prefixes", async () => {
    renderShell();
    await waitFor(() => expect(optionLabels()).toContain("TMD"));
    fireEvent.change(prefixSelect(), { target: { value: "TMD-" } });
    fireEvent.change(prefixSelect(), { target: { value: "" } });
    expect(screen.getByTestId("prefix")).toHaveTextContent("none");
    expect(screen.getByTestId("matches").textContent).toBe("TMD-012,CON-003,009");
  });

  it("resets and replaces options when the source changes, and again on return to local", async () => {
    registry = [{ id: "alpha", name: "Alpha", path: "/a" }];
    renderShell();
    await waitFor(() => expect(optionLabels()).toContain("TMD"));
    fireEvent.change(prefixSelect(), { target: { value: "TMD-" } });

    fireEvent.change(await screen.findByLabelText("Project:"), { target: { value: "alpha" } });
    expect(screen.getByTestId("prefix")).toHaveTextContent("none");
    await waitFor(() => expect(optionLabels()).toEqual(["All prefixes", "ABC", "TMD", "WEB"]));
    expect(prefixSelect().value).toBe("");

    fireEvent.change(prefixSelect(), { target: { value: "ABC-" } });
    fireEvent.change(screen.getByLabelText("Project:"), { target: { value: "" } });
    expect(screen.getByTestId("prefix")).toHaveTextContent("none");
    await waitFor(() => expect(optionLabels()).toEqual(["All prefixes", "CON", "TMD"]));
    expect(prefixSelect().value).toBe("");
  });

  it("returns to All prefixes when the selected prefix disappears from the source", async () => {
    renderShell();
    await waitFor(() => expect(optionLabels()).toContain("CON"));
    fireEvent.change(prefixSelect(), { target: { value: "CON-" } });

    localTasks = [createTask({ id: "TMD-012" })];
    fireEvent.click(screen.getByText("refresh"));
    await waitFor(() => expect(optionLabels()).toEqual(["All prefixes", "TMD"]));
    expect(screen.getByTestId("prefix")).toHaveTextContent("none");
  });

  it("shows no Project control but still the prefix control for an empty registry", async () => {
    renderShell();
    await waitFor(() => expect(optionLabels()).toContain("TMD"));
    expect(screen.queryByLabelText("Project:")).toBeNull();
    expect(prefixSelect()).toBeInTheDocument();
  });

  it("shows both controls with distinct options for a populated registry", async () => {
    registry = [{ id: "alpha", name: "Alpha", path: "/a" }];
    renderShell();
    const project = (await screen.findByLabelText("Project:")) as HTMLSelectElement;
    await waitFor(() => expect(optionLabels()).toContain("TMD"));
    expect(Array.from(project.options).map((o) => o.textContent)).toEqual(["(local)", "Alpha"]);
    expect(optionLabels()).toEqual(["All prefixes", "CON", "TMD"]);
  });

  it("offers only All prefixes when no id has a prefix", async () => {
    localTasks = [createTask({ id: "009" }), createTask({ id: "a3f9x2" }), createTask({ id: "TMD-009-extra" })];
    renderShell();
    await waitFor(() => expect(vi.mocked(fetch).mock.calls.length).toBeGreaterThan(2));
    await waitFor(() => expect(screen.getByTestId("matches")).toHaveTextContent("009,a3f9x2,TMD-009-extra"));
    expect(optionLabels()).toEqual(["All prefixes"]);
  });
});

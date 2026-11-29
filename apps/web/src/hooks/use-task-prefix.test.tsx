import { describe, it, expect, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import type { ReactNode } from "react";
import { TaskPrefixProvider, matchesTaskPrefix, taskPrefixOf, useTaskPrefix } from "./use-task-prefix.tsx";
import { useProject } from "./use-project.ts";

describe("matchesTaskPrefix", () => {
  it("matches every id when no prefix is selected", () => {
    for (const id of ["TMD-012", "009", "a3f9x2", "TMD-"]) {
      expect(matchesTaskPrefix(id, null)).toBe(true);
    }
  });

  it("matches an id made of the prefix plus a digit run", () => {
    expect(matchesTaskPrefix("TMD-012", "TMD-")).toBe(true);
    expect(matchesTaskPrefix("dr-1", "dr-")).toBe(true);
  });

  it("compares case-sensitively", () => {
    expect(matchesTaskPrefix("TMD-012", "tmd-")).toBe(false);
    expect(matchesTaskPrefix("tmd-012", "TMD-")).toBe(false);
  });

  it("does not match another prefix", () => {
    expect(matchesTaskPrefix("CON-003", "TMD-")).toBe(false);
  });

  it.each([
    "009",
    "a3f9x2",
    "01h5a3mpk2",
    "f47ac10b",
    "f47ac10b-58cc-4372-a567-0e02b2c3d479",
    "01-002",
    "WEB2-001",
    "TMD009",
    "TMD-009-extra",
    "TMD-",
    "TMD-009b",
  ])("treats %s as having no prefix", (id) => {
    expect(taskPrefixOf(id)).toBeNull();
    expect(matchesTaskPrefix(id, "TMD-")).toBe(false);
    expect(matchesTaskPrefix(id, "WEB-")).toBe(false);
  });

  it("yields the letters plus the hyphen as the prefix", () => {
    expect(taskPrefixOf("TMD-012")).toBe("TMD-");
    expect(taskPrefixOf("dr-001")).toBe("dr-");
  });
});

function wrapper({ children }: { children: ReactNode }) {
  return <TaskPrefixProvider>{children}</TaskPrefixProvider>;
}

describe("useTaskPrefix", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("starts at All prefixes", () => {
    const { result } = renderHook(() => useTaskPrefix(), { wrapper });
    expect(result.current.prefix).toBeNull();
  });

  it("keeps the trailing hyphen of the selected prefix", () => {
    const { result } = renderHook(() => useTaskPrefix(), { wrapper });
    act(() => result.current.setPrefix("TMD-"));
    expect(result.current.prefix).toBe("TMD-");
  });

  it("clears back to All prefixes", () => {
    const { result } = renderHook(() => useTaskPrefix(), { wrapper });
    act(() => result.current.setPrefix("TMD-"));
    act(() => result.current.setPrefix(null));
    expect(result.current.prefix).toBeNull();
  });

  it("resets when the project changes, including back to local", () => {
    const { result } = renderHook(() => ({ ...useTaskPrefix(), ...useProject() }), { wrapper });
    act(() => result.current.setPrefix("TMD-"));
    act(() => result.current.setProject("alpha"));
    expect(result.current.prefix).toBeNull();

    act(() => result.current.setPrefix("ABC-"));
    act(() => result.current.setProject(null));
    expect(result.current.prefix).toBeNull();
  });
});

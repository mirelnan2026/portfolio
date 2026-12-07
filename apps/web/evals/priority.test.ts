import { describe, expect, it } from "vitest";
import { type CasePriority, priorityLines, selectByPriority } from "./priority";

const item = (id: string, priority: CasePriority, passed = true) => ({ id, priority, passed });

describe("selectByPriority", () => {
  const cases = [item("a", "critical"), item("b", "minor"), item("c", "major")];

  it("takes every case when no priority is given", () => {
    expect(selectByPriority("", cases).map(({ id }) => id)).toEqual(["a", "b", "c"]);
  });

  it("leaves out the priorities not asked for", () => {
    expect(selectByPriority("critical, major", cases).map(({ id }) => id)).toEqual(["a", "c"]);
  });

  it("stops on an unknown priority", () => {
    expect(() => selectByPriority("critical,urgent", cases)).toThrow("Unknown priorities: urgent");
  });
});

describe("priorityLines", () => {
  it("counts the passes per priority, in priority order, and leaves out the ones that did not run", () => {
    const results = [
      item("m", "minor"),
      item("c1", "critical"),
      item("c2", "critical", false),
      item("j", "major"),
    ];
    expect(priorityLines(results, ({ passed }) => passed)).toEqual([
      "  critical               1/2",
      "  major                  1/1",
      "  minor                  1/1",
    ]);
  });
});

import { describe, it, expect } from "vitest";
import { orderThreads, moveId } from "../src/lib/threadOrder.js";

const e = (id, d) => ({ id, updatedAt: `2026-12-0${d}T00:00:00Z` });

describe("saved thread order", () => {
  it("puts new threads first (newest first), then your order", () => {
    const list = [e("a", 1), e("b", 2), e("c", 3), e("d", 4)];
    expect(orderThreads(list, ["a", "c", "b"]).map(x => x.id)).toEqual(["d", "a", "c", "b"]);
    expect(orderThreads(list, "").map(x => x.id)).toEqual(["d", "c", "b", "a"]);
    expect(orderThreads(list, ["gone", "b"]).map(x => x.id)).toEqual(["d", "c", "a", "b"]);
  });

  it("moves a thread before or after another", () => {
    const ids = ["a", "b", "c", "d"];
    expect(moveId(ids, "d", "a")).toEqual(["d", "a", "b", "c"]);
    expect(moveId(ids, "a", "c", true)).toEqual(["b", "c", "a", "d"]);
    expect(moveId(ids, "b", "b")).toBe(ids);
    expect(moveId(ids, "x", "a")).toBe(ids);
  });
});

import { describe, it, expect } from "vitest";
import { parsePath, pathFor } from "../src/lib/router.js";

describe("page and thread links", () => {
  it("reads thread and page links", () => {
    expect(parsePath("/thread/t_abc123")).toEqual({ thread: "t_abc123" });
    expect(parsePath("/thread/t_abc123/")).toEqual({ thread: "t_abc123" });
    expect(parsePath("/saved")).toEqual({ page: "saved" });
    expect(parsePath("/Accounts/")).toEqual({ page: "accounts" });
    expect(parsePath("/")).toEqual({});
    expect(parsePath("/nope")).toEqual({});
    expect(parsePath("/thread/")).toEqual({});
  });
  it("builds links", () => {
    expect(pathFor("builder", "t_abc")).toBe("/thread/t_abc");
    expect(pathFor("builder", null)).toBe("/builder");
    expect(pathFor("saved", "t_abc")).toBe("/saved");
    expect(pathFor("weird")).toBe("/builder");
  });
});

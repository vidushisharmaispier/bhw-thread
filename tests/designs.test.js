import { describe, it, expect, beforeEach, vi } from "vitest";
import { DESIGNS, DESIGN_KEYS, pickDesign, rememberDesign, applyDesign } from "../src/lib/designs.js";
import { generationUser, generationSystem } from "../api/_lib/prompts.js";
import { createBlockData } from "../src/lib/core.js";
import { posterPalette } from "../src/lib/posterGraphics.js";

const store = {};
beforeEach(() => {
  for (const k in store) delete store[k];
  vi.stubGlobal("localStorage", { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); } });
});

describe("thread designs", () => {
  it("has several distinct designs", () => {
    expect(DESIGN_KEYS.length).toBeGreaterThanOrEqual(5);
    const looks = new Set(DESIGN_KEYS.map(k => JSON.stringify(DESIGNS[k].visual)));
    expect(looks.size).toBe(DESIGN_KEYS.length);
  });
  it("never repeats one of the account's last two designs", () => {
    for (let i = 0; i < 40; i++) {
      const before = JSON.parse(store["bhw.designHistory"] || "{}").acc1 || [];
      const k = pickDesign("acc1");
      expect(before.slice(-2)).not.toContain(k);
      rememberDesign("acc1", k);
    }
  });
  it("uses every design over time and respects a fixed choice", () => {
    const seen = new Set();
    for (let i = 0; i < 60; i++) { const k = pickDesign("acc2"); seen.add(k); rememberDesign("acc2", k); }
    expect(seen.size).toBe(DESIGN_KEYS.length);
    expect(pickDesign("acc2", "minimal")).toBe("minimal");
  });
  it("applies the design's look to sections", () => {
    const blocks = [createBlockData("heading"), createBlockData("heading"), createBlockData("divider"), createBlockData("cta"), createBlockData("features"), createBlockData("pricing"), createBlockData("faq")];
    const out = applyDesign(blocks, "pricingFirst");
    const v = DESIGNS.pricingFirst.visual;
    expect(out[0]).toMatchObject({ align: v.headingAlign, gradient: v.gradient, font: v.headingFont });
    expect(out[1].size).toBe("6");
    expect(out[2].style).toBe(v.divider);
    expect(out[3].style).toBe(v.cta);
    expect(out[4].layout).toBe(v.features);
    expect(out[5].layout).toBe(v.pricing);
    expect(out[6].layout).toBe(v.faq);
  });
  it("sends the recipe to the AI", () => {
    const u = JSON.parse(generationUser({ account: { name: "A", theme: {} }, services: [], design: "problemSolution" }));
    expect(u.layout_recipe).toEqual({ name: DESIGNS.problemSolution.label, order: DESIGNS.problemSolution.order });
    expect(generationSystem()).toMatch(/follow "layout_recipe.order"/);
  });
  it("graphic colour looks give different palettes", () => {
    const theme = { primary: "#1D4ED8", secondary: "#F59E0B", accent: "#FDE047" };
    const pals = ["brand", "dark", "swap", "ink"].map(l => posterPalette(theme, l).bg);
    expect(new Set(pals).size).toBe(4);
  });
});

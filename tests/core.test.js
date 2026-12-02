import { describe, it, expect } from "vitest";
import {
  normalizeAccount, normalizeLibEntry, normalizeService, SEED_SERVICES, BRANDING_KEYS, brandingOf,
  createBlockData, compileThread, renderBBCode
} from "../src/lib/core.js";

describe("account services (Phase 1)", () => {
  it("seeds services from the sheet without mixing accounts", () => {
    expect(SEED_SERVICES[1].map(s => s.name)).toEqual(["Telegram Ads account", "Quora services"]);
    expect(SEED_SERVICES[2].map(s => s.name)).toEqual(["Reddit posting and commenting"]);
    expect(SEED_SERVICES[3]).toEqual([]); // KarmaLabs: no rows in the sheet -> nothing invented
    expect(SEED_SERVICES[4]).toHaveLength(4);
    const all = Object.values(SEED_SERVICES).flat().map(s => s.name);
    expect(new Set(all).size).toBe(all.length);
  });
  it("keeps prices exactly as given in the sheet", () => {
    expect(SEED_SERVICES[1][0].pricing).toBe("$89 per month");
    expect(SEED_SERVICES[4][1].pricing).toBe("Premium package $350");
    expect(SEED_SERVICES[2][0].offering).toBe("1 Reddit post + 3 comments");
  });
  it("normalizes services and stores them with branding", () => {
    const acc = normalizeAccount({ services: [{ name: " X ", pricing: 5 }] }, 1);
    expect(acc.services[0]).toMatchObject({ name: "X", pricing: "5", tat: "" });
    expect(acc.services[0].id).toMatch(/^svc_/);
    expect(BRANDING_KEYS).toContain("services");
    expect(brandingOf(acc).services).toHaveLength(1);
    expect(normalizeAccount(null, 3).services).toEqual([]);
    expect(normalizeService({}).name).toBe("");
  });
});

describe("thread status", () => {
  it("defaults to draft and keeps generated", () => {
    expect(normalizeLibEntry({}).status).toBe("draft");
    expect(normalizeLibEntry({ status: "generated" }).status).toBe("generated");
    expect(normalizeLibEntry({ status: "weird" }).status).toBe("draft");
  });
});

describe("existing editor output still works", () => {
  it("compiles and renders a thread", () => {
    const acc = normalizeAccount(null, 1);
    acc.blocks = [createBlockData("heading"), createBlockData("pricing"), createBlockData("cta")];
    const { bbcode } = compileThread(acc);
    expect(bbcode).toContain("[TABLE");
    expect(renderBBCode(bbcode)).toContain("<table");
  });
});

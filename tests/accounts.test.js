import { describe, it, expect } from "vitest";
import { normalizeAccounts, nextAccountSlot, normalizeState, freshState } from "../src/lib/core.js";

const names = list => list.map(a => `${a.slot}:${a.name}`);

describe("accounts beyond the original four", () => {
  it("keeps added accounts by slot and fills in 1–4", () => {
    const list = normalizeAccounts([{ slot: 1, name: "Rebel Phantom" }, { slot: 5, name: "NovaReach" }, { slot: 2, name: "ZenWolf" }]);
    expect(names(list)).toEqual(["1:Rebel Phantom", "2:ZenWolf", "3:BHW Account 3", "4:BHW Account 4", "5:NovaReach"]);
    expect(list.find(a => a.slot === 5).id).toBe("acc_5");
  });

  it("reads old saved data (exactly four accounts, by position)", () => {
    const st = normalizeState({ accounts: [{ name: "A" }, { name: "B" }, { name: "C" }, { name: "D" }] });
    expect(names(st.accounts)).toEqual(["1:A", "2:B", "3:C", "4:D"]);
    expect(st.removedAccounts).toEqual([]);
  });

  it("leaves removed accounts out, even an original one", () => {
    const st = normalizeState({ accounts: [{ slot: 1, name: "A" }, { slot: 2, name: "B" }, { slot: 5, name: "E" }], removedAccounts: [2, 3], activeAccountId: "acc_2" });
    expect(names(st.accounts)).toEqual(["1:A", "4:BHW Account 4", "5:E"]);
    expect(st.activeAccountId).toBe("acc_1");
  });

  it("never reuses a slot (removed accounts or saved threads)", () => {
    const accs = freshState().accounts;
    expect(nextAccountSlot(accs)).toBe(5);
    expect(nextAccountSlot(accs, [7])).toBe(8);
    expect(nextAccountSlot(accs, [], [{ accountSlot: 9 }])).toBe(10);
  });
});

describe("spoiler images in the output", () => {
  it("puts images inside the spoiler, above or below the text, and upgrades the old single image link", async () => {
    const { normalizeBlock, compileBlock, makeCtx, freshState } = await import("../src/lib/core.js");
    const acc = freshState().accounts[0];
    const ctx = makeCtx(acc, false);
    const b = normalizeBlock({ id: "s1", type: "spoiler", title: "Proof", content: "See below", imageUrl: "https://i.imgur.com/old.png",
      items: [{ url: "https://i.imgur.com/new.png", caption: "Day 1" }] });
    expect(b.items.map(i => i.url)).toEqual(["https://i.imgur.com/new.png", "https://i.imgur.com/old.png"]);
    expect(b.imageUrl).toBe("");
    const out = compileBlock(b, ctx);
    expect(out.startsWith('[SPOILER="Proof"]')).toBe(true);
    expect(out.indexOf("See below")).toBeLessThan(out.indexOf("new.png"));
    expect(out).toContain("Day 1");
    expect(out.trim().endsWith("[/SPOILER]")).toBe(true);
    const above = compileBlock({ ...b, imagePos: "above" }, ctx);
    expect(above.indexOf("new.png")).toBeLessThan(above.indexOf("See below"));
  });
});

describe("emoji and symbols in headings", () => {
  it("keeps colour emoji whole and lets plain symbols have their own colour", async () => {
    const { normalizeBlock, compileBlock, makeCtx, freshState, gradientBB } = await import("../src/lib/core.js");
    const { emojiForm, ALL_EMOJI } = await import("../src/lib/palette.js");
    expect(emojiForm("✈")).toBe("✈️");
    expect(emojiForm("⚡")).toBe("⚡");
    expect(emojiForm("★")).toBe("★");
    expect(ALL_EMOJI).toContain("❤️");
    const g = gradientBB("Go ✈️", ["#FF0000", "#00FF00", "#0000FF"]);
    expect(g).toContain(" ✈️");               // emoji not wrapped, marker kept with it
    expect(g).not.toContain("✈[/COLOR]");
    const ctx = makeCtx(freshState().accounts[0], false);
    const out = compileBlock(normalizeBlock({ id: "h", type: "heading", title: "★ Best ★", gradient: false, color: "#FF0000", symbolColor: "#FFFF00", kicker: "" }), ctx);
    expect(out).toContain("[COLOR=#FFFF00]★[/COLOR][COLOR=#FF0000] Best [/COLOR][COLOR=#FFFF00]★[/COLOR]");
  });
});

describe("emoji like on BHW", () => {
  it("draws emoji in the preview as JoyPixels images, keeping symbols and code as they are", async () => {
    const { renderBBCode, joypixelsUrl } = await import("../src/lib/core.js");
    expect(joypixelsUrl("✈️")).toMatch(/\/2708\.png$/);
    expect(joypixelsUrl("1️⃣")).toMatch(/\/0031-20e3\.png$/);
    expect(joypixelsUrl("🔥")).toMatch(/\/1f525\.png$/);
    const html = renderBBCode('[SIZE=6]⚡ Fast ★ delivery ✨[/SIZE]\n[CODE]⚡ raw[/CODE]\n[URL="https://x.com/⚡"]link[/URL]');
    expect(html.match(/class="bb-emoji"/g)).toHaveLength(2);   // ⚡ and ✨ in the text only
    expect(html).toContain("★");                              // plain symbol stays text
    expect(html).toContain('alt="⚡"');
  });
});

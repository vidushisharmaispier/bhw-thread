import { describe, it, expect } from "vitest";
import { bbcodeToBlocks, looksLikeBBCode, stripBB } from "../src/lib/bbimport.js";
import { createBlockData, compileBlock, makeCtx, freshState, normalizeAccount } from "../src/lib/core.js";

const SAMPLE = `[CENTER][SIZE=7][B][COLOR=#ff4500]PREMIUM REDDIT MARKETING[/COLOR][/B][/SIZE]
[SIZE=4][I]Real posts, real engagement[/I][/SIZE]

[IMG width="600px"]https://i.imgur.com/banner.png[/IMG]
━━━━━━━━━━━━━━━━━━━━[/CENTER]

We write and post [B]high quality[/B] content in the subreddits your buyers read.
Every post is reviewed before it goes live.

[B]Why choose us[/B]
[LIST]
[*]Aged accounts
[*]Native posts
[*][COLOR=#00ff00]Fast delivery[/COLOR]
[/LIST]

[TABLE]
[TR][TH]Package[/TH][TH]Price[/TH][/TR]
[TR][TD]Starter[/TD][TD]$59[/TD][/TR]
[TR][TD]Pro[/TD][TD]$99[/TD][/TR]
[/TABLE]

[TABLE][TR][TD][B]Guarantee[/B]
Free replacement if a post is removed within 7 days.[/TD][/TR][/TABLE]

[SPOILER="Terms"]No adult content.
Payment upfront.[/SPOILER]

[QUOTE]Fast and professional![/QUOTE]

[URL=https://www.blackhatworld.com/x][IMG]https://i.imgur.com/proof.png[/IMG][/URL]

[CENTER][URL='https://t.me/seller'][SIZE=5][B]ORDER NOW ON TELEGRAM[/B][/SIZE][/URL][/CENTER]
[MEDIA=youtube]abc123[/MEDIA]`;

describe("BBCode import -> editable sections", () => {
  const blocks = bbcodeToBlocks(SAMPLE);
  const types = blocks.map(b => b.type);
  it("recognises BBCode", () => { expect(looksLikeBBCode(SAMPLE)).toBe(true); expect(looksLikeBBCode("just text")).toBe(false); });
  it("splits into the right section types in order", () => {
    expect(types).toEqual(["heading", "paragraph", "image", "divider", "paragraph", "heading", "features", "comparison", "highlight", "spoiler", "quote", "image", "cta", "custom"]);
  });
  it("keeps content editable", () => {
    const h = blocks[0];
    expect(h).toMatchObject({ title: "PREMIUM REDDIT MARKETING", size: "7", align: "CENTER", color: "#ff4500" });
    expect(blocks[1]).toMatchObject({ text: "Real posts, real engagement", italic: true, size: "4", align: "CENTER" });
    expect(blocks[2]).toMatchObject({ url: "https://i.imgur.com/banner.png", width: "600", align: "CENTER" });
    expect(blocks[4].text).toContain("[B]high quality[/B]");                    // inline formatting stays
    expect(blocks[6].items).toEqual(["Aged accounts", "Native posts", "Fast delivery"]);
    expect(blocks[7]).toMatchObject({ headers: ["Package", "Price"], rows: [["Starter", "$59"], ["Pro", "$99"]] });
    expect(blocks[8]).toMatchObject({ title: "Guarantee", text: "Free replacement if a post is removed within 7 days." });
    expect(blocks[9]).toMatchObject({ title: "Terms", content: "No adult content.\nPayment upfront." });
    expect(blocks[10].text).toBe("Fast and professional!");
    expect(blocks[11]).toMatchObject({ url: "https://i.imgur.com/proof.png", link: "https://www.blackhatworld.com/x" });
    expect(blocks[12]).toMatchObject({ label: "ORDER NOW ON TELEGRAM", url: "https://t.me/seller" });
    expect(blocks[13].bbcode).toBe("[MEDIA=youtube]abc123[/MEDIA]");             // unknown things kept as raw BBCode
  });
  it("never loses text", () => {
    const words = SAMPLE.replace(/\[[^\]]*\]/g, " ").split(/\s+/).filter(w => w.length > 3 && /^[a-z]+$/i.test(w));
    const out = JSON.stringify(blocks);
    expect(words.filter(w => !out.includes(w))).toEqual([]);
  });
  it("round-trips a thread the app exported", () => {
    const acc = normalizeAccount(freshState().accounts[0], 0);
    const src = [
      createBlockData("heading", { kicker: "TELEGRAM ADS", title: "Accounts on Monthly Rent", subtitle: "" }),
      createBlockData("paragraph", { text: "Rent a [B]ready[/B] account." }),
      createBlockData("divider", { style: "prism" }),
      createBlockData("faq", { items: [{ q: "How fast?", a: "24 hours." }] }),
      createBlockData("cta", { label: "Rent now", url: "https://t.me/x" })
    ];
    const bb = src.map(b => compileBlock(b, makeCtx(acc, false))).join("\n\n");
    const back = bbcodeToBlocks(bb);
    const t = back.map(b => b.type);
    expect(t[0]).toBe("heading");
    expect(back[0]).toMatchObject({ kicker: "TELEGRAM ADS", title: "Accounts on Monthly Rent" });
    expect(t).toContain("paragraph"); expect(t).toContain("divider"); expect(t).toContain("spoiler"); expect(t).toContain("cta");
    expect(back.find(b => b.type === "divider").style).toBe("prism");
    expect(back.find(b => b.type === "cta")).toMatchObject({ label: "RENT NOW", url: "https://t.me/x" });
  });
  it("handles empty and plain text", () => {
    expect(bbcodeToBlocks("")).toEqual([]);
    const p = bbcodeToBlocks("Hello there.\n\nSecond paragraph here.");
    expect(p.map(b => b.type)).toEqual(["paragraph", "paragraph"]);
  });
  it("turns a table with lists in its cells into an editable table that keeps its look", async () => {
    const { compileBlock, makeCtx, freshState, normalizeAccount } = await import("../src/lib/core.js");
    const bb = `[TABLE]
[TR]
[TH][COLOR=#2DD4BF][B]GLOBAL NEO-BANKING STACK[/B][/COLOR][/TH]
[TH][COLOR=#F59E0B][B]CHECKOUT & MERCHANT PLATFORMS[/B][/COLOR][/TH]
[/TR]
[TR]
[TD][LIST]
[*][COLOR=#FEF3C7][B]Mercury[/B] — Sleek US checking[/COLOR]
[*][B]Wise Business[/B] — 40+ currencies
[/LIST][/TD]
[TD][LIST]
[*][B]Stripe[/B] — Cards & Apple Pay
[/LIST][/TD]
[/TR]
[/TABLE]`;
    const [t] = bbcodeToBlocks(bb);
    expect(t).toMatchObject({ type: "comparison", style: "plain", headTag: "th" });
    expect(t.headers[0]).toBe("[COLOR=#2DD4BF][B]GLOBAL NEO-BANKING STACK[/B][/COLOR]");
    expect(t.rows[0][0]).toContain("[*][COLOR=#FEF3C7][B]Mercury[/B]");
    const acc = normalizeAccount(freshState().accounts[0], 0);
    const out = compileBlock(t, makeCtx(acc, false));
    expect(out).toContain("[TH][COLOR=#2DD4BF][B]GLOBAL NEO-BANKING STACK[/B][/COLOR][/TH]".replace(/TH\]/g, "th]"));
    expect(out).toContain("[*][B]Stripe[/B] — Cards & Apple Pay");
    expect(bbcodeToBlocks(out)[0]).toMatchObject({ type: "comparison", headers: t.headers, rows: t.rows }); // stable round trip
  });
});

describe("spoilers with images", () => {
  it("moves image lines into the spoiler's image list", async () => {
    const { bbcodeToBlocks } = await import("../src/lib/bbimport.js");
    const [sp] = bbcodeToBlocks('[SPOILER="Proof"]\nOur results:\n[CENTER][IMG]https://i.imgur.com/a.png[/IMG][/CENTER]\n\n[IMG]https://i.imgur.com/b.png[/IMG]\n[/SPOILER]');
    expect(sp.type).toBe("spoiler");
    expect(sp.content).toBe("Our results:");
    expect(sp.items.map(i => i.url)).toEqual(["https://i.imgur.com/a.png", "https://i.imgur.com/b.png"]);
    expect(sp.imagePos).toBe("below");
  });
  it("keeps images that sit inside the text", async () => {
    const { spoilerParts } = await import("../src/lib/bbimport.js");
    const p = spoilerParts("Before [IMG]https://x.com/a.png[/IMG] after\nmore text");
    expect(p.items).toBeUndefined();
    const top = spoilerParts("[IMG]https://x.com/a.png[/IMG]\nText after");
    expect(top.imagePos).toBe("above");
    expect(top.content).toBe("Text after");
  });
});

describe("pasted gradient headings", () => {
  it("keeps the pasted gradient's own colours", async () => {
    const { bbcodeToBlocks } = await import("../src/lib/bbimport.js");
    const { compileBlock, makeCtx, freshState, gradientBB } = await import("../src/lib/core.js");
    const src = `[CENTER][SIZE=7][B]${gradientBB("Telegram Ads Accounts", ["#FF0000", "#00FF00", "#0000FF"])}[/B][/SIZE][/CENTER]`;
    const [h] = bbcodeToBlocks(src);
    expect(h.type).toBe("heading");
    expect(h.gradient).toBe(true);
    expect(h.gradientColors).toEqual(["#FF0000", h.gradientColors[1], "#0000FF"]);
    const out = compileBlock(h, makeCtx(freshState().accounts[0], false));
    expect(out).toContain("[COLOR=#FF0000]T[/COLOR]");
    expect(out).toContain("[COLOR=#0000FF]s[/COLOR]");
  });
  it("uses your chosen colours, or the account's when none are set", async () => {
    const { headingGradient, freshState } = await import("../src/lib/core.js");
    const t = freshState().accounts[0].theme;
    expect(headingGradient({ gradientColors: [] }, t)).toEqual([t.primary, t.secondary, t.accent]);
    expect(headingGradient({ gradientColors: ["#000000", "#FFFFFF"] }, t)).toHaveLength(3);
    expect(headingGradient({ gradientColors: ["accent", "#123456", "primary"] }, t)).toEqual([t.accent, "#123456", t.primary]);
  });
});

describe("spoiler position", () => {
  it("wraps the spoiler to move its button, and keeps the inside text where you set it", async () => {
    const { normalizeBlock, compileBlock, makeCtx, freshState } = await import("../src/lib/core.js");
    const ctx = makeCtx(freshState().accounts[0], false);
    const sp = extra => compileBlock(normalizeBlock({ id: "s", type: "spoiler", title: "FAQ", content: "Answer text", ...extra }), ctx);
    expect(sp({})).toBe('[SPOILER="FAQ"]\nAnswer text\n[/SPOILER]');
    expect(sp({ align: "CENTER" })).toBe('[CENTER][SPOILER="FAQ"]\nAnswer text\n[/SPOILER][/CENTER]');
    expect(sp({ align: "CENTER", textAlign: "LEFT" })).toBe('[CENTER][SPOILER="FAQ"]\n[LEFT]Answer text[/LEFT]\n[/SPOILER][/CENTER]');
    expect(sp({ align: "RIGHT", textAlign: "RIGHT" })).toBe('[RIGHT][SPOILER="FAQ"]\nAnswer text\n[/SPOILER][/RIGHT]');
    expect(sp({ align: "LEFT", textAlign: "CENTER" })).toBe('[SPOILER="FAQ"]\n[CENTER]Answer text[/CENTER]\n[/SPOILER]');
    const faq = compileBlock(normalizeBlock({ id: "f", type: "faq", title: "", layout: "spoilers", align: "CENTER", items: [{ q: "Q1", a: "A1" }, { q: "Q2", a: "A2" }] }), ctx);
    expect(faq).toBe('[CENTER][SPOILER="Q1"]\nA1\n[/SPOILER]\n[SPOILER="Q2"]\nA2\n[/SPOILER][/CENTER]');
  });
  it("reads the position back from pasted BBCode", async () => {
    const { bbcodeToBlocks } = await import("../src/lib/bbimport.js");
    const [a] = bbcodeToBlocks('[CENTER][SPOILER="FAQ"][LEFT]Answer text[/LEFT][/SPOILER][/CENTER]');
    expect([a.type, a.align, a.textAlign, a.content]).toEqual(["spoiler", "CENTER", "LEFT", "Answer text"]);
    const [b] = bbcodeToBlocks('[RIGHT][SPOILER="X"]Hi[/SPOILER][/RIGHT]');
    expect([b.align, b.textAlign]).toEqual(["RIGHT", ""]);
  });
});

describe("heading styles", () => {
  it("outputs bold / italic / underline / caps and reads them back from pasted BBCode", async () => {
    const { normalizeBlock, compileBlock, makeCtx, freshState } = await import("../src/lib/core.js");
    const { bbcodeToBlocks } = await import("../src/lib/bbimport.js");
    const ctx = makeCtx(freshState().accounts[0], false);
    const h = extra => compileBlock(normalizeBlock({ id: "h", type: "heading", kicker: "", title: "Fast Ads", gradient: false, color: "#FF0000", ...extra }), ctx);
    expect(h({})).toContain("[B][COLOR=#FF0000]Fast Ads[/COLOR][/B]");            // old headings stay bold
    expect(h({ bold: false, italic: true, underline: true, upper: true, size: "6", font: "Tahoma" }))
      .toContain("[FONT=Tahoma][SIZE=6][I][U][COLOR=#FF0000]FAST ADS[/COLOR][/U][/I][/SIZE][/FONT]");
    const [p] = bbcodeToBlocks("[CENTER][FONT=Courier New][SIZE=6][B][I]Big Title[/I][/B][/SIZE][/FONT][/CENTER]");
    expect([p.type, p.font, p.size, p.bold, p.italic, p.underline]).toEqual(["heading", "Courier New", "6", true, true, false]);
  });
});

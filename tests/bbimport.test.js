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

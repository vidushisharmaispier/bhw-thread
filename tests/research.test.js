import { describe, it, expect } from "vitest";
import { parseCompetitorUrl, copyOverlaps, parsePastedCapture, blockPlainText } from "../src/lib/research.js";

describe("competitor URLs", () => {
  it("normalizes BHW threads so duplicates are caught", () => {
    const a = parseCompetitorUrl("https://www.blackhatworld.com/seo/some-thread.1721158/");
    const b = parseCompetitorUrl("blackhatworld.com/seo/some-thread-renamed.1721158/page-3");
    expect(a.ok && b.ok).toBe(true);
    expect(a.normalized).toBe(b.normalized);
  });
  it("rejects invalid links and non-thread BHW pages", () => {
    expect(parseCompetitorUrl("not a url").ok).toBe(false);
    expect(parseCompetitorUrl("https://www.blackhatworld.com/forums/hire-a-freelancer.76/").ok).toBe(false);
  });
  it("accepts other sites (for later adapters)", () => {
    const r = parseCompetitorUrl("https://example-forum.com/t/thread-1");
    expect(r).toMatchObject({ ok: true, site: "other" });
  });
});

describe("copy check", () => {
  it("flags 8+ word phrases shared with the competitor", () => {
    const hits = copyOverlaps("Our team delivers premium telegram ads accounts that are fully verified and ready to use today", ["premium telegram ads accounts that are fully verified and ready to use with bonus"]);
    expect(hits[0]).toBe("premium telegram ads accounts that are fully verified and ready to use");
  });
  it("passes original text", () => {
    expect(copyOverlaps("Rent a Telegram Ads account monthly for $89", ["Buy aged accounts in bulk with fast delivery and full warranty"])).toEqual([]);
  });
  it("reads text from sections but ignores image data", () => {
    expect(blockPlainText({ type: "heading", title: "Hello", localData: "data:image/png;base64,AAAA" })).toBe("Hello");
  });
});

describe("pasted captures", () => {
  it("accepts the bookmark JSON and plain text", () => {
    expect(parsePastedCapture('{"type":"bhw-capture","title":"T","text":"x"}').title).toBe("T");
    expect(parsePastedCapture("[B]Hello[/B] [IMG]x[/IMG]").format).toBe("bbcode");
    expect(parsePastedCapture("just text").text).toBe("just text");
  });
});

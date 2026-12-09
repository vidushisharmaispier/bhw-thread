import { describe, it, expect } from "vitest";
import { collectLibrary, filterLibrary } from "../src/lib/imageLibrary.js";

const rows = [
  { id: "1", url: "https://cdn.x/a.png", kind: "banner", account_slot: 1, created_at: "2026-12-05T10:00:00Z" },
  { id: "2", url: "https://cdn.x/up.jpg", kind: "upload", account_slot: 4, created_at: "2026-12-06T10:00:00Z" }
];
const library = [{ id: "t1", title: "Telegram Ads thread", accountSlot: 1, updatedAt: "2026-12-04T10:00:00Z", blocks: [
  { type: "image", url: "https://cdn.x/a.png?v=2", gen: { kind: "banner" } },            // same image as row 1
  { type: "gallery", items: [{ url: "https://imgur.com/proof.png" }, { localData: "data:image/png;base64,xx", url: "" }] },
  { type: "service", image: { url: "https://cdn.x/svc.png" } },
  { type: "image", url: "https://REPLACE-WITH-HOSTED-URL/image-1.png" }
] }];

describe("image library", () => {
  const all = collectLibrary({ dbRows: rows, library, acc: { slot: 4, blocks: [{ type: "image", url: "https://cdn.x/now.webp" }] } });
  it("merges database images, saved-thread images and the open thread, without duplicates", () => {
    expect(all.map(i => i.url).sort()).toEqual(["https://cdn.x/a.png", "https://cdn.x/now.webp", "https://cdn.x/svc.png", "https://cdn.x/up.jpg", "https://imgur.com/proof.png"].sort());
    expect(all.find(i => i.url === "https://cdn.x/a.png")).toMatchObject({ kind: "graphic", graphic: "banner", from: ["Telegram Ads thread"] });
  });
  it("skips images that only exist in the browser and export placeholders", () => {
    expect(all.some(i => /^data:|REPLACE/.test(i.url))).toBe(false);
  });
  it("filters by account, type and search", () => {
    expect(filterLibrary(all, { accountSlot: 1, scope: "account" }).map(i => i.url)).not.toContain("https://cdn.x/up.jpg");
    expect(filterLibrary(all, { accountSlot: 1, scope: "all", type: "graphic" }).map(i => i.url)).toEqual(["https://cdn.x/a.png"]);
    expect(filterLibrary(all, { scope: "all", q: "telegram" }).length).toBe(3);
  });
});

describe("removing images from the library", () => {
  it("hides removed URLs from every source", async () => {
    const { collectLibrary } = await import("../src/lib/imageLibrary.js");
    const url = "https://x.supabase.co/storage/v1/object/public/bhw-images/a.png";
    const dbRows = [
      { id: 1, kind: "banner", url, account_slot: 1, created_at: "2026-12-01" },
      { id: 2, kind: "hidden", url: url + "?v=2", created_at: "2026-12-02" }
    ];
    const library = [{ title: "T", accountSlot: 1, updatedAt: "2026-12-01", blocks: [{ type: "image", url }, { type: "image", url: "https://i.imgur.com/keep.png" }] }];
    const items = collectLibrary({ dbRows, library });
    expect(items.map(i => i.url)).toEqual(["https://i.imgur.com/keep.png"]);
  });
});

describe("filtering images by thread or id", () => {
  it("shows only the images used in one thread, from a link, an id or the open thread", async () => {
    const { collectLibrary, filterLibrary, threadIdFrom } = await import("../src/lib/imageLibrary.js");
    const u = n => `https://i.imgur.com/${n}.png`;
    const library = [
      { id: "t_aaa111", title: "Reddit", accountSlot: 1, updatedAt: "2026-12-02", blocks: [{ type: "image", url: u("a") }, { type: "spoiler", items: [{ url: u("s") }] }] },
      { id: "t_bbb222", title: "Telegram", accountSlot: 2, updatedAt: "2026-12-01", blocks: [{ type: "image", url: u("b") }, { type: "image", url: u("a") }] }
    ];
    const dbRows = [{ id: "9f1c2e7a-0000-4000-8000-000000000001", kind: "banner", url: u("g"), account_slot: 1, created_at: "2026-12-03" }];
    const all = collectLibrary({ dbRows, library, acc: { slot: 1, currentLibId: "t_aaa111", blocks: [] } });
    const urls = list => list.map(i => i.url.slice(-5)).sort();
    expect(urls(filterLibrary(all, { threadId: "t_aaa111" }))).toEqual(["a.png", "s.png"]);           // spoiler images count too
    expect(urls(filterLibrary(all, { threadId: "t_bbb222", accountSlot: 1, scope: "account" }))).toEqual(["a.png", "b.png"]); // other account's thread
    expect(threadIdFrom("http://localhost:5173/thread/t_bbb222")).toBe("t_bbb222");
    expect(threadIdFrom("t_aaa111")).toBe("t_aaa111");
    expect(threadIdFrom("telegram")).toBe("");
    expect(urls(filterLibrary(all, { scope: "all", q: "9f1c2e7a" }))).toEqual(["g.png"]);            // image id
  });
});

describe("images inside pasted BBCode", () => {
  it("finds images in Custom BBCode and text sections", async () => {
    const { collectLibrary, filterLibrary } = await import("../src/lib/imageLibrary.js");
    const library = [{ id: "t_custom01", title: "Pasted", accountSlot: 3, updatedAt: "2026-12-09", blocks: [
      { type: "custom", bbcode: '[CENTER][IMG width="600px"]https://i.imgur.com/big.png[/IMG][/CENTER]\n[URL=https://x.com][IMG]https://i.imgur.com/linked.png[/IMG][/URL]' },
      { type: "paragraph", text: "See [IMG]https://i.imgur.com/inline.png[/IMG] here" }
    ] }];
    const all = collectLibrary({ library });
    expect(filterLibrary(all, { threadId: "t_custom01" }).map(i => i.url.split("/").pop()).sort()).toEqual(["big.png", "inline.png", "linked.png"]);
  });
});
describe("preview images", () => {
  it("keeps the broken-image message hidden inside the image, even with emoji images on", async () => {
    const { renderBBCode } = await import("../src/lib/core.js");
    const html = renderBBCode("[IMG]https://i.imgur.com/a.png[/IMG] ⚡");
    const tag = html.match(/<img src="https:\/\/i\.imgur\.com\/a\.png"[^]*?\/>/)[0];
    expect(tag).toContain("Image could not load");     // the message is still inside the image's onerror
    expect(html.split(tag)[1]).not.toContain("could not load"); // and nothing of it leaks after the image
    expect(html).toContain('class="bb-emoji"');         // the ⚡ in the text still becomes a BHW emoji
  });
});

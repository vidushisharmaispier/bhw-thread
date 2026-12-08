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

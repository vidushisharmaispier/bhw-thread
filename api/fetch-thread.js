import { parse } from "node-html-parser";
import { handler, httpError } from "./_lib/ai.js";

// POST { url } -> { title, html, text, images, metrics } or { needsCapture: true, reason }
// BlackHatWorld is behind Cloudflare, so this often returns needsCapture; the browser capture button handles those.
export default handler(async ({ url }) => {
  if (!/^https?:\/\//i.test(url || "")) throw httpError(400, "Invalid URL");
  let res;
  try {
    res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36", Accept: "text/html" }, redirect: "follow" });
  } catch (e) { return { needsCapture: true, reason: "The site couldn't be reached from the server" }; }
  const html = await res.text();
  if (res.status === 403 || res.status === 503 || /Just a moment|cf-chl|challenge-platform|Performing security verification/i.test(html.slice(0, 5000))) {
    return { needsCapture: true, reason: "The site's bot protection (Cloudflare) blocked the server" };
  }
  if (!res.ok) return { needsCapture: true, reason: `The site answered with HTTP ${res.status}` };
  return extractXenForo(html, url);
});

export function extractXenForo(html, url) {
  const root = parse(html);
  const title = (root.querySelector("h1.p-title-value")?.text || root.querySelector("title")?.text || "").trim();
  const first = root.querySelector("article.message .bbWrapper") || root.querySelector(".bbWrapper");
  if (!first) return { needsCapture: true, reason: "Couldn't find the first post on that page (it may need a login)" };
  const images = first.querySelectorAll("img").map(i => ({ src: i.getAttribute("data-src") || i.getAttribute("src") || "", width: Number(i.getAttribute("width")) || null, height: Number(i.getAttribute("height")) || null })).filter(i => i.src);
  const postHtml = first.innerHTML.replace(/\s+/g, " ").slice(0, 60000);
  return {
    url, title, html: postHtml, text: first.text.replace(/\n{3,}/g, "\n\n").trim().slice(0, 30000), images,
    metrics: { images: images.length, tables: first.querySelectorAll("table").length, spoilers: first.querySelectorAll(".bbCodeSpoiler").length, quotes: first.querySelectorAll("blockquote").length, links: first.querySelectorAll("a").length }
  };
}

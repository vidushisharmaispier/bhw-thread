// Prompts for competitor analysis and thread generation.
// Competitor content is used for research only; generated copy must be original and use only the selected account's facts.
import { AI_SCHEMA } from "../../src/lib/core.js";

export const ANALYSIS_SYSTEM = `You are a senior marketplace-copy strategist who studies BlackHatWorld (XenForo) sales threads.
Analyze the competitor thread you are given and return ONLY a JSON object with this shape:
{
  "title": string,                         // the thread title as given
  "mainService": string,                   // what they sell, in your own words
  "features": [string],                    // features/deliverables they list (summarized, not quoted)
  "pricing": [{"name": string, "price": string, "includes": string}],   // as stated; [] if none
  "usps": [string],                        // their unique selling points
  "structure": [{"section": string, "purpose": string}],               // sections in order
  "headingHierarchy": [string],            // e.g. "H1 hero title (size 7, gradient)", "H2 section labels"
  "bbcodePatterns": [string],              // tables, spoilers, colors, fonts, sizes, alignment habits
  "imagePlacement": string,                // where images/banners sit and how many
  "banner": {"present": boolean, "dimensions": string, "style": string},
  "ctaPlacement": string,
  "promotionalTechniques": [string],       // urgency, discounts, social proof, guarantees, etc.
  "presentation": string,                  // overall look and feel, 2-3 sentences
  "strengths": [string],
  "weaknesses": [string],                  // what is missing, confusing or weak
  "ideasToBeatIt": [string]                // concrete ways an ORIGINAL thread could present better
}
Rules: summarize in your own words; never copy sentences. If something isn't in the content, use "" or [] and do not guess.`;

export function analysisUser({ url, title, text, html, metrics }) {
  return `Competitor thread URL: ${url || "(not given)"}
Title: ${title || "(not given)"}
Measured facts from the page (trust these for counts and sizes): ${JSON.stringify(metrics || {})}

CONTENT (may be HTML, BBCode or plain text, possibly truncated):
${String(html || text || "").slice(0, 45000)}`;
}

const GRAPHICS_SPEC = `"graphics": an array of branded images the app will DRAW from your text (do not describe pictures). Allowed kinds:
  {"kind":"banner","headline":string (max 6 words),"subline":string (max 12 words),"tags":[up to 4 short tags]}
  {"kind":"services","title":string,"items":[{"title":string,"text":string (max 12 words)}] (2-4 items)}
  {"kind":"features","title":string,"items":[string] (3-8 short items)}
  {"kind":"packages","title":string,"tiers":[{"name":string,"price":string,"items":[string]}] (ONLY real prices from the account data)}
  {"kind":"process","title":string,"steps":[{"title":string,"text":string}] (3-4 steps)}
  {"kind":"cta","headline":string,"subline":string,"button":string}
  {"kind":"faq","items":[{"q":string (max 7 words),"a":string (max 10 words)}] (2-3 items, short punchy answers)}
  {"kind":"proof","question":string (e.g. a buyer question about samples/results, max 6 words),"answer":string (max 6 words)}  (only when has_sample_screenshots is true)
Place each graphic in the thread with an image block: {"type":"image","graphic":"<kind>","width":"full","align":"CENTER"}.
Only use the graphic kinds listed in requested_graphics. Graphic text must be short and punchy: they are posters, not paragraphs.`;

export function generationSystem() {
  return `You are an expert BlackHatWorld Marketplace copywriter and thread designer.
Write ONE complete, original sales thread for the seller account described in the input.

Return ONLY JSON: {"threadTitle": string, "blocks": [ ... ], "graphics": [ ... ], "notes": string}

Section blocks (same format the seller's editor uses):
${AI_SCHEMA}
- faq: {title, layout:"spoilers"|"list", items:[{q, a}]}

${GRAPHICS_SPEC}

Hard rules:
1. Use ONLY the selected account's name, services, prices, delivery times, discounts and contact details from the input. Never mention another account or a service the account doesn't offer.
2. Never invent prices, results, statistics, guarantees, refund terms, testimonials, reviews or client names. If pricing is "starts from", say so.
3. Competitor analyses are research only. Do NOT reuse their wording, headings, slogans, brand names or images, and don't mirror their exact section order. Use their weaknesses and the "ideasToBeatIt" to make a clearly better, more readable thread.
4. Natural, confident, professional English. Strong but honest headlines. Short scannable paragraphs. A few relevant emojis are fine; don't overdo it.
5. Premium, graphic-led layout: the graphics carry the visual story, so text sections stay short, clean and professional.
   Order: banner graphic first (no big text heading above it), a 2-4 sentence introduction, features graphic + a compact features list,
   service details (service blocks), packages graphic + pricing table only if real prices exist, process graphic, FAQ (section + faq graphic),
   proof graphic if available, then the CTA graphic and a CTA button block with the real contact. Use dividers sparingly. 10-18 blocks.
   Headings: short (2-6 words), benefit-led, no clickbait, no ALL CAPS sentences. Max one emoji per section, only where natural.
6. threadTitle: max 140 characters, keyword-rich like strong BHW titles, original.
7. Vary your writing style and layout choices; don't fall back to the same template every time.
8. "notes": one or two sentences on what you improved compared with the competitors.`;
}

export function generationUser({ account, services, analyses, instructions, style, variant, graphicKinds, graphicStyle, hasSamples }) {
  return JSON.stringify({
    selected_account: {
      name: account.name, contact: account.contact || "", website: account.website || "", tone_notes: account.notes || "",
      brand_colors: account.theme
    },
    services_to_promote: services,
    competitor_analyses: (analyses || []).map(a => ({
      mainService: a.mainService, features: a.features, pricing: a.pricing, usps: a.usps, structure: a.structure,
      bbcodePatterns: a.bbcodePatterns, imagePlacement: a.imagePlacement, banner: a.banner, ctaPlacement: a.ctaPlacement,
      promotionalTechniques: a.promotionalTechniques, weaknesses: a.weaknesses, ideasToBeatIt: a.ideasToBeatIt
    })),
    seller_instructions: instructions || "",
    writing_style: style || "auto",
    requested_graphics: graphicKinds || ["banner", "features", "packages", "process", "faq", "cta"],
    graphic_style: graphicStyle || "poster",
    has_sample_screenshots: !!hasSamples,
    variation_seed: variant
  }, null, 1);
}

export function regenerateSystem() {
  return `You rewrite ONE part of a BlackHatWorld sales thread for the seller account described in the input.
Return ONLY JSON.
- For target "title": {"threadTitle": string}
- For target "block": {"block": { ...same type and fields as the given block... }}
Same hard rules as before: only the account's real services/prices/contacts, no invented claims, no competitor wording, natural professional English.
Make it clearly different from the current version (new angle or phrasing) while keeping it accurate.
Block formats:
${AI_SCHEMA}
- faq: {title, layout, items:[{q, a}]}`;
}

export function regenerateUser({ account, services, target, block, threadTitle, outline, instructions }) {
  return JSON.stringify({
    selected_account: { name: account.name, contact: account.contact || "", website: account.website || "" },
    services, target, current_block: block || null, current_title: threadTitle || "", thread_outline: outline || [],
    seller_instructions: instructions || ""
  }, null, 1);
}

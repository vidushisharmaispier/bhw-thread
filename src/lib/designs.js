// Thread "designs": a section order for the AI plus a visual style applied to the result.
// Each generation picks a different one (not one of the last two used for that account), so threads don't all look alike.
// Shared by the browser (pipeline) and the server (prompts).

export const DESIGNS = {
  poster: {
    label: "Poster story",
    order: "banner graphic first → 2-4 sentence introduction → features graphic + a compact features list → one service block per service → packages graphic + pricing table (only if real prices) → process graphic → FAQ section + faq graphic → proof graphic if available → CTA graphic + CTA button",
    visual: { divider: "prism", cta: "block", headingAlign: "CENTER", gradient: true, headingFont: "Georgia", features: "grid", pricing: "columns", faq: "spoilers", highlight: "box", look: "brand" }
  },
  pricingFirst: {
    label: "Price-first",
    order: "banner graphic → one-line hook in a highlight box → pricing table straight away + packages graphic (if no real prices, a highlight box saying how pricing works) → 'Why order here' as a numbered features list → features graphic → process graphic → FAQ as a plain Q&A list → CTA graphic + CTA button",
    visual: { divider: "bar", cta: "bracket", headingAlign: "LEFT", gradient: false, headingFont: "Trebuchet MS", features: "numbered", pricing: "stacked", faq: "list", highlight: "banner", look: "dark" }
  },
  problemSolution: {
    label: "Problem → solution",
    order: "a strong heading first (no graphic above it) → short paragraph naming the problem buyers have → highlight box with how this service solves it → banner graphic → one service block per service → features graphic + spec-style features list → process graphic → packages graphic + pricing (only if real prices) → FAQ in click-to-open spoilers + faq graphic → CTA graphic + CTA button",
    visual: { divider: "diamond", cta: "arrow", headingAlign: "CENTER", gradient: true, headingFont: "Book Antiqua", features: "spec", pricing: "columns", faq: "spoilers", highlight: "box", look: "swap" }
  },
  minimal: {
    label: "Clean & minimal",
    order: "banner graphic → a quote block with a one-sentence promise → short intro paragraph → features as a clean list → pricing table (only if real prices) + packages graphic → process graphic → one spoiler 'Full details & terms' with delivery and ordering details from the account data → FAQ list + faq graphic → CTA button (CTA graphic last). Fewer, calmer sections; no emojis in headings",
    visual: { divider: "dots", cta: "pill", headingAlign: "LEFT", gradient: false, headingFont: "Verdana", features: "list", pricing: "stacked", faq: "list", highlight: "quote", look: "ink" }
  },
  catalogue: {
    label: "Service catalogue",
    order: "banner graphic → 1-2 sentence intro → services graphic → each service as its own service block with a divider between them → packages graphic + pricing table (only if real prices) → features graphic + grid features list → process graphic → FAQ spoilers + faq graphic → CTA graphic + CTA button",
    visual: { divider: "sparkle", cta: "table", headingAlign: "CENTER", gradient: true, headingFont: "Tahoma", features: "grid", pricing: "columns", faq: "spoilers", highlight: "box", look: "brand" }
  },
  faqLed: {
    label: "Questions first",
    order: "banner graphic → 2 sentence intro → 'Questions buyers ask first' FAQ as a Q&A list + faq graphic → features graphic + numbered features list → process graphic → packages graphic + pricing (only if real prices) → proof graphic if available → highlight box with how to order → CTA graphic + CTA button",
    visual: { divider: "wave", cta: "block", headingAlign: "CENTER", gradient: false, headingFont: "Georgia", features: "numbered", pricing: "columns", faq: "list", highlight: "banner", look: "dark" }
  }
};

export const DESIGN_KEYS = Object.keys(DESIGNS);

const HISTORY_KEY = "bhw.designHistory";
function readHistory() { try { return JSON.parse(localStorage.getItem(HISTORY_KEY) || "{}") || {}; } catch { return {}; } }

// Pick a design for this account that wasn't one of the last two it used. `choice` = a key, or "auto".
export function pickDesign(accountId, choice = "auto", rand = Math.random) {
  if (choice && DESIGNS[choice]) return choice;
  const recent = (readHistory()[accountId] || []).slice(-2);
  const pool = DESIGN_KEYS.filter(k => !recent.includes(k));
  return (pool.length ? pool : DESIGN_KEYS)[Math.floor(rand() * (pool.length || DESIGN_KEYS.length))];
}

export function rememberDesign(accountId, key) {
  try {
    const h = readHistory();
    h[accountId] = [...(h[accountId] || []).filter(k => k !== key), key].slice(-4);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(h));
  } catch {}
}

// Apply a design's visual style to generated sections (the AI chooses words and order; this sets the look).
export function applyDesign(blocks, key) {
  const v = DESIGNS[key]?.visual;
  if (!v) return blocks;
  let firstHeading = true;
  return blocks.map(b => {
    switch (b.type) {
      case "heading": {
        const out = { ...b, align: v.headingAlign, gradient: firstHeading ? v.gradient : false, font: v.headingFont };
        if (!firstHeading && (!b.size || b.size === "7")) out.size = "6";
        firstHeading = false;
        return out;
      }
      case "divider": return { ...b, style: v.divider };
      case "cta": return { ...b, style: v.cta };
      case "features": return { ...b, layout: v.features };
      case "pricing": return { ...b, layout: v.pricing };
      case "faq": return { ...b, layout: v.faq };
      case "highlight": return { ...b, variant: v.highlight };
      default: return b;
    }
  });
}

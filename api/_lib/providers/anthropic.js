// Anthropic Claude (paid). Only used when AI_PROVIDER=anthropic.
export const id = "anthropic";
export const keyEnv = "ANTHROPIC_API_KEY";
export const defaultModel = "claude-sonnet-5-5";
export const label = "Anthropic Claude";

export async function generate({ key, model, system, user, maxTokens, temperature }) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model, max_tokens: maxTokens, temperature, system, messages: [{ role: "user", content: user }] })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data?.error?.message || `request failed`), { status: res.status, providerBody: data });
  return (data.content || []).filter(c => c.type === "text").map(c => c.text).join("");
}

export function classifyError(e) {
  if (!e?.status) return null;
  if (e.status === 429) return { status: 429, code: "rate_limited", message: `Claude rate limit: ${e.message}` };
  if (e.status === 529 || e.status >= 500) return { status: 503, code: "overloaded", retryable: true, message: "Claude is temporarily overloaded. Please try again" };
  return { status: e.status === 401 ? 401 : 502, code: "provider_error", message: `Claude error (${e.status}): ${e.message}` };
}

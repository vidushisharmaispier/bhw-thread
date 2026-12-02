// OpenAI (paid). Only used when AI_PROVIDER=openai.
export const id = "openai";
export const keyEnv = "OPENAI_API_KEY";
export const defaultModel = "gpt-4o";
export const label = "OpenAI";

export async function generate({ key, model, system, user, maxTokens, temperature }) {
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model, temperature, max_tokens: maxTokens, response_format: { type: "json_object" }, messages: [{ role: "system", content: system }, { role: "user", content: user }] })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data?.error?.message || "request failed"), { status: res.status, providerBody: data });
  return data.choices?.[0]?.message?.content || "";
}

export function classifyError(e) {
  if (!e?.status) return null;
  if (e.status === 429) return { status: 429, code: /quota/i.test(e.message) ? "quota_exhausted" : "rate_limited", message: `OpenAI limit: ${e.message}` };
  if (e.status >= 500) return { status: 503, code: "overloaded", retryable: true, message: "OpenAI is temporarily unavailable. Please try again" };
  return { status: e.status === 401 ? 401 : 502, code: "provider_error", message: `OpenAI error (${e.status}): ${e.message}` };
}

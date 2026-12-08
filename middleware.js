// Vercel Routing Middleware: runs before every page, file and /api request on the Vercel site.
// Two independent locks, each switched on by its own setting in Vercel → Settings → Environment Variables:
//  1. ALLOWED_IPS                    only your proxy's IP gets in; others see "proxy didn't match"
//  2. AUTH_USERNAME + AUTH_PASSWORD  a sign-in page; signing in sets a cookie for AUTH_DAYS (default 30)
// On your PC (npm run dev) only the sign-in runs, and only when AUTH_USERNAME/AUTH_PASSWORD are in .env.
import { parseAllowList, ipAllowed, clientIp } from "./api/_lib/ipAllow.js";
import {
  authConfigured, checkCredentials, makeToken, verifyToken, readCookie, safeNext, sessionCookie, clearCookie
} from "./api/_lib/auth.js";

export const config = { matcher: "/:path*", runtime: "nodejs" };

const PROXY_MESSAGE = "Oops, something went wrong — proxy didn't match.";
const NO_STORE = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };

const STYLE = `
  html,body{height:100%;margin:0}
  body{display:flex;align-items:center;justify-content:center;background:#0f1115;color:#e7e9ee;
       font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;padding:24px}
  main{text-align:center}
  h1{font-size:26px;margin:0 0 6px;font-weight:650}
  p{margin:0;color:#9aa1ad}
  form{width:min(340px,100%);text-align:left;background:#171a21;border:1px solid #262b36;border-radius:14px;padding:26px}
  form h1{font-size:20px;margin:0 0 4px}
  form p{font-size:14px;margin:0 0 18px}
  label{display:block;font-size:13px;color:#b8bfcb;margin:0 0 6px}
  input{width:100%;box-sizing:border-box;background:#0f1115;border:1px solid #2c3240;border-radius:9px;color:#e7e9ee;
        font:inherit;padding:10px 12px;margin:0 0 14px;outline:none}
  input:focus{border-color:#6d8cff;box-shadow:0 0 0 3px rgba(109,140,255,.18)}
  .go{width:100%;border:0;border-radius:9px;background:#6d8cff;color:#fff;font:inherit;font-weight:600;padding:11px;cursor:pointer}
  .go:hover{background:#5b7bf0}
  .pw{position:relative}
  .pw input{padding-right:44px}
  .eye{position:absolute;right:4px;top:4px;width:36px;height:36px;display:grid;place-items:center;border:0;border-radius:7px;
       background:transparent;color:#9aa1ad;cursor:pointer;padding:0}
  .eye:hover{color:#e7e9ee;background:#1f2430}
  .eye:focus-visible{outline:2px solid #6d8cff;outline-offset:1px}
  .err{background:rgba(255,92,92,.1);border:1px solid rgba(255,92,92,.35);color:#ffb3b3;border-radius:9px;
       font-size:14px;padding:9px 12px;margin:0 0 14px}`;

const page = (title, body) => `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>${title}</title><style>${STYLE}</style></head>
<body>${body}</body></html>`;

const EYE = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 19c-6.5 0-10-7-10-7a18.5 18.5 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c6.5 0 10 7 10 7a18.5 18.5 0 0 1-2.16 3.19"/><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/><path d="M1 1l22 22"/></svg>';

const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const PROXY_PAGE = page("Something went wrong", `<main><h1>Oops, something went wrong</h1><p>Proxy didn't match.</p></main>`);

const loginPage = (next, error) => page("Sign in · BHW Thread Builder", `
<form method="post" action="/__auth/login" autocomplete="on">
  <h1>BHW Thread Builder</h1>
  <p>Sign in to continue.</p>
  ${error ? `<div class="err" role="alert">${esc(error)}</div>` : ""}
  <input type="hidden" name="next" value="${esc(next)}">
  <label for="u">Username</label>
  <input id="u" name="username" autocomplete="username" autocapitalize="off" spellcheck="false" required autofocus>
  <label for="p">Password</label>
  <div class="pw">
    <input id="p" name="password" type="password" autocomplete="current-password" required>
    <button type="button" class="eye" id="eye" aria-label="Show password" aria-pressed="false" title="Show password">${EYE}</button>
  </div>
  <button type="submit" class="go">Sign in</button>
</form>
<script>
  (function () {
    var b = document.getElementById("eye"), p = document.getElementById("p");
    b.addEventListener("click", function () {
      var show = p.type === "password";
      p.type = show ? "text" : "password";
      b.innerHTML = show ? ${JSON.stringify(EYE_OFF)} : ${JSON.stringify(EYE)};
      b.setAttribute("aria-pressed", String(show));
      b.setAttribute("aria-label", show ? "Hide password" : "Show password");
      b.title = show ? "Hide password" : "Show password";
      p.focus();
    });
  })();
</script>`);

const html = (body, status, extra = {}) =>
  new Response(body, { status, headers: { "Content-Type": "text/html; charset=utf-8", ...NO_STORE, ...extra } });
const json = (obj, status) =>
  new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json; charset=utf-8", ...NO_STORE } });
const redirect = (to, extra = {}) => new Response(null, { status: 303, headers: { Location: to, ...NO_STORE, ...extra } });
const sleep = ms => new Promise(r => setTimeout(r, ms));

export default function middleware(request) {
  return gate(request);
}

// skipProxy: used by `npm run dev` (vite.config.js), where every visitor is 127.0.0.1
export async function gate(request, { skipProxy = false } = {}) {
  const url = new URL(request.url);
  const path = url.pathname;
  const isApi = path.startsWith("/api/");
  const secure = url.protocol === "https:";

  // 1. proxy lock
  const allow = skipProxy ? [] : parseAllowList(process.env.ALLOWED_IPS);
  if (allow.length) {
    const ip = clientIp(request.headers);
    if (!ipAllowed(ip, allow)) {
      console.log(`[proxy-check] blocked ${ip || "unknown address"} ${path}`);
      return isApi ? json({ error: PROXY_MESSAGE, code: "proxy_mismatch" }, 403) : html(PROXY_PAGE, 403);
    }
  }

  // 2. username + password
  if (path === "/__auth/status") { // lets the app show who's signed in and a Sign out button
    const on = authConfigured();
    const signedIn = on && await verifyToken(readCookie(request.headers.get("cookie")));
    return json({ enabled: on, signedIn, user: signedIn ? String(process.env.AUTH_USERNAME).trim() : "" }, 200);
  }
  if (!authConfigured()) return; // sign-in is off

  if (path === "/__auth/logout") return redirect("/", { "Set-Cookie": clearCookie(secure) });

  if (path === "/__auth/login") {
    if (request.method !== "POST") return redirect("/");
    let form;
    try { form = await request.formData(); } catch { form = new FormData(); }
    const next = safeNext(form.get("next"));
    if (await checkCredentials(form.get("username"), form.get("password"))) {
      return redirect(next, { "Set-Cookie": sessionCookie(await makeToken(), process.env, secure) });
    }
    console.log(`[sign-in] failed attempt from ${clientIp(request.headers) || "unknown address"}`);
    await sleep(900); // slows down password guessing
    return html(loginPage(next, "Wrong username or password."), 401);
  }

  if (await verifyToken(readCookie(request.headers.get("cookie")))) return; // signed in: continue to the app

  if (isApi) return json({ error: "Please sign in again (refresh the page).", code: "signed_out" }, 401);
  return html(loginPage(safeNext(path + url.search), ""), 401);
}

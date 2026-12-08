# BHW Marketplace Thread Builder (React)

Build BlackHatWorld marketplace threads visually for your 4 accounts (Rebel Phantom, ZenWolf, KarmaLabs, JessiPinkme), save them to your DigitalOcean Postgres database, and export XenForo 2 BBCode.

## Run it

You need Node.js 18 or newer (https://nodejs.org).

```bash
npm install
npm run dev
```

Open the address it prints (usually http://localhost:5173).

## Database (DigitalOcean Postgres)

Threads, account branding, competitor research, the image library and the AI usage log live in the
`bhw` schema of the DigitalOcean database `telegram-channel-db`. The browser never connects to the
database: it calls the app's own `/api/db` function, and only that server function knows the password.

Set these in `.env` (for `npm run dev`) and in Vercel → Settings → Environment Variables (Production + Preview):

```
DATABASE_URL=postgresql://doadmin:PASSWORD@HOST:25060/telegram-channel-db?sslmode=require
DB_SCHEMA=bhw
```

* Never prefix these with `VITE_` (that would put them in the browser).
* If your password has `#` or `@`, write them as `%23` and `%40` in the URL.
* Run `db/digitalocean_setup.sql` once: `psql "$DATABASE_URL" -f db/digitalocean_setup.sql`.
  It only creates what's missing (for example the `ai_usage` table) and never deletes data.
* The database only accepts connections from addresses listed under **Network Access (trusted sources)** in DigitalOcean.
  Your PC's address is needed for `npm run dev`; Vercel's servers have no fixed address (see below).
* `GET /api/health?probe=1` shows whether the server can reach the database (`dbProbe`).

## Vercel → database through your droplet

The database only accepts connections from the addresses under **Network Access** in DigitalOcean, and
Vercel's addresses change all the time. So on Vercel, `/api/db` forwards each database request over HTTPS to a
small service on the **telegram-channel-db** droplet (which is on that list), and the droplet talks to Postgres.

```
Browser → Vercel /api/db ──HTTPS + secret key──▶ droplet :8787 (bhw-db service) ──▶ Postgres
```

* Install / update on the droplet (as root): `bash setup-droplet.sh` (file: `server/setup-droplet.sh`).
  It asks for the database connection string once, then prints the three Vercel settings.
* Vercel → Settings → Environment Variables: `DB_PROXY_URL`, `DB_PROXY_KEY`, `DB_PROXY_CERT` (from the script).
  `DATABASE_URL` isn't needed on Vercel any more (delete it there so the database password isn't stored on Vercel).
* The droplet certificate is pinned: Vercel only talks to a server that holds the droplet's private key.
* `npm run dev` on your PC still connects directly with `DATABASE_URL` from `.env` (when `DB_PROXY_URL` isn't set).
* After changing `api/_lib/db*.js` or `server/db-server.mjs`, run `npm run build:droplet` and re-run the script on the droplet.
* On the droplet: `systemctl status bhw-db`, logs `journalctl -u bhw-db -f`, settings `/opt/bhw-db/.env`.

## Sign-in: username + password (Vercel)

`middleware.js` shows a sign-in page before the app (and refuses `/api` calls) on the Vercel site.
Set these in Vercel → Settings → Environment Variables, then redeploy:

```
AUTH_USERNAME=yourname
AUTH_PASSWORD=a-long-password
AUTH_SECRET=<long random text>   <- signs the sign-in cookie; e.g. run: node -e "console.log(crypto.randomUUID()+crypto.randomUUID())"
# AUTH_DAYS=30                   <- how long a sign-in lasts
```

* Empty / not set = sign-in off. `npm run dev` on your PC isn't affected.
* Sign out: open `/__auth/logout`. Changing the password or `AUTH_SECRET` signs everyone out.
* Failed attempts are logged in Vercel → Logs as `[sign-in] failed attempt from <ip>`.

## Only allow your proxy (Vercel) — not used yet

`middleware.js` runs before every page, file and `/api` request on Vercel. Set this in Vercel →
Settings → Environment Variables (then redeploy):

```
ALLOWED_IPS=203.0.113.7            <- your proxy's outgoing IP; several: comma-separated; ranges: 198.51.100.0/24
```

* Visitors from those addresses use the app as normal. Everyone else gets only
  "Oops, something went wrong — Proxy didn't match." and every `/api` call returns 403, so nobody can use
  your AI quota or database from outside.
* Empty / not set = check off. `npm run dev` on your PC isn't affected.
* Blocked addresses are logged in Vercel → Logs as `[proxy-check] blocked <ip>` — useful if your proxy's IP changes.
* The proxy needs a fixed IP (or a known range). A rotating proxy with random IPs will get blocked.

## Images (Supabase Storage)

Image files are still uploaded to the public `bhw-images` bucket in Supabase, so links in threads you've
already posted keep working. Only these browser settings are needed for that:

```
VITE_SUPABASE_URL=https://urttmjivhzcqrgsuahme.supabase.co
VITE_SUPABASE_ANON_KEY=        <- ANON / publishable key (never the service_role key; the app refuses it)
VITE_SUPABASE_BUCKET=bhw-images
```

Restart `npm run dev` after changing `.env`.

## AI: competitor research + thread generator

The AI runs on **Google Gemini (free tier)** by default, through the official `@google/genai` SDK.
Keys live only in server functions (`/api`); nothing AI-related is entered or stored in the browser.

1. Get a free key at **https://aistudio.google.com/apikey** (no billing needed).
2. **Vercel → Settings → Environment Variables** (type **Secret**, no `VITE_` prefix):
   * `GEMINI_API_KEY` = your Google AI Studio key (**required**)
   * optional `AI_PROVIDER` (default `gemini`)
   * optional `AI_MODEL` (default `gemini-3.5-flash`). Google no longer gives new keys the 2.5 models. Open `/api/health?probe=1` to test the model with one real request
   * optional `GEMINI_THINKING_BUDGET` (default 1024; `0` = faster, lower quality)
   * optional `AI_DAILY_LIMIT` (default 60 AI requests per 24h across the app; `0` = off)
3. Redeploy. The Research and Generator pages show which key is missing until it's set, and show the model in use.
4. Local testing: put `GEMINI_API_KEY=...` in `.env` and run `npm run dev`; the `/api` functions run locally too.

**Free tier limits.** Google sets them per project and changes them often (check
https://aistudio.google.com/rate-limit). There is a per-minute limit and a per-day limit; the daily one resets at
**midnight Pacific time (~1:30 PM India time)**. When a limit is hit the app shows a clear banner:
* *rate limit* (per minute): it waits and retries automatically if the wait is short, otherwise asks you to wait N seconds;
* *free quota used up* (per day): it stops and tells you when it resets.
One generated thread = 1 request; analysing a competitor = 1; each rewrite / new title = 1.

**No paid fallback.** Only the provider in `AI_PROVIDER` is ever called. If its key is missing or its quota is used up,
the app shows an error; it never switches to Claude or OpenAI on its own. To use a paid provider you must set it
yourself: `AI_PROVIDER=anthropic` + `ANTHROPIC_API_KEY`, or `AI_PROVIDER=openai` + `OPENAI_API_KEY`.
Providers live in `api/_lib/providers/` (one file each), so another can be added later.

**Images cost nothing.** Thread graphics (banners, packages, FAQ posters...) are drawn in your browser on a canvas
from the AI's text, using each account's logo, mascots and colours. No image-generation API is used. Gemini's image
models (Imagen, "Nano Banana") are not on the free tier, so the app does not call them.

**Workflow:** Research → add competitor URLs → Analyze (BlackHatWorld blocks servers, so drag the
"Send to BHW Builder" button to your bookmarks bar, open the thread, click it) → Report → AI Generator →
pick account + services + reports → Generate. The thread opens in the editor with branded graphics.
In the editor: ✨ next to the title regenerates it; every section has "✨ Rewrite"; generated graphics have
"New layout" and "Edit graphic text".

Graphics are drawn in your browser from each account's logo and colors (no image-model cost) and uploaded to
the `bhw-images` bucket, so the links never expire.

**Graphic styles** (per account in Branding, or per thread in the Generator):
* **Poster** (default): textured brand-color background, heavy slanted outlined headlines, white speech-bubble cards,
  torn-paper labels, Q&A posters and sample/proof posters. Upload the account's **mascot images** (transparent PNG)
  in Branding for the full look; without them the logo is used as a badge.
* **Premium dark**: clean, glassy dark design.

Graphic kinds: banner, services, features ("What you get?"), packages (real prices only), how it works, FAQ poster,
samples/proof (uses your own screenshots uploaded in the Generator), call to action.

## Build

```bash
npm run build          # normal build -> dist/  (host it anywhere)
npm run build:single   # ONE self-contained HTML file -> dist-single/index.html (open it straight from your computer)
```

The `.env` values are baked in at build time, so rebuild after changing the key.

## Moving your work from the old single-file version

Threads you saved to the database load automatically. For anything that's only in the old file's browser storage:
old app → ⋯ → **Download backup**, then this app → ⋯ → **Restore backup**.

## Where things are

| File | What it does |
|---|---|
| `src/lib/core.js` | Data model, BBCode compiler, BHW preview renderer, branding analysis, built-in AI generator, your 4 accounts + logos |
| `src/lib/ai.js` | Quick form generator (calls `/api/quick` on the server) |
| `src/lib/supabase.js` | Database calls (through `/api/db`) + image uploads (Supabase Storage) |
| `src/lib/storage.js` | Browser storage (IndexedDB) so work survives refresh |
| `src/store.js` | App state, undo/redo, saved-thread library, database sync |
| `src/components/` | Toolbar, element list, canvas (drag & drop, resize), settings panel, modals |
| `src/components/pages/` | Dashboard, Accounts (services + branding), Saved Threads |
| `src/components/NavRail.jsx` | Left navigation (Dashboard, Accounts, Builder, Saved) |
| `db/digitalocean_setup.sql` | Creates any missing tables in the `bhw` schema (safe to re-run) |
| `api/db.js`, `api/_lib/db*.js` | Server-side database access (fixed list of actions in `dbActions.js`, no SQL from the browser; `dbProxy.js` forwards to the droplet) |
| `server/` | Droplet database service (`db-server.mjs`) and its one-step installer (`setup-droplet.sh`) |
| `supabase_setup.sql`, `supabase/migrations/` | Old Supabase setup (only the image bucket is still used) |
| `api/` | Server functions: AI analysis/generation (key stays on the server), thread fetching, usage cap. `api/_lib/providers/` = Gemini (default), Anthropic, OpenAI |
| `src/lib/graphics.js` | Free branded graphics (banner, services, features, packages, process, CTA) |
| `src/lib/pipeline.js` | Competitor → original thread → graphics → editor |
| `src/lib/research.js` | URL checks + duplicates, capture bookmark, originality (copy) check |
| `src/components/pages/Research.jsx`, `Generator.jsx` | Competitor Research and AI Generator pages |
| `src/components/AiTools.jsx` | Rewrite section / regenerate title / graphic controls inside the editor |
| `tests/` | Unit tests (`npm test`) |

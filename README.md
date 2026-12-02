# BHW Marketplace Thread Builder (React)

Build BlackHatWorld marketplace threads visually for your 4 accounts (Rebel Phantom, ZenWolf, KarmaLabs, JessiPinkme), save them to Supabase, and export XenForo 2 BBCode.

## Run it

You need Node.js 18 or newer (https://nodejs.org).

```bash
npm install
npm run dev
```

Open the address it prints (usually http://localhost:5173).

## Database (Supabase)

Nothing is asked in the app. The connection lives in the `.env` file:

```
VITE_SUPABASE_URL=https://urttmjivhzcqrgsuahme.supabase.co
VITE_SUPABASE_ANON_KEY=        <- paste your ANON / publishable key here
VITE_SUPABASE_BUCKET=bhw-images
```

* Use the **anon / publishable** key (Supabase → Project Settings → API Keys). Never the service_role key; the app refuses it.
* Run `supabase_setup.sql` once in Supabase → SQL Editor (creates the tables, permissions and the public image bucket).
* Restart `npm run dev` after changing `.env`.

When you click **Save**, the thread goes to the `bhw_threads` table, and images uploaded from your computer are put in the `bhw-images` bucket, which gives them public links BHW can display.

## Database update (Phase 1)

Existing project: run `supabase/migrations/002_phase1_services.sql` once in Supabase -> SQL Editor.
New project: run `supabase_setup.sql` instead.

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

Threads you saved to Supabase load automatically. For anything that's only in the old file's browser storage:
old app → ⋯ → **Download backup**, then this app → ⋯ → **Restore backup**.

## Where things are

| File | What it does |
|---|---|
| `src/lib/core.js` | Data model, BBCode compiler, BHW preview renderer, branding analysis, built-in AI generator, your 4 accounts + logos |
| `src/lib/ai.js` | Quick form generator (calls `/api/quick` on the server) |
| `src/lib/supabase.js` | Database + image storage |
| `src/lib/storage.js` | Browser storage (IndexedDB) so work survives refresh |
| `src/store.js` | App state, undo/redo, saved-thread library, database sync |
| `src/components/` | Toolbar, element list, canvas (drag & drop, resize), settings panel, modals |
| `src/components/pages/` | Dashboard, Accounts (services + branding), Saved Threads |
| `src/components/NavRail.jsx` | Left navigation (Dashboard, Accounts, Builder, Saved) |
| `supabase/migrations/` | Database updates to run once in the SQL Editor |
| `api/` | Server functions: AI analysis/generation (key stays on the server), thread fetching, usage cap. `api/_lib/providers/` = Gemini (default), Anthropic, OpenAI |
| `src/lib/graphics.js` | Free branded graphics (banner, services, features, packages, process, CTA) |
| `src/lib/pipeline.js` | Competitor → original thread → graphics → editor |
| `src/lib/research.js` | URL checks + duplicates, capture bookmark, originality (copy) check |
| `src/components/pages/Research.jsx`, `Generator.jsx` | Competitor Research and AI Generator pages |
| `src/components/AiTools.jsx` | Rewrite section / regenerate title / graphic controls inside the editor |
| `tests/` | Unit tests (`npm test`) |

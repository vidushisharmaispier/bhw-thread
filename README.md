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
| `src/lib/ai.js` | Optional OpenAI / Gemini generation |
| `src/lib/supabase.js` | Database + image storage |
| `src/lib/storage.js` | Browser storage (IndexedDB) so work survives refresh |
| `src/store.js` | App state, undo/redo, saved-thread library, database sync |
| `src/components/` | Toolbar, element list, canvas (drag & drop, resize), settings panel, modals |

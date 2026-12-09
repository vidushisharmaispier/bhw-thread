import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";
import fs from "node:fs";
import path from "node:path";

// Runs the /api functions locally during `npm run dev` (on Vercel they run as serverless functions).
function localApi() {
  return {
    name: "local-api",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url.startsWith("/api/")) return next();
        const name = req.url.split("?")[0].replace(/^\/api\//, "").replace(/[^a-z0-9-]/gi, "");
        res.setHeader("Content-Type", "application/json");
        if (!name || !fs.existsSync(path.join(server.config.root, "api", `${name}.js`))) {
          res.statusCode = 404; return res.end(JSON.stringify({ error: `No API route /api/${name}` }));
        }
        try {
          const mod = await server.ssrLoadModule(`/api/${name}.js`);
          await mod.default(req, res);
        } catch (e) {
          console.error(e);
          const missing = String(e?.message || "").match(/Cannot find (?:package|module) '([^']+)'|Failed to load url ([^ ]+)/);
          res.statusCode = 500;
          res.end(JSON.stringify({ error: missing ? `A package is missing (${missing[1] || missing[2]}). Run "npm install" in the project folder, then restart "npm run dev".` : `API /api/${name} failed to load: ${e?.message || e}` }));
        }
      });
    }
  };
}

// Runs the sign-in page from middleware.js during `npm run dev` too, when AUTH_USERNAME + AUTH_PASSWORD
// are in .env (on Vercel the same file runs as Routing Middleware). The proxy check stays Vercel-only.
function localSignIn() {
  return {
    name: "local-sign-in",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!process.env.AUTH_USERNAME || !process.env.AUTH_PASSWORD) return next();
        try {
          const chunks = [];
          if (req.method === "POST" && req.url.startsWith("/__auth/")) for await (const c of req) chunks.push(c);
          const headers = new Headers();
          for (const [k, v] of Object.entries(req.headers)) if (v != null && !k.startsWith(":")) headers.set(k, Array.isArray(v) ? v.join(", ") : v);
          const request = new Request(`http://${req.headers.host || "localhost"}${req.url}`, {
            method: req.method, headers, ...(chunks.length ? { body: Buffer.concat(chunks) } : {})
          });
          const { gate } = await server.ssrLoadModule("/middleware.js");
          const out = await gate(request, { skipProxy: true });
          if (!out) return next();
          res.statusCode = out.status;
          out.headers.forEach((v, k) => res.setHeader(k, v));
          res.end(Buffer.from(await out.arrayBuffer()));
        } catch (e) {
          console.error("[sign-in]", e);
          next();
        }
      });
    }
  };
}

// `npm run build`        -> normal build in dist/ (Vercel)
// `npm run build:single` -> one self-contained HTML file in dist-single/ (AI features need the Vercel version)
// Database and sign-in settings from the project's .env files win over variables already set in Windows /
// the shell: a DATABASE_URL left over from another project would otherwise silently replace this project's
// database. It also matters when you edit .env while `npm run dev` runs: Vite restarts itself but would keep
// the old values, so a changed password wouldn't work until a full restart.
// A # starts a comment only after a space (KEY=value # note), so a password like abc#123 works unquoted.
const DB_KEYS = ["DATABASE_URL", "DB_SCHEMA", "DATABASE_CA_CERT", "DB_POOL_MAX", "AUTH_USERNAME", "AUTH_PASSWORD", "AUTH_SECRET", "AUTH_DAYS"];
function dbSettingsFromFiles(mode) {
  const out = {};
  for (const f of [".env", ".env.local", `.env.${mode}`, `.env.${mode}.local`]) {
    let text;
    try { text = fs.readFileSync(path.join(process.cwd(), f), "utf8"); } catch { continue; }
    for (const line of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
      const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
      if (!m || !DB_KEYS.includes(m[1])) continue;
      let v = m[2].trim();
      if (/^(["']).*\1$/.test(v)) v = v.slice(1, -1);
      else v = v.replace(/\s+#.*$/, "");
      out[m[1]] = v;
    }
  }
  return out;
}

export default defineConfig(({ mode }) => {
  Object.assign(process.env, loadEnv(mode, process.cwd(), "")); // server-only keys (GEMINI_API_KEY…) for local dev
  const dbFromFiles = dbSettingsFromFiles(mode);
  // a sign-in setting removed from .env switches sign-in off again without a full restart
  for (const k of ["AUTH_USERNAME", "AUTH_PASSWORD", "AUTH_SECRET", "AUTH_DAYS"]) if (!(k in dbFromFiles)) delete process.env[k];
  for (const [k, v] of Object.entries(dbFromFiles)) {
    if (!k.startsWith("AUTH_") && process.env[k] && process.env[k] !== v) console.warn(`[env] Using ${k} from your .env file (a different ${k} set in your system environment is ignored)`);
    process.env[k] = v;
  }
  return {
    plugins: mode === "single" ? [react(), viteSingleFile()] : [react(), localSignIn(), localApi()],
    // "/" so links like /thread/<id> load the app's files from the site root; the single-file build stays relative
    base: mode === "single" ? "./" : "/",
    build: { outDir: mode === "single" ? "dist-single" : "dist", chunkSizeWarningLimit: 1500 }
  };
});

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

// `npm run build`        -> normal build in dist/ (Vercel)
// `npm run build:single` -> one self-contained HTML file in dist-single/ (AI features need the Vercel version)
// Database settings from the project's .env files win over variables already set in Windows / the shell:
// a DATABASE_URL left over from another project would otherwise silently replace this project's database.
const DB_KEYS = ["DATABASE_URL", "DB_SCHEMA", "DATABASE_CA_CERT", "DB_POOL_MAX"];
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
  for (const [k, v] of Object.entries(dbFromFiles)) {
    if (process.env[k] && process.env[k] !== v) console.warn(`[env] Using ${k} from your .env file (a different ${k} set in your system environment is ignored)`);
    process.env[k] = v;
  }
  return {
    plugins: mode === "single" ? [react(), viteSingleFile()] : [react(), localApi()],
    base: "./",
    build: { outDir: mode === "single" ? "dist-single" : "dist", chunkSizeWarningLimit: 1500 }
  };
});

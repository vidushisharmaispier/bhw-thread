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
export default defineConfig(({ mode }) => {
  Object.assign(process.env, loadEnv(mode, process.cwd(), "")); // server-only keys (GEMINI_API_KEY…) for local dev
  return {
    plugins: mode === "single" ? [react(), viteSingleFile()] : [react(), localApi()],
    base: "./",
    build: { outDir: mode === "single" ? "dist-single" : "dist", chunkSizeWarningLimit: 1500 }
  };
});

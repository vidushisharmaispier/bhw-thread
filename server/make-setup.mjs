// Builds server/setup-droplet.sh: one script that installs the BHW database service on the droplet.
// Run after changing api/_lib/db*.js or server/db-server.mjs:   npm run build:droplet
import { build } from "esbuild"; // comes with Vite
import fs from "node:fs";

const out = await build({
  entryPoints: ["server/db-server.mjs"], bundle: true, platform: "node", format: "esm", target: "node18",
  external: ["pg"], write: false, legalComments: "none"
});
const code = out.outputFiles[0].text;
if (code.includes("BHW_SERVER_EOF")) throw new Error("bundle contains the heredoc marker");
const tpl = fs.readFileSync("server/setup-droplet.template.sh", "utf8");
const sql = fs.readFileSync("server/tg_functions.sql", "utf8").trimEnd();
if (sql.includes("BHW_SQL_EOF")) throw new Error("sql contains the heredoc marker");
fs.writeFileSync("server/setup-droplet.sh", tpl.replace("__SERVER_CODE__", () => code.trimEnd()).replace("__TG_SQL__", () => sql), { mode: 0o755 });
console.log(`server/setup-droplet.sh written (${Math.round(code.length / 1024)} KB of server code inside)`);

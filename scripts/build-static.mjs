// Builds the static, browser-only preview into static/dist (index.html, main.js, main.css, sales.json).
//   node scripts/build-static.mjs         one minified build
//   node scripts/build-static.mjs --dev   rebuild on every save and serve at http://localhost:5173 (no database needed)
import { build, context } from "esbuild";
import { copyFileSync, mkdirSync } from "node:fs";

const dev = process.argv.includes("--dev");
const port = Number(process.env.PORT) || 5173;
mkdirSync("static/dist", { recursive: true });
copyFileSync("static/index.html", "static/dist/index.html");
copyFileSync("data/sales.json", "static/dist/sales.json");

const options = {
  entryPoints: { main: "static/main.tsx" }, bundle: true, minify: !dev, sourcemap: dev, format: "iife", target: "es2020",
  outdir: "static/dist", jsx: "automatic", tsconfig: "tsconfig.json",
  alias: { "next/link": "./static/shims/link.tsx", "next/navigation": "./static/shims/navigation.ts" },
  define: { "process.env.NODE_ENV": dev ? '"development"' : '"production"' }, logLevel: dev ? "info" : "warning",
};

if (dev) {
  const ctx = await context(options);
  await ctx.watch();
  await ctx.serve({ servedir: "static/dist", port });
  console.log(`Frontend preview: http://localhost:${port}  (rebuilds when you save; reload the page to see changes)`);
} else {
  await build(options);
  console.log("built static/dist");
}

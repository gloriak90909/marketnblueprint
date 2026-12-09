// Builds the static, browser-only preview into static/dist (index.html, main.js, main.css, sales.json).
import { build } from "esbuild";
import { copyFileSync, mkdirSync } from "node:fs";
mkdirSync("static/dist", { recursive: true });
await build({
  entryPoints: { main: "static/main.tsx" }, bundle: true, minify: true, format: "iife", target: "es2020",
  outdir: "static/dist", jsx: "automatic", tsconfig: "tsconfig.json",
  alias: { "next/link": "./static/shims/link.tsx", "next/navigation": "./static/shims/navigation.ts" },
  define: { "process.env.NODE_ENV": '"production"' }, logLevel: "warning",
});
copyFileSync("static/index.html", "static/dist/index.html");
copyFileSync("data/sales.json", "static/dist/sales.json");
console.log("built static/dist");

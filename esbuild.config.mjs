import esbuild from "esbuild";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const distDir = resolve(__dirname, "dist");
mkdirSync(distDir, { recursive: true });

const args = new Set(process.argv.slice(2));
const buildServerOnly = args.has("--server");
const buildUiOnly = args.has("--ui");
const buildDshOnly = args.has("--dsh");
const buildCodexOnly = args.has("--codex");
const buildAll = !buildServerOnly && !buildUiOnly && !buildDshOnly && !buildCodexOnly;

async function buildServer() {
  await esbuild.build({
    entryPoints: [resolve(__dirname, "src/core/server.ts")],
    bundle: true,
    platform: "node",
    target: "node20",
    format: "esm",
    outfile: resolve(distDir, "server.mjs"),
    banner: {
      js: [
        "import { createRequire as __m3tCreateRequire } from 'node:module';",
        "const require = __m3tCreateRequire(import.meta.url);",
      ].join("\n"),
    },
    sourcemap: false,
    minify: false,
  });
  console.log("[build] dist/server.mjs ready");
}

async function buildUi() {
  const result = await esbuild.build({
    entryPoints: [resolve(__dirname, "src/ui/main.ts")],
    bundle: true,
    platform: "browser",
    target: "es2022",
    format: "iife",
    write: false,
    minify: true,
  });
  const jsCode = result.outputFiles[0]?.text ?? "";
  const cssCode = readFileSync(resolve(__dirname, "src/ui/styles.css"), "utf-8");
  const template = readFileSync(resolve(__dirname, "src/ui/index.html"), "utf-8");

  const finalHtml = template
    .replace("/*__INLINE_CSS__*/", () => cssCode)
    .replace("/*__INLINE_JS__*/", () => jsCode);

  writeFileSync(resolve(distDir, "dashboard.html"), finalHtml, "utf-8");
  console.log("[build] dist/dashboard.html ready");
}

async function buildDsh() {
  const dshLibDir = resolve(__dirname, "dsh/lib");
  mkdirSync(dshLibDir, { recursive: true });
  await esbuild.build({
    entryPoints: [resolve(__dirname, "src/dsh/index.ts")],
    bundle: true,
    platform: "node",
    target: "node20",
    format: "esm",
    outfile: resolve(dshLibDir, "index.js"),
    banner: {
      js: [
        "import { createRequire as __m3tDshRequire } from 'node:module';",
        "const require = __m3tDshRequire(import.meta.url);",
      ].join("\n"),
    },
    sourcemap: false,
    minify: false,
  });
  console.log("[build] dsh/lib/index.js ready");
}

async function buildCodexDashboard() {
  await esbuild.build({
    entryPoints: [resolve(__dirname, "src/codex/dashboard-cli.ts")],
    bundle: true,
    platform: "node",
    target: "node20",
    format: "esm",
    outfile: resolve(distDir, "dashboard-server.mjs"),
    banner: {
      js: [
        "import { createRequire as __m3tCodexRequire } from 'node:module';",
        "const require = __m3tCodexRequire(import.meta.url);",
      ].join("\n"),
    },
    sourcemap: false,
    minify: false,
  });
  console.log("[build] dist/dashboard-server.mjs ready");
}

if (buildAll || buildServerOnly) {
  await buildServer();
}
if (buildAll || buildUiOnly) {
  await buildUi();
}
if (buildAll || buildDshOnly) {
  await buildDsh();
}
if (buildAll || buildCodexOnly) {
  await buildCodexDashboard();
}

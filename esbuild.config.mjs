import esbuild from "esbuild";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const args = new Set(process.argv.slice(2));
const targets = {
  server: ["src/core/server.ts", "dist/server.mjs"],
  ui: ["src/ui/main.ts", "dist/dashboard.html"],
  dsh: ["src/dsh/index.ts", "dsh/lib/index.js"],
  codex: ["src/codex/dashboard-cli.ts", "dist/dashboard-server.mjs"],
  sub: ["src/cli/add-subscription.ts", "dist/add-subscription.mjs"],
};
const buildAll = !Object.keys(targets).some(name => args.has("--" + name));

async function bundle(entry, outfile, ui, banner) {
  const platform = ui ? "browser" : "node";
  const format = ui ? "iife" : "esm";
  const target = ui ? "es2022" : "node20";
  try {
    await esbuild.build({
      entryPoints: [resolve(root, entry)], bundle: true, platform, target, format, outfile,
      ...(ui ? { minify: true } : { banner: { js: banner } }),
    });
  } catch (error) {
    // Windows hosts without named pipes can still run esbuild's CLI with inherited stdio.
    if (process.platform !== "win32" || error.code !== "EPERM") throw error;
    const cli = createRequire(import.meta.url).resolve("esbuild/bin/esbuild");
    execFileSync(process.execPath, [cli, entry, "--bundle", "--platform=" + platform, "--target=" + target,
      "--format=" + format, "--outfile=" + outfile, ui ? "--minify" : "--banner:js=" + banner, "--log-level=warning"],
      { cwd: root, stdio: "inherit", windowsHide: true });
  }
}

for (const [name, [entry, output]] of Object.entries(targets)) {
  if (!buildAll && !args.has("--" + name)) continue;
  const file = resolve(root, output);
  mkdirSync(dirname(file), { recursive: true });
  const prefix = name === "server" ? "" : name[0].toUpperCase() + name.slice(1);
  const alias = "__m3t" + prefix + "CreateRequire";
  const banner = "import { createRequire as " + alias + " } from 'node:module';\nconst require = " + alias + "(import.meta.url);";
  if (name === "ui") {
    const tmp = file + "." + process.pid + ".js";
    try {
      await bundle(entry, tmp, true);
      const html = readFileSync(resolve(root, "src/ui/index.html"), "utf8")
        .replace("/*__INLINE_CSS__*/", () => readFileSync(resolve(root, "src/ui/styles.css"), "utf8"))
        .replace("/*__INLINE_JS__*/", () => readFileSync(tmp, "utf8"));
      writeFileSync(file, html, "utf8");
    } finally {
      rmSync(tmp, { force: true });
    }
  } else {
    await bundle(entry, file, false, banner);
  }
  console.log("[build] " + output + " ready");
}

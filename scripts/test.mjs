import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";

const files = readdirSync("tests").filter(file => file.endsWith(".test.ts")).map(file => "tests/" + file);
const restricted = process.platform === "win32" && spawnSync(process.execPath, ["--version"]).error?.code === "EPERM";
if (!restricted) {
  const result = spawnSync(process.execPath, ["--import", "tsx", "--test", ...process.argv.slice(2), ...files],
    { stdio: "inherit", windowsHide: true });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} else {
  // Node 22.15+ can load these erasable TS sources without spawning tsx/esbuild
  // or opening the test runner's per-file IPC pipes.
  const { registerHooks } = await import("node:module");
  registerHooks({
    resolve(specifier, context, next) {
      if (specifier.startsWith(".") && specifier.endsWith(".js") && context.parentURL?.endsWith(".ts")) {
        const ts = new URL(specifier.slice(0, -3) + ".ts", context.parentURL);
        if (existsSync(ts)) return next(ts.href, context);
      }
      return next(specifier, context);
    },
  });
  for (const file of files) await import("../" + file);
}

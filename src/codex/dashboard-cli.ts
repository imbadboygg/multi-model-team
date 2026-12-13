/**
 * Codex 宿主回环安全 Web 控制面板独立 CLI 入口（与 server.mjs 彻底解耦，防止 esbuild 打包产生双入口副作用）
 */
import { existsSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { redactSecrets } from "../core/security.js";
import { openInBrowser, startDashboardServer } from "./dashboard-server.js";

const cliFilename = fileURLToPath(import.meta.url);

async function main(argv: string[]) {
  if (argv.includes("--help") || argv.includes("-h")) {
    process.stderr.write("Usage: node dashboard-server.mjs [--data-dir <dir>] [--open]\n");
    return;
  }
  let dataDir: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--data-dir") dataDir = argv[i + 1];
    else if (argv[i].startsWith("--data-dir=")) dataDir = argv[i].slice("--data-dir=".length);
  }
  const started = await startDashboardServer({ dataDir, writeRuntimeFile: true });
  const openUrl = `${started.baseUrl}#t=${started.bootstrapToken}`;
  if (argv.includes("--open")) {
    await openInBrowser(openUrl);
  }
  process.stderr.write(`[multi-model-team] dashboard listening on ${started.baseUrl}\n`);
  const stop = () => void started.close().finally(() => process.exit(0));
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}

if (process.argv[1] && existsSync(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(cliFilename)) {
  main(process.argv.slice(2)).catch((error) => {
    process.stderr.write(redactSecrets(String(error)) + "\n");
    process.exitCode = 1;
  });
}

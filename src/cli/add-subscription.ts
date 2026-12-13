import { createInterface } from "node:readline/promises";
import { emitKeypressEvents, type Key } from "node:readline";
import { stdin, stdout } from "node:process";
import { ensureCodexDashboard, saveSubscriptionRelay } from "../codex/dashboard-server.js";
import { loadConfig, resolveDataDir } from "../core/config.js";
import { discoverLocalSubscriptions } from "../core/envprobe.js";
import { probeSingleMember } from "../core/health.js";
import { BUILTIN_PROVIDERS, loadProviderCatalog, modelSchema, validEndpoint } from "../core/providers/catalog.js";
import { deleteSecret, getSecretSource, getVaultBackendInfo, listSecretNames, setSecret } from "../core/secrets.js";
import { redactStructured, SECRET_NAME } from "../core/security.js";

const usage = [
  "node scripts/add-subscription.mjs [--data-dir <dir>]",
  "  --scan | --open-panel | --list-secrets",
  "  --set-secret <ENV_NAME> --stdin | --delete-secret <ENV_NAME>",
].join("\n");

async function ask(prompt: string) {
  const rl = createInterface({ input: stdin, output: stdout, historySize: 0 });
  try { return (await rl.question(prompt)).trim(); }
  finally { rl.close(); }
}

async function hiddenSecret() {
  if (!stdin.isTTY || !stdout.isTTY) throw new Error("TTY required");
  const wasRaw = stdin.isRaw;
  const chars: string[] = [];
  emitKeypressEvents(stdin);
  stdout.write("密钥  ");
  stdin.setRawMode(true);
  stdin.resume();
  try {
    return await new Promise<string>((resolve, reject) => {
      function press(text: string, key: Key) {
        if (key.name === "return" || key.name === "enter" || (key.ctrl && key.name === "c")) {
          stdin.off("keypress", press);
          if (key.ctrl) reject(new Error("Cancelled"));
          else resolve(chars.join(""));
        } else if (key.name === "backspace") {
          if (chars.pop()) stdout.write("\b \b");
        } else if (text && !key.ctrl && !key.meta && !/\p{Cc}/u.test(text)) {
          chars.push(text);
          stdout.write("*");
        }
      }
      stdin.on("keypress", press);
    });
  } finally {
    stdin.setRawMode(wasRaw);
    stdin.pause();
    stdout.write("\n");
  }
}

async function readStdin() {
  if (stdin.isTTY) throw new Error("Pipe required");
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of stdin) {
    bytes += chunk.length;
    if (bytes > 4098) throw new Error("Input too long");
    chunks.push(chunk);
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)).replace(/\r?\n$/, "");
}

async function scan(dir: string) {
  const discovery = await discoverLocalSubscriptions(dir, loadConfig(dir), loadProviderCatalog(dir));
  console.log(JSON.stringify(redactStructured(discovery), null, 2));
}

async function openPanel(dir: string) {
  const { opened, urlFilePath } = await ensureCodexDashboard(dir);
  if (opened) console.log("已打开本机控制面板。");
  else if (stdout.isTTY) console.log("请在本机打开以下文件中的一次性链接\n" + urlFilePath);
  else console.log(JSON.stringify({ opened }));
}

async function offerCheck(dir: string, id: string) {
  const providers = loadProviderCatalog(dir);
  const provider = providers.find(p => p.id === id)!;
  console.log("已保存到凭据库。可在面板中添加成员。");
  if (provider.credentialEnv && getSecretSource(dir, provider.credentialEnv) === "env") {
    console.log("同名环境变量优先于凭据库。");
  }
  if ((await ask("现在发送一次连通性测试请求？[y/N]  ")).toLowerCase() !== "y") return;
  const config = loadConfig(dir);
  config.members = [{ id, providerId: id, name: provider.label, model: provider.defaultModel, enabled: true, timeoutSec: 15 }];
  const result = await probeSingleMember(config, dir, providers, id);
  console.log(result.ok ? "连通正常。" : "检测失败，请检查服务地址、凭据和模型。");
}

async function interactive(dir: string) {
  if (!stdin.isTTY || !stdout.isTTY) throw new Error("TTY required");
  console.log(["多模型协同 · 订阅接入", "1  扫描本机 CLI、Ollama 和 LM Studio",
    "2  配置 Coding Plan", "3  添加自定义订阅中转", "4  打开本机控制面板"].join("\n"));
  const choice = await ask("选择 [1-4]  ");
  if (choice === "1") return scan(dir);
  if (choice === "4") return openPanel(dir);
  getVaultBackendInfo(dir);
  if (choice === "2") {
    const plans = BUILTIN_PROVIDERS.filter(p => p.category === "subscription");
    plans.forEach((p, i) => console.log(i + 1, p.label));
    const plan = plans[Number(await ask("选择套餐  ")) - 1];
    if (!plan?.credentialEnv) throw new Error("Invalid plan");
    console.log(plan.label, plan.baseUrl);
    setSecret(dir, plan.credentialEnv, await hiddenSecret());
    return offerCheck(dir, plan.id);
  }
  if (choice === "3") {
    const id = await ask("中转 ID（字母、数字、下划线或连字符）  ");
    if (!/^[\w-]{1,48}$/.test(id) || loadProviderCatalog(dir).some(p => p.id.toLowerCase() === id.toLowerCase())) {
      throw new Error("Invalid or duplicate provider");
    }
    const baseUrl = await ask("OpenAI 兼容 Base URL  ");
    if (!validEndpoint(baseUrl)) throw new Error("Invalid endpoint");
    const defaultModel = modelSchema.parse(await ask("模型 ID  "));
    const credentialEnv = "M3T_RELAY_" + id.toUpperCase().replace(/-/g, "_") + "_API_KEY";
    if (getSecretSource(dir, credentialEnv) !== "none") throw new Error("Credential already exists");
    const secretValue = await hiddenSecret();
    const host = new URL(baseUrl).host;
    if (await ask("确认将凭据用于 " + host + "，请输入完整主机名（含端口）  ") !== host) {
      console.log("主机名不匹配，已取消。");
      return;
    }
    saveSubscriptionRelay(dir, { id, label: id, category: "subscription", adapter: "openai-chat",
      baseUrl, defaultModel, credentialEnv, secretValue });
    return offerCheck(dir, id);
  }
  throw new Error("Invalid selection");
}

export async function main(argv: string[]) {
  let dir = resolveDataDir();
  const args = [...argv];
  const index = args.findIndex(arg => arg === "--data-dir" || arg.startsWith("--data-dir="));
  if (index >= 0) {
    const separate = args[index] === "--data-dir";
    const path = separate ? args[index + 1] : args[index].slice("--data-dir=".length);
    if (!path?.trim() || path.startsWith("--")) throw new Error("Data directory required");
    dir = resolveDataDir(path);
    args.splice(index, separate ? 2 : 1);
  }
  if (!args.length) return interactive(dir);
  const [cmd, name, flag] = args;
  if (args.length === 1) {
    if (cmd === "--help" || cmd === "-h") return console.log(usage);
    if (cmd === "--open-panel") return openPanel(dir);
    if (cmd === "--scan") return scan(dir);
    if (cmd === "--list-secrets") return console.log(JSON.stringify(redactStructured(listSecretNames(dir))));
  }
  if (name && SECRET_NAME.test(name)) {
    if (cmd === "--set-secret" && args.length === 3 && flag === "--stdin") {
      setSecret(dir, name, await readStdin());
      return console.log('{"ok":true}');
    }
    if (cmd === "--delete-secret" && args.length === 2) {
      deleteSecret(dir, name);
      return console.log('{"ok":true}');
    }
  }
  console.error(usage);
  process.exitCode = 1;
}

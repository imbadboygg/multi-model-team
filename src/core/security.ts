import { realpathSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { isMainThread } from "node:worker_threads";

const MASK = "[REDACTED]";
export const SENSITIVE_ENV_VARS = [
  "OPENAI_API_KEY",
  "CODEX_API_KEY",
  "DEEPSEEK_API_KEY",
  "ANTHROPIC_AUTH_TOKEN",
  "ANTHROPIC_API_KEY",
  "DASHSCOPE_API_KEY",
  "MOONSHOT_API_KEY",
  "ZHIPUAI_API_KEY",
  "ARK_API_KEY",
  "SILICONFLOW_API_KEY",
  "OPENROUTER_API_KEY",
  "GEMINI_API_KEY",
  "ZHIPU_CODING_API_KEY",
  "DASHSCOPE_CODING_API_KEY",
  "ARK_CODING_API_KEY",
  "MOONSHOT_CODING_API_KEY",
  "AWS_SECRET_ACCESS_KEY",
  "AWS_SESSION_TOKEN",
];

const SENSITIVE_KEY_ASSIGN =
  /(\\{0,4}["']?\b(?:[A-Z0-9]+[_-])*(?:api[_-]?key|auth[_-]?token|access[_-]?token|refresh[_-]?token|secret[_-]?access[_-]?key|session[_-]?token|token|password|passwd|secret)\b\\{0,4}["']?[ \t]*[:=][ \t]*)/gi;

export const SECRET_NAME = /^(?!AWS_)[A-Z][A-Z0-9_]*_(?:API_KEY|API_TOKEN|AUTH_TOKEN)$/;
const runtimeSecrets = new Set<string>();

function variants(value: string) {
  const values = [value, JSON.stringify(value).slice(1, -1)];
  try { values.push(encodeURIComponent(value)); } catch { /* Unpaired surrogate */ }
  return values;
}

export function registerRuntimeSecret(value: string) {
  if (value.length < 6 || runtimeSecrets.has(value)) return;
  for (const variant of variants(value)) runtimeSecrets.add(variant);
}

export function clearRuntimeSecrets() {
  runtimeSecrets.clear();
}

export function redactStructured<T>(value: T, scrub = (s: string) => redactSecrets(s)): T {
  if (typeof value === "string") return scrub(value) as T;
  if (Array.isArray(value)) return value.map(v => redactStructured(v, scrub)) as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [scrub(k), redactStructured(v, scrub)])) as T;
  }
  return value;
}

/**
 * 线性扫描并脱敏敏感键后的值，准确处理任意层级转义引号（如 \"my\\\"escaped\" tail\"）。
 */
function redactSensitiveAssignments(text: string): string {
  SENSITIVE_KEY_ASSIGN.lastIndex = 0;
  let result = "";
  let cursor = 0;
  let match: RegExpExecArray | null;

  while ((match = SENSITIVE_KEY_ASSIGN.exec(text)) !== null) {
    const valStart = match.index + match[0].length;
    if (valStart < cursor) continue;
    result += text.slice(cursor, valStart);

    // 统计值开头的反斜杠数量，判断是否以（转义）引号开头
    let bs = 0;
    while (valStart + bs < text.length && text[valStart + bs] === "\\") bs++;
    const openQuote = text[valStart + bs];

    if (openQuote === '"' || openQuote === "'") {
      let i = valStart + bs + 1;
      let end = text.length;
      while (i < text.length && text[i] !== "\r" && text[i] !== "\n") {
        if (text[i] === openQuote) {
          // 统计该引号前紧邻的反斜杠数量
          let prevBs = 0;
          while (i - 1 - prevBs >= valStart + bs + 1 && text[i - 1 - prevBs] === "\\") prevBs++;
          // 若引号前的反斜杠数量刚好等于外层引号的反斜杠层级（且不是更深层转义），则视为结束引号
          if (prevBs === bs) {
            // 转义 JSON 字符串结束符后紧跟结构分隔符（不含密码内的空格）；普通引号允许空格分隔
            const next = text[i + 1];
            const validEnd =
              next === undefined ||
              (bs > 0 ? /[,}\])&;<>\r\n]/.test(next) : /[\s,}\])&;<>\r\n]/.test(next));
            if (validEnd) {
              end = i + 1;
              break;
            }
          }
        }
        i++;
      }
      if (end === text.length) {
        // 未找到同行闭合引号，遮盖至行尾
        while (i < text.length && text[i] !== "\r" && text[i] !== "\n") i++;
        end = i;
      }
      result += MASK;
      cursor = end;
      SENSITIVE_KEY_ASSIGN.lastIndex = end;
    } else {
      let i = valStart;
      while (i < text.length && !/[\s,;}&\r\n]/.test(text[i])) i++;
      result += MASK;
      cursor = i;
      SENSITIVE_KEY_ASSIGN.lastIndex = i;
    }
  }
  result += text.slice(cursor);
  return result;
}

// Node 的 Windows 主进程通常已忽略大小写，Worker 中的环境变量副本则不一定。
export function credentialValue(name: string, env = process.env, platform = process.platform): string | undefined {
  const nativeWindows = isMainThread && env === process.env && process.platform === "win32";
  const key = platform === "win32" && !nativeWindows && env[name] === undefined
    ? Object.keys(env).find(k => k.toUpperCase() === name.toUpperCase())
    : name;
  return key ? env[key]?.trim() || undefined : undefined;
}

export function safeSetting(value: string, extraKeys: string[] = []): boolean {
  return !/[\x00-\x1f]/.test(value) && redactSecrets(value, extraKeys) === value &&
    ![...SENSITIVE_ENV_VARS, ...extraKeys].some(key => {
      const secret = credentialValue(key);
      return secret && value.includes(secret);
    });
}

export function redactSecrets(text: string, extraKeys: string[] = []): string {
  // Match complete values before generic patterns can mask only a prefix.
  let out = text;
  const secrets = new Set(runtimeSecrets);
  for (const key of [...SENSITIVE_ENV_VARS, ...extraKeys]) {
    const val = credentialValue(key);
    if (val && val.length >= 6) for (const variant of variants(val)) secrets.add(variant);
  }
  for (const value of [...secrets].sort((a, b) => b.length - a.length)) {
    if (out.includes(value)) out = out.replaceAll(value, MASK);
  }
  out = out
    // PEM 私钥块
    .replace(/-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----[\s\S]*?(?:-----END (?:[A-Z0-9]+ )*PRIVATE KEY-----|$)/gi, MASK)
    // Authorization Bearer / Basic 凭证
    .replace(/\b(?:Bearer|Basic)[ \t]+[^\s,;"'<>\\]+/gi, MASK)
    // URL 内嵌账号密码（含无用户名形式，如 redis://:pass@host）
    .replace(/(\b[a-z][a-z0-9+.-]*:\/\/)([^:@/\s\\]*:[^@/\s\\]+)@/gi, "$1" + MASK + "@")
    // AWS Access Key ID
    .replace(/\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g, MASK);

  out = redactSensitiveAssignments(out);

  // 常见平台令牌前缀
  out = out.replace(/\b(?:sk-(?:proj-|ant-)?|gh[pousr]_|github_pat_|xox[baprs]-)[a-z0-9_.-]+/gi, MASK);

  return out;
}

export function assertSafeDir(dirPath: string): string {
  if (!dirPath?.trim() || dirPath.includes("\0")) throw new Error("工作目录不能为空或包含空字符");
  const dir = realpathSync(resolve(dirPath));
  if (!statSync(dir).isDirectory()) throw new Error("工作路径不是目录");
  return dir;
}

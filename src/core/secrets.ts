import { spawnSync } from "node:child_process";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { SecretSource } from "../shared/types.js";
import { withFileLock } from "./lock.js";
import { checkedPath, ensurePrivateDirectory, writePrivateAtomic } from "./private-files.js";
import { systemProgram } from "./runner.js";
import { credentialValue, registerRuntimeSecret, SECRET_NAME } from "./security.js";

type Secrets = Record<string, string>;
type Backend = "windows-dpapi" | "file-aes-gcm-0600";
const cache = new Map<string, { stamp: string; values: Secrets }>();

function backend(): Backend {
  return process.platform === "win32" && process.env.M3T_VAULT_BACKEND !== "file"
    ? "windows-dpapi" : "file-aes-gcm-0600";
}

function checkName(name: string) {
  if (typeof name !== "string" || !SECRET_NAME.test(name)) throw new Error("Invalid secret name");
}

export function validateSecret(name: string, value: string) {
  checkName(name);
  if (typeof value !== "string" || !value.trim() || /[\p{Cc}\p{Cs}]/u.test(value) || Buffer.byteLength(value) > 4096) {
    throw new Error("Invalid secret value");
  }
}

function decode(value: string, size?: number) {
  const bytes = Buffer.from(value, "base64");
  if (!bytes.length || bytes.toString("base64") !== value || (size !== undefined && bytes.length !== size)) {
    throw new Error("Invalid vault encoding");
  }
  return bytes;
}

function dpapi(operation: "Protect" | "Unprotect", input: Buffer): Buffer {
  const script = [
    "$ErrorActionPreference = 'Stop'",
    "Add-Type -AssemblyName System.Security",
    "$bytes = [Convert]::FromBase64String([Console]::In.ReadToEnd())",
    "$out = [System.Security.Cryptography.ProtectedData]::" + operation +
      "($bytes, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)",
    "[Console]::Out.Write([Convert]::ToBase64String($out))",
  ].join("; ");
  const result = spawnSync(systemProgram("WindowsPowerShell\\v1.0\\powershell.exe"),
    ["-NoProfile", "-NonInteractive", "-Command", script], {
      input: input.toString("base64"), encoding: "utf8", windowsHide: true, timeout: 15000,
      env: { SystemRoot: process.env.SystemRoot, USERPROFILE: process.env.USERPROFILE,
        TEMP: process.env.TEMP, TMP: process.env.TMP, APPDATA: process.env.APPDATA },
    });
  if (result.status !== 0 || result.error) throw new Error("Windows DPAPI failed");
  return decode(result.stdout.trim(), operation === "Unprotect" ? 32 : undefined);
}

function fileKey(dir: string, create: boolean) {
  const runtime = join(dir, "runtime");
  if (create) ensurePrivateDirectory(runtime);
  else checkedPath(runtime, "directory", true);
  const file = join(runtime, "vault.key");
  if (!checkedPath(file, "file", true)) {
    if (!create) throw new Error("Missing vault key");
    writePrivateAtomic(file, randomBytes(32));
  }
  const key = readFileSync(file);
  if (key.length !== 32) throw new Error("Invalid vault key");
  return key;
}

function decrypt(dir: string, serialized: string): Secrets {
  const envelope = JSON.parse(serialized);
  const { version, backend: kind, wrappedKey, iv, tag, ciphertext, updatedAt } = envelope;
  if (version !== 1 || kind !== backend() || typeof updatedAt !== "string") throw new Error("Invalid vault");
  const key = kind === "windows-dpapi" ? dpapi("Unprotect", decode(wrappedKey)) : fileKey(dir, false);
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, decode(iv, 12));
    decipher.setAAD(Buffer.from(JSON.stringify([version, kind, updatedAt])));
    decipher.setAuthTag(decode(tag, 16));
    const plain = Buffer.concat([decipher.update(decode(ciphertext)), decipher.final()]);
    const values = JSON.parse(plain.toString("utf8"));
    if (!values || typeof values !== "object" || Array.isArray(values)) throw new Error("Invalid vault");
    for (const [name, value] of Object.entries(values as Secrets)) validateSecret(name, value);
    return values;
  } finally {
    key.fill(0);
  }
}

function readVault(dataDir: string): Secrets {
  const dir = resolve(dataDir);
  checkedPath(dir, "directory");
  const file = join(dir, "secrets.vault.json");
  const stat = checkedPath(file, "file", true);
  if (!stat) {
    cache.delete(dir);
    return {};
  }
  // Include file identity to catch same-size atomic replacements on coarse clocks.
  const stamp: Array<string | number> = [backend(), stat.mtimeMs, stat.size, stat.ino, stat.ctimeMs];
  if (backend() === "file-aes-gcm-0600") {
    checkedPath(join(dir, "runtime"), "directory", true);
    const keyFile = join(dir, "runtime", "vault.key");
    const key = checkedPath(keyFile, "file", true);
    if (!key) throw new Error("Missing vault key");
    const keyHash = createHash("sha256").update(readFileSync(keyFile)).digest("hex");
    stamp.push(key.ino, key.mtimeMs, key.ctimeMs, key.size, keyHash);
  }
  // An in-place rewrite can preserve every stat field within one filesystem tick.
  // Compare the encrypted bytes and authenticate that same snapshot on a miss.
  const serialized = readFileSync(file, "utf8");
  const id = stamp.join(":") + ":" + serialized;
  let entry = cache.get(dir);
  if (entry?.stamp !== id) {
    try {
      entry = { stamp: id, values: decrypt(dir, serialized) };
      cache.set(dir, entry);
    } catch {
      cache.delete(dir);
      throw new Error("Cannot authenticate vault. Check the backend, key and file integrity.");
    }
  }
  for (const value of Object.values(entry.values)) registerRuntimeSecret(value);
  return entry.values;
}

function update(dataDir: string, name: string, value?: string) {
  const dir = resolve(dataDir);
  checkedPath(dir, "directory");
  const lock = join(dir, "secrets.vault.lock");
  checkedPath(lock);
  return withFileLock(lock, () => {
    const values = { ...readVault(dir) };
    if (value === undefined) {
      if (!Object.hasOwn(values, name)) return false;
      delete values[name];
    } else {
      values[name] = value;
    }
    const kind = backend();
    const key = kind === "windows-dpapi" ? randomBytes(32) : fileKey(dir, true);
    try {
      const wrappedKey = kind === "windows-dpapi" ? dpapi("Protect", key).toString("base64") : undefined;
      const iv = randomBytes(12);
      const updatedAt = new Date().toISOString();
      const cipher = createCipheriv("aes-256-gcm", key, iv);
      cipher.setAAD(Buffer.from(JSON.stringify([1, kind, updatedAt])));
      const encrypted = Buffer.concat([cipher.update(JSON.stringify(values), "utf8"), cipher.final()]);
      const envelope = {
        version: 1, backend: kind, wrappedKey, iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64"),
        ciphertext: encrypted.toString("base64"), updatedAt,
      };
      writePrivateAtomic(join(dir, "secrets.vault.json"), JSON.stringify(envelope) + "\n");
      cache.delete(dir);
      if (value !== undefined) registerRuntimeSecret(value);
      return true;
    } finally {
      key.fill(0);
    }
  });
}

export function resolveSecret(dataDir: string, envName: string, env = process.env): string | undefined {
  checkName(envName);
  return credentialValue(envName, env) ?? readVault(dataDir)[envName];
}

export function hasSecret(dataDir: string, envName: string, env = process.env): boolean {
  return resolveSecret(dataDir, envName, env) !== undefined;
}

export function getSecretSource(dataDir: string, envName: string, env = process.env): SecretSource {
  checkName(envName);
  if (credentialValue(envName, env)) return "env";
  return Object.hasOwn(readVault(dataDir), envName) ? "vault" : "none";
}

export function getVaultBackendInfo(dataDir: string): Backend {
  readVault(dataDir);
  return backend();
}

export function setSecret(dataDir: string, envName: string, value: string) {
  validateSecret(envName, value);
  update(dataDir, envName, value);
}

export function deleteSecret(dataDir: string, envName: string) {
  checkName(envName);
  return update(dataDir, envName);
}

export function listSecretNames(dataDir: string): string[] {
  return Object.keys(readVault(dataDir)).sort();
}

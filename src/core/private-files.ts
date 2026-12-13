import { randomUUID } from "node:crypto";
import { lstatSync, mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export function checkedPath(path: string, kind: "file" | "directory" = "file", privateMode = false) {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (!stat) return;
  if (stat.isSymbolicLink() || !(kind === "file" ? stat.isFile() : stat.isDirectory())) {
    throw new Error("Unsafe file type or symlink");
  }
  if (privateMode && process.platform !== "win32" && (stat.mode & 0o077) !== 0) {
    throw new Error("Insecure permissions on private file or directory");
  }
  return stat;
}

export function ensurePrivateDirectory(path: string) {
  if (!checkedPath(path, "directory", true)) {
    mkdirSync(path, { recursive: true, mode: 0o700 });
    checkedPath(path, "directory", true);
  }
}

export function writePrivateAtomic(file: string, content: string | Buffer) {
  checkedPath(dirname(file), "directory");
  checkedPath(file);
  const tmp = file + "." + randomUUID() + ".tmp";
  writeFileSync(tmp, content, { flag: "wx", mode: 0o600 });
  try {
    checkedPath(file);
    renameSync(tmp, file);
  } finally {
    rmSync(tmp, { force: true });
  }
}

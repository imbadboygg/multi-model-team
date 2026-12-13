import { closeSync, mkdirSync, openSync, rmSync, statSync } from "node:fs";
import { dirname } from "node:path";

const STALE_LOCK_MS = 30_000;
const LOCK_WAIT_MS = 5_000;

function sleepSync(ms: number) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/**
 * 跨进程文件互斥锁（Windows / macOS / Linux 通用，零第三方依赖）。
 * 通过 O_EXCL (`wx`) 原子建锁文件，自动清理超时死锁。
 */
export function withFileLock<T>(lockPath: string, fn: () => T): T {
  mkdirSync(dirname(lockPath), { recursive: true, mode: 0o700 });
  const deadline = Date.now() + LOCK_WAIT_MS;
  let fd: number | null = null;

  while (fd === null) {
    try {
      fd = openSync(lockPath, "wx", 0o600);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== "EEXIST") throw error;
      try {
        const st = statSync(lockPath);
        if (Date.now() - st.mtimeMs > STALE_LOCK_MS) {
          rmSync(lockPath, { force: true });
          continue;
        }
      } catch {
        continue;
      }
      if (Date.now() >= deadline) {
        throw new Error("并发操作等待文件锁超时，请稍后重试。");
      }
      sleepSync(15);
    }
  }

  try {
    return fn();
  } finally {
    try { closeSync(fd); } catch { /* ignore */ }
    rmSync(lockPath, { force: true });
  }
}

/** 异步跨进程文件互斥锁：确保锁持续持有直到 async fn() 完成，绝不提前释放 */
export async function withFileLockAsync<T>(lockPath: string, fn: () => Promise<T>): Promise<T> {
  mkdirSync(dirname(lockPath), { recursive: true, mode: 0o700 });
  const deadline = Date.now() + LOCK_WAIT_MS;
  let fd: number | null = null;

  while (fd === null) {
    try {
      fd = openSync(lockPath, "wx", 0o600);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== "EEXIST") throw error;
      try {
        const st = statSync(lockPath);
        if (Date.now() - st.mtimeMs > STALE_LOCK_MS) {
          rmSync(lockPath, { force: true });
          continue;
        }
      } catch {
        continue;
      }
      if (Date.now() >= deadline) {
        throw new Error("并发操作等待文件锁超时，请稍后重试。");
      }
      await new Promise((r) => setTimeout(r, 20));
    }
  }

  try {
    return await fn();
  } finally {
    try { closeSync(fd); } catch { /* ignore */ }
    rmSync(lockPath, { force: true });
  }
}

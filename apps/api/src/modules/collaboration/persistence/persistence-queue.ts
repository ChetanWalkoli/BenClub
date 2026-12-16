import * as Y from 'yjs';
import { logger } from '../../../utils/logger.js';

export interface RetryConfig {
  maxRetries: number;
  baseRetryDelayMs: number;
}

export class RoomPersistenceQueue {
  private readonly chains = new Map<string, Promise<void>>();
  private readonly pendingCounts = new Map<string, number>();
  private readonly queuedUpdates = new Map<string, Uint8Array[]>();

  public getPendingCount(roomId: string): number {
    return this.pendingCounts.get(roomId) ?? 0;
  }

  public getTotalPendingCount(): number {
    let total = 0;
    for (const count of this.pendingCounts.values()) {
      total += count;
    }
    return total;
  }

  public getTotalBufferedCount(): number {
    let total = 0;
    for (const items of this.queuedUpdates.values()) {
      total += items.length;
    }
    return total;
  }

  /**
   * Executes an asynchronous operation strictly serialized per room while allowing
   * unrelated rooms to persist concurrently.
   */
  public enqueue<T>(roomId: string, task: () => Promise<T>): Promise<T> {
    const prev = this.chains.get(roomId) ?? Promise.resolve();
    this.pendingCounts.set(roomId, (this.pendingCounts.get(roomId) ?? 0) + 1);

    let resolveResult!: (value: T) => void;
    let rejectResult!: (err: unknown) => void;

    const resultPromise = new Promise<T>((resolve, reject) => {
      resolveResult = resolve;
      rejectResult = reject;
    });

    const next = prev
      .catch(() => undefined)
      .then(async () => {
        try {
          const val = await task();
          resolveResult(val);
        } catch (err) {
          rejectResult(err);
        } finally {
          const remaining = (this.pendingCounts.get(roomId) ?? 1) - 1;
          if (remaining <= 0) {
            this.pendingCounts.delete(roomId);
          } else {
            this.pendingCounts.set(roomId, remaining);
          }
        }
      });

    this.chains.set(roomId, next);
    void next.finally(() => {
      if (this.chains.get(roomId) === next) {
        this.chains.delete(roomId);
      }
    });

    return resultPromise;
  }

  /**
   * Buffers incoming binary updates per room and coalesces via Y.mergeUpdates if the
   * pending buffer reaches `maxQueueDepth`, preventing unbounded memory growth without dropping data.
   */
  public pushBufferedUpdate(roomId: string, update: Uint8Array, maxQueueDepth: number): number {
    let buffer = this.queuedUpdates.get(roomId);
    if (!buffer) {
      buffer = [];
      this.queuedUpdates.set(roomId, buffer);
    }

    buffer.push(update);
    if (buffer.length > maxQueueDepth) {
      const merged = Y.mergeUpdates(buffer);
      buffer.length = 0;
      buffer.push(merged);
    }
    return buffer.length;
  }

  public shiftBufferedUpdate(roomId: string): Uint8Array | null {
    const buffer = this.queuedUpdates.get(roomId);
    if (!buffer || buffer.length === 0) return null;
    const item = buffer.shift() ?? null;
    if (buffer.length === 0) {
      this.queuedUpdates.delete(roomId);
    }
    return item;
  }

  public getBufferedCount(roomId: string): number {
    return this.queuedUpdates.get(roomId)?.length ?? 0;
  }

  /**
   * Waits for all queued operations on a room to settle within a bounded timeout.
   */
  public async flush(roomId: string, timeoutMs: number): Promise<boolean> {
    const chain = this.chains.get(roomId);
    if (!chain) return true;

    let timer: ReturnType<typeof setTimeout> | null = null;
    const timeoutPromise = new Promise<'timeout'>((resolve) => {
      timer = setTimeout(() => resolve('timeout'), timeoutMs);
      timer.unref();
    });

    try {
      const outcome = await Promise.race([chain.then(() => 'done' as const), timeoutPromise]);
      return outcome === 'done';
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  public clearRoom(roomId: string): void {
    this.queuedUpdates.delete(roomId);
  }
}

export async function withExponentialBackoff<T>(
  operation: () => Promise<T>,
  config: RetryConfig,
  context: { roomId: string; action: string }
): Promise<T> {
  let attempt = 0;
  let lastError: unknown;

  while (attempt <= config.maxRetries) {
    try {
      return await operation();
    } catch (err) {
      lastError = err;
      if (attempt === config.maxRetries) {
        break;
      }
      const delayMs = config.baseRetryDelayMs * Math.pow(2, attempt);
      logger.warn('Retrying MongoDB persistence operation', {
        roomId: context.roomId,
        action: context.action,
        attempt: attempt + 1,
        delayMs,
      });
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      attempt += 1;
    }
  }

  throw lastError;
}

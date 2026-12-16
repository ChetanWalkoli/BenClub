import crypto from 'node:crypto';
import type mongoose from 'mongoose';
import * as Y from 'yjs';
import { CanvasDocument } from '../../../models/canvas-document.model.js';
import { CanvasDocumentUpdate } from '../../../models/canvas-document-update.model.js';
import { Workspace } from '../../../models/workspace.model.js';
import { logger } from '../../../utils/logger.js';
import type { RoomPersistenceHook } from '../collaboration.types.js';
import { compactRoomDocument, toUint8Array } from './document-compactor.js';
import { RoomPersistenceQueue, withExponentialBackoff } from './persistence-queue.js';
import {
  DEFAULT_BASE_RETRY_DELAY_MS,
  DEFAULT_COMPACTION_THRESHOLD,
  DEFAULT_MAX_QUEUE_DEPTH,
  DEFAULT_MAX_RETRIES,
  DEFAULT_MAX_SNAPSHOT_BYTES,
  DEFAULT_MAX_UPDATE_BYTES,
  DEFAULT_UNLOAD_FLUSH_TIMEOUT_MS,
  type CompactionResult,
  type MongoRoomPersistenceOptions,
  type PersistenceStatusEvent,
  type ServerPersistenceState,
} from './persistence.types.js';

export const PERSISTENCE_LOAD_ORIGIN = Symbol('benclub-mongo-persistence-load');

interface RoomRuntimeStatus {
  workspaceId: mongoose.Types.ObjectId;
  state: ServerPersistenceState;
  lastPersistedAt: string | null;
  uncompactedCount: number;
  errorMessage?: string;
}

function hashUpdate(update: Uint8Array): string {
  return crypto.createHash('sha256').update(update).digest('hex');
}

function isDuplicateKeyError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'code' in err && (err as { code?: number }).code === 11000;
}

/**
 * Durable MongoDB binary Yjs persistence implementation of `RoomPersistenceHook`.
 *
 * - Stores compacted snapshots in `CanvasDocument` (MongoDB Binary/Buffer).
 * - Stores incremental binary updates in `CanvasDocumentUpdate` with SHA-256 idempotency.
 * - Serializes writes and compaction per room via `RoomPersistenceQueue` with exponential backoff.
 * - Designed for a single backend writer instance in the 7-day MVP; horizontal multi-instance
 *   deployments should add distributed locking / pub-sub coordination.
 */
export class MongoRoomPersistence implements RoomPersistenceHook {
  private readonly queue = new RoomPersistenceQueue();
  private readonly roomStates = new Map<string, RoomRuntimeStatus>();
  private readonly statusListeners = new Set<(event: PersistenceStatusEvent) => void>();

  private readonly compactionThreshold: number;
  private readonly maxUpdateBytes: number;
  private readonly maxSnapshotBytes: number;
  private readonly maxQueueDepth: number;
  private readonly maxRetries: number;
  private readonly baseRetryDelayMs: number;
  private readonly unloadFlushTimeoutMs: number;

  constructor(options: MongoRoomPersistenceOptions = {}) {
    this.compactionThreshold = options.compactionThreshold ?? DEFAULT_COMPACTION_THRESHOLD;
    this.maxUpdateBytes = options.maxUpdateBytes ?? DEFAULT_MAX_UPDATE_BYTES;
    this.maxSnapshotBytes = options.maxSnapshotBytes ?? DEFAULT_MAX_SNAPSHOT_BYTES;
    this.maxQueueDepth = options.maxQueueDepth ?? DEFAULT_MAX_QUEUE_DEPTH;
    this.maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;
    this.baseRetryDelayMs = options.baseRetryDelayMs ?? DEFAULT_BASE_RETRY_DELAY_MS;
    this.unloadFlushTimeoutMs = options.unloadFlushTimeoutMs ?? DEFAULT_UNLOAD_FLUSH_TIMEOUT_MS;

    if (options.onStatusChange) {
      this.statusListeners.add(options.onStatusChange);
    }
  }

  public onStatusChange(listener: (event: PersistenceStatusEvent) => void): () => void {
    this.statusListeners.add(listener);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  public getRoomStatus(roomId: string): PersistenceStatusEvent {
    const runtime = this.roomStates.get(roomId);
    return {
      roomId,
      state: runtime?.state ?? 'idle',
      lastPersistedAt: runtime?.lastPersistedAt ?? null,
      pendingCount: this.queue.getPendingCount(roomId),
      ...(runtime?.errorMessage ? { errorMessage: runtime.errorMessage } : {}),
    };
  }

  public getHealthSummary(): {
    trackedRooms: number;
    pendingWrites: number;
    bufferedUpdates: number;
    errorRooms: number;
  } {
    let errorRooms = 0;
    for (const runtime of this.roomStates.values()) {
      if (runtime.state === 'error') {
        errorRooms += 1;
      }
    }
    return {
      trackedRooms: this.roomStates.size,
      pendingWrites: this.queue.getTotalPendingCount(),
      bufferedUpdates: this.queue.getTotalBufferedCount(),
      errorRooms,
    };
  }

  public async loadDocument(roomId: string, doc: Y.Doc): Promise<void> {
    const workspace = await Workspace.findOne({ collaborationRoomId: roomId })
      .select('_id')
      .lean();

    if (!workspace) {
      throw new Error(`Workspace not found for collaboration room ${roomId}`);
    }

    const [snapshotDoc, updates] = await Promise.all([
      CanvasDocument.findOne({ roomId }).lean(),
      CanvasDocumentUpdate.find({ roomId }).sort({ _id: 1 }).lean(),
    ]);

    // Validate stored workspace ownership relationship if a snapshot exists
    if (snapshotDoc && snapshotDoc.workspaceId.toString() !== workspace._id.toString()) {
      throw new Error(`Workspace ownership mismatch for persisted room ${roomId}`);
    }

    doc.transact(() => {
      const snapBytes = toUint8Array(snapshotDoc?.snapshotState);
      if (snapBytes.byteLength > 0) {
        Y.applyUpdate(doc, snapBytes, PERSISTENCE_LOAD_ORIGIN);
      }
      for (const row of updates) {
        const updateBytes = toUint8Array(row.updateData);
        if (updateBytes.byteLength > 0) {
          Y.applyUpdate(doc, updateBytes, PERSISTENCE_LOAD_ORIGIN);
        }
      }
    }, PERSISTENCE_LOAD_ORIGIN);

    const lastPersistedAt =
      updates.length > 0
        ? updates[updates.length - 1].createdAt.toISOString()
        : snapshotDoc?.lastPersistedAt?.toISOString() ?? null;

    this.roomStates.set(roomId, {
      workspaceId: workspace._id,
      state: lastPersistedAt ? 'saved' : 'idle',
      lastPersistedAt,
      uncompactedCount: updates.length,
    });

    this.emitStatus(roomId);
  }

  public onDocumentUpdate(roomId: string, update: Uint8Array, _doc: Y.Doc, origin?: unknown): void {
    // Do not re-persist updates that were just applied by loadDocument()
    if (origin === PERSISTENCE_LOAD_ORIGIN) {
      return;
    }

    if (!update || update.byteLength === 0) {
      return;
    }

    if (update.byteLength > this.maxUpdateBytes) {
      logger.warn('Rejected oversized Yjs persistence update', {
        roomId,
        bytes: update.byteLength,
        limit: this.maxUpdateBytes,
      });
      this.setRoomError(roomId, 'Document update exceeds maximum allowed persistence size');
      return;
    }

    const copy = new Uint8Array(update);
    this.queue.pushBufferedUpdate(roomId, copy, this.maxQueueDepth);

    const runtime = this.roomStates.get(roomId);
    if (runtime) {
      runtime.state = 'saving';
      runtime.errorMessage = undefined;
      this.emitStatus(roomId);
    }

    void this.queue
      .enqueue(roomId, async () => {
        const nextUpdate = this.queue.shiftBufferedUpdate(roomId);
        if (!nextUpdate) return;
        await this.persistUpdateWithRetry(roomId, nextUpdate);
      })
      .catch((err) => {
        logger.error('Failed to persist Yjs update after retries', {
          roomId,
          error: err instanceof Error ? err.message : String(err),
        });
      });
  }

  public async compactRoom(roomId: string): Promise<CompactionResult> {
    const workspaceId = await this.resolveWorkspaceId(roomId);
    return this.queue.enqueue(roomId, async () => {
      const result = await withExponentialBackoff(
        () => compactRoomDocument(roomId, workspaceId, this.maxSnapshotBytes),
        { maxRetries: this.maxRetries, baseRetryDelayMs: this.baseRetryDelayMs },
        { roomId, action: 'compact' }
      );

      const runtime = this.roomStates.get(roomId);
      if (runtime && result.compacted) {
        runtime.uncompactedCount = Math.max(0, runtime.uncompactedCount - result.removedUpdateCount);
        runtime.lastPersistedAt = new Date().toISOString();
        runtime.state = 'saved';
        runtime.errorMessage = undefined;
        this.emitStatus(roomId);
      }

      return result;
    });
  }

  public async flushRoom(roomId: string, timeoutMs = this.unloadFlushTimeoutMs): Promise<boolean> {
    return this.queue.flush(roomId, timeoutMs);
  }

  public async unloadDocument(roomId: string, _doc: Y.Doc): Promise<void> {
    const flushed = await this.queue.flush(roomId, this.unloadFlushTimeoutMs);
    if (!flushed) {
      logger.warn('Timed out waiting for pending persistence writes during room unload', {
        roomId,
        pending: this.queue.getPendingCount(roomId),
      });
      return;
    }

    const runtime = this.roomStates.get(roomId);
    if (runtime && runtime.uncompactedCount > 0 && runtime.state !== 'error') {
      try {
        await this.compactRoom(roomId);
      } catch (err) {
        // Update logs remain intact in MongoDB even if unload compaction fails
        logger.warn('Unload compaction failed; update log preserved for next recovery', {
          roomId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    // Only clear runtime state when no unsaved buffered items remain
    if (this.queue.getBufferedCount(roomId) === 0 && this.queue.getPendingCount(roomId) === 0) {
      this.queue.clearRoom(roomId);
      this.roomStates.delete(roomId);
    }
  }

  private async resolveWorkspaceId(roomId: string): Promise<mongoose.Types.ObjectId> {
    const existing = this.roomStates.get(roomId)?.workspaceId;
    if (existing) return existing;

    const workspace = await Workspace.findOne({ collaborationRoomId: roomId })
      .select('_id')
      .lean();
    if (!workspace) {
      throw new Error(`Workspace not found for collaboration room ${roomId}`);
    }

    this.roomStates.set(roomId, {
      workspaceId: workspace._id,
      state: 'idle',
      lastPersistedAt: null,
      uncompactedCount: 0,
    });
    return workspace._id;
  }

  private async persistUpdateWithRetry(roomId: string, update: Uint8Array): Promise<void> {
    const workspaceId = await this.resolveWorkspaceId(roomId);
    const updateId = hashUpdate(update);
    const now = new Date();

    try {
      let insertedNew = false;
      await withExponentialBackoff(
        async () => {
          try {
            await CanvasDocumentUpdate.create({
              workspaceId,
              roomId,
              updateId,
              updateData: Buffer.from(update),
              createdAt: now,
            });
            insertedNew = true;
          } catch (err) {
            if (isDuplicateKeyError(err)) {
              // Idempotent duplicate update — already durably persisted
              insertedNew = false;
              return;
            }
            throw err;
          }
        },
        { maxRetries: this.maxRetries, baseRetryDelayMs: this.baseRetryDelayMs },
        { roomId, action: 'insert-update' }
      );

      const runtime = this.roomStates.get(roomId);
      if (runtime) {
        if (insertedNew) {
          runtime.uncompactedCount += 1;
        }
        runtime.lastPersistedAt = now.toISOString();
        runtime.errorMessage = undefined;

        if (runtime.uncompactedCount >= this.compactionThreshold) {
          try {
            const compacted = await compactRoomDocument(roomId, workspaceId, this.maxSnapshotBytes);
            if (compacted.compacted) {
              runtime.uncompactedCount = Math.max(
                0,
                runtime.uncompactedCount - compacted.removedUpdateCount
              );
            }
          } catch (compactErr) {
            // Compaction failure must never discard already-persisted incremental update logs
            logger.warn('Background snapshot compaction failed; incremental updates preserved', {
              roomId,
              error: compactErr instanceof Error ? compactErr.message : String(compactErr),
            });
          }
        }

        // Only report 'saved' when no additional buffered updates are waiting behind this one
        runtime.state = this.queue.getBufferedCount(roomId) > 0 ? 'saving' : 'saved';
        this.emitStatus(roomId);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'MongoDB write failed';
      this.setRoomError(roomId, msg);
      throw err;
    }
  }

  private setRoomError(roomId: string, message: string): void {
    const runtime = this.roomStates.get(roomId);
    if (runtime) {
      runtime.state = 'error';
      runtime.errorMessage = message;
    }
    for (const listener of this.statusListeners) {
      listener({
        roomId,
        state: 'error',
        lastPersistedAt: runtime?.lastPersistedAt ?? null,
        pendingCount: this.queue.getPendingCount(roomId),
        errorMessage: message,
      });
    }
  }

  private emitStatus(roomId: string): void {
    const snapshot = this.getRoomStatus(roomId);
    for (const listener of this.statusListeners) {
      listener(snapshot);
    }
  }
}

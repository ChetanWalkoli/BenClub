export type ServerPersistenceState = 'idle' | 'saving' | 'saved' | 'error';

export interface PersistenceStatusEvent {
  roomId: string;
  state: ServerPersistenceState;
  lastPersistedAt: string | null;
  pendingCount: number;
  errorMessage?: string;
}

export interface CompactionResult {
  compacted: boolean;
  snapshotVersion: number;
  removedUpdateCount: number;
  snapshotBytes: number;
}

export interface MongoRoomPersistenceOptions {
  /** Number of incremental updates before triggering snapshot compaction (default: 40) */
  compactionThreshold?: number;
  /** Maximum binary update size in bytes (default: 1 MiB) */
  maxUpdateBytes?: number;
  /** Maximum compacted snapshot size in bytes (default: 10 MiB, safely below MongoDB 16 MiB BSON cap) */
  maxSnapshotBytes?: number;
  /** Maximum queued updates per room before coalescing via Y.mergeUpdates (default: 200) */
  maxQueueDepth?: number;
  /** Max retries for transient MongoDB write failures (default: 3) */
  maxRetries?: number;
  /** Initial retry backoff delay in ms (default: 100ms) */
  baseRetryDelayMs?: number;
  /** Maximum time to wait for pending writes during unload/shutdown (default: 5000ms) */
  unloadFlushTimeoutMs?: number;
  /** Optional listener invoked whenever a room's durability state changes */
  onStatusChange?: (event: PersistenceStatusEvent) => void;
}

export const DEFAULT_MAX_UPDATE_BYTES = 1 * 1024 * 1024; // 1 MiB
export const DEFAULT_MAX_SNAPSHOT_BYTES = 10 * 1024 * 1024; // 10 MiB
export const DEFAULT_COMPACTION_THRESHOLD = 40;
export const DEFAULT_MAX_QUEUE_DEPTH = 200;
export const DEFAULT_MAX_RETRIES = 3;
export const DEFAULT_BASE_RETRY_DELAY_MS = 100;
export const DEFAULT_UNLOAD_FLUSH_TIMEOUT_MS = 5000;

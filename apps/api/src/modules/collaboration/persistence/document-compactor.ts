import type mongoose from 'mongoose';
import * as Y from 'yjs';
import { CanvasDocument } from '../../../models/canvas-document.model.js';
import { CanvasDocumentUpdate } from '../../../models/canvas-document-update.model.js';
import { DEFAULT_MAX_SNAPSHOT_BYTES, type CompactionResult } from './persistence.types.js';

/**
 * Safely compacts a room's existing snapshot plus its incremental binary updates
 * into a single fresh snapshot.
 *
 * Durability invariants:
 * 1. Captures the exact `_id`s of the updates merged into the new snapshot (`coveredIds`).
 * 2. Persists the replacement snapshot to `CanvasDocument` BEFORE deleting any update logs.
 * 3. Deletes ONLY `_id: { $in: coveredIds }`, so any new update arriving concurrently during
 *    compaction is never deleted.
 * 4. If snapshot persistence fails, all update logs remain intact for recovery.
 */
export async function compactRoomDocument(
  roomId: string,
  workspaceId: mongoose.Types.ObjectId,
  maxSnapshotBytes = DEFAULT_MAX_SNAPSHOT_BYTES
): Promise<CompactionResult> {
  const [existingDoc, updates] = await Promise.all([
    CanvasDocument.findOne({ roomId }).lean(),
    CanvasDocumentUpdate.find({ roomId }).sort({ _id: 1 }).lean(),
  ]);

  if (updates.length === 0) {
    return {
      compacted: false,
      snapshotVersion: existingDoc?.snapshotVersion ?? 0,
      removedUpdateCount: 0,
      snapshotBytes: existingDoc?.snapshotState?.byteLength ?? 0,
    };
  }

  const coveredIds = updates.map((u) => u._id);
  const tempDoc = new Y.Doc({ gc: true });

  try {
    const existingBytes = toUint8Array(existingDoc?.snapshotState);
    if (existingBytes.byteLength > 0) {
      Y.applyUpdate(tempDoc, existingBytes);
    }

    for (const row of updates) {
      const updateBytes = toUint8Array(row.updateData);
      if (updateBytes.byteLength > 0) {
        Y.applyUpdate(tempDoc, updateBytes);
      }
    }

    const encodedSnapshot = Y.encodeStateAsUpdate(tempDoc);
    const encodedStateVector = Y.encodeStateVector(tempDoc);

    if (encodedSnapshot.byteLength > maxSnapshotBytes) {
      throw new Error(
        `Compacted snapshot (${encodedSnapshot.byteLength} bytes) exceeds limit (${maxSnapshotBytes} bytes)`
      );
    }

    const nextVersion = (existingDoc?.snapshotVersion ?? 0) + 1;
    const now = new Date();

    // Persist replacement snapshot FIRST before touching update logs
    await CanvasDocument.findOneAndUpdate(
      { roomId },
      {
        $set: {
          workspaceId,
          roomId,
          snapshotState: Buffer.from(encodedSnapshot),
          stateVector: Buffer.from(encodedStateVector),
          snapshotVersion: nextVersion,
          lastPersistedAt: now,
        },
      },
      { upsert: true, new: true }
    );

    // Only delete the exact update records that were included in the durable snapshot
    const deleteResult = await CanvasDocumentUpdate.deleteMany({
      roomId,
      _id: { $in: coveredIds },
    });

    return {
      compacted: true,
      snapshotVersion: nextVersion,
      removedUpdateCount: deleteResult.deletedCount ?? 0,
      snapshotBytes: encodedSnapshot.byteLength,
    };
  } finally {
    tempDoc.destroy();
  }
}

export function toUint8Array(data: unknown): Uint8Array {
  if (!data) return new Uint8Array(0);
  if (data instanceof Uint8Array) {
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  }
  // Mongoose `.lean()` returns BSON Binary instances with `{ buffer: Uint8Array, position: number }`
  if (typeof data === 'object' && 'buffer' in data) {
    const bsonBin = data as { buffer: unknown; position?: number };
    if (bsonBin.buffer instanceof Uint8Array) {
      const len = typeof bsonBin.position === 'number' ? bsonBin.position : bsonBin.buffer.byteLength;
      return new Uint8Array(bsonBin.buffer.buffer, bsonBin.buffer.byteOffset, len);
    }
  }
  return new Uint8Array(0);
}

import mongoose from 'mongoose';
import * as Y from 'yjs';
import { User } from '../../models/user.model.js';
import { Workspace } from '../../models/workspace.model.js';
import { WorkspaceSnapshot } from '../../models/workspace-snapshot.model.js';
import {
  AppError,
  BadRequestError,
  ConflictError,
  NotFoundError,
} from '../../utils/errors.js';
import { logger } from '../../utils/logger.js';
import { toUint8Array } from '../collaboration/persistence/document-compactor.js';
import { MongoRoomPersistence } from '../collaboration/persistence/mongo-room-persistence.js';
import { DEFAULT_MAX_SNAPSHOT_BYTES } from '../collaboration/persistence/persistence.types.js';
import {
  applySnapshotDiffToYDoc,
  decodeSnapshotBytes,
  extractCanvasFromYDoc,
  SNAPSHOT_RESTORE_ORIGIN,
  type ExtractedCanvasNode,
} from './snapshot-restorer.js';

export interface SnapshotSummaryDTO {
  id: string;
  workspaceId: string;
  name: string;
  createdBy: { id: string; name: string };
  createdAt: string;
  sizeBytes: number;
  documentRevision: string;
  nodeCount: number;
  edgeCount: number;
  isAutoSafety: boolean;
}

export interface SnapshotPreviewNodeDTO {
  id: string;
  type: ExtractedCanvasNode['type'];
  summary: string;
}

export interface SnapshotDetailDTO extends SnapshotSummaryDTO {
  preview: {
    nodes: SnapshotPreviewNodeDTO[];
    edgeCount: number;
  };
}

export interface RestoreSnapshotResultDTO {
  restoredSnapshot: SnapshotSummaryDTO;
  safetySnapshot: SnapshotSummaryDTO;
  newRevision: string;
  nodeCount: number;
  edgeCount: number;
}

export interface SnapshotServiceOptions {
  getActiveRoomDoc?: (roomId: string) => Y.Doc | null;
  persistence?: MongoRoomPersistence;
  maxSnapshotBytes?: number;
}

function summarizeNodeForPreview(node: ExtractedCanvasNode): string {
  switch (node.type) {
    case 'sticky':
      return (node.content ?? '').trim().slice(0, 100) || 'Empty sticky note';
    case 'text':
      return (node.content ?? '').trim().slice(0, 100) || 'Empty text block';
    case 'diagram':
      return node.title?.trim().slice(0, 100) || 'Untitled component';
    case 'shape':
      return node.label?.trim().slice(0, 100) || `${node.shapeKind ?? 'rectangle'} shape`;
  }
}

export class SnapshotService {
  private readonly getActiveRoomDoc?: (roomId: string) => Y.Doc | null;
  private readonly persistence: MongoRoomPersistence;
  private readonly maxSnapshotBytes: number;
  private readonly restoreChains = new Map<string, Promise<unknown>>();

  constructor(options: SnapshotServiceOptions = {}) {
    this.getActiveRoomDoc = options.getActiveRoomDoc;
    this.persistence = options.persistence ?? new MongoRoomPersistence();
    this.maxSnapshotBytes = options.maxSnapshotBytes ?? DEFAULT_MAX_SNAPSHOT_BYTES;
  }

  public async createSnapshot(
    workspaceId: string,
    userId: string,
    name: string,
    options: { isAutoSafety?: boolean } = {}
  ): Promise<SnapshotSummaryDTO> {
    const workspace = await Workspace.findById(workspaceId)
      .select('_id collaborationRoomId')
      .lean();
    if (!workspace) {
      throw new NotFoundError('Workspace not found');
    }

    const roomId = workspace.collaborationRoomId;
    const activeDoc = this.getActiveRoomDoc?.(roomId) ?? null;

    const tempDoc = new Y.Doc({ gc: true });
    let encodedBytes: Uint8Array;
    let extracted: ReturnType<typeof extractCanvasFromYDoc>;

    try {
      if (activeDoc) {
        // Read-only consistent binary capture without modifying active room
        encodedBytes = Y.encodeStateAsUpdate(activeDoc);
        if (encodedBytes.byteLength > 0) {
          Y.applyUpdate(tempDoc, encodedBytes);
        }
      } else {
        await this.persistence.loadDocument(roomId, tempDoc);
        encodedBytes = Y.encodeStateAsUpdate(tempDoc);
      }

      if (encodedBytes.byteLength > this.maxSnapshotBytes) {
        throw new AppError(
          413,
          `Canvas snapshot (${encodedBytes.byteLength} bytes) exceeds maximum allowed size (${this.maxSnapshotBytes} bytes)`,
          undefined,
          'SNAPSHOT_TOO_LARGE'
        );
      }

      extracted = extractCanvasFromYDoc(tempDoc);
    } finally {
      tempDoc.destroy();
    }

    const [created, creator] = await Promise.all([
      WorkspaceSnapshot.create({
        workspaceId: workspace._id,
        roomId,
        name: name.trim().slice(0, 120),
        snapshotState: Buffer.from(encodedBytes),
        createdBy: new mongoose.Types.ObjectId(userId),
        createdAt: new Date(),
        sizeBytes: encodedBytes.byteLength,
        documentRevision: extracted.revision,
        nodeCount: extracted.nodes.length,
        edgeCount: extracted.edges.length,
        isAutoSafety: Boolean(options.isAutoSafety),
      }),
      User.findById(userId).select('name').lean(),
    ]);

    return {
      id: created._id.toString(),
      workspaceId: created.workspaceId.toString(),
      name: created.name,
      createdBy: {
        id: userId,
        name: creator?.name ?? 'Member',
      },
      createdAt: created.createdAt.toISOString(),
      sizeBytes: created.sizeBytes,
      documentRevision: created.documentRevision,
      nodeCount: created.nodeCount,
      edgeCount: created.edgeCount,
      isAutoSafety: created.isAutoSafety,
    };
  }

  public async listSnapshots(
    workspaceId: string,
    limit = 50
  ): Promise<{ snapshots: SnapshotSummaryDTO[]; currentRevision: string }> {
    const workspace = await Workspace.findById(workspaceId)
      .select('_id collaborationRoomId')
      .lean();
    if (!workspace) {
      throw new NotFoundError('Workspace not found');
    }

    // Never select binary snapshotState when listing
    const [records, currentRevision] = await Promise.all([
      WorkspaceSnapshot.find({ workspaceId: workspace._id })
        .select('-snapshotState')
        .sort({ createdAt: -1 })
        .limit(limit)
        .lean(),
      this.getCurrentDocumentRevision(workspace.collaborationRoomId),
    ]);

    const userIds = Array.from(new Set(records.map((r) => r.createdBy.toString()))).map(
      (id) => new mongoose.Types.ObjectId(id)
    );
    const users = await User.find({ _id: { $in: userIds } })
      .select('name')
      .lean();
    const userMap = new Map(users.map((u) => [u._id.toString(), u.name]));

    const snapshots: SnapshotSummaryDTO[] = records.map((r) => ({
      id: r._id.toString(),
      workspaceId: r.workspaceId.toString(),
      name: r.name,
      createdBy: {
        id: r.createdBy.toString(),
        name: userMap.get(r.createdBy.toString()) ?? 'Former member',
      },
      createdAt: r.createdAt.toISOString(),
      sizeBytes: r.sizeBytes,
      documentRevision: r.documentRevision,
      nodeCount: r.nodeCount,
      edgeCount: r.edgeCount,
      isAutoSafety: r.isAutoSafety,
    }));

    return { snapshots, currentRevision };
  }

  public async getSnapshotDetail(
    workspaceId: string,
    snapshotId: string
  ): Promise<SnapshotDetailDTO> {
    if (!mongoose.Types.ObjectId.isValid(snapshotId)) {
      throw new BadRequestError('Invalid snapshot identifier');
    }

    const record = await WorkspaceSnapshot.findOne({
      _id: snapshotId,
      workspaceId: new mongoose.Types.ObjectId(workspaceId),
    }).lean();

    if (!record) {
      throw new NotFoundError('Snapshot not found');
    }

    const creator = await User.findById(record.createdBy).select('name').lean();
    const decoded = decodeSnapshotBytes(toUint8Array(record.snapshotState));

    return {
      id: record._id.toString(),
      workspaceId: record.workspaceId.toString(),
      name: record.name,
      createdBy: {
        id: record.createdBy.toString(),
        name: creator?.name ?? 'Former member',
      },
      createdAt: record.createdAt.toISOString(),
      sizeBytes: record.sizeBytes,
      documentRevision: record.documentRevision,
      nodeCount: record.nodeCount,
      edgeCount: record.edgeCount,
      isAutoSafety: record.isAutoSafety,
      preview: {
        nodes: decoded.nodes.slice(0, 40).map((node) => ({
          id: node.id,
          type: node.type,
          summary: summarizeNodeForPreview(node),
        })),
        edgeCount: decoded.edges.length,
      },
    };
  }

  public async restoreSnapshot(
    workspaceId: string,
    snapshotId: string,
    ownerId: string,
    expectedRevision?: string
  ): Promise<RestoreSnapshotResultDTO> {
    if (!mongoose.Types.ObjectId.isValid(snapshotId)) {
      throw new BadRequestError('Invalid snapshot identifier');
    }

    const workspace = await Workspace.findById(workspaceId)
      .select('_id collaborationRoomId')
      .lean();
    if (!workspace) {
      throw new NotFoundError('Workspace not found');
    }

    const roomId = workspace.collaborationRoomId;

    // Serialize restores per collaboration room so concurrent restores never race
    return this.runSerializedRestore(roomId, async () => {
      const targetRecord = await WorkspaceSnapshot.findOne({
        _id: snapshotId,
        workspaceId: workspace._id,
      }).lean();

      if (!targetRecord) {
        throw new NotFoundError('Snapshot not found in this workspace');
      }

      const targetBytes = toUint8Array(targetRecord.snapshotState);
      const targetContent = decodeSnapshotBytes(targetBytes);

      const activeDoc = this.getActiveRoomDoc?.(roomId) ?? null;
      let offlineDoc: Y.Doc | null = null;
      let workingDoc: Y.Doc;

      try {
        if (activeDoc) {
          workingDoc = activeDoc;
        } else {
          offlineDoc = new Y.Doc({ gc: true });
          await this.persistence.loadDocument(roomId, offlineDoc);
          workingDoc = offlineDoc;
        }

        const beforeContent = extractCanvasFromYDoc(workingDoc);

        // Stale-revision guard: reject if the canvas changed since the owner reviewed it
        if (expectedRevision && expectedRevision !== beforeContent.revision) {
          throw new AppError(
            409,
            'The canvas changed while you were reviewing this snapshot. Refresh history and confirm restoration again.',
            { currentRevision: [beforeContent.revision] },
            'SNAPSHOT_STALE_REVISION'
          );
        }

        // Create automatic safety snapshot before mutating the live canvas
        const safetyName = `Safety backup before restoring "${targetRecord.name}"`.slice(0, 120);
        const safetySnapshot = await this.createSnapshot(workspaceId, ownerId, safetyName, {
          isAutoSafety: true,
        });

        // Capture updates if operating on an inactive persisted document
        const offlineUpdates: Uint8Array[] = [];
        const onOfflineUpdate = (update: Uint8Array, origin: unknown) => {
          if (origin === SNAPSHOT_RESTORE_ORIGIN) {
            offlineUpdates.push(new Uint8Array(update));
          }
        };
        if (offlineDoc) {
          offlineDoc.on('update', onOfflineUpdate);
        }

        // Apply diff-based forward CRDT restoration transaction:
        // - If activeDoc: CollaborationRoom.handleDocUpdate immediately broadcasts to ALL WebSocket clients
        //   and forwards the update to MongoRoomPersistence!
        // - If offlineDoc: captured update is persisted directly to MongoRoomPersistence!
        applySnapshotDiffToYDoc(workingDoc, targetContent, {
          roomId,
          restoredFromSnapshotId: targetRecord._id.toString(),
        });

        if (offlineDoc) {
          offlineDoc.off('update', onOfflineUpdate);
          for (const u of offlineUpdates) {
            this.persistence.onDocumentUpdate(roomId, u, offlineDoc, SNAPSHOT_RESTORE_ORIGIN);
          }
        }

        // Ensure MongoDB persistence finishes before reporting success
        await this.persistence.flushRoom(roomId);

        const afterContent = extractCanvasFromYDoc(workingDoc);
        const targetCreator = await User.findById(targetRecord.createdBy).select('name').lean();

        logger.info('Workspace snapshot restored', {
          workspaceId,
          roomId,
          snapshotId: targetRecord._id.toString(),
          safetySnapshotId: safetySnapshot.id,
          restoredBy: ownerId,
          activeRoom: Boolean(activeDoc),
          nodeCount: afterContent.nodes.length,
          edgeCount: afterContent.edges.length,
        });

        return {
          restoredSnapshot: {
            id: targetRecord._id.toString(),
            workspaceId: targetRecord.workspaceId.toString(),
            name: targetRecord.name,
            createdBy: {
              id: targetRecord.createdBy.toString(),
              name: targetCreator?.name ?? 'Former member',
            },
            createdAt: targetRecord.createdAt.toISOString(),
            sizeBytes: targetRecord.sizeBytes,
            documentRevision: targetRecord.documentRevision,
            nodeCount: targetRecord.nodeCount,
            edgeCount: targetRecord.edgeCount,
            isAutoSafety: targetRecord.isAutoSafety,
          },
          safetySnapshot,
          newRevision: afterContent.revision,
          nodeCount: afterContent.nodes.length,
          edgeCount: afterContent.edges.length,
        };
      } finally {
        offlineDoc?.destroy();
      }
    });
  }

  private async getCurrentDocumentRevision(roomId: string): Promise<string> {
    const activeDoc = this.getActiveRoomDoc?.(roomId) ?? null;
    if (activeDoc) {
      return extractCanvasFromYDoc(activeDoc).revision;
    }

    const tempDoc = new Y.Doc({ gc: true });
    try {
      await this.persistence.loadDocument(roomId, tempDoc);
      return extractCanvasFromYDoc(tempDoc).revision;
    } finally {
      tempDoc.destroy();
    }
  }

  private runSerializedRestore<T>(roomId: string, task: () => Promise<T>): Promise<T> {
    const previous = this.restoreChains.get(roomId) ?? Promise.resolve();
    const next = previous.then(task);
    const tail = next
      .then(
        () => undefined,
        () => undefined
      )
      .finally(() => {
        if (this.restoreChains.get(roomId) === tail) {
          this.restoreChains.delete(roomId);
        }
      });
    this.restoreChains.set(roomId, tail);
    return next;
  }
}

export { ConflictError };

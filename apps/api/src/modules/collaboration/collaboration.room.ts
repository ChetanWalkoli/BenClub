import * as decoding from 'lib0/decoding';
import * as encoding from 'lib0/encoding';
import * as awarenessProtocol from 'y-protocols/awareness';
import * as syncProtocol from 'y-protocols/sync';
import * as Y from 'yjs';
import { WebSocket } from 'ws';
import { logger } from '../../utils/logger.js';
import { sanitizeAwarenessUpdate } from './awareness-sanitizer.js';
import type { AuthenticatedCollaborator, RoomPersistenceHook } from './collaboration.types.js';
import { PERSISTENCE_LOAD_ORIGIN } from './persistence/mongo-room-persistence.js';
import type { PersistenceStatusEvent } from './persistence/persistence.types.js';

const MESSAGE_SYNC = 0;
const MESSAGE_AWARENESS = 1;
const MESSAGE_PERSISTENCE = 4;
const HEARTBEAT_INTERVAL_MS = 30_000;

interface ConnectionEntry {
  ws: WebSocket;
  collaborator: AuthenticatedCollaborator;
  controlledClientIds: Set<number>;
  subscribedToPersistence: boolean;
  isAlive: boolean;
}

export class CollaborationRoom {
  public readonly roomId: string;
  public readonly doc: Y.Doc;
  public readonly awareness: awarenessProtocol.Awareness;

  private readonly connections = new Map<WebSocket, ConnectionEntry>();
  private readonly persistence?: RoomPersistenceHook;
  private readonly onEmpty?: (roomId: string) => void;
  private readonly heartbeatTimer: ReturnType<typeof setInterval>;
  private readonly unsubscribePersistenceStatus?: () => void;

  private loadPromise: Promise<void> | null = null;
  private loaded = false;
  private destroyed = false;

  constructor(
    roomId: string,
    options: { persistence?: RoomPersistenceHook; onEmpty?: (roomId: string) => void } = {}
  ) {
    this.roomId = roomId;
    this.doc = new Y.Doc({ gc: true });
    this.awareness = new awarenessProtocol.Awareness(this.doc);
    this.awareness.setLocalState(null);
    this.persistence = options.persistence;
    this.onEmpty = options.onEmpty;

    this.awareness.on('update', this.handleAwarenessUpdate);

    if (this.persistence?.onStatusChange) {
      this.unsubscribePersistenceStatus = this.persistence.onStatusChange((event) => {
        if (event.roomId === this.roomId) {
          this.broadcastPersistenceStatus(event);
        }
      });
    }

    this.heartbeatTimer = setInterval(() => {
      for (const entry of this.connections.values()) {
        if (!entry.isAlive) {
          entry.ws.terminate();
          this.removeConnection(entry.ws);
          continue;
        }
        entry.isAlive = false;
        if (entry.ws.readyState === WebSocket.OPEN) {
          entry.ws.ping();
        }
      }
    }, HEARTBEAT_INTERVAL_MS);
    this.heartbeatTimer.unref();
  }

  /**
   * Deduplicated room restoration. Concurrent joiners share the same promise and no client
   * can synchronize until MongoDB restoration succeeds and observers are attached.
   */
  public async ensureLoaded(): Promise<void> {
    if (this.loaded) return;

    if (!this.loadPromise) {
      this.loadPromise = (async () => {
        if (this.persistence) {
          await this.persistence.loadDocument(this.roomId, this.doc);
        }
        if (!this.destroyed) {
          this.doc.on('update', this.handleDocUpdate);
          this.loaded = true;
        }
      })();
    }

    await this.loadPromise;
  }

  public get clientCount(): number {
    return this.connections.size;
  }

  public get isLoaded(): boolean {
    return this.loaded && !this.destroyed;
  }

  public addConnection(ws: WebSocket, collaborator: AuthenticatedCollaborator): void {
    if (this.destroyed || !this.loaded) {
      ws.close(1011, 'Room unavailable');
      return;
    }

    const entry: ConnectionEntry = {
      ws,
      collaborator,
      controlledClientIds: new Set<number>(),
      subscribedToPersistence: false,
      isAlive: true,
    };
    this.connections.set(ws, entry);

    ws.binaryType = 'arraybuffer';

    ws.on('pong', () => {
      entry.isAlive = true;
    });

    ws.on('message', (data: Buffer | ArrayBuffer | Buffer[]) => {
      const payload = toUint8Array(data);
      if (payload.byteLength === 0) return;
      this.handleMessage(entry, payload);
    });

    ws.on('close', () => {
      this.removeConnection(ws);
    });

    ws.on('error', () => {
      this.removeConnection(ws);
    });

    // Send Sync Step 1 (our restored state vector so client sends only missing updates)
    const syncEncoder = encoding.createEncoder();
    encoding.writeVarUint(syncEncoder, MESSAGE_SYNC);
    syncProtocol.writeSyncStep1(syncEncoder, this.doc);
    this.sendBinary(ws, encoding.toUint8Array(syncEncoder));

    // Send current room awareness states to the newly joined client
    const awarenessStates = this.awareness.getStates();
    if (awarenessStates.size > 0) {
      const awarenessEncoder = encoding.createEncoder();
      encoding.writeVarUint(awarenessEncoder, MESSAGE_AWARENESS);
      encoding.writeVarUint8Array(
        awarenessEncoder,
        awarenessProtocol.encodeAwarenessUpdate(
          this.awareness,
          Array.from(awarenessStates.keys())
        )
      );
      this.sendBinary(ws, encoding.toUint8Array(awarenessEncoder));
    }
  }

  public disconnectUser(userId: string): void {
    for (const [ws, entry] of Array.from(this.connections.entries())) {
      if (entry.collaborator.id === userId) {
        try {
          ws.close(4003, 'Workspace access revoked');
        } catch {
          // ignore
        }
        this.removeConnection(ws);
      }
    }
  }

  public removeConnection(ws: WebSocket): void {
    const entry = this.connections.get(ws);
    if (!entry) return;

    this.connections.delete(ws);

    if (entry.controlledClientIds.size > 0) {
      awarenessProtocol.removeAwarenessStates(
        this.awareness,
        Array.from(entry.controlledClientIds),
        ws
      );
      entry.controlledClientIds.clear();
    }

    if (this.connections.size === 0) {
      this.onEmpty?.(this.roomId);
    }
  }

  public async destroy(options: { skipUnload?: boolean } = {}): Promise<void> {
    if (this.destroyed) return;
    this.destroyed = true;
    clearInterval(this.heartbeatTimer);
    this.unsubscribePersistenceStatus?.();

    for (const entry of Array.from(this.connections.values())) {
      try {
        entry.ws.close(1001, 'Server shutting down');
      } catch {
        // ignore
      }
    }
    this.connections.clear();

    this.doc.off('update', this.handleDocUpdate);
    this.awareness.off('update', this.handleAwarenessUpdate);

    if (this.persistence && this.loaded && !options.skipUnload) {
      await this.persistence.unloadDocument(this.roomId, this.doc);
    }

    this.awareness.destroy();
    this.doc.destroy();
  }

  private handleMessage(entry: ConnectionEntry, payload: Uint8Array): void {
    try {
      const decoder = decoding.createDecoder(payload);
      const messageType = decoding.readVarUint(decoder);

      if (messageType === MESSAGE_SYNC) {
        const encoder = encoding.createEncoder();
        encoding.writeVarUint(encoder, MESSAGE_SYNC);
        syncProtocol.readSyncMessage(decoder, encoder, this.doc, entry.ws);
        if (encoding.length(encoder) > 1) {
          this.sendBinary(entry.ws, encoding.toUint8Array(encoder));
        }
        return;
      }

      if (messageType === MESSAGE_AWARENESS) {
        const rawUpdate = decoding.readVarUint8Array(decoder);
        const otherOwned = new Set<number>();
        for (const other of this.connections.values()) {
          if (other.ws === entry.ws) continue;
          for (const cid of other.controlledClientIds) {
            otherOwned.add(cid);
          }
        }

        const sanitized = sanitizeAwarenessUpdate(
          rawUpdate,
          entry.collaborator,
          entry.controlledClientIds,
          otherOwned
        );

        if (sanitized) {
          awarenessProtocol.applyAwarenessUpdate(this.awareness, sanitized, entry.ws);
        }
        return;
      }

      // Opt-in persistence status channel so standard y-websocket clients never see unknown frames
      if (messageType === MESSAGE_PERSISTENCE) {
        entry.subscribedToPersistence = true;
        if (this.persistence?.getRoomStatus) {
          this.sendPersistenceStatus(entry.ws, this.persistence.getRoomStatus(this.roomId));
        }
      }
    } catch (err) {
      logger.warn('Malformed collaboration message rejected', {
        roomId: this.roomId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  private readonly handleDocUpdate = (update: Uint8Array, origin: unknown): void => {
    if (origin !== PERSISTENCE_LOAD_ORIGIN) {
      this.persistence?.onDocumentUpdate(this.roomId, update, this.doc, origin);
    }

    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, MESSAGE_SYNC);
    syncProtocol.writeUpdate(encoder, update);
    const message = encoding.toUint8Array(encoder);

    for (const entry of this.connections.values()) {
      if (entry.ws !== origin) {
        this.sendBinary(entry.ws, message);
      }
    }
  };

  private readonly handleAwarenessUpdate = (
    changes: { added: number[]; updated: number[]; removed: number[] },
    origin: unknown
  ): void => {
    const changedClients = [...changes.added, ...changes.updated, ...changes.removed];
    if (changedClients.length === 0) return;

    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, MESSAGE_AWARENESS);
    encoding.writeVarUint8Array(
      encoder,
      awarenessProtocol.encodeAwarenessUpdate(this.awareness, changedClients)
    );
    const message = encoding.toUint8Array(encoder);

    for (const entry of this.connections.values()) {
      if (
        entry.ws === origin &&
        changes.removed.length > 0 &&
        changes.added.length === 0 &&
        changes.updated.length === 0
      ) {
        continue;
      }
      this.sendBinary(entry.ws, message);
    }
  };

  private broadcastPersistenceStatus(event: PersistenceStatusEvent): void {
    const message = encodePersistenceStatusFrame(event);
    for (const entry of this.connections.values()) {
      if (entry.subscribedToPersistence) {
        this.sendBinary(entry.ws, message);
      }
    }
  }

  private sendPersistenceStatus(ws: WebSocket, event: PersistenceStatusEvent): void {
    this.sendBinary(ws, encodePersistenceStatusFrame(event));
  }

  private sendBinary(ws: WebSocket, message: Uint8Array): void {
    if (ws.readyState !== WebSocket.OPEN) return;
    ws.send(message, (err) => {
      if (err) {
        this.removeConnection(ws);
      }
    });
  }
}

function encodePersistenceStatusFrame(event: PersistenceStatusEvent): Uint8Array {
  const encoder = encoding.createEncoder();
  encoding.writeVarUint(encoder, MESSAGE_PERSISTENCE);
  encoding.writeVarString(
    encoder,
    JSON.stringify({
      state: event.state,
      lastPersistedAt: event.lastPersistedAt,
      pendingCount: event.pendingCount,
      ...(event.errorMessage ? { errorMessage: event.errorMessage } : {}),
    })
  );
  return encoding.toUint8Array(encoder);
}

function toUint8Array(data: Buffer | ArrayBuffer | Buffer[]): Uint8Array {
  if (data instanceof ArrayBuffer) {
    return new Uint8Array(data);
  }
  if (Array.isArray(data)) {
    const merged = Buffer.concat(data);
    return new Uint8Array(merged.buffer, merged.byteOffset, merged.byteLength);
  }
  return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
}

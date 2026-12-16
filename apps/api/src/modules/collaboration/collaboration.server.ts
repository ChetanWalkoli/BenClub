import type { IncomingMessage, Server as HttpServer } from 'node:http';
import type { Duplex } from 'node:stream';
import type { RequestHandler } from 'express';
import { WebSocketServer } from 'ws';
import { logger } from '../../utils/logger.js';
import { authenticateUpgradeRequest } from './collaboration.auth.js';
import { CollaborationRoom } from './collaboration.room.js';
import type { CollaborationServerHandle, RoomPersistenceHook } from './collaboration.types.js';

export interface AttachCollaborationOptions {
  sessionMiddleware: RequestHandler;
  allowedOrigin: string;
  persistence?: RoomPersistenceHook;
  maxPayloadBytes?: number;
  maxConnectionsPerUser?: number;
  maxConnectionsPerRoom?: number;
  emptyRoomTtlMs?: number;
}

const DEFAULT_MAX_PAYLOAD_BYTES = 2 * 1024 * 1024; // 2 MiB
const DEFAULT_MAX_CONNECTIONS_PER_USER = 20;
const DEFAULT_MAX_CONNECTIONS_PER_ROOM = 50;
const DEFAULT_EMPTY_ROOM_TTL_MS = 5 * 60 * 1000; // 5 minutes (in-memory Day 3 grace period)

function rejectUpgrade(socket: Duplex, statusCode: number, statusText: string): void {
  if (!socket.destroyed) {
    socket.write(
      `HTTP/1.1 ${statusCode} ${statusText}\r\n` +
        'Connection: close\r\n' +
        'Content-Type: text/plain\r\n' +
        'Content-Length: 0\r\n' +
        '\r\n'
    );
    socket.destroy();
  }
}

export function attachCollaborationServer(
  httpServer: HttpServer,
  options: AttachCollaborationOptions
): CollaborationServerHandle {
  const maxPayload = options.maxPayloadBytes ?? DEFAULT_MAX_PAYLOAD_BYTES;
  const maxConnectionsPerUser = options.maxConnectionsPerUser ?? DEFAULT_MAX_CONNECTIONS_PER_USER;
  const maxConnectionsPerRoom = options.maxConnectionsPerRoom ?? DEFAULT_MAX_CONNECTIONS_PER_ROOM;
  const emptyRoomTtlMs = options.emptyRoomTtlMs ?? DEFAULT_EMPTY_ROOM_TTL_MS;

  const wss = new WebSocketServer({
    noServer: true,
    maxPayload,
  });

  const rooms = new Map<string, CollaborationRoom>();
  const emptyTimers = new Map<string, ReturnType<typeof setTimeout>>();
  const userConnectionCounts = new Map<string, number>();

  const scheduleRoomCleanup = (roomId: string) => {
    const existing = emptyTimers.get(roomId);
    if (existing) clearTimeout(existing);

    const timer = setTimeout(() => {
      emptyTimers.delete(roomId);
      const room = rooms.get(roomId);
      if (room && room.clientCount === 0) {
        rooms.delete(roomId);
        void room.destroy();
      }
    }, emptyRoomTtlMs);
    timer.unref();
    emptyTimers.set(roomId, timer);
  };

  const getOrCreateRoom = (roomId: string): CollaborationRoom => {
    const pendingTimer = emptyTimers.get(roomId);
    if (pendingTimer) {
      clearTimeout(pendingTimer);
      emptyTimers.delete(roomId);
    }

    let room = rooms.get(roomId);
    if (!room) {
      room = new CollaborationRoom(roomId, {
        persistence: options.persistence,
        onEmpty: scheduleRoomCleanup,
      });
      rooms.set(roomId, room);
    }
    return room;
  };

  const handleUpgrade = async (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    if (!req.url || !req.url.startsWith('/collaboration/')) {
      rejectUpgrade(socket, 404, 'Not Found');
      return;
    }

    const authResult = await authenticateUpgradeRequest(
      req,
      options.sessionMiddleware,
      options.allowedOrigin
    );

    if (!authResult.ok) {
      logger.warn('WebSocket upgrade rejected', {
        statusCode: authResult.statusCode,
        reason: authResult.reason,
      });
      const statusText =
        authResult.statusCode === 401
          ? 'Unauthorized'
          : authResult.statusCode === 403
            ? 'Forbidden'
            : 'Bad Request';
      rejectUpgrade(socket, authResult.statusCode, statusText);
      return;
    }

    const { roomId, collaborator } = authResult.context;

    const currentUserConns = userConnectionCounts.get(collaborator.id) ?? 0;
    if (currentUserConns >= maxConnectionsPerUser) {
      logger.warn('WebSocket user connection limit exceeded', { userId: collaborator.id });
      rejectUpgrade(socket, 429, 'Too Many Requests');
      return;
    }

    const room = getOrCreateRoom(roomId);
    if (room.clientCount >= maxConnectionsPerRoom) {
      logger.warn('WebSocket room connection limit exceeded', { roomId });
      rejectUpgrade(socket, 429, 'Too Many Requests');
      return;
    }

    try {
      await room.ensureLoaded();
    } catch (err) {
      // Never admit clients to a failed/empty room that could replace persisted state
      if (rooms.get(roomId) === room) {
        rooms.delete(roomId);
      }
      await room.destroy({ skipUnload: true });
      logger.error('Failed to restore persisted collaboration room', {
        roomId,
        error: err instanceof Error ? err.message : String(err),
      });
      rejectUpgrade(socket, 503, 'Service Unavailable');
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      const nextCount = (userConnectionCounts.get(collaborator.id) ?? 0) + 1;
      userConnectionCounts.set(collaborator.id, nextCount);

      let decremented = false;
      const releaseUserSlot = () => {
        if (decremented) return;
        decremented = true;
        const count = (userConnectionCounts.get(collaborator.id) ?? 1) - 1;
        if (count <= 0) userConnectionCounts.delete(collaborator.id);
        else userConnectionCounts.set(collaborator.id, count);
      };

      ws.once('close', releaseUserSlot);
      ws.once('error', releaseUserSlot);

      room.addConnection(ws, collaborator);
    });
  };

  httpServer.on('upgrade', (req, socket, head) => {
    void handleUpgrade(req, socket, head);
  });

  return {
    getActiveRoomCount: () => rooms.size,
    getTotalClientCount: () => {
      let total = 0;
      for (const room of rooms.values()) {
        total += room.clientCount;
      }
      return total;
    },
    getRoomClientCount: (roomId: string) => rooms.get(roomId)?.clientCount ?? 0,
    getActiveRoomDoc: (roomId: string) => {
      const room = rooms.get(roomId);
      return room && room.isLoaded ? room.doc : null;
    },
    disconnectUserFromRoom: (roomId: string, userId: string) => {
      rooms.get(roomId)?.disconnectUser(userId);
    },
    close: async () => {
      for (const timer of emptyTimers.values()) {
        clearTimeout(timer);
      }
      emptyTimers.clear();

      await Promise.all(Array.from(rooms.values()).map((room) => room.destroy()));
      rooms.clear();
      userConnectionCounts.clear();

      await new Promise<void>((resolve) => {
        wss.close(() => resolve());
      });
    },
  };
}

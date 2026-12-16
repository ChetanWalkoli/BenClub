import * as decoding from 'lib0/decoding';
import * as encoding from 'lib0/encoding';
import type { AuthenticatedCollaborator } from './collaboration.types.js';

interface SanitizedAwarenessPayload {
  user: {
    id: string;
    name: string;
    role: 'owner' | 'editor';
    color: string;
  };
  cursor: { x: number; y: number } | null;
  selectedNodeIds: string[];
}

const MAX_AWARENESS_ENTRIES_PER_FRAME = 16;
const MAX_SELECTED_NODES = 100;

function sanitizeCursor(raw: unknown): { x: number; y: number } | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as { x?: unknown; y?: unknown };
  if (
    typeof candidate.x === 'number' &&
    typeof candidate.y === 'number' &&
    Number.isFinite(candidate.x) &&
    Number.isFinite(candidate.y)
  ) {
    return {
      x: Math.round(candidate.x * 10) / 10,
      y: Math.round(candidate.y * 10) / 10,
    };
  }
  return null;
}

function sanitizeSelectedNodeIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const result: string[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && item.length > 0 && item.length <= 64) {
      result.push(item);
      if (result.length >= MAX_SELECTED_NODES) break;
    }
  }
  return result;
}

/**
 * Decodes an incoming y-protocols/awareness binary update, prevents clientID hijacking
 * across sockets, strips any client-spoofed identity fields, and injects the socket's
 * server-authenticated collaborator profile.
 */
export function sanitizeAwarenessUpdate(
  rawUpdate: Uint8Array,
  collaborator: AuthenticatedCollaborator,
  ownedClientIds: Set<number>,
  allOtherOwnedClientIds: Set<number>
): Uint8Array | null {
  try {
    const decoder = decoding.createDecoder(rawUpdate);
    const count = decoding.readVarUint(decoder);
    if (count === 0 || count > MAX_AWARENESS_ENTRIES_PER_FRAME) {
      return null;
    }

    const sanitizedEntries: Array<{ clientID: number; clock: number; stateJson: string }> = [];

    for (let i = 0; i < count; i += 1) {
      const clientID = decoding.readVarUint(decoder);
      const clock = decoding.readVarUint(decoder);
      const rawStateString = decoding.readVarString(decoder);

      // Block a socket from forging awareness updates for another socket's clientID
      if (allOtherOwnedClientIds.has(clientID)) {
        continue;
      }

      const parsed: unknown = JSON.parse(rawStateString);

      if (parsed === null) {
        ownedClientIds.delete(clientID);
        sanitizedEntries.push({ clientID, clock, stateJson: 'null' });
        continue;
      }

      if (typeof parsed !== 'object') {
        continue;
      }

      ownedClientIds.add(clientID);
      const record = parsed as Record<string, unknown>;

      const sanitized: SanitizedAwarenessPayload = {
        user: {
          id: collaborator.id,
          name: collaborator.name,
          role: collaborator.role,
          color: collaborator.color,
        },
        cursor: sanitizeCursor(record.cursor),
        selectedNodeIds: sanitizeSelectedNodeIds(record.selectedNodeIds),
      };

      sanitizedEntries.push({
        clientID,
        clock,
        stateJson: JSON.stringify(sanitized),
      });
    }

    if (sanitizedEntries.length === 0) {
      return null;
    }

    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, sanitizedEntries.length);
    for (const entry of sanitizedEntries) {
      encoding.writeVarUint(encoder, entry.clientID);
      encoding.writeVarUint(encoder, entry.clock);
      encoding.writeVarString(encoder, entry.stateJson);
    }

    return encoding.toUint8Array(encoder);
  } catch {
    return null;
  }
}

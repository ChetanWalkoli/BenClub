/* eslint-disable react-refresh/only-export-components */
import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { IndexeddbPersistence } from 'y-indexeddb';
import { WebsocketProvider } from 'y-websocket';
import * as Y from 'yjs';
import type { CanvasSnapshot } from '../../canvas/types/canvas.types';
import { useCanvasUiStore } from '../../canvas/state/canvasStore';
import { YjsCanvasAdapter } from '../adapters/YjsCanvasAdapter';
import type {
  CollaborationConnectionStatus,
  CollaboratorCursor,
  CollaboratorUser,
  LocalPersistenceStatus,
  RemoteCollaboratorState,
  ServerPersistenceStatus,
} from '../types/collaboration.types';
import { clearDay2LocalDraft, readDay2LocalDraft } from '../utils/draftMigration';

const MESSAGE_PERSISTENCE = 4;
const INDEXEDDB_PREFIX = 'benclub:doc:';
const INDEXEDDB_INIT_TIMEOUT_MS = 2500;

export interface CollaborationContextValue {
  roomId: string;
  adapter: YjsCanvasAdapter | null;
  status: CollaborationConnectionStatus;
  isSynced: boolean;
  localPersistenceStatus: LocalPersistenceStatus;
  serverPersistenceStatus: ServerPersistenceStatus;
  lastSavedAt: string | null;
  persistenceError: string | null;
  collaborators: RemoteCollaboratorState[];
  remoteCursors: RemoteCollaboratorState[];
  remoteSelectionByNodeId: Map<string, CollaboratorUser[]>;
  updateLocalCursor: (cursor: CollaboratorCursor | null) => void;
  pendingDraft: CanvasSnapshot | null;
  importPendingDraft: () => void;
  dismissPendingDraft: () => void;
}

export const CollaborationContext = createContext<CollaborationContextValue | null>(null);

const LOCAL_PALETTE = [
  '#0f6b61',
  '#b45309',
  '#2563eb',
  '#9f1239',
  '#4d7c0f',
  '#6d28d9',
] as const;

function pickLocalColor(userId: string): string {
  let hash = 0;
  for (let i = 0; i < userId.length; i += 1) {
    hash = (hash * 31 + userId.charCodeAt(i)) >>> 0;
  }
  return LOCAL_PALETTE[hash % LOCAL_PALETTE.length];
}

function getCollaborationWsBaseUrl(): string {
  const apiBase = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim();
  if (apiBase) {
    try {
      const parsed = new URL(apiBase);
      const wsProtocol = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${wsProtocol}//${parsed.host}/collaboration`;
    } catch {
      // Fall back to same-origin below
    }
  }
  const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${wsProtocol}//${window.location.host}/collaboration`;
}

/**
 * Decodes a lib0 varString payload directly from a lib0 Decoder without adding an extra bundle dep.
 */
function readPersistencePayload(decoder: { arr: Uint8Array; pos: number }): {
  state: ServerPersistenceStatus;
  lastPersistedAt: string | null;
  errorMessage?: string;
} | null {
  try {
    let length = 0;
    let shift = 0;
    while (decoder.pos < decoder.arr.length) {
      const byte = decoder.arr[decoder.pos++];
      length |= (byte & 0x7f) << shift;
      if ((byte & 0x80) === 0) break;
      shift += 7;
    }
    const slice = decoder.arr.subarray(decoder.pos, decoder.pos + length);
    decoder.pos += length;
    const json = new TextDecoder().decode(slice);
    const parsed = JSON.parse(json) as {
      state?: ServerPersistenceStatus;
      lastPersistedAt?: string | null;
      errorMessage?: string;
    };
    if (
      parsed.state !== 'idle' &&
      parsed.state !== 'saving' &&
      parsed.state !== 'saved' &&
      parsed.state !== 'error'
    ) {
      return null;
    }
    return {
      state: parsed.state,
      lastPersistedAt: parsed.lastPersistedAt ?? null,
      errorMessage: parsed.errorMessage,
    };
  } catch {
    return null;
  }
}

export interface YjsCollaborationProviderProps {
  roomId: string;
  currentUser: {
    id: string;
    name: string;
    role: 'owner' | 'editor';
  };
  children: ReactNode;
}

export function YjsCollaborationProvider({
  roomId,
  currentUser,
  children,
}: YjsCollaborationProviderProps) {
  const [adapter, setAdapter] = useState<YjsCanvasAdapter | null>(null);
  const [status, setStatus] = useState<CollaborationConnectionStatus>('loading-local');
  const [isSynced, setIsSynced] = useState(false);
  const [localPersistenceStatus, setLocalPersistenceStatus] =
    useState<LocalPersistenceStatus>('loading');
  const [serverPersistenceStatus, setServerPersistenceStatus] =
    useState<ServerPersistenceStatus>('idle');
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [persistenceError, setPersistenceError] = useState<string | null>(null);
  const [collaborators, setCollaborators] = useState<RemoteCollaboratorState[]>([]);
  const [pendingDraft, setPendingDraft] = useState<CanvasSnapshot | null>(null);

  const providerRef = useRef<WebsocketProvider | null>(null);
  const idbRef = useRef<IndexeddbPersistence | null>(null);
  const adapterRef = useRef<YjsCanvasAdapter | null>(null);
  const hasConnectedOnceRef = useRef(false);
  const lastCursorSentAtRef = useRef(0);
  const draftCheckedRef = useRef(false);

  const selectedNodeIds = useCanvasUiStore((s) => s.selectedNodeIds);

  useEffect(() => {
    let active = true;
    hasConnectedOnceRef.current = false;
    draftCheckedRef.current = false;

    setStatus('loading-local');
    setIsSynced(false);
    setLocalPersistenceStatus('loading');
    setServerPersistenceStatus('idle');
    setLastSavedAt(null);
    setPersistenceError(null);
    setPendingDraft(null);

    const doc = new Y.Doc({ gc: true });
    const yjsAdapter = new YjsCanvasAdapter(roomId, doc);
    adapterRef.current = yjsAdapter;
    setAdapter(yjsAdapter);

    let idb: IndexeddbPersistence | null = null;
    let provider: WebsocketProvider | null = null;
    let cleanupNetworkListeners: (() => void) | null = null;

    const startNetworkSync = () => {
      if (!active) return;

      const isOfflineNow = typeof navigator !== 'undefined' && navigator.onLine === false;
      setStatus(isOfflineNow ? 'disconnected' : 'connecting');

      const wsBaseUrl = getCollaborationWsBaseUrl();
      const wsProvider = new WebsocketProvider(wsBaseUrl, roomId, doc, {
        connect: !isOfflineNow,
        maxBackoffTime: 5000,
      });
      provider = wsProvider;
      providerRef.current = wsProvider;

      // Register opt-in server persistence status channel (messageType = 4)
      const handlers = wsProvider.messageHandlers as unknown as Record<
        number,
        (encoder: unknown, decoder: { arr: Uint8Array; pos: number }) => void
      >;
      handlers[MESSAGE_PERSISTENCE] = (_encoder, decoder) => {
        if (!active) return;
        const payload = readPersistencePayload(decoder);
        if (!payload) return;
        setServerPersistenceStatus(payload.state);
        if (payload.lastPersistedAt) {
          setLastSavedAt(payload.lastPersistedAt);
        }
        if (payload.state === 'error') {
          setPersistenceError(payload.errorMessage ?? 'Failed to save changes to server');
        } else {
          setPersistenceError(null);
        }
      };

      const localColor = pickLocalColor(currentUser.id);
      wsProvider.awareness.setLocalState({
        user: {
          id: currentUser.id,
          name: currentUser.name,
          role: currentUser.role,
          color: localColor,
        },
        cursor: null,
        selectedNodeIds: useCanvasUiStore.getState().selectedNodeIds,
      });

      const subscribeServerPersistence = () => {
        if (wsProvider.ws && wsProvider.ws.readyState === WebSocket.OPEN) {
          try {
            wsProvider.ws.send(new Uint8Array([MESSAGE_PERSISTENCE]));
          } catch {
            // Ignore transient send errors
          }
        }
      };

      const syncAwarenessList = () => {
        if (!active) return;
        const ownClientId = wsProvider.awareness.clientID;
        const list: RemoteCollaboratorState[] = [];

        wsProvider.awareness.getStates().forEach((rawState, clientId) => {
          if (!rawState || typeof rawState !== 'object') return;
          const state = rawState as {
            user?: CollaboratorUser;
            cursor?: CollaboratorCursor | null;
            selectedNodeIds?: string[];
          };
          if (!state.user || typeof state.user.name !== 'string') return;

          list.push({
            clientId,
            user: state.user,
            cursor:
              state.cursor &&
              typeof state.cursor.x === 'number' &&
              typeof state.cursor.y === 'number'
                ? state.cursor
                : null,
            selectedNodeIds: Array.isArray(state.selectedNodeIds) ? state.selectedNodeIds : [],
            isSelf: clientId === ownClientId,
          });
        });

        setCollaborators(list);
      };

      const handleStatus = (event: { status: 'connecting' | 'connected' | 'disconnected' }) => {
        if (!active) return;
        if (event.status === 'connected') {
          hasConnectedOnceRef.current = true;
          subscribeServerPersistence();
          setStatus(wsProvider.synced ? 'synced' : 'synchronizing');
        } else if (event.status === 'connecting') {
          setStatus(hasConnectedOnceRef.current ? 'reconnecting' : 'connecting');
        } else {
          setIsSynced(false);
          const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
          setStatus(offline ? 'disconnected' : hasConnectedOnceRef.current ? 'reconnecting' : 'disconnected');
        }
      };

      const handleSync = (synced: boolean) => {
        if (!active) return;
        setIsSynced(synced);
        if (synced) {
          hasConnectedOnceRef.current = true;
          subscribeServerPersistence();
          setStatus('synced');

          if (!draftCheckedRef.current) {
            draftCheckedRef.current = true;
            const draft = readDay2LocalDraft(roomId);
            const sharedSnap = yjsAdapter.getSnapshot();
            if (draft && sharedSnap.nodes.length === 0 && sharedSnap.edges.length === 0) {
              setPendingDraft(draft);
            }
          }
        } else {
          setStatus(wsProvider.wsconnected ? 'synchronizing' : 'reconnecting');
        }
      };

      const handleConnectionError = () => {
        if (!active) return;
        const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
        setStatus(offline ? 'disconnected' : hasConnectedOnceRef.current ? 'reconnecting' : 'error');
      };

      const handleOnline = () => {
        if (!active) return;
        setStatus(hasConnectedOnceRef.current ? 'reconnecting' : 'connecting');
        wsProvider.connect();
      };

      const handleOffline = () => {
        if (!active) return;
        setIsSynced(false);
        setStatus('disconnected');
        wsProvider.disconnect();
      };

      const handlePageHide = () => {
        wsProvider.awareness.setLocalState(null);
        wsProvider.disconnect();
      };

      wsProvider.on('status', handleStatus);
      wsProvider.on('sync', handleSync);
      wsProvider.on('connection-error', handleConnectionError);
      wsProvider.awareness.on('change', syncAwarenessList);
      window.addEventListener('online', handleOnline);
      window.addEventListener('offline', handleOffline);
      window.addEventListener('pagehide', handlePageHide);

      syncAwarenessList();

      cleanupNetworkListeners = () => {
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('offline', handleOffline);
        window.removeEventListener('pagehide', handlePageHide);
        wsProvider.awareness.setLocalState(null);
        wsProvider.awareness.off('change', syncAwarenessList);
        wsProvider.off('status', handleStatus);
        wsProvider.off('sync', handleSync);
        wsProvider.off('connection-error', handleConnectionError);
      };
    };

    // Layer A: Initialize IndexedDB persistence BEFORE establishing WebSocket sync
    const initLocalPersistence = async () => {
      if (typeof indexedDB === 'undefined') {
        if (active) {
          setLocalPersistenceStatus('unavailable');
          startNetworkSync();
        }
        return;
      }

      try {
        idb = new IndexeddbPersistence(`${INDEXEDDB_PREFIX}${roomId}`, doc);
        idbRef.current = idb;

        let timeoutId: ReturnType<typeof setTimeout> | null = null;
        const timeoutPromise = new Promise<'timeout'>((resolve) => {
          timeoutId = setTimeout(() => resolve('timeout'), INDEXEDDB_INIT_TIMEOUT_MS);
        });

        const outcome = await Promise.race([
          idb.whenSynced.then(() => 'synced' as const),
          timeoutPromise,
        ]);

        if (timeoutId) clearTimeout(timeoutId);
        if (!active) return;

        if (outcome === 'synced') {
          setLocalPersistenceStatus('ready');
        } else {
          setLocalPersistenceStatus('error');
          setPersistenceError('Local storage took too long to initialize');
        }
      } catch {
        if (!active) return;
        setLocalPersistenceStatus('error');
        setPersistenceError('Browser offline storage is unavailable');
      }

      startNetworkSync();
    };

    void initLocalPersistence();

    return () => {
      active = false;
      cleanupNetworkListeners?.();
      if (provider) {
        provider.destroy();
        providerRef.current = null;
      }
      if (idb) {
        void idb.destroy();
        idbRef.current = null;
      }
      yjsAdapter.dispose();
      adapterRef.current = null;
      doc.destroy();
      setAdapter(null);
    };
  }, [roomId, currentUser.id, currentUser.name, currentUser.role]);

  // Mirror local transient selection into ephemeral Awareness
  useEffect(() => {
    const provider = providerRef.current;
    if (!provider) return;
    provider.awareness.setLocalStateField('selectedNodeIds', selectedNodeIds);
  }, [selectedNodeIds]);

  const updateLocalCursor = useCallback((cursor: CollaboratorCursor | null) => {
    const provider = providerRef.current;
    if (!provider) return;

    const now = performance.now();
    if (cursor !== null && now - lastCursorSentAtRef.current < 32) {
      return;
    }
    lastCursorSentAtRef.current = now;
    provider.awareness.setLocalStateField('cursor', cursor);
  }, []);

  const importPendingDraft = useCallback(() => {
    const currentAdapter = adapterRef.current;
    if (!currentAdapter || !pendingDraft) return;
    currentAdapter.importSnapshotIfEmpty(pendingDraft);
    clearDay2LocalDraft(roomId);
    setPendingDraft(null);
  }, [pendingDraft, roomId]);

  const dismissPendingDraft = useCallback(() => {
    clearDay2LocalDraft(roomId);
    setPendingDraft(null);
  }, [roomId]);

  const remoteCursors = useMemo(
    () => collaborators.filter((c) => !c.isSelf && c.cursor !== null),
    [collaborators]
  );

  const remoteSelectionByNodeId = useMemo(() => {
    const map = new Map<string, CollaboratorUser[]>();
    for (const collab of collaborators) {
      if (collab.isSelf) continue;
      for (const nodeId of collab.selectedNodeIds) {
        const list = map.get(nodeId) ?? [];
        if (!list.some((u) => u.id === collab.user.id)) {
          list.push(collab.user);
        }
        map.set(nodeId, list);
      }
    }
    return map;
  }, [collaborators]);

  const contextValue = useMemo<CollaborationContextValue>(
    () => ({
      roomId,
      adapter,
      status,
      isSynced,
      localPersistenceStatus,
      serverPersistenceStatus,
      lastSavedAt,
      persistenceError,
      collaborators,
      remoteCursors,
      remoteSelectionByNodeId,
      updateLocalCursor,
      pendingDraft,
      importPendingDraft,
      dismissPendingDraft,
    }),
    [
      roomId,
      adapter,
      status,
      isSynced,
      localPersistenceStatus,
      serverPersistenceStatus,
      lastSavedAt,
      persistenceError,
      collaborators,
      remoteCursors,
      remoteSelectionByNodeId,
      updateLocalCursor,
      pendingDraft,
      importPendingDraft,
      dismissPendingDraft,
    ]
  );

  return (
    <CollaborationContext.Provider value={contextValue}>
      {children}
    </CollaborationContext.Provider>
  );
}

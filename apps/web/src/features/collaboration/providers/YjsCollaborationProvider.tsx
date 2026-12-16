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
import { WebsocketProvider } from 'y-websocket';
import * as Y from 'yjs';
import type { CanvasSnapshot } from '../../canvas/types/canvas.types';
import { useCanvasUiStore } from '../../canvas/state/canvasStore';
import { YjsCanvasAdapter } from '../adapters/YjsCanvasAdapter';
import type {
  CollaborationConnectionStatus,
  CollaboratorCursor,
  CollaboratorUser,
  RemoteCollaboratorState,
} from '../types/collaboration.types';
import { clearDay2LocalDraft, readDay2LocalDraft } from '../utils/draftMigration';

export interface CollaborationContextValue {
  roomId: string;
  adapter: YjsCanvasAdapter | null;
  status: CollaborationConnectionStatus;
  isSynced: boolean;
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
  const [status, setStatus] = useState<CollaborationConnectionStatus>('connecting');
  const [isSynced, setIsSynced] = useState(false);
  const [collaborators, setCollaborators] = useState<RemoteCollaboratorState[]>([]);
  const [pendingDraft, setPendingDraft] = useState<CanvasSnapshot | null>(null);

  const providerRef = useRef<WebsocketProvider | null>(null);
  const adapterRef = useRef<YjsCanvasAdapter | null>(null);
  const hasConnectedOnceRef = useRef(false);
  const lastCursorSentAtRef = useRef(0);
  const draftCheckedRef = useRef(false);

  const selectedNodeIds = useCanvasUiStore((s) => s.selectedNodeIds);

  useEffect(() => {
    let active = true;
    hasConnectedOnceRef.current = false;
    draftCheckedRef.current = false;
    setStatus('connecting');
    setIsSynced(false);
    setPendingDraft(null);

    const doc = new Y.Doc({ gc: true });
    const yjsAdapter = new YjsCanvasAdapter(roomId, doc);
    adapterRef.current = yjsAdapter;
    setAdapter(yjsAdapter);

    const wsBaseUrl = getCollaborationWsBaseUrl();
    const provider = new WebsocketProvider(wsBaseUrl, roomId, doc, {
      connect: true,
      maxBackoffTime: 5000,
    });
    providerRef.current = provider;

    const localColor = pickLocalColor(currentUser.id);
    provider.awareness.setLocalState({
      user: {
        id: currentUser.id,
        name: currentUser.name,
        role: currentUser.role,
        color: localColor,
      },
      cursor: null,
      selectedNodeIds: useCanvasUiStore.getState().selectedNodeIds,
    });

    const syncAwarenessList = () => {
      if (!active) return;
      const ownClientId = provider.awareness.clientID;
      const list: RemoteCollaboratorState[] = [];

      provider.awareness.getStates().forEach((rawState, clientId) => {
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
        setStatus(provider.synced ? 'synced' : 'synchronizing');
      } else if (event.status === 'connecting') {
        setStatus(hasConnectedOnceRef.current ? 'reconnecting' : 'connecting');
      } else {
        setIsSynced(false);
        setStatus(hasConnectedOnceRef.current ? 'reconnecting' : 'disconnected');
      }
    };

    const handleSync = (synced: boolean) => {
      if (!active) return;
      setIsSynced(synced);
      if (synced) {
        hasConnectedOnceRef.current = true;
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
        setStatus(provider.wsconnected ? 'synchronizing' : 'reconnecting');
      }
    };

    const handleConnectionError = () => {
      if (!active) return;
      setStatus(hasConnectedOnceRef.current ? 'reconnecting' : 'error');
    };

    const handlePageHide = () => {
      provider.awareness.setLocalState(null);
      provider.disconnect();
    };

    provider.on('status', handleStatus);
    provider.on('sync', handleSync);
    provider.on('connection-error', handleConnectionError);
    provider.awareness.on('change', syncAwarenessList);
    window.addEventListener('pagehide', handlePageHide);

    syncAwarenessList();

    return () => {
      active = false;
      window.removeEventListener('pagehide', handlePageHide);
      provider.awareness.setLocalState(null);
      provider.awareness.off('change', syncAwarenessList);
      provider.off('status', handleStatus);
      provider.off('sync', handleSync);
      provider.off('connection-error', handleConnectionError);
      provider.destroy();
      providerRef.current = null;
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

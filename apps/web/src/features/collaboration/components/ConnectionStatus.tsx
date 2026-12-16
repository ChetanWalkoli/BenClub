import type {
  CollaborationConnectionStatus,
  LocalPersistenceStatus,
  ServerPersistenceStatus,
} from '../types/collaboration.types';
import styles from './Collaboration.module.scss';

interface ConnectionStatusProps {
  status: CollaborationConnectionStatus;
  localPersistenceStatus?: LocalPersistenceStatus;
  serverPersistenceStatus?: ServerPersistenceStatus;
  lastSavedAt?: string | null;
  persistenceError?: string | null;
  roomId?: string;
}

function resolveDisplayStatus(props: ConnectionStatusProps): {
  label: string;
  shortLabel: string;
  tone: 'synced' | 'pending' | 'offline';
  detail: string;
} {
  const {
    status,
    localPersistenceStatus = 'unavailable',
    serverPersistenceStatus = 'idle',
    lastSavedAt,
    persistenceError,
  } = props;

  const localSummary =
    localPersistenceStatus === 'ready'
      ? 'Local: IndexedDB ready'
      : localPersistenceStatus === 'loading'
        ? 'Local: Restoring IndexedDB'
        : localPersistenceStatus === 'error'
          ? 'Local: IndexedDB error'
          : 'Local: Memory only';

  const savedTimeSuffix = lastSavedAt
    ? ` (${new Date(lastSavedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`
    : '';

  if (status === 'loading-local') {
    return {
      label: 'Loading local data',
      shortLabel: 'Loading',
      tone: 'pending',
      detail: `${localSummary} · Waiting for local document before connecting`,
    };
  }

  if (serverPersistenceStatus === 'error') {
    return {
      label: 'Persistence error',
      shortLabel: 'Save error',
      tone: 'offline',
      detail: `${persistenceError ?? 'Server failed to save changes to MongoDB'} · ${localSummary}`,
    };
  }

  if (status === 'disconnected') {
    return {
      label: localPersistenceStatus === 'ready' ? 'Offline · Local' : 'Offline',
      shortLabel: 'Offline',
      tone: 'offline',
      detail:
        localPersistenceStatus === 'ready'
          ? 'Offline — edits are saved locally in IndexedDB and will sync on reconnect'
          : 'Offline — disconnected from collaboration server',
    };
  }

  if (status === 'error') {
    return {
      label: 'Sync error',
      shortLabel: 'Error',
      tone: 'offline',
      detail: `Unable to connect to collaboration server · ${localSummary}`,
    };
  }

  if (status === 'reconnecting') {
    return {
      label: 'Reconnecting',
      shortLabel: 'Reconnecting',
      tone: 'pending',
      detail: `Reconnecting to server · ${localSummary}`,
    };
  }

  if (status === 'connecting') {
    return {
      label: 'Connecting',
      shortLabel: 'Connecting',
      tone: 'pending',
      detail: `Opening collaboration session · ${localSummary}`,
    };
  }

  if (status === 'connected' || status === 'synchronizing') {
    return {
      label: 'Syncing',
      shortLabel: 'Syncing',
      tone: 'pending',
      detail: `Synchronizing Yjs updates with server · ${localSummary}`,
    };
  }

  // Network synced: distinguish in-flight server save vs confirmed MongoDB durability
  if (serverPersistenceStatus === 'saving') {
    return {
      label: 'Synced · Saving',
      shortLabel: 'Saving',
      tone: 'pending',
      detail: `Network synced · Committing updates to MongoDB · ${localSummary}`,
    };
  }

  if (serverPersistenceStatus === 'saved') {
    return {
      label: 'Saved to server',
      shortLabel: 'Saved',
      tone: 'synced',
      detail: `Network synced · Saved to MongoDB${savedTimeSuffix} · ${localSummary}`,
    };
  }

  return {
    label: 'Synced',
    shortLabel: 'Synced',
    tone: 'synced',
    detail: `Network synced · No pending server writes · ${localSummary}`,
  };
}

export function ConnectionStatus(props: ConnectionStatusProps) {
  const {
    status,
    localPersistenceStatus = 'unavailable',
    serverPersistenceStatus = 'idle',
    roomId,
  } = props;

  const meta = resolveDisplayStatus(props);
  const dotClass =
    meta.tone === 'synced'
      ? styles.dotSynced
      : meta.tone === 'pending'
        ? styles.dotPending
        : styles.dotOffline;

  return (
    <div
      className={styles.statusPill}
      role="status"
      aria-live="polite"
      title={roomId ? `${meta.detail} · ${roomId}` : meta.detail}
      data-testid="collaboration-status"
      data-status={status}
      data-local-status={localPersistenceStatus}
      data-server-status={serverPersistenceStatus}
    >
      <span className={`${styles.statusDot} ${dotClass}`} aria-hidden="true" />
      <span className={styles.statusLabelFull}>{meta.label}</span>
      <span className={styles.statusLabelShort} aria-hidden="true">
        {meta.shortLabel}
      </span>
    </div>
  );
}

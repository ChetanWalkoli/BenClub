import type { CollaborationConnectionStatus } from '../types/collaboration.types';
import styles from './Collaboration.module.scss';

interface ConnectionStatusProps {
  status: CollaborationConnectionStatus;
  roomId?: string;
}

const STATUS_META: Record<
  CollaborationConnectionStatus,
  { label: string; tone: 'synced' | 'pending' | 'offline'; detail: string }
> = {
  connecting: {
    label: 'Connecting',
    tone: 'pending',
    detail: 'Opening collaboration session',
  },
  connected: {
    label: 'Connected',
    tone: 'pending',
    detail: 'Connected to collaboration server',
  },
  synchronizing: {
    label: 'Syncing',
    tone: 'pending',
    detail: 'Synchronizing shared canvas state',
  },
  synced: {
    label: 'Synced',
    tone: 'synced',
    detail: 'Connected and synchronized with collaborators',
  },
  reconnecting: {
    label: 'Reconnecting',
    tone: 'pending',
    detail: 'Connection interrupted — local edits stay in memory until reconnect',
  },
  disconnected: {
    label: 'Offline',
    tone: 'offline',
    detail: 'Disconnected from collaboration server',
  },
  error: {
    label: 'Sync error',
    tone: 'offline',
    detail: 'Unable to reach collaboration server',
  },
};

export function ConnectionStatus({ status, roomId }: ConnectionStatusProps) {
  const meta = STATUS_META[status];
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
      title={roomId ? `${meta.detail} (${roomId})` : meta.detail}
      data-testid="collaboration-status"
      data-status={status}
    >
      <span className={`${styles.statusDot} ${dotClass}`} aria-hidden="true" />
      <span>{meta.label}</span>
    </div>
  );
}

import { useMemo } from 'react';
import { getInitials } from '../../../lib/format';
import type { RemoteCollaboratorState } from '../types/collaboration.types';
import styles from './Collaboration.module.scss';

interface CollaboratorAvatarsProps {
  collaborators: RemoteCollaboratorState[];
  totalMemberCount: number;
}

export function CollaboratorAvatars({
  collaborators,
  totalMemberCount,
}: CollaboratorAvatarsProps) {
  // Deduplicate by authenticated user ID while keeping active self first
  const uniqueOnline = useMemo(() => {
    const byId = new Map<string, RemoteCollaboratorState>();
    for (const item of collaborators) {
      const existing = byId.get(item.user.id);
      if (!existing || item.isSelf) {
        byId.set(item.user.id, item);
      }
    }
    return Array.from(byId.values()).sort((a, b) => Number(b.isSelf) - Number(a.isSelf));
  }, [collaborators]);

  const visible = uniqueOnline.slice(0, 4);
  const overflow = uniqueOnline.length - visible.length;

  return (
    <div
      className={styles.collaborators}
      title={`${uniqueOnline.length} online of ${totalMemberCount} authorized ${totalMemberCount === 1 ? 'member' : 'members'}`}
      data-testid="collaborator-avatars"
    >
      <div className={styles.avatarStack} aria-label="Online collaborators">
        {visible.map((entry) => (
          <span
            key={entry.user.id}
            className={styles.avatarRing}
            style={{ borderColor: entry.user.color }}
            title={`${entry.user.name} (${entry.user.role === 'owner' ? 'Owner' : 'Editor'})${entry.isSelf ? ' · You' : ' · Online'}`}
          >
            {getInitials(entry.user.name)}
          </span>
        ))}
        {overflow > 0 && <span className={styles.avatarOverflow}>+{overflow}</span>}
      </div>

      <span className={styles.onlineCount}>
        {uniqueOnline.length} online
      </span>
    </div>
  );
}

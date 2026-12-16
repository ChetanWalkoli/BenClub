import { Link } from 'react-router-dom';
import { ArrowUpRight, Layers, Users } from 'lucide-react';
import { formatRelativeTime } from '../../../lib/format';
import type { WorkspaceSummary } from '../../../types/api';
import styles from './WorkspaceListItem.module.scss';

interface WorkspaceListItemProps {
  workspace: WorkspaceSummary;
}

export function WorkspaceListItem({ workspace }: WorkspaceListItemProps) {
  const shortRoom = workspace.collaborationRoomId.slice(0, 11);

  return (
    <Link to={`/workspaces/${workspace.id}`} className={styles.row}>
      <div className={styles.primary}>
        <span className={styles.iconBox} aria-hidden="true">
          <Layers size={16} strokeWidth={1.5} />
        </span>
        <div className={styles.text}>
          <span className={styles.name}>{workspace.name}</span>
          <span className={styles.description}>
            {workspace.description || 'No description added'}
          </span>
        </div>
      </div>

      <div className={styles.meta}>
        <span className={`${styles.role} ${workspace.role === 'owner' ? styles.roleOwner : ''}`}>
          {workspace.role === 'owner' ? 'Owner' : 'Editor'}
        </span>

        <span className={styles.members} title={`${workspace.memberCount} workspace members`}>
          <Users size={14} strokeWidth={1.5} aria-hidden="true" />
          <span>{workspace.memberCount}</span>
        </span>

        <span className={styles.roomId} title={workspace.collaborationRoomId}>
          {shortRoom}
        </span>

        <span className={styles.updated}>{formatRelativeTime(workspace.updatedAt)}</span>

        <span className={styles.openIcon} aria-hidden="true">
          <ArrowUpRight size={16} strokeWidth={1.5} />
        </span>
      </div>
    </Link>
  );
}

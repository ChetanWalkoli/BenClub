import { getInitials } from '../../../lib/format';
import styles from './Avatar.module.scss';

export type AvatarSize = 'sm' | 'md' | 'lg';

interface AvatarProps {
  name: string;
  size?: AvatarSize;
  accent?: boolean;
}

export function Avatar({ name, size = 'md', accent = false }: AvatarProps) {
  const initials = getInitials(name);
  const classes = [styles.avatar, styles[size], accent ? styles.accent : ''].filter(Boolean).join(' ');

  return (
    <span className={classes} title={name} aria-label={name}>
      {initials}
    </span>
  );
}

interface AvatarGroupProps {
  members: Array<{ id: string; name: string }>;
  max?: number;
  size?: AvatarSize;
}

export function AvatarGroup({ members, max = 4, size = 'sm' }: AvatarGroupProps) {
  const visible = members.slice(0, max);
  const overflow = members.length - visible.length;

  return (
    <div className={styles.group} aria-label={`${members.length} workspace members`}>
      {visible.map((member, index) => (
        <span key={member.id} className={styles.groupItem}>
          <Avatar name={member.name} size={size} accent={index === 0} />
        </span>
      ))}
      {overflow > 0 && (
        <span className={`${styles.avatar} ${styles[size]} ${styles.overflow}`}>+{overflow}</span>
      )}
    </div>
  );
}

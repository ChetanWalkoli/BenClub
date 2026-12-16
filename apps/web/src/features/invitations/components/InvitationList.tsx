import { useState } from 'react';
import { Button } from '../../../components/ui';
import { formatRelativeTime } from '../../../lib/format';
import type { InvitationSummary } from '../types/invitation.types';
import styles from '../styles/Invitations.module.scss';

interface InvitationListProps {
  invitations: InvitationSummary[];
  busy: boolean;
  onRevoke: (invitationId: string) => Promise<void>;
}

export function InvitationList({ invitations, busy, onRevoke }: InvitationListProps) {
  const [confirmId, setConfirmId] = useState<string | null>(null);

  if (invitations.length === 0) {
    return <p className={styles.emptyInline}>No shareable invitations generated yet</p>;
  }

  return (
    <div className={styles.inviteList}>
      {invitations.map((inv) => {
        const statusClass =
          inv.status === 'pending'
            ? styles.statusPending
            : inv.status === 'accepted'
              ? styles.statusAccepted
              : styles.statusInactive;

        return (
          <div key={inv.id} className={styles.inviteRow} data-testid={`invitation-row-${inv.id}`}>
            <div className={styles.inviteMeta}>
              <span className={styles.inviteLine}>
                Editor invite · created {formatRelativeTime(inv.createdAt)}
              </span>
              <span className={styles.inviteSub}>
                {inv.status === 'accepted' && inv.acceptedBy
                  ? `Accepted by ${inv.acceptedBy.name}`
                  : `Expires ${new Date(inv.expiresAt).toLocaleDateString()}`}
              </span>
            </div>

            <div className={styles.memberControls}>
              <span className={`${styles.roleBadge} ${statusClass}`}>{inv.status}</span>

              {inv.status === 'pending' &&
                (confirmId === inv.id ? (
                  <>
                    <Button
                      variant="danger"
                      size="sm"
                      disabled={busy}
                      onClick={() => {
                        setConfirmId(null);
                        void onRevoke(inv.id);
                      }}
                    >
                      Confirm revoke
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setConfirmId(null)}>
                      Cancel
                    </Button>
                  </>
                ) : (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    onClick={() => setConfirmId(inv.id)}
                  >
                    Revoke
                  </Button>
                ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

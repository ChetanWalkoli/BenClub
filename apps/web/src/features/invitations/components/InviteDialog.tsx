import { useCallback, useEffect, useRef, useState } from 'react';
import { Link2, UserMinus } from 'lucide-react';
import { Avatar, Button, Dialog, LoadingState } from '../../../components/ui';
import { ApiClientError } from '../../../lib/api-client';
import type { WorkspaceMemberInfo, WorkspaceRole } from '../../../types/api';
import * as invitationService from '../services/invitation.service';
import type { InvitationSummary } from '../types/invitation.types';
import styles from '../styles/Invitations.module.scss';
import { InvitationList } from './InvitationList';
import { InviteLink } from './InviteLink';

export interface InviteDialogProps {
  open: boolean;
  workspaceId: string;
  workspaceName: string;
  currentUserId: string;
  currentUserRole: WorkspaceRole;
  onClose: () => void;
  onMembersChanged: (members: WorkspaceMemberInfo[]) => void;
  onSelfRemoved?: () => void;
}

export function InviteDialog({
  open,
  workspaceId,
  workspaceName,
  currentUserId,
  currentUserRole,
  onClose,
  onMembersChanged,
  onSelfRemoved,
}: InviteDialogProps) {
  const isOwner = currentUserRole === 'owner';

  const [members, setMembers] = useState<WorkspaceMemberInfo[]>([]);
  const [invitations, setInvitations] = useState<InvitationSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expiresInHours, setExpiresInHours] = useState(72);
  const [latestLink, setLatestLink] = useState<{ url: string; expiresAt: string } | null>(null);

  const onMembersChangedRef = useRef(onMembersChanged);
  useEffect(() => {
    onMembersChangedRef.current = onMembersChanged;
  }, [onMembersChanged]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [memberList, inviteList] = await Promise.all([
        invitationService.listMembers(workspaceId),
        isOwner ? invitationService.listInvitations(workspaceId) : Promise.resolve([]),
      ]);
      setMembers(memberList);
      setInvitations(inviteList);
      onMembersChangedRef.current(memberList);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load workspace members');
    } finally {
      setLoading(false);
    }
  }, [isOwner, workspaceId]);

  useEffect(() => {
    if (open) {
      setLatestLink(null);
      void loadData();
    }
  }, [loadData, open]);

  const handleGenerateInvite = async () => {
    setBusy(true);
    setError(null);
    try {
      const created = await invitationService.createInvitation(workspaceId, expiresInHours);
      setLatestLink({ url: created.inviteUrl, expiresAt: created.invitation.expiresAt });
      setInvitations((prev) => [created.invitation, ...prev]);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to create invitation');
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async (invitationId: string) => {
    setBusy(true);
    setError(null);
    try {
      await invitationService.revokeInvitation(workspaceId, invitationId);
      setInvitations((prev) =>
        prev.map((inv) => (inv.id === invitationId ? { ...inv, status: 'revoked' } : inv))
      );
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to revoke invitation');
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveMember = async (member: WorkspaceMemberInfo) => {
    setBusy(true);
    setError(null);
    try {
      const res = await invitationService.removeMember(workspaceId, member.id);
      if (res.selfRemoved) {
        onClose();
        onSelfRemoved?.();
        return;
      }
      const next = members.filter((m) => m.id !== member.id);
      setMembers(next);
      onMembersChanged(next);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to remove member');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Members & sharing"
      description={`Manage who has access to ${workspaceName}`}
    >
      <div className={styles.dialogStack} data-testid="members-invite-dialog">
        {error && (
          <div className={styles.errorBanner} role="alert">
            {error}
          </div>
        )}

        {loading ? (
          <LoadingState label="Loading members" />
        ) : (
          <>
            <section className={styles.section}>
              <div className={styles.sectionHeader}>
                <h3 className={styles.sectionTitle}>Workspace members</h3>
                <span className={styles.sectionCount}>
                  {members.length} {members.length === 1 ? 'member' : 'members'}
                </span>
              </div>

              <div className={styles.memberList}>
                {members.map((member) => {
                  const isSelf = member.userId === currentUserId;
                  const canRemove =
                    (isOwner && member.role === 'editor') || (!isOwner && isSelf);

                  return (
                    <div
                      key={member.id}
                      className={styles.memberRow}
                      data-testid={`member-row-${member.id}`}
                    >
                      <div className={styles.memberIdentity}>
                        <Avatar name={member.name} size="sm" />
                        <div className={styles.memberText}>
                          <span className={styles.memberName}>
                            {member.name}
                            {isSelf ? ' (you)' : ''}
                          </span>
                          <span className={styles.memberEmail}>{member.email}</span>
                        </div>
                      </div>

                      <div className={styles.memberControls}>
                        <span
                          className={`${styles.roleBadge} ${
                            member.role === 'owner' ? styles.roleOwner : ''
                          }`}
                        >
                          {member.role}
                        </span>

                        {canRemove && (
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={busy}
                            icon={<UserMinus size={14} strokeWidth={1.5} />}
                            onClick={() => void handleRemoveMember(member)}
                          >
                            {isSelf ? 'Leave' : 'Remove'}
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {isOwner && (
              <section className={styles.section}>
                <div className={styles.sectionHeader}>
                  <h3 className={styles.sectionTitle}>Shareable editor invitations</h3>
                  <span className={styles.sectionCount}>Single-use links</span>
                </div>

                <div className={styles.createRow}>
                  <select
                    className={styles.select}
                    aria-label="Invitation expiry"
                    value={expiresInHours}
                    disabled={busy}
                    onChange={(e) => setExpiresInHours(Number(e.target.value))}
                  >
                    <option value={24}>Expires in 24 hours</option>
                    <option value={72}>Expires in 3 days</option>
                    <option value={168}>Expires in 7 days</option>
                    <option value={720}>Expires in 30 days</option>
                  </select>

                  <Button
                    variant="primary"
                    size="sm"
                    disabled={busy}
                    loading={busy}
                    icon={<Link2 size={14} strokeWidth={1.5} />}
                    onClick={() => void handleGenerateInvite()}
                  >
                    Generate link
                  </Button>
                </div>

                {latestLink && (
                  <InviteLink url={latestLink.url} expiresAt={latestLink.expiresAt} />
                )}

                <InvitationList
                  invitations={invitations}
                  busy={busy}
                  onRevoke={handleRevoke}
                />
              </section>
            )}
          </>
        )}
      </div>
    </Dialog>
  );
}

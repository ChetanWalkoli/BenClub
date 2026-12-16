import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowRight, CheckCircle2, ShieldAlert } from 'lucide-react';
import { BrandMark, Button, LoadingState, ThemeToggle } from '../../../components/ui';
import { ApiClientError } from '../../../lib/api-client';
import { useAuthStore } from '../../../stores/auth.store';
import * as invitationService from '../services/invitation.service';
import type { PublicInvitationLookup } from '../types/invitation.types';
import styles from '../styles/Invitations.module.scss';

export function InvitationAcceptPage() {
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const authStatus = useAuthStore((s) => s.status);
  const currentUser = useAuthStore((s) => s.user);

  const [lookup, setLookup] = useState<PublicInvitationLookup | null>(null);
  const [loading, setLoading] = useState(true);
  const [accepting, setAccepting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadInvitation = useCallback(async () => {
    if (!token) {
      setLookup({ valid: false, status: 'invalid' });
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const info = await invitationService.lookupInvitation(token);
      setLookup(info);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to verify invitation link');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadInvitation();
  }, [loadInvitation]);

  const handleAccept = async () => {
    if (!token) return;
    setAccepting(true);
    setError(null);
    try {
      const result = await invitationService.acceptInvitation(token);
      navigate(`/workspaces/${result.workspaceId}`, { replace: true });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to accept invitation');
    } finally {
      setAccepting(false);
    }
  };

  const returnPath = token ? `/invite/${token}` : '/dashboard';
  const isAuthReady = authStatus !== 'idle' && authStatus !== 'loading';

  return (
    <div className={styles.acceptShell}>
      <header className={styles.acceptTopBar}>
        <Link to="/dashboard" aria-label="Benclub home">
          <BrandMark />
        </Link>
        <ThemeToggle compact />
      </header>

      <main className={styles.acceptMain}>
        <div className={styles.acceptCard} data-testid="invitation-accept-card">
          {loading || !isAuthReady ? (
            <LoadingState label="Checking invitation" />
          ) : error && !lookup ? (
            <>
              <h1 className={styles.acceptTitle}>Unable to verify invitation</h1>
              <p className={styles.acceptDesc}>{error}</p>
              <Button variant="secondary" onClick={() => void loadInvitation()}>
                Try again
              </Button>
            </>
          ) : !lookup || !lookup.valid ? (
            <>
              <div className={styles.sectionHeader}>
                <h1 className={styles.acceptTitle}>
                  {lookup?.status === 'expired'
                    ? 'Invitation expired'
                    : lookup?.status === 'accepted'
                      ? 'Invitation already used'
                      : lookup?.status === 'revoked'
                        ? 'Invitation revoked'
                        : 'Invitation unavailable'}
                </h1>
                <ShieldAlert size={20} strokeWidth={1.5} aria-hidden="true" />
              </div>
              <p className={styles.acceptDesc}>
                {lookup?.status === 'expired'
                  ? 'This invitation link has passed its expiry date. Ask the workspace owner to generate a new link.'
                  : lookup?.status === 'accepted'
                    ? 'This single-use invitation has already been accepted. Ask the owner for a fresh invitation link if you still need access.'
                    : lookup?.status === 'revoked'
                      ? 'The workspace owner revoked this invitation link.'
                      : 'This invitation link is invalid or the workspace no longer exists.'}
              </p>
              <div className={styles.acceptActions}>
                <Button variant="secondary" fullWidth onClick={() => navigate('/dashboard')}>
                  Go to workspaces
                </Button>
              </div>
            </>
          ) : (
            <>
              <div className={styles.sectionHeader}>
                <h1 className={styles.acceptTitle}>Join workspace</h1>
                <CheckCircle2 size={20} strokeWidth={1.5} aria-hidden="true" />
              </div>

              <p className={styles.acceptDesc}>
                {lookup.inviterName} invited you to collaborate on{' '}
                <strong>{lookup.workspaceName}</strong>.
              </p>

              <div className={styles.acceptMetaBox}>
                <div className={styles.acceptMetaRow}>
                  <span className={styles.acceptMetaLabel}>Workspace</span>
                  <span className={styles.acceptMetaValue}>{lookup.workspaceName}</span>
                </div>
                <div className={styles.acceptMetaRow}>
                  <span className={styles.acceptMetaLabel}>Role</span>
                  <span className={styles.roleBadge}>Editor</span>
                </div>
                {lookup.expiresAt && (
                  <div className={styles.acceptMetaRow}>
                    <span className={styles.acceptMetaLabel}>Expires</span>
                    <span className={styles.inviteSub}>
                      {new Date(lookup.expiresAt).toLocaleString()}
                    </span>
                  </div>
                )}
              </div>

              {error && (
                <div className={styles.errorBanner} role="alert">
                  {error}
                </div>
              )}

              {currentUser ? (
                <div className={styles.acceptActions}>
                  <Button
                    variant="primary"
                    size="lg"
                    fullWidth
                    loading={accepting}
                    icon={<ArrowRight size={15} strokeWidth={1.5} />}
                    onClick={() => void handleAccept()}
                  >
                    Accept invitation as {currentUser.name}
                  </Button>
                  <Button variant="ghost" fullWidth onClick={() => navigate('/dashboard')}>
                    Cancel
                  </Button>
                </div>
              ) : (
                <div className={styles.acceptActions}>
                  <Button
                    variant="primary"
                    size="lg"
                    fullWidth
                    onClick={() => navigate('/login', { state: { from: returnPath } })}
                  >
                    Sign in to accept
                  </Button>
                  <Button
                    variant="secondary"
                    size="lg"
                    fullWidth
                    onClick={() => navigate('/register', { state: { from: returnPath } })}
                  >
                    Create account to join
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}

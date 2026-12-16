import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ChevronRight, Settings } from 'lucide-react';
import {
  AvatarGroup,
  BrandMark,
  Button,
  ErrorState,
  LoadingState,
  ThemeToggle,
} from '../../../components/ui';
import { ApiClientError } from '../../../lib/api-client';
import { useAuthStore } from '../../../stores/auth.store';
import type { WorkspaceDetail } from '../../../types/api';
import { Canvas } from '../../canvas/components/Canvas/Canvas';
import { EditWorkspaceDialog } from '../components/EditWorkspaceDialog';
import * as workspaceService from '../services/workspace.service';
import styles from './WorkspacePage.module.scss';

export function WorkspacePage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const currentUser = useAuthStore((s) => s.user);

  const [workspace, setWorkspace] = useState<WorkspaceDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const loadWorkspace = useCallback(async () => {
    if (!id) {
      setError('Invalid workspace route');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const detail = await workspaceService.getWorkspace(id);
      setWorkspace(detail);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to open this workspace'
      );
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  if (loading) {
    return (
      <div className={styles.stateShell}>
        <LoadingState label="Opening workspace" />
      </div>
    );
  }

  if (error || !workspace) {
    return (
      <div className={styles.stateShell}>
        <div className={styles.stateCard}>
          <ErrorState
            title="Workspace unavailable"
            message={error ?? 'This workspace could not be found'}
            onRetry={() => void loadWorkspace()}
          />
          <div className={styles.stateBack}>
            <Button variant="ghost" size="sm" onClick={() => navigate('/dashboard')}>
              Return to workspaces
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const isOwner = workspace.role === 'owner';

  return (
    <div className={styles.shell}>
      <header className={styles.topBar}>
        <div className={styles.leftBar}>
          <Link to="/dashboard" className={styles.brandLink} aria-label="Back to workspaces">
            <BrandMark compact />
          </Link>

          <nav className={styles.breadcrumb} aria-label="Breadcrumb">
            <Link to="/dashboard" className={styles.crumbLink}>
              Workspaces
            </Link>
            <ChevronRight size={14} strokeWidth={1.5} className={styles.crumbSep} aria-hidden="true" />
            <h1 className={styles.workspaceName}>{workspace.name}</h1>
          </nav>

          <span className={`${styles.roleTag} ${isOwner ? styles.roleOwner : ''}`}>
            {isOwner ? 'Owner' : 'Editor'}
          </span>
        </div>

        <div className={styles.rightBar}>
          <div
            className={styles.connectionStatus}
            title={`Room ${workspace.collaborationRoomId} — Yjs multiplayer sync scheduled for Day 3`}
          >
            <span className={styles.statusDot} aria-hidden="true" />
            <span>Local canvas</span>
          </div>

          <div className={styles.collaborators} title="Authorized workspace members">
            <AvatarGroup
              members={workspace.members.map((m) => ({ id: m.id, name: m.name }))}
              size="sm"
            />
            <span className={styles.memberLabel}>
              {workspace.memberCount} {workspace.memberCount === 1 ? 'member' : 'members'}
            </span>
          </div>

          {isOwner && (
            <Button
              variant="secondary"
              size="sm"
              icon={<Settings size={15} strokeWidth={1.5} />}
              onClick={() => setSettingsOpen(true)}
            >
              Settings
            </Button>
          )}

          <ThemeToggle compact />
        </div>
      </header>

      <main className={styles.workspaceBody}>
        <Canvas
          roomId={workspace.collaborationRoomId}
          currentUserId={currentUser?.id}
          shortcutsDisabled={settingsOpen}
        />
      </main>

      {isOwner && (
        <EditWorkspaceDialog
          open={settingsOpen}
          workspace={workspace}
          onClose={() => setSettingsOpen(false)}
          onUpdated={(updated) => setWorkspace(updated)}
        />
      )}
    </div>
  );
}

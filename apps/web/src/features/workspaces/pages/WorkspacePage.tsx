import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ChevronRight,
  GitBranch,
  Hand,
  MousePointer2,
  Settings,
  Square,
  StickyNote,
  Type,
  Users,
} from 'lucide-react';
import {
  AvatarGroup,
  BrandMark,
  Button,
  ErrorState,
  LoadingState,
  ThemeToggle,
} from '../../../components/ui';
import { ApiClientError } from '../../../lib/api-client';
import { formatShortDate } from '../../../lib/format';
import type { WorkspaceDetail } from '../../../types/api';
import { EditWorkspaceDialog } from '../components/EditWorkspaceDialog';
import * as workspaceService from '../services/workspace.service';
import styles from './WorkspacePage.module.scss';

const DAY2_TOOLS = [
  { id: 'select', label: 'Select', icon: MousePointer2 },
  { id: 'hand', label: 'Pan', icon: Hand },
  { id: 'sticky', label: 'Sticky note', icon: StickyNote },
  { id: 'text', label: 'Text block', icon: Type },
  { id: 'shape', label: 'Shape', icon: Square },
  { id: 'connector', label: 'Connector', icon: GitBranch },
] as const;

export function WorkspacePage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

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
            title="Live Yjs WebSocket and IndexedDB sync are scheduled for Days 3–4"
          >
            <span className={styles.statusDot} aria-hidden="true" />
            <span>Local session</span>
          </div>

          <div className={styles.collaborators} title="Current workspace members">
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

      <div className={styles.workspaceBody}>
        <aside className={styles.toolbarRail} aria-label="Canvas tools preview">
          <span className={styles.railCaption}>Day 2</span>
          <div className={styles.railTools}>
            {DAY2_TOOLS.map((tool) => {
              const Icon = tool.icon;
              return (
                <button
                  key={tool.id}
                  type="button"
                  disabled
                  aria-disabled="true"
                  className={styles.railButton}
                  title={`${tool.label} — available in Day 2 canvas engine`}
                >
                  <Icon size={16} strokeWidth={1.5} aria-hidden="true" />
                  <span className="sr-only">{tool.label} (Day 2)</span>
                </button>
              );
            })}
          </div>
        </aside>

        <main className={styles.canvasRegion}>
          <div className={styles.canvasCard}>
            <div className={styles.canvasCardHeader}>
              <span className={styles.roomBadge}>{workspace.collaborationRoomId}</span>
              <span className={styles.createdMeta}>Created {formatShortDate(workspace.createdAt)}</span>
            </div>

            <h2 className={styles.cardTitle}>{workspace.name}</h2>
            <p className={styles.cardDescription}>
              {workspace.description ||
                'This workspace is authenticated and ready for Day 2 interactive canvas editing.'}
            </p>

            <div className={styles.infoGrid}>
              <div className={styles.infoBlock}>
                <span className={styles.infoLabel}>Canvas engine</span>
                <span className={styles.infoValue}>Scheduled · Day 2 (React Flow)</span>
              </div>
              <div className={styles.infoBlock}>
                <span className={styles.infoLabel}>Collaboration sync</span>
                <span className={styles.infoValue}>Scheduled · Day 3 (Yjs CRDT)</span>
              </div>
              <div className={styles.infoBlock}>
                <span className={styles.infoLabel}>Offline cache</span>
                <span className={styles.infoValue}>Scheduled · Day 4 (IndexedDB)</span>
              </div>
            </div>

            <div className={styles.rosterSection}>
              <div className={styles.rosterHeader}>
                <Users size={15} strokeWidth={1.5} aria-hidden="true" />
                <span>Authorized members</span>
              </div>
              <ul className={styles.rosterList}>
                {workspace.members.map((member) => (
                  <li key={member.id} className={styles.rosterRow}>
                    <div className={styles.rosterIdentity}>
                      <span className={styles.rosterName}>{member.name}</span>
                      <span className={styles.rosterEmail}>{member.email}</span>
                    </div>
                    <span className={styles.rosterRole}>
                      {member.role === 'owner' ? 'Owner' : 'Editor'}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </main>
      </div>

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

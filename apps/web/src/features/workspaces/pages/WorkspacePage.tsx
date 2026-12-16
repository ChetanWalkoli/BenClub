import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ChevronRight, Cpu, Settings } from 'lucide-react';
import {
  BrandMark,
  Button,
  ErrorState,
  LoadingState,
  ThemeToggle,
} from '../../../components/ui';
import { ApiClientError } from '../../../lib/api-client';
import { useAuthStore } from '../../../stores/auth.store';
import type { WorkspaceDetail } from '../../../types/api';
import { AIAssistantPanel } from '../../ai/components/AIAssistantPanel';
import { Canvas } from '../../canvas/components/Canvas/Canvas';
import { CollaboratorAvatars } from '../../collaboration/components/CollaboratorAvatars';
import { ConnectionStatus } from '../../collaboration/components/ConnectionStatus';
import { DraftMigrationBanner } from '../../collaboration/components/DraftMigrationBanner';
import { useCollaboration } from '../../collaboration/hooks/useCollaboration';
import { YjsCollaborationProvider } from '../../collaboration/providers/YjsCollaborationProvider';
import { EditWorkspaceDialog } from '../components/EditWorkspaceDialog';
import * as workspaceService from '../services/workspace.service';
import styles from './WorkspacePage.module.scss';

interface CollaborativeWorkspaceContentProps {
  workspace: WorkspaceDetail;
  currentUserId: string;
  onWorkspaceUpdated: (updated: WorkspaceDetail) => void;
}

function CollaborativeWorkspaceContent({
  workspace,
  currentUserId,
  onWorkspaceUpdated,
}: CollaborativeWorkspaceContentProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [aiPanelOpen, setAiPanelOpen] = useState(false);
  const {
    adapter,
    status,
    localPersistenceStatus,
    serverPersistenceStatus,
    lastSavedAt,
    persistenceError,
    collaborators,
    pendingDraft,
    importPendingDraft,
    dismissPendingDraft,
  } = useCollaboration();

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
          <ConnectionStatus
            status={status}
            localPersistenceStatus={localPersistenceStatus}
            serverPersistenceStatus={serverPersistenceStatus}
            lastSavedAt={lastSavedAt}
            persistenceError={persistenceError}
            roomId={workspace.collaborationRoomId}
          />

          <CollaboratorAvatars
            collaborators={collaborators}
            totalMemberCount={workspace.memberCount}
          />

          <Button
            variant={aiPanelOpen ? 'primary' : 'secondary'}
            size="sm"
            className={styles.assistantButton}
            aria-label="Canvas Assistant"
            aria-pressed={aiPanelOpen}
            icon={<Cpu size={15} strokeWidth={1.5} />}
            onClick={() => setAiPanelOpen((prev) => !prev)}
          >
            Assistant
          </Button>

          {isOwner && (
            <Button
              variant="secondary"
              size="sm"
              className={styles.settingsButton}
              aria-label="Workspace settings"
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
        <div className={styles.canvasStage}>
          {adapter ? (
            <Canvas
              roomId={workspace.collaborationRoomId}
              currentUserId={currentUserId}
              adapter={adapter}
              shortcutsDisabled={settingsOpen}
            />
          ) : (
            <LoadingState label="Initializing canvas" />
          )}

          {pendingDraft && (
            <DraftMigrationBanner
              draft={pendingDraft}
              onImport={importPendingDraft}
              onDismiss={dismissPendingDraft}
            />
          )}
        </div>

        {aiPanelOpen && (
          <AIAssistantPanel
            workspaceId={workspace.id}
            currentUserId={currentUserId}
            adapter={adapter}
            onClose={() => setAiPanelOpen(false)}
          />
        )}
      </main>

      {isOwner && (
        <EditWorkspaceDialog
          open={settingsOpen}
          workspace={workspace}
          onClose={() => setSettingsOpen(false)}
          onUpdated={onWorkspaceUpdated}
        />
      )}
    </div>
  );
}

export function WorkspacePage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const currentUser = useAuthStore((s) => s.user);

  const [workspace, setWorkspace] = useState<WorkspaceDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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

  if (error || !workspace || !currentUser) {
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

  return (
    <YjsCollaborationProvider
      key={workspace.collaborationRoomId}
      roomId={workspace.collaborationRoomId}
      currentUser={{
        id: currentUser.id,
        name: currentUser.name,
        role: workspace.role,
      }}
    >
      <CollaborativeWorkspaceContent
        workspace={workspace}
        currentUserId={currentUser.id}
        onWorkspaceUpdated={setWorkspace}
      />
    </YjsCollaborationProvider>
  );
}

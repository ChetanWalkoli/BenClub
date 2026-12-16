import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Check, FolderPlus, Plus, Search, X } from 'lucide-react';
import {
  Button,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  PageHeader,
} from '../../../components/ui';
import { DashboardLayout } from '../../../layouts/DashboardLayout/DashboardLayout';
import { ApiClientError } from '../../../lib/api-client';
import type { WorkspaceRole, WorkspaceSummary } from '../../../types/api';
import { CreateWorkspaceDialog } from '../../workspaces/components/CreateWorkspaceDialog';
import { WorkspaceListItem } from '../../workspaces/components/WorkspaceListItem';
import * as workspaceService from '../../workspaces/services/workspace.service';
import styles from './DashboardPage.module.scss';

type RoleFilter = 'all' | WorkspaceRole;

const EASE_OUT = [0.22, 1, 0.36, 1] as const;

export function DashboardPage() {
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
  const [createOpen, setCreateOpen] = useState(false);
  const [recentCreated, setRecentCreated] = useState<WorkspaceSummary | null>(null);

  const loadWorkspaces = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await workspaceService.listWorkspaces();
      setWorkspaces(data);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to load workspaces. Please try again'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWorkspaces();
  }, [loadWorkspaces]);

  const counts = useMemo(() => {
    let owned = 0;
    let editor = 0;
    for (const ws of workspaces) {
      if (ws.role === 'owner') owned += 1;
      else editor += 1;
    }
    return { total: workspaces.length, owned, editor };
  }, [workspaces]);

  const filteredWorkspaces = useMemo(() => {
    const query = search.trim().toLowerCase();
    return workspaces.filter((ws) => {
      if (roleFilter !== 'all' && ws.role !== roleFilter) return false;
      if (!query) return true;
      return (
        ws.name.toLowerCase().includes(query) ||
        ws.description.toLowerCase().includes(query)
      );
    });
  }, [workspaces, search, roleFilter]);

  const handleCreated = (workspace: WorkspaceSummary) => {
    setWorkspaces((prev) => [workspace, ...prev]);
    setRecentCreated(workspace);
  };

  return (
    <DashboardLayout
      onCreateWorkspace={() => setCreateOpen(true)}
      workspaceCount={loading ? undefined : workspaces.length}
    >
      <motion.div
        className={styles.page}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: EASE_OUT }}
      >
        <PageHeader
          title="Workspaces"
          subtitle="Shared visual boards you own or collaborate on"
          actions={
            <Button
              variant="primary"
              size="md"
              icon={<Plus size={16} strokeWidth={1.5} />}
              onClick={() => setCreateOpen(true)}
            >
              New workspace
            </Button>
          }
        />

        {recentCreated && (
          <div className={styles.notice} role="status">
            <div className={styles.noticeLeft}>
              <span className={styles.noticeIcon} aria-hidden="true">
                <Check size={14} strokeWidth={1.75} />
              </span>
              <span>
                Created <strong>{recentCreated.name}</strong>
              </span>
            </div>
            <div className={styles.noticeActions}>
              <Link to={`/workspaces/${recentCreated.id}`} className={styles.noticeLink}>
                Open workspace
              </Link>
              <button
                type="button"
                className={styles.noticeDismiss}
                onClick={() => setRecentCreated(null)}
                aria-label="Dismiss notification"
              >
                <X size={14} strokeWidth={1.5} />
              </button>
            </div>
          </div>
        )}

        {!loading && !error && workspaces.length > 0 && (
          <section className={styles.statsRow} aria-label="Workspace summary">
            <div className={styles.statCard}>
              <span className={styles.statLabel}>Total workspaces</span>
              <span className={styles.statValue}>{counts.total}</span>
            </div>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>Owned by you</span>
              <span className={styles.statValue}>{counts.owned}</span>
            </div>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>Shared as editor</span>
              <span className={styles.statValue}>{counts.editor}</span>
            </div>
          </section>
        )}

        {!loading && !error && workspaces.length > 0 && (
          <div className={styles.toolbar}>
            <div className={styles.searchBox}>
              <Input
                type="search"
                compact
                placeholder="Search"
                aria-label="Search workspaces"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                leadingIcon={<Search size={15} strokeWidth={1.5} />}
              />
            </div>

            <div className={styles.filterGroup} role="tablist" aria-label="Filter by role">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'owner', label: 'Owner' },
                  { id: 'editor', label: 'Editor' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={roleFilter === tab.id}
                  className={`${styles.filterTab} ${roleFilter === tab.id ? styles.filterTabActive : ''}`}
                  onClick={() => setRoleFilter(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        )}

        <section aria-label="Workspace list">
          {loading ? (
            <LoadingState label="Loading workspaces" />
          ) : error ? (
            <ErrorState message={error} onRetry={() => void loadWorkspaces()} />
          ) : workspaces.length === 0 ? (
            <EmptyState
              icon={<FolderPlus size={18} strokeWidth={1.5} />}
              title="No workspaces yet"
              description="Create your first workspace to prepare a collaborative board for diagrams, sticky notes, and planning."
              action={
                <Button
                  variant="primary"
                  size="md"
                  icon={<Plus size={16} strokeWidth={1.5} />}
                  onClick={() => setCreateOpen(true)}
                >
                  Create workspace
                </Button>
              }
            />
          ) : filteredWorkspaces.length === 0 ? (
            <EmptyState
              icon={<Search size={18} strokeWidth={1.5} />}
              title="No matching workspaces"
              description="Try a different search term or reset your role filter."
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setSearch('');
                    setRoleFilter('all');
                  }}
                >
                  Clear filters
                </Button>
              }
            />
          ) : (
            <div className={styles.listFrame}>
              <div className={styles.listHeader} aria-hidden="true">
                <span>Workspace</span>
                <div className={styles.listHeaderMeta}>
                  <span className={styles.colRole}>Role</span>
                  <span className={styles.colMembers}>Members</span>
                  <span className={styles.colRoom}>Room ID</span>
                  <span className={styles.colUpdated}>Updated</span>
                  <span className={styles.colSpacer} />
                </div>
              </div>
              {filteredWorkspaces.map((ws) => (
                <WorkspaceListItem key={ws.id} workspace={ws} />
              ))}
            </div>
          )}
        </section>
      </motion.div>

      <CreateWorkspaceDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={handleCreated}
      />
    </DashboardLayout>
  );
}

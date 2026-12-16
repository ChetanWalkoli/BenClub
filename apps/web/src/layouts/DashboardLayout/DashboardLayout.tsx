import { useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { FolderKanban, LogOut, Menu, Plus, X } from 'lucide-react';
import { Avatar, BrandMark, Button, Dropdown, ThemeToggle } from '../../components/ui';
import { useAuthStore } from '../../stores/auth.store';
import styles from './DashboardLayout.module.scss';

interface DashboardLayoutProps {
  children: ReactNode;
  onCreateWorkspace?: () => void;
  workspaceCount?: number;
}

export function DashboardLayout({
  children,
  onCreateWorkspace,
  workspaceCount,
}: DashboardLayoutProps) {
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const sidebarContent = (
    <div className={styles.sidebarInner}>
      <div className={styles.sidebarTop}>
        <Link to="/dashboard" className={styles.brandLink} onClick={() => setMobileNavOpen(false)}>
          <BrandMark />
        </Link>
        <button
          type="button"
          className={styles.mobileClose}
          onClick={() => setMobileNavOpen(false)}
          aria-label="Close navigation"
        >
          <X size={18} strokeWidth={1.5} />
        </button>
      </div>

      {onCreateWorkspace && (
        <div className={styles.sidebarAction}>
          <Button
            variant="secondary"
            size="md"
            fullWidth
            icon={<Plus size={16} strokeWidth={1.5} />}
            onClick={() => {
              setMobileNavOpen(false);
              onCreateWorkspace();
            }}
          >
            New workspace
          </Button>
        </div>
      )}

      <nav className={styles.nav} aria-label="Workspace navigation">
        <div className={styles.navSection}>
          <span className={styles.navLabel}>Overview</span>
          <Link
            to="/dashboard"
            className={`${styles.navItem} ${location.pathname === '/dashboard' ? styles.navItemActive : ''}`}
            onClick={() => setMobileNavOpen(false)}
          >
            <span className={styles.navIcon} aria-hidden="true">
              <FolderKanban size={16} strokeWidth={1.5} />
            </span>
            <span className={styles.navText}>Workspaces</span>
            {workspaceCount !== undefined && (
              <span className={styles.navCount}>{workspaceCount}</span>
            )}
          </Link>
        </div>
      </nav>

      <div className={styles.sidebarFooter}>
        <div className={styles.footerControls}>
          <span className={styles.footerCaption}>Appearance</span>
          <ThemeToggle />
        </div>

        {user && (
          <div className={styles.userRow}>
            <div className={styles.userIdentity}>
              <Avatar name={user.name} size="sm" accent />
              <div className={styles.userMeta}>
                <span className={styles.userName}>{user.name}</span>
                <span className={styles.userEmail}>{user.email}</span>
              </div>
            </div>
            <Dropdown
              label="Account menu"
              align="right"
              trigger={
                <span className={styles.logoutTrigger} title="Sign out">
                  <LogOut size={16} strokeWidth={1.5} />
                </span>
              }
              items={[
                {
                  id: 'logout',
                  label: 'Sign out',
                  icon: <LogOut size={16} strokeWidth={1.5} />,
                  danger: true,
                  onSelect: () => void handleLogout(),
                },
              ]}
            />
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className={styles.shell}>
      <aside className={styles.sidebar}>{sidebarContent}</aside>

      {mobileNavOpen && (
        <div
          className={styles.mobileBackdrop}
          onClick={() => setMobileNavOpen(false)}
          role="presentation"
        >
          <aside className={styles.mobileDrawer} onClick={(e) => e.stopPropagation()}>
            {sidebarContent}
          </aside>
        </div>
      )}

      <div className={styles.mainColumn}>
        <header className={styles.mobileHeader}>
          <button
            type="button"
            className={styles.menuButton}
            onClick={() => setMobileNavOpen(true)}
            aria-label="Open navigation"
          >
            <Menu size={18} strokeWidth={1.5} />
          </button>
          <BrandMark />
          <ThemeToggle compact />
        </header>

        <main className={styles.content}>{children}</main>
      </div>
    </div>
  );
}

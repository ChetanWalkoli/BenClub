import type { ReactNode } from 'react';
import { motion } from 'framer-motion';
import { BrandMark, ThemeToggle } from '../../components/ui';
import styles from './AuthLayout.module.scss';

interface AuthLayoutProps {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer: ReactNode;
}

const EASE_OUT = [0.22, 1, 0.36, 1] as const;

export function AuthLayout({ title, subtitle, children, footer }: AuthLayoutProps) {
  return (
    <div className={styles.shell}>
      <section className={styles.formPane}>
        <header className={styles.topBar}>
          <BrandMark />
          <ThemeToggle />
        </header>

        <motion.main
          className={styles.formContainer}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32, ease: EASE_OUT }}
        >
          <div className={styles.heading}>
            <h1 className={styles.title}>{title}</h1>
            <p className={styles.subtitle}>{subtitle}</p>
          </div>
          {children}
          <div className={styles.footer}>{footer}</div>
        </motion.main>

        <div className={styles.bottomMeta}>
          <span>Benclub</span>
          <span className={styles.dot} aria-hidden="true" />
          <span className={styles.mono}>Local-first visual workspace</span>
        </div>
      </section>

      <aside className={styles.visualPane} aria-hidden="true">
        <div className={styles.canvasFrame}>
          <div className={styles.canvasBar}>
            <span className={styles.canvasPath}>architecture / offline-sync-plan</span>
            <span className={styles.syncStatus}>
              <span className={styles.syncDot} />
              <span>Synced · 3 editors</span>
            </span>
          </div>

          <div className={styles.canvasStage}>
            {/* Two tactile archival sticky notes */}
            <div className={`${styles.sticky} ${styles.stickyButter}`}>
              <span className={styles.stickyTag}>Note · 01</span>
              <p className={styles.stickyBody}>
                Keep editing when Wi-Fi drops. Queue local updates in IndexedDB until reconnect.
              </p>
            </div>

            <div className={`${styles.sticky} ${styles.stickySage}`}>
              <span className={styles.stickyTag}>Note · 02</span>
              <p className={styles.stickyBody}>
                Merge concurrent sticky edits without overwriting teammates.
              </p>
            </div>

            {/* Structured architecture flow */}
            <div className={styles.diagramRow}>
              <div className={styles.diagramNode}>
                <span className={styles.nodeKind}>Client state</span>
                <span className={styles.nodeTitle}>Shared Y.Doc</span>
              </div>

              <svg className={styles.connector} width="56" height="24" viewBox="0 0 56 24" fill="none">
                <line
                  x1="2"
                  y1="12"
                  x2="48"
                  y2="12"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeDasharray="3 3"
                />
                <path
                  d="M44 7L50 12L44 17"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>

              <div className={`${styles.diagramNode} ${styles.diagramNodeSelected}`}>
                <span className={styles.nodeKind}>Roadmap output</span>
                <span className={styles.nodeTitle}>Phase 1 — Sync</span>

                {/* Signature Benclub collaborator cursor detail */}
                <span className={styles.cursorMarker}>
                  <svg width="11" height="13" viewBox="0 0 11 13" fill="none">
                    <path
                      d="M1 1L10 6.2L5.6 7.4L3.8 11.8L1 1Z"
                      fill="var(--color-accent)"
                      stroke="var(--color-surface)"
                      strokeWidth="1"
                    />
                  </svg>
                  <span className={styles.cursorTag}>Maya</span>
                </span>
              </div>
            </div>
          </div>

          <div className={styles.canvasFooter}>
            <span>Create together. Stay in sync. Turn ideas into action.</span>
          </div>
        </div>
      </aside>
    </div>
  );
}

import styles from './BrandMark.module.scss';

interface BrandMarkProps {
  compact?: boolean;
}

export function BrandMark({ compact = false }: BrandMarkProps) {
  return (
    <span className={styles.brand}>
      <svg
        className={styles.glyph}
        width="20"
        height="20"
        viewBox="0 0 20 20"
        fill="none"
        aria-hidden="true"
      >
        <rect
          x="2.25"
          y="2.25"
          width="9.5"
          height="9.5"
          rx="2"
          stroke="currentColor"
          strokeWidth="1.5"
        />
        <rect
          x="8.25"
          y="8.25"
          width="9.5"
          height="9.5"
          rx="2"
          fill="var(--color-background)"
          stroke="var(--color-accent)"
          strokeWidth="1.5"
        />
        <circle cx="13" cy="13" r="1.5" fill="var(--color-accent)" />
      </svg>
      {!compact && <span className={styles.wordmark}>Benclub</span>}
    </span>
  );
}

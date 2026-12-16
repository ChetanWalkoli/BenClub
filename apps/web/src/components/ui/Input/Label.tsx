import type { LabelHTMLAttributes } from 'react';
import styles from './Field.module.scss';

interface LabelProps extends LabelHTMLAttributes<HTMLLabelElement> {
  optional?: boolean;
}

export function Label({ optional = false, children, className, ...rest }: LabelProps) {
  return (
    <label className={`${styles.label} ${className ?? ''}`} {...rest}>
      {children}
      {optional && <span className={styles.optional}>Optional</span>}
    </label>
  );
}

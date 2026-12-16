import { forwardRef, type InputHTMLAttributes, type ReactNode } from 'react';
import styles from './Field.module.scss';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  invalid?: boolean;
  compact?: boolean;
  leadingIcon?: ReactNode;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { invalid = false, compact = false, leadingIcon, className, ...rest },
  ref
) {
  const inputClasses = [
    styles.input,
    compact ? styles.inputCompact : '',
    leadingIcon ? styles.inputWithLeading : '',
    invalid ? styles.invalid : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  if (!leadingIcon) {
    return <input ref={ref} className={inputClasses} aria-invalid={invalid || undefined} {...rest} />;
  }

  return (
    <div className={styles.inputWrapper}>
      <span className={styles.leadingIcon} aria-hidden="true">
        {leadingIcon}
      </span>
      <input ref={ref} className={inputClasses} aria-invalid={invalid || undefined} {...rest} />
    </div>
  );
});

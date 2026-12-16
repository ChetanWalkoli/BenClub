import { forwardRef, useState, type InputHTMLAttributes } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import styles from './Field.module.scss';

export interface PasswordInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  invalid?: boolean;
}

export const PasswordInput = forwardRef<HTMLInputElement, PasswordInputProps>(function PasswordInput(
  { invalid = false, className, ...rest },
  ref
) {
  const [visible, setVisible] = useState(false);

  const inputClasses = [
    styles.input,
    styles.inputWithTrailing,
    invalid ? styles.invalid : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={styles.inputWrapper}>
      <input
        ref={ref}
        type={visible ? 'text' : 'password'}
        className={inputClasses}
        aria-invalid={invalid || undefined}
        {...rest}
      />
      <button
        type="button"
        className={styles.trailingButton}
        onClick={() => setVisible((prev) => !prev)}
        aria-label={visible ? 'Hide password' : 'Show password'}
      >
        {visible ? <EyeOff size={16} strokeWidth={1.5} /> : <Eye size={16} strokeWidth={1.5} />}
      </button>
    </div>
  );
});

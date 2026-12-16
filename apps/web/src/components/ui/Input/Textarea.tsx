import { forwardRef, type TextareaHTMLAttributes } from 'react';
import styles from './Field.module.scss';

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  invalid?: boolean;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { invalid = false, className, ...rest },
  ref
) {
  const classes = [styles.textarea, invalid ? styles.invalid : '', className ?? '']
    .filter(Boolean)
    .join(' ');

  return <textarea ref={ref} className={classes} aria-invalid={invalid || undefined} {...rest} />;
});

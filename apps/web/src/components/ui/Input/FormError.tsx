import styles from './Field.module.scss';

export function FieldError({ message, id }: { message?: string; id?: string }) {
  if (!message) return null;
  return (
    <p id={id} className={styles.errorText} role="alert">
      {message}
    </p>
  );
}

export function FormBannerError({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <div className={styles.formBanner} role="alert">
      {message}
    </div>
  );
}

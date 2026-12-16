import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Button, FieldError, FormBannerError, Input, Label, PasswordInput } from '../../../components/ui';
import fieldStyles from '../../../components/ui/Input/Field.module.scss';
import { AuthLayout } from '../../../layouts/AuthLayout/AuthLayout';
import { ApiClientError } from '../../../lib/api-client';
import { useAuthStore } from '../../../stores/auth.store';
import { loginFormSchema } from '../auth.validation';
import * as authService from '../services/auth.service';
import styles from './AuthPages.module.scss';

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const setUser = useAuthStore((s) => s.setUser);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const from = (location.state as { from?: string } | null)?.from || '/dashboard';

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    setFieldErrors({});

    const parsed = loginFormSchema.safeParse({ email, password });
    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? 'root');
        if (!nextErrors[key]) nextErrors[key] = issue.message;
      }
      setFieldErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    try {
      const user = await authService.login(parsed.data);
      setUser(user);
      navigate(from, { replace: true });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setFormError(err.message);
        if (err.errors) {
          const nextErrors: Record<string, string> = {};
          for (const [key, messages] of Object.entries(err.errors)) {
            if (messages[0]) nextErrors[key] = messages[0];
          }
          setFieldErrors(nextErrors);
        }
      } else {
        setFormError('Unable to sign in right now. Please try again');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Sign in"
      subtitle="Open your shared workspaces and continue where your team left off"
      footer={
        <span>
          New to Benclub?{' '}
          <Link to="/register" state={location.state} className={styles.inlineLink}>
            Create an account
          </Link>
        </span>
      }
    >
      <form className={styles.form} onSubmit={handleSubmit} noValidate>
        <FormBannerError message={formError} />

        <div className={fieldStyles.fieldGroup}>
          <Label htmlFor="login-email">Email</Label>
          <Input
            id="login-email"
            type="email"
            autoComplete="email"
            placeholder="name@company.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            invalid={Boolean(fieldErrors.email)}
            aria-describedby={fieldErrors.email ? 'login-email-error' : undefined}
          />
          <FieldError id="login-email-error" message={fieldErrors.email} />
        </div>

        <div className={fieldStyles.fieldGroup}>
          <Label htmlFor="login-password">Password</Label>
          <PasswordInput
            id="login-password"
            autoComplete="current-password"
            placeholder="Enter password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            invalid={Boolean(fieldErrors.password)}
            aria-describedby={fieldErrors.password ? 'login-password-error' : undefined}
          />
          <FieldError id="login-password-error" message={fieldErrors.password} />
        </div>

        <Button type="submit" variant="primary" size="lg" fullWidth loading={submitting}>
          Sign in
        </Button>
      </form>
    </AuthLayout>
  );
}

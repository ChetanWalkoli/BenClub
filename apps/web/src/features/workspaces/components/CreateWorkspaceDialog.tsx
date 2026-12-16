import { useEffect, useState, type FormEvent } from 'react';
import { Button, Dialog, FieldError, FormBannerError, Input, Label, Textarea } from '../../../components/ui';
import fieldStyles from '../../../components/ui/Input/Field.module.scss';
import { ApiClientError } from '../../../lib/api-client';
import type { WorkspaceSummary } from '../../../types/api';
import * as workspaceService from '../services/workspace.service';
import { workspaceFormSchema } from '../workspace.validation';
import styles from './WorkspaceDialog.module.scss';

interface CreateWorkspaceDialogProps {
  open: boolean;
  onClose: () => void;
  onCreated: (workspace: WorkspaceSummary) => void;
}

export function CreateWorkspaceDialog({ open, onClose, onCreated }: CreateWorkspaceDialogProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) {
      setName('');
      setDescription('');
      setFieldErrors({});
      setFormError(null);
    }
  }, [open]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    setFieldErrors({});

    const parsed = workspaceFormSchema.safeParse({ name, description });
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
      const workspace = await workspaceService.createWorkspace(parsed.data);
      onCreated(workspace);
      onClose();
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
        setFormError('Unable to create workspace. Please try again');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Create workspace"
      description="Start a new shared canvas space. You will be assigned as the workspace owner."
    >
      <form className={styles.form} onSubmit={handleSubmit} noValidate>
        <FormBannerError message={formError} />

        <div className={fieldStyles.fieldGroup}>
          <Label htmlFor="ws-name">Workspace name</Label>
          <Input
            id="ws-name"
            type="text"
            placeholder="Product architecture"
            value={name}
            onChange={(e) => setName(e.target.value)}
            invalid={Boolean(fieldErrors.name)}
            aria-describedby={fieldErrors.name ? 'ws-name-error' : undefined}
            autoFocus
          />
          <FieldError id="ws-name-error" message={fieldErrors.name} />
        </div>

        <div className={fieldStyles.fieldGroup}>
          <Label htmlFor="ws-description" optional>
            Description
          </Label>
          <Textarea
            id="ws-description"
            placeholder="Notes, diagrams, and planning context for this workspace"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            invalid={Boolean(fieldErrors.description)}
            aria-describedby={fieldErrors.description ? 'ws-description-error' : undefined}
          />
          <FieldError id="ws-description-error" message={fieldErrors.description} />
        </div>

        <div className={styles.actions}>
          <Button variant="secondary" size="md" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" size="md" loading={submitting}>
            Create workspace
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

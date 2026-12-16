import { useEffect, useState, type FormEvent } from 'react';
import { Button, Dialog, FieldError, FormBannerError, Input, Label, Textarea } from '../../../components/ui';
import fieldStyles from '../../../components/ui/Input/Field.module.scss';
import { ApiClientError } from '../../../lib/api-client';
import type { WorkspaceDetail } from '../../../types/api';
import * as workspaceService from '../services/workspace.service';
import { workspaceFormSchema } from '../workspace.validation';
import styles from './WorkspaceDialog.module.scss';

interface EditWorkspaceDialogProps {
  open: boolean;
  workspace: WorkspaceDetail;
  onClose: () => void;
  onUpdated: (workspace: WorkspaceDetail) => void;
}

export function EditWorkspaceDialog({
  open,
  workspace,
  onClose,
  onUpdated,
}: EditWorkspaceDialogProps) {
  const [name, setName] = useState(workspace.name);
  const [description, setDescription] = useState(workspace.description);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setName(workspace.name);
      setDescription(workspace.description);
      setFieldErrors({});
      setFormError(null);
    }
  }, [open, workspace.name, workspace.description]);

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
      const updated = await workspaceService.updateWorkspace(workspace.id, parsed.data);
      onUpdated(updated);
      onClose();
    } catch (err) {
      if (err instanceof ApiClientError) {
        setFormError(err.message);
      } else {
        setFormError('Unable to update workspace settings');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Workspace settings"
      description="Update the workspace name and description. Only workspace owners can edit these fields."
    >
      <form className={styles.form} onSubmit={handleSubmit} noValidate>
        <FormBannerError message={formError} />

        <div className={fieldStyles.fieldGroup}>
          <Label htmlFor="edit-ws-name">Workspace name</Label>
          <Input
            id="edit-ws-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            invalid={Boolean(fieldErrors.name)}
          />
          <FieldError message={fieldErrors.name} />
        </div>

        <div className={fieldStyles.fieldGroup}>
          <Label htmlFor="edit-ws-description" optional>
            Description
          </Label>
          <Textarea
            id="edit-ws-description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            invalid={Boolean(fieldErrors.description)}
          />
          <FieldError message={fieldErrors.description} />
        </div>

        <div className={styles.actions}>
          <Button variant="secondary" size="md" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" size="md" loading={submitting}>
            Save changes
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

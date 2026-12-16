import { z } from 'zod';

export const workspaceFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Workspace name is required')
    .max(100, 'Workspace name cannot exceed 100 characters'),
  description: z
    .string()
    .trim()
    .max(500, 'Description cannot exceed 500 characters')
    .optional()
    .default(''),
});

export type WorkspaceFormValues = z.infer<typeof workspaceFormSchema>;

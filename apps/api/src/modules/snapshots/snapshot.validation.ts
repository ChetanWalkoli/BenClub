import { z } from 'zod';

export const createSnapshotSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Snapshot name is required')
    .max(120, 'Snapshot name must be at most 120 characters'),
});

export const listSnapshotsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional().default(50),
});

export const restoreSnapshotSchema = z.object({
  expectedRevision: z.string().trim().min(1).max(64).optional(),
});

export type CreateSnapshotInput = z.infer<typeof createSnapshotSchema>;
export type ListSnapshotsQuery = z.infer<typeof listSnapshotsQuerySchema>;
export type RestoreSnapshotInput = z.infer<typeof restoreSnapshotSchema>;

import { z } from 'zod';

export const createCommentSchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, 'Comment cannot be empty')
    .max(2000, 'Comment must be at most 2000 characters'),
  objectId: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .nullable()
    .optional()
    .transform((val) => (val === undefined || val === '' ? null : val)),
  parentCommentId: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .nullable()
    .optional()
    .transform((val) => (val === undefined || val === '' ? null : val)),
});

export const updateCommentSchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, 'Comment cannot be empty')
    .max(2000, 'Comment must be at most 2000 characters'),
});

export const listCommentsQuerySchema = z.object({
  objectId: z.string().trim().max(120).optional(),
  scope: z.enum(['all', 'workspace', 'object']).optional().default('all'),
});

export type CreateCommentInput = z.infer<typeof createCommentSchema>;
export type UpdateCommentInput = z.infer<typeof updateCommentSchema>;
export type ListCommentsQuery = z.infer<typeof listCommentsQuerySchema>;

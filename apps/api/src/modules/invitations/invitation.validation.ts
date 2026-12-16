import { z } from 'zod';

export const createInvitationSchema = z.object({
  expiresInHours: z.coerce
    .number()
    .int()
    .min(1, 'Expiry must be at least 1 hour')
    .max(720, 'Expiry cannot exceed 30 days (720 hours)')
    .optional()
    .default(72),
});

export type CreateInvitationInput = z.infer<typeof createInvitationSchema>;

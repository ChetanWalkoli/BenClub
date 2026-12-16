import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { requireWorkspaceRole } from '../../middleware/authorize.js';
import { csrfProtection } from '../../middleware/csrf.js';
import {
  invitationCreateRateLimiter,
  invitationLookupRateLimiter,
} from '../../middleware/rate-limit.js';
import { validate } from '../../middleware/validate.js';
import * as invitationController from './invitation.controller.js';
import { createInvitationSchema } from './invitation.validation.js';

export const workspaceInvitationsRouter = Router();
workspaceInvitationsRouter.use(authenticate);

workspaceInvitationsRouter.post(
  '/:id/invitations',
  csrfProtection,
  requireWorkspaceRole(['owner']),
  invitationCreateRateLimiter,
  validate(createInvitationSchema),
  invitationController.create
);

workspaceInvitationsRouter.get(
  '/:id/invitations',
  requireWorkspaceRole(['owner']),
  invitationController.list
);

workspaceInvitationsRouter.delete(
  '/:id/invitations/:invitationId',
  csrfProtection,
  requireWorkspaceRole(['owner']),
  invitationController.revoke
);

export const publicInvitationsRouter = Router();

publicInvitationsRouter.get(
  '/:token',
  invitationLookupRateLimiter,
  invitationController.lookup
);

publicInvitationsRouter.post(
  '/:token/accept',
  authenticate,
  csrfProtection,
  invitationLookupRateLimiter,
  invitationController.accept
);

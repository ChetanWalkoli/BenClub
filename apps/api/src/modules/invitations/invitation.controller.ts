import type { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../utils/api-response.js';
import { UnauthorizedError } from '../../utils/errors.js';
import * as invitationService from './invitation.service.js';
import type { CreateInvitationInput } from './invitation.validation.js';

export async function create(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.currentUser) {
      throw new UnauthorizedError('Authentication required');
    }
    const result = await invitationService.createInvitation(
      req.params.id,
      req.currentUser.id,
      req.body as CreateInvitationInput
    );
    sendSuccess(res, 201, result, 'Invitation link generated');
  } catch (err) {
    next(err);
  }
}

export async function list(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const invitations = await invitationService.listWorkspaceInvitations(req.params.id);
    sendSuccess(res, 200, { invitations }, 'Invitations loaded');
  } catch (err) {
    next(err);
  }
}

export async function revoke(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await invitationService.revokeInvitation(
      req.params.id,
      req.params.invitationId
    );
    sendSuccess(res, 200, result, 'Invitation revoked');
  } catch (err) {
    next(err);
  }
}

export async function lookup(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const invitation = await invitationService.lookupInvitationByToken(req.params.token);
    sendSuccess(res, 200, { invitation }, 'Invitation checked');
  } catch (err) {
    next(err);
  }
}

export async function accept(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.currentUser) {
      throw new UnauthorizedError('Authentication required');
    }
    const result = await invitationService.acceptInvitation(
      req.params.token,
      req.currentUser.id
    );
    sendSuccess(res, 200, result, 'Joined workspace as editor');
  } catch (err) {
    next(err);
  }
}

import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { env } from '../../config/env.js';
import { Invitation, type IInvitation, type InvitationStatus } from '../../models/invitation.model.js';
import { User } from '../../models/user.model.js';
import { Workspace } from '../../models/workspace.model.js';
import { WorkspaceMember } from '../../models/workspace-member.model.js';
import { BadRequestError, ConflictError, NotFoundError } from '../../utils/errors.js';
import { logger } from '../../utils/logger.js';
import type { CreateInvitationInput } from './invitation.validation.js';

export interface InvitationSummaryDTO {
  id: string;
  workspaceId: string;
  role: 'editor';
  status: InvitationStatus;
  createdBy: { id: string; name: string };
  expiresAt: string;
  createdAt: string;
  acceptedBy: { id: string; name: string } | null;
  acceptedAt: string | null;
}

export interface PublicInvitationLookupDTO {
  valid: boolean;
  status: InvitationStatus | 'invalid';
  role?: 'editor';
  workspaceName?: string;
  inviterName?: string;
  expiresAt?: string;
}

function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function isTokenFormatValid(rawToken: string): boolean {
  return /^[A-Za-z0-9_-]{32,128}$/.test(rawToken);
}

function computeEffectiveStatus(invitation: Pick<IInvitation, 'status' | 'expiresAt'>): InvitationStatus {
  if (invitation.status === 'pending' && invitation.expiresAt.getTime() <= Date.now()) {
    return 'expired';
  }
  return invitation.status;
}

function isDuplicateKeyError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'code' in err && (err as { code?: number }).code === 11000;
}

function isUnsupportedTransactionError(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) return false;
  const code = (err as { code?: number }).code;
  const message = err instanceof Error ? err.message : '';
  return (
    code === 20 ||
    message.includes('Transaction numbers are only allowed on a replica set') ||
    message.includes('replica set')
  );
}

export async function createInvitation(
  workspaceId: string,
  ownerId: string,
  input: CreateInvitationInput
): Promise<{ invitation: InvitationSummaryDTO; inviteUrl: string; rawToken: string }> {
  const workspaceObjectId = new mongoose.Types.ObjectId(workspaceId);
  const ownerObjectId = new mongoose.Types.ObjectId(ownerId);

  // Cryptographically secure 32-byte random token; only SHA-256 hash is persisted
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + input.expiresInHours * 60 * 60 * 1000);

  const [created, owner] = await Promise.all([
    Invitation.create({
      workspaceId: workspaceObjectId,
      tokenHash,
      role: 'editor',
      status: 'pending',
      createdBy: ownerObjectId,
      expiresAt,
      acceptedBy: null,
      acceptedAt: null,
      revokedAt: null,
      createdAt: new Date(),
    }),
    User.findById(ownerObjectId).select('name').lean(),
  ]);

  const baseOrigin = env.WEB_ORIGIN.replace(/\/$/, '');
  const inviteUrl = `${baseOrigin}/invite/${rawToken}`;

  logger.info('Workspace invitation created', {
    workspaceId,
    invitationId: created._id.toString(),
    createdBy: ownerId,
    expiresAt: expiresAt.toISOString(),
  });

  return {
    invitation: {
      id: created._id.toString(),
      workspaceId,
      role: 'editor',
      status: 'pending',
      createdBy: { id: ownerId, name: owner?.name ?? 'Owner' },
      expiresAt: created.expiresAt.toISOString(),
      createdAt: created.createdAt.toISOString(),
      acceptedBy: null,
      acceptedAt: null,
    },
    inviteUrl,
    rawToken,
  };
}

export async function listWorkspaceInvitations(workspaceId: string): Promise<InvitationSummaryDTO[]> {
  const workspaceObjectId = new mongoose.Types.ObjectId(workspaceId);
  const records = await Invitation.find({ workspaceId: workspaceObjectId })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();

  const userIds = new Set<string>();
  for (const r of records) {
    userIds.add(r.createdBy.toString());
    if (r.acceptedBy) userIds.add(r.acceptedBy.toString());
  }

  const users = await User.find({
    _id: { $in: Array.from(userIds, (id) => new mongoose.Types.ObjectId(id)) },
  })
    .select('name')
    .lean();
  const userMap = new Map(users.map((u) => [u._id.toString(), u.name]));

  return records.map((r) => ({
    id: r._id.toString(),
    workspaceId: r.workspaceId.toString(),
    role: 'editor',
    status: computeEffectiveStatus(r),
    createdBy: {
      id: r.createdBy.toString(),
      name: userMap.get(r.createdBy.toString()) ?? 'Owner',
    },
    expiresAt: r.expiresAt.toISOString(),
    createdAt: r.createdAt.toISOString(),
    acceptedBy: r.acceptedBy
      ? {
          id: r.acceptedBy.toString(),
          name: userMap.get(r.acceptedBy.toString()) ?? 'Member',
        }
      : null,
    acceptedAt: r.acceptedAt ? r.acceptedAt.toISOString() : null,
  }));
}

export async function revokeInvitation(
  workspaceId: string,
  invitationId: string
): Promise<{ id: string; status: 'revoked' }> {
  if (!mongoose.Types.ObjectId.isValid(invitationId)) {
    throw new BadRequestError('Invalid invitation identifier');
  }

  const existing = await Invitation.findOne({
    _id: invitationId,
    workspaceId: new mongoose.Types.ObjectId(workspaceId),
  });

  if (!existing) {
    throw new NotFoundError('Invitation not found');
  }

  if (existing.status === 'accepted') {
    throw new ConflictError('An accepted invitation cannot be revoked');
  }

  existing.status = 'revoked';
  existing.revokedAt = new Date();
  await existing.save();

  return { id: existing._id.toString(), status: 'revoked' };
}

/**
 * Returns minimal safe public metadata for an invitation token without leaking
 * token hashes, internal workspace IDs, or private workspace member details.
 */
export async function lookupInvitationByToken(rawToken: string): Promise<PublicInvitationLookupDTO> {
  if (!isTokenFormatValid(rawToken)) {
    return { valid: false, status: 'invalid' };
  }

  const tokenHash = hashToken(rawToken);
  const invitation = await Invitation.findOne({ tokenHash }).lean();
  if (!invitation) {
    return { valid: false, status: 'invalid' };
  }

  const effectiveStatus = computeEffectiveStatus(invitation);
  if (effectiveStatus !== 'pending') {
    return {
      valid: false,
      status: effectiveStatus,
    };
  }

  const [workspace, inviter] = await Promise.all([
    Workspace.findById(invitation.workspaceId).select('name').lean(),
    User.findById(invitation.createdBy).select('name').lean(),
  ]);

  if (!workspace) {
    return { valid: false, status: 'invalid' };
  }

  return {
    valid: true,
    status: 'pending',
    role: 'editor',
    workspaceName: workspace.name,
    inviterName: inviter?.name ?? 'Workspace owner',
    expiresAt: invitation.expiresAt.toISOString(),
  };
}

export async function acceptInvitation(
  rawToken: string,
  userId: string
): Promise<{ workspaceId: string; workspaceName: string; role: 'editor' }> {
  if (!isTokenFormatValid(rawToken)) {
    throw new NotFoundError('This invitation link is invalid');
  }

  const tokenHash = hashToken(rawToken);
  const userObjectId = new mongoose.Types.ObjectId(userId);
  const now = new Date();

  const existing = await Invitation.findOne({ tokenHash }).lean();
  if (!existing) {
    throw new NotFoundError('This invitation link is invalid');
  }

  const effectiveStatus = computeEffectiveStatus(existing);
  if (effectiveStatus === 'expired') {
    throw new BadRequestError('This invitation link has expired');
  }
  if (effectiveStatus === 'revoked') {
    throw new BadRequestError('This invitation link has been revoked');
  }
  if (effectiveStatus === 'accepted') {
    throw new ConflictError('This invitation link has already been used');
  }

  const workspace = await Workspace.findById(existing.workspaceId).select('_id name').lean();
  if (!workspace) {
    throw new NotFoundError('This workspace is no longer available');
  }

  // Prevent duplicate membership and avoid consuming the link if user is already a member
  const alreadyMember = await WorkspaceMember.exists({
    workspaceId: workspace._id,
    userId: userObjectId,
  });
  if (alreadyMember) {
    throw new ConflictError('You are already a member of this workspace');
  }

  // Attempt transactional atomic acceptance on replica sets
  const session = await mongoose.startSession();
  try {
    let accepted = false;
    await session.withTransaction(async () => {
      const claimed = await Invitation.findOneAndUpdate(
        {
          _id: existing._id,
          tokenHash,
          status: 'pending',
          expiresAt: { $gt: now },
        },
        {
          $set: {
            status: 'accepted',
            acceptedBy: userObjectId,
            acceptedAt: now,
          },
        },
        { new: true, session }
      );

      if (!claimed) {
        throw new ConflictError('This invitation link has already been used or expired');
      }

      await WorkspaceMember.create(
        [
          {
            workspaceId: workspace._id,
            userId: userObjectId,
            role: 'editor',
            joinedAt: now,
          },
        ],
        { session }
      );
      accepted = true;
    });

    if (accepted) {
      return {
        workspaceId: workspace._id.toString(),
        workspaceName: workspace.name,
        role: 'editor',
      };
    }
  } catch (err) {
    if (!isUnsupportedTransactionError(err)) {
      if (isDuplicateKeyError(err)) {
        throw new ConflictError('You are already a member of this workspace');
      }
      throw err;
    }
  } finally {
    await session.endSession();
  }

  // Standalone MongoDB fallback: atomic conditional claim prevents concurrent double-acceptance
  const claimed = await Invitation.findOneAndUpdate(
    {
      _id: existing._id,
      tokenHash,
      status: 'pending',
      expiresAt: { $gt: now },
    },
    {
      $set: {
        status: 'accepted',
        acceptedBy: userObjectId,
        acceptedAt: now,
      },
    },
    { new: true }
  );

  if (!claimed) {
    throw new ConflictError('This invitation link has already been used or expired');
  }

  try {
    await WorkspaceMember.create({
      workspaceId: workspace._id,
      userId: userObjectId,
      role: 'editor',
      joinedAt: now,
    });
  } catch (memberErr) {
    // Compensating rollback so invitation isn't stuck accepted if membership creation failed
    await Invitation.updateOne(
      { _id: existing._id, acceptedBy: userObjectId },
      { $set: { status: 'pending', acceptedBy: null, acceptedAt: null } }
    );
    if (isDuplicateKeyError(memberErr)) {
      throw new ConflictError('You are already a member of this workspace');
    }
    throw memberErr;
  }

  logger.info('Workspace invitation accepted', {
    workspaceId: workspace._id.toString(),
    invitationId: existing._id.toString(),
    acceptedBy: userId,
  });

  return {
    workspaceId: workspace._id.toString(),
    workspaceName: workspace.name,
    role: 'editor',
  };
}

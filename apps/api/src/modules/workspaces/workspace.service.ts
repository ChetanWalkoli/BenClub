import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { User } from '../../models/user.model.js';
import { Workspace, type IWorkspace } from '../../models/workspace.model.js';
import { WorkspaceMember, type WorkspaceRole } from '../../models/workspace-member.model.js';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../utils/errors.js';
import type { CreateWorkspaceInput, UpdateWorkspaceInput } from './workspace.validation.js';

export interface WorkspaceSummary {
  id: string;
  name: string;
  description: string;
  ownerId: string;
  collaborationRoomId: string;
  role: WorkspaceRole;
  memberCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceMemberInfo {
  id: string;
  userId: string;
  name: string;
  email: string;
  role: WorkspaceRole;
  joinedAt: string;
}

export interface WorkspaceDetail extends WorkspaceSummary {
  members: WorkspaceMemberInfo[];
}

function serializeWorkspaceSummary(
  workspace: IWorkspace,
  role: WorkspaceRole,
  memberCount: number
): WorkspaceSummary {
  return {
    id: workspace._id.toString(),
    name: workspace.name,
    description: workspace.description,
    ownerId: workspace.ownerId.toString(),
    collaborationRoomId: workspace.collaborationRoomId,
    role,
    memberCount,
    createdAt: workspace.createdAt.toISOString(),
    updatedAt: workspace.updatedAt.toISOString(),
  };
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

export async function createWorkspace(
  ownerId: string,
  input: CreateWorkspaceInput
): Promise<WorkspaceSummary> {
  const ownerObjectId = new mongoose.Types.ObjectId(ownerId);
  const collaborationRoomId = `ws_${crypto.randomUUID()}`;

  // Prefer a MongoDB transaction when running on a replica set; fall back safely
  // to sequential writes with compensating rollback on standalone local instances.
  const session = await mongoose.startSession();
  try {
    let createdWorkspace: IWorkspace | null = null;
    await session.withTransaction(async () => {
      const [ws] = await Workspace.create(
        [
          {
            name: input.name.trim(),
            description: (input.description ?? '').trim(),
            ownerId: ownerObjectId,
            collaborationRoomId,
          },
        ],
        { session }
      );

      await WorkspaceMember.create(
        [
          {
            workspaceId: ws._id,
            userId: ownerObjectId,
            role: 'owner',
            joinedAt: new Date(),
          },
        ],
        { session }
      );

      createdWorkspace = ws;
    });

    if (createdWorkspace) {
      return serializeWorkspaceSummary(createdWorkspace, 'owner', 1);
    }
  } catch (err) {
    if (!isUnsupportedTransactionError(err)) {
      throw err;
    }
  } finally {
    await session.endSession();
  }

  // Standalone MongoDB fallback with compensating rollback
  const workspace = await Workspace.create({
    name: input.name.trim(),
    description: (input.description ?? '').trim(),
    ownerId: ownerObjectId,
    collaborationRoomId,
  });

  try {
    await WorkspaceMember.create({
      workspaceId: workspace._id,
      userId: ownerObjectId,
      role: 'owner',
      joinedAt: new Date(),
    });
  } catch (memberErr) {
    await Workspace.deleteOne({ _id: workspace._id });
    throw memberErr;
  }

  return serializeWorkspaceSummary(workspace, 'owner', 1);
}

export async function listUserWorkspaces(userId: string, search?: string): Promise<WorkspaceSummary[]> {
  const userObjectId = new mongoose.Types.ObjectId(userId);
  const memberships = await WorkspaceMember.find({ userId: userObjectId }).lean();

  if (memberships.length === 0) {
    return [];
  }

  const roleByWorkspaceId = new Map<string, WorkspaceRole>();
  const workspaceIds = memberships.map((m) => {
    const id = m.workspaceId.toString();
    roleByWorkspaceId.set(id, m.role);
    return m.workspaceId;
  });

  const filter: mongoose.FilterQuery<IWorkspace> = {
    _id: { $in: workspaceIds },
  };

  if (search && search.trim().length > 0) {
    const escaped = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'i');
    filter.$or = [{ name: regex }, { description: regex }];
  }

  const [workspaces, counts] = await Promise.all([
    Workspace.find(filter).sort({ updatedAt: -1 }),
    WorkspaceMember.aggregate<{ _id: mongoose.Types.ObjectId; count: number }>([
      { $match: { workspaceId: { $in: workspaceIds } } },
      { $group: { _id: '$workspaceId', count: { $sum: 1 } } },
    ]),
  ]);

  const countByWorkspaceId = new Map<string, number>();
  for (const row of counts) {
    countByWorkspaceId.set(row._id.toString(), row.count);
  }

  return workspaces.map((ws) => {
    const id = ws._id.toString();
    const role = roleByWorkspaceId.get(id) ?? 'editor';
    const memberCount = countByWorkspaceId.get(id) ?? 1;
    return serializeWorkspaceSummary(ws, role, memberCount);
  });
}

export async function getWorkspaceDetail(
  workspaceId: string,
  role: WorkspaceRole
): Promise<WorkspaceDetail> {
  const workspace = await Workspace.findById(workspaceId);
  if (!workspace) {
    throw new NotFoundError('Workspace not found');
  }

  const memberRecords = await WorkspaceMember.find({ workspaceId: workspace._id })
    .sort({ joinedAt: 1 })
    .lean();

  const userIds = memberRecords.map((m) => m.userId);
  const users = await User.find({ _id: { $in: userIds } })
    .select('name email')
    .lean();

  const userMap = new Map(users.map((u) => [u._id.toString(), u]));

  const members: WorkspaceMemberInfo[] = memberRecords
    .map((record) => {
      const user = userMap.get(record.userId.toString());
      if (!user) return null;
      return {
        id: record._id.toString(),
        userId: record.userId.toString(),
        name: user.name,
        email: user.email,
        role: record.role,
        joinedAt: record.joinedAt.toISOString(),
      };
    })
    .filter((item): item is WorkspaceMemberInfo => item !== null);

  return {
    ...serializeWorkspaceSummary(workspace, role, members.length),
    members,
  };
}

export async function updateWorkspace(
  workspaceId: string,
  role: WorkspaceRole,
  input: UpdateWorkspaceInput
): Promise<WorkspaceDetail> {
  const updateFields: Partial<Pick<IWorkspace, 'name' | 'description'>> = {};
  if (input.name !== undefined) {
    updateFields.name = input.name.trim();
  }
  if (input.description !== undefined) {
    updateFields.description = input.description.trim();
  }

  const updated = await Workspace.findByIdAndUpdate(
    workspaceId,
    { $set: updateFields },
    { new: true, runValidators: true }
  );

  if (!updated) {
    throw new NotFoundError('Workspace not found');
  }

  return getWorkspaceDetail(workspaceId, role);
}

export async function listWorkspaceMembers(workspaceId: string): Promise<WorkspaceMemberInfo[]> {
  const workspaceObjectId = new mongoose.Types.ObjectId(workspaceId);
  const memberRecords = await WorkspaceMember.find({ workspaceId: workspaceObjectId })
    .sort({ joinedAt: 1 })
    .lean();

  const userIds = memberRecords.map((m) => m.userId);
  const users = await User.find({ _id: { $in: userIds } })
    .select('name email')
    .lean();
  const userMap = new Map(users.map((u) => [u._id.toString(), u]));

  const members: WorkspaceMemberInfo[] = memberRecords
    .map((record) => {
      const user = userMap.get(record.userId.toString());
      if (!user) return null;
      return {
        id: record._id.toString(),
        userId: record.userId.toString(),
        name: user.name,
        email: user.email,
        role: record.role,
        joinedAt: record.joinedAt.toISOString(),
      };
    })
    .filter((item): item is WorkspaceMemberInfo => item !== null);

  // Present owners first, then editors ordered by join time
  members.sort((a, b) => {
    if (a.role === b.role) return a.joinedAt.localeCompare(b.joinedAt);
    return a.role === 'owner' ? -1 : 1;
  });

  return members;
}

export async function removeWorkspaceMember(
  workspaceId: string,
  memberId: string,
  actor: { userId: string; role: WorkspaceRole }
): Promise<{ removedMemberId: string; removedUserId: string; roomId: string; selfRemoved: boolean }> {
  if (!mongoose.Types.ObjectId.isValid(memberId)) {
    throw new BadRequestError('Invalid member identifier');
  }

  const workspace = await Workspace.findById(workspaceId)
    .select('_id collaborationRoomId')
    .lean();
  if (!workspace) {
    throw new NotFoundError('Workspace not found');
  }

  const target = await WorkspaceMember.findOne({
    _id: memberId,
    workspaceId: workspace._id,
  });

  if (!target) {
    throw new NotFoundError('Workspace member not found');
  }

  const isSelf = target.userId.toString() === actor.userId;

  // Editors may only remove themselves (leave workspace), never remove another member
  if (actor.role !== 'owner' && !isSelf) {
    throw new ForbiddenError('Only workspace owners can remove other members');
  }

  // Never allow removing the last workspace owner
  if (target.role === 'owner') {
    const ownerCount = await WorkspaceMember.countDocuments({
      workspaceId: workspace._id,
      role: 'owner',
    });
    if (ownerCount <= 1) {
      throw new BadRequestError('Cannot remove the last workspace owner');
    }
    if (actor.role !== 'owner') {
      throw new ForbiddenError('Insufficient workspace permissions for this action');
    }
  }

  await WorkspaceMember.deleteOne({ _id: target._id, workspaceId: workspace._id });

  return {
    removedMemberId: target._id.toString(),
    removedUserId: target.userId.toString(),
    roomId: workspace.collaborationRoomId,
    selfRemoved: isSelf,
  };
}

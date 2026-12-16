import mongoose, { Schema, type Document, type Model } from 'mongoose';

export const INVITATION_STATUSES = ['pending', 'accepted', 'revoked', 'expired'] as const;
export type InvitationStatus = (typeof INVITATION_STATUSES)[number];

export interface IInvitation extends Document {
  _id: mongoose.Types.ObjectId;
  workspaceId: mongoose.Types.ObjectId;
  tokenHash: string;
  role: 'editor';
  status: InvitationStatus;
  createdBy: mongoose.Types.ObjectId;
  expiresAt: Date;
  acceptedBy: mongoose.Types.ObjectId | null;
  acceptedAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
}

const invitationSchema = new Schema<IInvitation>(
  {
    workspaceId: {
      type: Schema.Types.ObjectId,
      ref: 'Workspace',
      required: true,
    },
    tokenHash: {
      type: String,
      required: true,
      unique: true,
      length: 64,
    },
    role: {
      type: String,
      enum: ['editor'],
      required: true,
      default: 'editor',
    },
    status: {
      type: String,
      enum: INVITATION_STATUSES,
      required: true,
      default: 'pending',
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    acceptedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    acceptedAt: {
      type: Date,
      default: null,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
    createdAt: {
      type: Date,
      default: Date.now,
      required: true,
    },
  },
  {
    timestamps: false,
  }
);

invitationSchema.index({ workspaceId: 1, status: 1, createdAt: -1 });
invitationSchema.index({ expiresAt: 1 });

export const Invitation: Model<IInvitation> =
  mongoose.models.Invitation || mongoose.model<IInvitation>('Invitation', invitationSchema);

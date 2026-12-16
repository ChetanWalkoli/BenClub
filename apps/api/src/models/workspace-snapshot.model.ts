import mongoose, { Schema, type Document, type Model } from 'mongoose';

export interface IWorkspaceSnapshot extends Document {
  _id: mongoose.Types.ObjectId;
  workspaceId: mongoose.Types.ObjectId;
  roomId: string;
  name: string;
  snapshotState: Buffer;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  sizeBytes: number;
  documentRevision: string;
  nodeCount: number;
  edgeCount: number;
  isAutoSafety: boolean;
}

const workspaceSnapshotSchema = new Schema<IWorkspaceSnapshot>(
  {
    workspaceId: {
      type: Schema.Types.ObjectId,
      ref: 'Workspace',
      required: true,
    },
    roomId: {
      type: String,
      required: true,
      trim: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 120,
    },
    snapshotState: {
      type: Buffer,
      required: true,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    createdAt: {
      type: Date,
      default: Date.now,
      required: true,
    },
    sizeBytes: {
      type: Number,
      required: true,
      min: 0,
    },
    documentRevision: {
      type: String,
      required: true,
      trim: true,
    },
    nodeCount: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    edgeCount: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    isAutoSafety: {
      type: Boolean,
      required: true,
      default: false,
    },
  },
  {
    timestamps: false,
  }
);

workspaceSnapshotSchema.index({ workspaceId: 1, createdAt: -1 });
workspaceSnapshotSchema.index({ roomId: 1, createdAt: -1 });

export const WorkspaceSnapshot: Model<IWorkspaceSnapshot> =
  mongoose.models.WorkspaceSnapshot ||
  mongoose.model<IWorkspaceSnapshot>('WorkspaceSnapshot', workspaceSnapshotSchema);

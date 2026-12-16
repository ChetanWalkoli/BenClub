import crypto from 'node:crypto';
import mongoose, { Schema, type Document, type Model } from 'mongoose';

export interface IWorkspace extends Document {
  _id: mongoose.Types.ObjectId;
  name: string;
  description: string;
  ownerId: mongoose.Types.ObjectId;
  collaborationRoomId: string;
  createdAt: Date;
  updatedAt: Date;
}

const workspaceSchema = new Schema<IWorkspace>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 100,
    },
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: 500,
    },
    ownerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    // Future-compatible identifier for Day 3 Yjs collaboration room mapping
    collaborationRoomId: {
      type: String,
      required: true,
      unique: true,
      index: true,
      default: () => `ws_${crypto.randomUUID()}`,
    },
  },
  {
    timestamps: true,
  }
);

workspaceSchema.index({ updatedAt: -1 });

export const Workspace: Model<IWorkspace> =
  mongoose.models.Workspace || mongoose.model<IWorkspace>('Workspace', workspaceSchema);

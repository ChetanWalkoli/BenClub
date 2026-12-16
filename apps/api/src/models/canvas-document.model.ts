import mongoose, { Schema, type Document, type Model } from 'mongoose';

export interface ICanvasDocument extends Document {
  _id: mongoose.Types.ObjectId;
  workspaceId: mongoose.Types.ObjectId;
  roomId: string;
  snapshotState: Buffer;
  stateVector: Buffer;
  snapshotVersion: number;
  lastPersistedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const canvasDocumentSchema = new Schema<ICanvasDocument>(
  {
    workspaceId: {
      type: Schema.Types.ObjectId,
      ref: 'Workspace',
      required: true,
      unique: true,
      index: true,
    },
    roomId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    snapshotState: {
      type: Buffer,
      required: true,
    },
    stateVector: {
      type: Buffer,
      required: true,
    },
    snapshotVersion: {
      type: Number,
      required: true,
      default: 1,
      min: 1,
    },
    lastPersistedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

export const CanvasDocument: Model<ICanvasDocument> =
  mongoose.models.CanvasDocument ||
  mongoose.model<ICanvasDocument>('CanvasDocument', canvasDocumentSchema);

import mongoose, { Schema, type Document, type Model } from 'mongoose';

export interface ICanvasDocumentUpdate extends Document {
  _id: mongoose.Types.ObjectId;
  workspaceId: mongoose.Types.ObjectId;
  roomId: string;
  updateId: string;
  updateData: Buffer;
  createdAt: Date;
}

const canvasDocumentUpdateSchema = new Schema<ICanvasDocumentUpdate>(
  {
    workspaceId: {
      type: Schema.Types.ObjectId,
      ref: 'Workspace',
      required: true,
      index: true,
    },
    roomId: {
      type: String,
      required: true,
    },
    updateId: {
      type: String,
      required: true,
    },
    updateData: {
      type: Buffer,
      required: true,
    },
    createdAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
  },
  {
    timestamps: false,
  }
);

// Prevent duplicate persistence of identical binary updates for a room
canvasDocumentUpdateSchema.index({ roomId: 1, updateId: 1 }, { unique: true });
// Chronological ordered retrieval and safe cutoff deletion during compaction
canvasDocumentUpdateSchema.index({ roomId: 1, _id: 1 });

export const CanvasDocumentUpdate: Model<ICanvasDocumentUpdate> =
  mongoose.models.CanvasDocumentUpdate ||
  mongoose.model<ICanvasDocumentUpdate>('CanvasDocumentUpdate', canvasDocumentUpdateSchema);

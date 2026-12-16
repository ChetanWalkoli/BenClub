export interface SnapshotSummary {
  id: string;
  workspaceId: string;
  name: string;
  createdBy: { id: string; name: string };
  createdAt: string;
  sizeBytes: number;
  documentRevision: string;
  nodeCount: number;
  edgeCount: number;
  isAutoSafety: boolean;
}

export interface SnapshotPreviewNode {
  id: string;
  type: 'sticky' | 'text' | 'diagram' | 'shape';
  summary: string;
}

export interface SnapshotDetail extends SnapshotSummary {
  preview: {
    nodes: SnapshotPreviewNode[];
    edgeCount: number;
  };
}

export interface RestoreSnapshotResponse {
  restoredSnapshot: SnapshotSummary;
  safetySnapshot: SnapshotSummary;
  newRevision: string;
  nodeCount: number;
  edgeCount: number;
}

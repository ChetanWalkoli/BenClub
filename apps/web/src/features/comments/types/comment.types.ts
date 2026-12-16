export interface CommentAuthor {
  id: string;
  name: string;
}

export interface CommentReply {
  id: string;
  workspaceId: string;
  objectId: string | null;
  parentCommentId: string;
  content: string;
  author: CommentAuthor;
  createdAt: string;
  updatedAt: string;
  edited: boolean;
}

export interface CommentThread {
  id: string;
  workspaceId: string;
  objectId: string | null;
  objectDeleted: boolean;
  content: string;
  isDeleted: boolean;
  author: CommentAuthor;
  createdAt: string;
  updatedAt: string;
  edited: boolean;
  replies: CommentReply[];
}

export type CommentFilterScope = 'all' | 'workspace' | 'object';

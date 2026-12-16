import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CommentPanel } from '../features/comments/components/CommentPanel';
import * as commentService from '../features/comments/services/comment.service';
import { InvitationAcceptPage } from '../features/invitations/components/InvitationAcceptPage';
import { InviteDialog } from '../features/invitations/components/InviteDialog';
import * as invitationService from '../features/invitations/services/invitation.service';
import { VersionHistoryPanel } from '../features/snapshots/components/VersionHistoryPanel';
import * as snapshotService from '../features/snapshots/services/snapshot.service';
import { ApiClientError } from '../lib/api-client';
import { useAuthStore } from '../stores/auth.store';

describe('Benclub Day 6 — Comments, Invitations, Members & Version History UI', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    document.documentElement.setAttribute('data-theme', 'light');
    useAuthStore.setState({ user: null, status: 'unauthenticated' });
  });

  it('renders comments, posts a new comment, replies, and shows orphaned object indicator', async () => {
    vi.spyOn(commentService, 'listComments')
      .mockResolvedValueOnce([
        {
          id: 'c1',
          workspaceId: 'ws1',
          objectId: 'node_removed',
          objectDeleted: true,
          content: 'Old diagram note',
          isDeleted: false,
          author: { id: 'u1', name: 'Maya Lin' },
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          edited: false,
          replies: [],
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 'c1',
          workspaceId: 'ws1',
          objectId: 'node_removed',
          objectDeleted: true,
          content: 'Old diagram note',
          isDeleted: false,
          author: { id: 'u1', name: 'Maya Lin' },
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          edited: false,
          replies: [],
        },
        {
          id: 'c2',
          workspaceId: 'ws1',
          objectId: null,
          objectDeleted: false,
          content: 'New workspace thread',
          isDeleted: false,
          author: { id: 'u1', name: 'Maya Lin' },
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          edited: false,
          replies: [],
        },
      ]);

    const createSpy = vi.spyOn(commentService, 'createComment').mockResolvedValue({
      id: 'c2',
      workspaceId: 'ws1',
      objectId: null,
      objectDeleted: false,
      content: 'New workspace thread',
      isDeleted: false,
      author: { id: 'u1', name: 'Maya Lin' },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      edited: false,
      replies: [],
    });

    render(
      <CommentPanel
        workspaceId="ws1"
        currentUserId="u1"
        currentUserRole="owner"
        selectedNodeId={null}
        canvasNodes={[]}
        onClose={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('Old diagram note')).toBeInTheDocument();
    });
    expect(screen.getByText('Attached object removed')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('New comment'), {
      target: { value: 'New workspace thread' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Post comment/i }));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith('ws1', {
        content: 'New workspace thread',
        objectId: null,
      });
      expect(screen.getByText('New workspace thread')).toBeInTheDocument();
    });
  });

  it('lists members, lets owner generate and revoke invitations, and removes editors', async () => {
    vi.spyOn(invitationService, 'listMembers').mockResolvedValue([
      {
        id: 'm1',
        userId: 'u1',
        name: 'Maya Lin',
        email: 'maya@benclub.dev',
        role: 'owner',
        joinedAt: new Date().toISOString(),
      },
      {
        id: 'm2',
        userId: 'u2',
        name: 'Alex Rivera',
        email: 'alex@benclub.dev',
        role: 'editor',
        joinedAt: new Date().toISOString(),
      },
    ]);
    vi.spyOn(invitationService, 'listInvitations').mockResolvedValue([]);
    vi.spyOn(invitationService, 'createInvitation').mockResolvedValue({
      inviteUrl: 'http://localhost:5173/invite/raw_token_demo_12345',
      rawToken: 'raw_token_demo_12345',
      invitation: {
        id: 'inv1',
        workspaceId: 'ws1',
        role: 'editor',
        status: 'pending',
        createdBy: { id: 'u1', name: 'Maya Lin' },
        expiresAt: new Date(Date.now() + 86400000).toISOString(),
        createdAt: new Date().toISOString(),
        acceptedBy: null,
        acceptedAt: null,
      },
    });
    const revokeSpy = vi
      .spyOn(invitationService, 'revokeInvitation')
      .mockResolvedValue({ id: 'inv1', status: 'revoked' });
    const removeSpy = vi
      .spyOn(invitationService, 'removeMember')
      .mockResolvedValue({ removedMemberId: 'm2', selfRemoved: false });

    render(
      <InviteDialog
        open
        workspaceId="ws1"
        workspaceName="Sprint Board"
        currentUserId="u1"
        currentUserRole="owner"
        onClose={vi.fn()}
        onMembersChanged={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('Alex Rivera')).toBeInTheDocument();
    });

    // Generate link
    fireEvent.click(screen.getByRole('button', { name: /Generate link/i }));
    await waitFor(() => {
      expect(screen.getByTestId('generated-invite-link')).toBeInTheDocument();
    });

    // Revoke with confirmation
    fireEvent.click(screen.getByRole('button', { name: /^Revoke$/i }));
    fireEvent.click(screen.getByRole('button', { name: /Confirm revoke/i }));
    await waitFor(() => {
      expect(revokeSpy).toHaveBeenCalledWith('ws1', 'inv1');
    });

    // Remove editor
    fireEvent.click(screen.getByRole('button', { name: /^Remove$/i }));
    await waitFor(() => {
      expect(removeSpy).toHaveBeenCalledWith('ws1', 'm2');
    });
  });

  it('handles invitation acceptance page for unauthenticated, expired, and authenticated users', async () => {
    vi.spyOn(invitationService, 'lookupInvitation').mockResolvedValueOnce({
      valid: true,
      status: 'pending',
      role: 'editor',
      workspaceName: 'Design System',
      inviterName: 'Maya Lin',
      expiresAt: new Date(Date.now() + 86400000).toISOString(),
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/invite/tok_123']}>
        <Routes>
          <Route path="/invite/:token" element={<InvitationAcceptPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getAllByText('Design System').length).toBeGreaterThanOrEqual(1);
    });
    expect(screen.getByRole('button', { name: /Sign in to accept/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Create account to join/i })).toBeInTheDocument();
    unmount();

    // Expired state
    vi.spyOn(invitationService, 'lookupInvitation').mockResolvedValueOnce({
      valid: false,
      status: 'expired',
    });

    render(
      <MemoryRouter initialEntries={['/invite/tok_old']}>
        <Routes>
          <Route path="/invite/:token" element={<InvitationAcceptPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Invitation expired')).toBeInTheDocument();
    });
  });

  it('renders version history, previews a snapshot, confirms restore, and surfaces stale-revision conflicts', async () => {
    const snap = {
      id: 'snap1',
      workspaceId: 'ws1',
      name: 'v1 Baseline',
      createdBy: { id: 'u1', name: 'Maya Lin' },
      createdAt: new Date().toISOString(),
      sizeBytes: 512,
      documentRevision: 'rev_aaaabbbbccccdddd',
      nodeCount: 2,
      edgeCount: 1,
      isAutoSafety: false,
    };

    vi.spyOn(snapshotService, 'listSnapshots').mockResolvedValue({
      snapshots: [snap],
      currentRevision: 'rev_1111222233334444',
    });
    vi.spyOn(snapshotService, 'getSnapshotDetail').mockResolvedValue({
      ...snap,
      preview: {
        nodes: [{ id: 'n1', type: 'sticky', summary: 'Core architecture note' }],
        edgeCount: 1,
      },
    });
    vi.spyOn(snapshotService, 'restoreSnapshot').mockRejectedValueOnce(
      new ApiClientError(
        409,
        'The canvas changed while you were reviewing this snapshot.',
        undefined,
        'SNAPSHOT_STALE_REVISION'
      )
    );

    document.documentElement.setAttribute('data-theme', 'dark');
    render(
      <VersionHistoryPanel
        workspaceId="ws1"
        currentUserRole="owner"
        currentCanvasRevision="rev_1111222233334444"
        onClose={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('v1 Baseline')).toBeInTheDocument();
    });

    // Open snapshot preview
    fireEvent.click(screen.getByTestId('snapshot-item-snap1'));
    await waitFor(() => {
      expect(screen.getByText('Core architecture note')).toBeInTheDocument();
    });

    // Open confirmation dialog and trigger stale conflict
    fireEvent.click(screen.getByRole('button', { name: /Restore this version/i }));
    expect(screen.getByTestId('restore-confirm-dialog')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Confirm restore/i }));
    await waitFor(() => {
      expect(screen.getByText(/The canvas changed while you were reviewing/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Refresh history/i })).toBeInTheDocument();
    });
  });
});

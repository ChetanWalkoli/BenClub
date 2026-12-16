import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeToggle } from '../components/ui';
import { LoginPage } from '../features/auth/pages/LoginPage';
import { RegisterPage } from '../features/auth/pages/RegisterPage';
import { DashboardPage } from '../features/dashboard/pages/DashboardPage';
import * as workspaceService from '../features/workspaces/services/workspace.service';
import { useAuthStore } from '../stores/auth.store';
import { useThemeStore } from '../stores/theme.store';

describe('Benclub Frontend Foundation', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.setAttribute('data-theme', 'light');
    useThemeStore.setState({ theme: 'light' });
    useAuthStore.setState({
      user: {
        id: 'u1',
        name: 'Maya Lin',
        email: 'maya@benclub.dev',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      status: 'authenticated',
    });
    vi.restoreAllMocks();
  });

  it('toggles light and dark themes and persists preference to localStorage', () => {
    render(<ThemeToggle />);
    const button = screen.getByRole('button', { name: /switch to dark theme/i });
    fireEvent.click(button);

    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(window.localStorage.getItem('benclub-theme')).toBe('dark');

    const lightBtn = screen.getByRole('button', { name: /switch to light theme/i });
    fireEvent.click(lightBtn);
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(window.localStorage.getItem('benclub-theme')).toBe('light');
  });

  it('validates login fields and supports password visibility toggle', () => {
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    const passwordInput = screen.getByLabelText('Password') as HTMLInputElement;
    expect(passwordInput.type).toBe('password');

    fireEvent.click(screen.getByRole('button', { name: /show password/i }));
    expect(passwordInput.type).toBe('text');

    fireEvent.click(screen.getByRole('button', { name: /^sign in$/i }));
    expect(screen.getByText('Enter a valid email address')).toBeInTheDocument();
  });

  it('validates password confirmation mismatch on registration', () => {
    render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Alex Rivera' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'alex@benclub.dev' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'Password123!' } });
    fireEvent.change(screen.getByLabelText('Confirm password'), {
      target: { value: 'Different123!' },
    });

    fireEvent.click(screen.getByRole('button', { name: /create account/i }));
    expect(screen.getByText('Passwords do not match')).toBeInTheDocument();
  });

  it('renders dashboard empty state and workspace list cleanly', async () => {
    vi.spyOn(workspaceService, 'listWorkspaces').mockResolvedValueOnce([]);

    const { unmount } = render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <DashboardPage />
      </MemoryRouter>
    );

    expect(await screen.findByText('No workspaces yet')).toBeInTheDocument();
    unmount();

    vi.spyOn(workspaceService, 'listWorkspaces').mockResolvedValueOnce([
      {
        id: 'ws1',
        name: 'System Architecture',
        description: 'Core CRDT blueprint',
        ownerId: 'u1',
        collaborationRoomId: 'ws_12345678-aaaa-bbbb-cccc-1234567890ab',
        role: 'owner',
        memberCount: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ]);

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <DashboardPage />
      </MemoryRouter>
    );

    expect(await screen.findByText('System Architecture')).toBeInTheDocument();
    expect(screen.getByText('Core CRDT blueprint')).toBeInTheDocument();
  });
});

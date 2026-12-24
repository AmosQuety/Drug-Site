import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../components/context/authContextValue', () => ({ useAuth: () => ({ user: null, role: null }) }));
vi.mock('../lib/supabase', () => ({ supabase: { auth: {} } }));
vi.mock('../lib/api', () => ({ claimRole: vi.fn() }));

const { Login } = await import('../pages/Login');

afterEach(cleanup);

it('opens on sign-up when the link asks for it', () => {
  render(<MemoryRouter initialEntries={['/login?signup=true']}><Login /></MemoryRouter>);
  expect(screen.getByRole('button', { name: 'Register Business' })).toBeTruthy();
});

it('sign-in asks only for email and password', () => {
  render(<MemoryRouter initialEntries={['/login']}><Login /></MemoryRouter>);
  expect(screen.getByRole('button', { name: 'Sign In' })).toBeTruthy();
  expect(screen.queryByPlaceholderText(/Registration No|License Number/)).toBeNull();
  expect(screen.getAllByRole('textbox')).toHaveLength(1);
});

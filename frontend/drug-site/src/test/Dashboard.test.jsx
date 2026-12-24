import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

let auth;
vi.mock('../components/context/authContextValue', () => ({ useAuth: () => auth }));
vi.mock('../lib/supabase', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 't' } } }), updateUser: vi.fn() } },
}));
const get = vi.fn();
vi.mock('../lib/axios', () => ({ default: { get: (...a) => get(...a), patch: vi.fn(), post: vi.fn(), delete: vi.fn() } }));

const { Dashboard } = await import('../pages/Dashboard');

const drugs = [
  { id: '1', brand_name: 'Amoxil', generic_name: 'Amoxicillin', strength: '250mg', dosage_form: 'Capsule', price: 12000, availability: 'In stock', expiry_date: '2099-01-01' },
  { id: '2', brand_name: 'Old Stock', generic_name: 'Paracetamol', strength: '500mg', dosage_form: 'Tablet', price: null, availability: 'In stock', expiry_date: '2020-01-01' },
];

const user = { email: 's@x', user_metadata: { business_name: 'Test Wholesale', city: 'Mbarara', phone_number: '0700000000' } };

afterEach(() => {
  cleanup();
  get.mockReset();
});

describe('supplier dashboard', () => {
  it('blocks adding medicines while the business is pending', async () => {
    auth = { user, status: 'pending', logout: vi.fn() };
    get.mockResolvedValue({ data: [] });
    render(<Dashboard />);
    expect(await screen.findByText(/once your business is approved/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Add New/ }).disabled).toBe(true);
    expect(screen.getByText('Status: Pending')).toBeTruthy();
  });

  it('lets an approved supplier change stock levels and flags expired stock', async () => {
    auth = { user, status: 'approved', logout: vi.fn() };
    get.mockResolvedValue({ data: drugs });
    render(<Dashboard />);
    expect(await screen.findByText(/1 expired and hidden from search/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Add New/ }).disabled).toBe(false);
    // One stock picker per listing in the phone list and one in the table.
    expect(screen.getAllByRole('combobox', { name: /Stock level for Amoxil/ })).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Open menu' })).toBeTruthy();
  });

  it('shows a rejected supplier why listings are hidden', async () => {
    auth = { user, status: 'rejected', logout: vi.fn() };
    get.mockResolvedValue({ data: drugs });
    render(<Dashboard />);
    expect(await screen.findByText('Status: Not approved')).toBeTruthy();
  });
});

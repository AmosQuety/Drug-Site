import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const api = vi.fn();
vi.mock('../lib/api', () => ({ api: (...args) => api(...args) }));
vi.mock('../components/context/authContextValue', () => ({ useAuth: () => ({ user: null, role: null }) }));
// The real search box talks to Supabase; a plain input is enough here.
vi.mock('../components/Autocomplete', () => ({ Autocomplete: () => <input aria-label="search" /> }));

const { ResultsPage } = await import('../pages/Results');

const listing = {
  id: 'd1',
  user_id: 's1',
  brand_name: 'Amoxil',
  generic_name: 'Amoxicillin',
  strength: '250mg',
  dosage_form: 'Capsule',
  price: 12000,
  availability: 'Low stock',
  expiry_date: '2099-01-31',
  wholesaler_name: 'Test Wholesale',
  city: 'Mbarara',
  contact_method: '0710 101 000',
  last_updated: new Date().toISOString(),
};

const renderAt = (url) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/search" element={<ResultsPage />} />
      </Routes>
    </MemoryRouter>,
  );

afterEach(() => {
  cleanup();
  api.mockReset();
  localStorage.clear();
});

describe('search results', () => {
  it('shows a listing with working call and WhatsApp links', async () => {
    localStorage.setItem('guestPromptShown', 'true');
    api.mockResolvedValue([listing]);
    renderAt('/search?q=amoxil');

    expect(await screen.findByText('Amoxil')).toBeTruthy();
    expect(screen.getByText('UGX 12,000')).toBeTruthy();
    expect(screen.getByText('Low stock')).toBeTruthy();
    expect(screen.getByText(/Stock updated today/)).toBeTruthy();
    expect(screen.getByText(/Expired stock is not shown/)).toBeTruthy();
    expect(screen.getByRole('link', { name: /WhatsApp/ }).getAttribute('href')).toBe('https://wa.me/256710101000');
    expect(screen.getByRole('link', { name: /Call/ }).getAttribute('href')).toBe('tel:+256710101000');
  });

  it('encodes the search term for the API', async () => {
    api.mockResolvedValue([]);
    renderAt('/search?q=paracetamol%20%2B%20caffeine');
    await waitFor(() => expect(api).toHaveBeenCalled());
    expect(api.mock.calls[0][1]).toBe('/api/search?query=paracetamol%20%2B%20caffeine');
    expect(await screen.findByText(/No supplier lists/)).toBeTruthy();
  });

  it('hides the contact buttons when the phone number is not usable', async () => {
    localStorage.setItem('guestPromptShown', 'true');
    api.mockResolvedValue([{ ...listing, contact_method: 'Not set' }]);
    renderAt('/search?q=amoxil');
    expect(await screen.findByText(/has not added a phone number/)).toBeTruthy();
    expect(screen.queryByRole('link', { name: /WhatsApp/ })).toBeNull();
  });

  it('explains when the server cannot be reached', async () => {
    api.mockRejectedValue(new Error('network'));
    renderAt('/search?q=amoxil');
    expect(await screen.findByText(/may be waking up/)).toBeTruthy();
  });
});

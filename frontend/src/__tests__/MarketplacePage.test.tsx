import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MarketplacePage from '../pages/buyer/MarketplacePage';
import { getMarketplace } from '../api/marketplaceApi';
import type { MarketplaceListing, MarketplaceResponse } from '../types/marketplace';

vi.mock('../api/marketplaceApi', () => ({
  getMarketplace: vi.fn(),
  reserveSupply: vi.fn(),
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: { userId: 7, fullName: 'Aline Uwase', role: 'Buyer', email: 'buyer@agriflow.test' },
    profile: { buyerBusiness: { name: 'FreshMart Supermarkets' } },
    logout: vi.fn(),
  }),
}));

const listing = (overrides: Partial<MarketplaceListing>): MarketplaceListing => ({
  id: 1,
  code: 'LST-0001',
  crop: 'Tomato',
  grade: 'A',
  farmName: 'Green Hills Farm',
  district: 'Nyagatare',
  province: 'Eastern',
  status: 'Available',
  pricePerUnit: 800,
  unit: 'kg',
  minOrderQty: 10,
  availableQty: 500,
  harvestDate: '2026-12-01',
  ...overrides,
});

const response = (items: MarketplaceListing[]): MarketplaceResponse => ({
  items,
  counts: { all: items.length, available: items.filter((i) => i.status === 'Available').length, upcoming: items.filter((i) => i.status === 'Upcoming').length },
  page: 1,
  pageSize: 12,
  totalItems: items.length,
  totalPages: 1,
  filters: { crops: ['Tomato', 'Maize'], provinces: ['Eastern'] },
});

const renderPage = () =>
  render(
    <MemoryRouter>
      <MarketplacePage />
    </MemoryRouter>,
  );

describe('MarketplacePage', () => {
  beforeEach(() => vi.mocked(getMarketplace).mockReset());

  it('shows each listing with the right action: order harvested produce, reserve upcoming supply', async () => {
    vi.mocked(getMarketplace).mockResolvedValue(response([
      listing({ id: 1, crop: 'Tomato', status: 'Available' }),
      listing({ id: 2, crop: 'Maize', farmName: 'Sunrise Farm', status: 'Upcoming' }),
    ]));
    renderPage();

    const tomato = (await screen.findByRole('link', { name: 'Tomato' })).closest('div.flex-col') as HTMLElement;
    const maize = screen.getByRole('link', { name: 'Maize' }).closest('div.flex-col') as HTMLElement;

    expect(within(tomato).getByRole('button', { name: 'Order now' })).toBeInTheDocument();
    expect(within(maize).getByRole('button', { name: 'Reserve supply' })).toBeInTheDocument();
    expect(within(maize).getByText(/Sunrise Farm/)).toBeInTheDocument();
  });

  it('shows the empty message when nothing matches', async () => {
    vi.mocked(getMarketplace).mockResolvedValue(response([]));
    renderPage();

    expect(await screen.findByText('No listings match your filters.')).toBeInTheDocument();
  });

  it('shows an error when the marketplace cannot load', async () => {
    vi.mocked(getMarketplace).mockRejectedValueOnce(new Error('Network Error'));
    renderPage();

    expect(await screen.findByText('Could not load the marketplace.')).toBeInTheDocument();
  });
});

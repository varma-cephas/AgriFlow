import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { CancelOrderModal } from '../components/buyer/CancelOrderModal';
import { BuyerOrdersPage } from '../pages/buyer/BuyerOrdersPage';
import { buyerOrdersApi } from '../api/buyerOrdersApi';
import type { BuyerOrder, BuyerOrdersResponse } from '../types/buyer';

vi.mock('../api/buyerOrdersApi', () => ({
  buyerOrdersApi: {
    getOrders: vi.fn(),
    exportCsv: vi.fn(),
    cancelOrder: vi.fn(),
  },
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: { userId: 7, fullName: 'Aline Uwase', role: 'Buyer', email: 'buyer@agriflow.test' },
    profile: { buyerBusiness: { name: 'FreshMart Supermarkets' } },
    logout: vi.fn(),
  }),
}));

const order = (overrides: Partial<BuyerOrder>): BuyerOrder => ({
  id: 1,
  orderNumber: 'ORD-0001',
  createdAt: '2026-12-01T08:00:00Z',
  cropName: 'Tomato',
  grade: 'A',
  listingCode: 'LST-0001',
  farmName: 'Green Hills Farm',
  qtyRequested: 20,
  qtyConfirmed: null,
  unit: 'kg',
  total: 16000,
  status: 'Placed',
  statusNote: 'Waiting for the farm',
  canCancel: true,
  canCheckDelivery: false,
  canViewInvoice: false,
  ...overrides,
});

describe('CancelOrderModal', () => {
  it('needs a written reason when "Other" is chosen', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(<CancelOrderModal order={order({})} quantityLabel="20 kg" onConfirm={onConfirm} onClose={vi.fn()} />);

    await user.selectOptions(screen.getByLabelText(/reason/i, { selector: 'select' }), 'Other');
    await user.click(screen.getByRole('button', { name: 'Cancel order' }));

    expect(screen.getByText('Please tell the farm why you are cancelling.')).toBeInTheDocument();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('sends the chosen reason', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(<CancelOrderModal order={order({})} quantityLabel="20 kg" onConfirm={onConfirm} onClose={vi.fn()} />);

    await user.selectOptions(screen.getByLabelText(/reason/i, { selector: 'select' }), 'No longer needed');
    await user.click(screen.getByRole('button', { name: 'Cancel order' }));

    expect(onConfirm).toHaveBeenCalledWith('No longer needed');
  });
});

describe('BuyerOrdersPage', () => {
  beforeEach(() => vi.mocked(buyerOrdersApi.getOrders).mockReset());

  it('offers "Cancel order" only on orders the server allows to cancel', async () => {
    const data: BuyerOrdersResponse = {
      items: [
        order({ id: 1, orderNumber: 'ORD-0001', status: 'Placed', canCancel: true }),
        order({ id: 2, orderNumber: 'ORD-0002', status: 'Confirmed', canCancel: false, statusNote: 'Farm confirmed' }),
      ],
      page: 1,
      pageSize: 10,
      totalCount: 2,
      counts: { all: 2, reserved: 0, placed: 1, confirmed: 1, dispatched: 0, delivered: 0, cancelled: 0 },
      farms: ['Green Hills Farm'],
    };
    vi.mocked(buyerOrdersApi.getOrders).mockResolvedValue(data);
    render(
      <MemoryRouter>
        <BuyerOrdersPage />
      </MemoryRouter>,
    );

    const placedRow = (await screen.findByText('ORD-0001')).closest('tr') as HTMLElement;
    const confirmedRow = screen.getByText('ORD-0002').closest('tr') as HTMLElement;

    expect(within(placedRow).getByRole('button', { name: 'Cancel order' })).toBeInTheDocument();
    expect(within(confirmedRow).queryByRole('button', { name: 'Cancel order' })).not.toBeInTheDocument();
  });
});

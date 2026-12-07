import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import ReserveModal from '../components/buyer/ReserveModal';
import { reserveSupply } from '../api/marketplaceApi';
import type { MarketplaceListing } from '../types/marketplace';

vi.mock('../api/marketplaceApi', () => ({
  getMarketplace: vi.fn(),
  reserveSupply: vi.fn(),
}));

const upcoming: MarketplaceListing = {
  id: 42,
  code: 'LST-0042',
  crop: 'Maize',
  grade: 'A',
  farmName: 'Green Hills Farm',
  district: 'Nyagatare',
  province: 'Eastern',
  status: 'Upcoming',
  pricePerUnit: 500,
  unit: 'kg',
  minOrderQty: 50,
  availableQty: 400,
  harvestDate: '2027-01-15',
};

const setup = () => {
  const onDone = vi.fn();
  const onClose = vi.fn();
  render(<ReserveModal listing={upcoming} deliverTo="FreshMart Supermarkets" onClose={onClose} onDone={onDone} />);
  return { onDone, onClose, user: userEvent.setup(), quantity: screen.getByRole('spinbutton') };
};

describe('ReserveModal', () => {
  beforeEach(() => vi.mocked(reserveSupply).mockReset());

  it('blocks a quantity below the minimum or above what is left', async () => {
    const { user, quantity } = setup();

    await user.clear(quantity);
    await user.type(quantity, '20');
    expect(screen.getByRole('button', { name: 'Reserve 20 kgs' })).toBeDisabled();

    await user.clear(quantity);
    await user.type(quantity, '401');
    expect(screen.getByRole('button', { name: 'Reserve 401 kgs' })).toBeDisabled();
    expect(reserveSupply).not.toHaveBeenCalled();
  });

  it('reserves a valid quantity and reports success', async () => {
    vi.mocked(reserveSupply).mockResolvedValue({});
    const { user, quantity, onDone } = setup();

    await user.clear(quantity);
    await user.type(quantity, '120');
    await user.click(screen.getByRole('button', { name: 'Reserve 120 kgs' }));

    expect(reserveSupply).toHaveBeenCalledWith(42, 120);
    expect(onDone).toHaveBeenCalledWith('Reserved 120 kgs of Maize.');
  });

  it('shows the message from the API when the reservation fails', async () => {
    vi.mocked(reserveSupply).mockRejectedValueOnce({ response: { data: { message: 'Only 30 kg are still unreserved.' } } });
    const { user, onDone } = setup();

    await user.click(screen.getByRole('button', { name: 'Reserve 50 kgs' }));

    expect(await screen.findByText('Only 30 kg are still unreserved.')).toBeInTheDocument();
    expect(onDone).not.toHaveBeenCalled();
  });
});

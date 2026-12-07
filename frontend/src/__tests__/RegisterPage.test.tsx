import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { RegisterPage } from '../pages/auth/RegisterPage';
import { authApi } from '../api/authApi';

vi.mock('../api/authApi', () => ({
  authApi: { registerFarmer: vi.fn(), registerBuyer: vi.fn() },
}));

const renderRegister = () =>
  render(
    <MemoryRouter>
      <RegisterPage />
    </MemoryRouter>,
  );

// Submits the form directly, so the page's own checks run (the browser's "required" checks are skipped)
const submitForm = () => {
  const form = screen.getByPlaceholderText('Green Hills Farm').closest('form')!;
  fireEvent.submit(form);
};

describe('RegisterPage (farmer)', () => {
  beforeEach(() => vi.mocked(authApi.registerFarmer).mockReset());

  it('asks the farmer to accept the terms before sending anything', async () => {
    const user = userEvent.setup();
    renderRegister();
    const terms = screen.getByRole('checkbox', { name: /I agree to the/ });
    expect(terms).toBeChecked(); // ticked by default
    await user.click(terms);

    submitForm();

    expect(await screen.findByText('Please agree to the Terms and Privacy Policy to continue.')).toBeInTheDocument();
    expect(authApi.registerFarmer).not.toHaveBeenCalled();
  });

  it('rejects a National ID that is not 16 digits', async () => {
    const user = userEvent.setup();
    renderRegister();
    await user.type(screen.getByPlaceholderText('1 1985 8 0123456 0 31'), '12345');

    submitForm();

    expect(await screen.findByText('National ID must be exactly 16 digits.')).toBeInTheDocument();
    expect(authApi.registerFarmer).not.toHaveBeenCalled();
  });
});

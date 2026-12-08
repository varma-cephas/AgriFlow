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

  it('asks the farmer to accept the privacy notice before sending anything', async () => {
    renderRegister();
    const notice = screen.getByRole('checkbox', { name: /accept the privacy notice/ });
    expect(notice).not.toBeChecked(); // must be ticked by the user

    submitForm();

    expect(await screen.findByText('Please accept the privacy notice to continue.')).toBeInTheDocument();
    expect(authApi.registerFarmer).not.toHaveBeenCalled();
  });

  it('rejects a National ID that is not 16 digits', async () => {
    const user = userEvent.setup();
    renderRegister();
    await user.type(screen.getByPlaceholderText('1 1985 8 0123456 0 31'), '12345');
    await user.click(screen.getByRole('checkbox', { name: /accept the privacy notice/ }));

    submitForm();

    expect(await screen.findByText('National ID must be exactly 16 digits.')).toBeInTheDocument();
    expect(authApi.registerFarmer).not.toHaveBeenCalled();
  });
});

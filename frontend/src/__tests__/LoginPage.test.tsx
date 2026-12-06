import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { LoginPage } from '../pages/auth/LoginPage';
import { authApi } from '../api/authApi';

vi.mock('../api/authApi', () => ({
  authApi: { login: vi.fn() },
}));

const renderLogin = () =>
  render(
    <MemoryRouter initialEntries={['/login']}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/mfa" element={<p>MFA step</p>} />
      </Routes>
    </MemoryRouter>,
  );

const signIn = async (email: string, password: string) => {
  const user = userEvent.setup();
  await user.type(screen.getByPlaceholderText('you@example.com'), email);
  await user.type(screen.getByPlaceholderText('Enter your password'), password);
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
};

describe('LoginPage', () => {
  beforeEach(() => vi.mocked(authApi.login).mockReset());

  it('shows the message from the API when the password is wrong', async () => {
    vi.mocked(authApi.login).mockRejectedValueOnce({ response: { data: { message: 'Invalid email or password.' } } });
    renderLogin();

    await signIn('farmer@agriflow.test', 'wrong-password');

    expect(await screen.findByText('Invalid email or password.')).toBeInTheDocument();
    expect(authApi.login).toHaveBeenCalledWith({ email: 'farmer@agriflow.test', password: 'wrong-password' });
    expect(screen.queryByText('MFA step')).not.toBeInTheDocument();
  });

  it('shows a general message when the server gives no reason', async () => {
    vi.mocked(authApi.login).mockRejectedValueOnce(new Error('Network Error'));
    renderLogin();

    await signIn('farmer@agriflow.test', 'Test@1234');

    expect(await screen.findByText('Invalid email or password.')).toBeInTheDocument();
  });

  it('moves to the MFA step after a correct password', async () => {
    vi.mocked(authApi.login).mockResolvedValue({ requiresMfaSetup: false, mfaToken: 'token' } as never);
    renderLogin();

    await signIn('farmer@agriflow.test', 'Test@1234');

    expect(await screen.findByText('MFA step')).toBeInTheDocument();
  });
});

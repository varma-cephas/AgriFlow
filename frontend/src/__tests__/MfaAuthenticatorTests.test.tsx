import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { MfaAuthenticatorStep } from '../components/MfaAuthenticatorStep';
import { authApi } from '../api/authApi';

vi.mock('../api/authApi', () => ({
  authApi: {
    changeInitialPassword: vi.fn(),
    setupMfa: vi.fn(),
    confirmMfa: vi.fn(),
    verifyMfa: vi.fn(),
  },
}));

describe('MfaAuthenticatorStep', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('requires staff to set a permanent password before showing the MFA QR code', async () => {
    const user = userEvent.setup();
    vi.mocked(authApi.changeInitialPassword).mockResolvedValue({ message: 'Password updated.' });
    vi.mocked(authApi.setupMfa).mockResolvedValue({
      secret: 'JBSWY3DPEHPK3PXP',
      otpAuthUri: 'otpauth://totp/AgriFlow:grace@agriflow.test?secret=JBSWY3DPEHPK3PXP&issuer=AgriFlow',
      issuer: 'AgriFlow',
      accountName: 'grace@agriflow.test',
    });

    render(
      <MfaAuthenticatorStep
        challenge={{
          requiresMfa: false,
          requiresMfaSetup: true,
          requiresPasswordChange: true,
          mfaToken: 'pre-auth-setup-token',
          email: 'grace@agriflow.test',
          role: 'Agent',
          message: 'Set a permanent password',
        }}
        onAuthenticated={vi.fn()}
        onCancel={vi.fn()}
      />
    );

    expect(screen.getByText(/set your permanent password/i)).toBeInTheDocument();
    expect(authApi.setupMfa).not.toHaveBeenCalled();

    await user.type(screen.getByPlaceholderText(/at least 8 characters/i), 'NewSecurePass123!');
    await user.type(screen.getByPlaceholderText(/re-enter your new password/i), 'NewSecurePass123!');
    await user.click(screen.getByRole('button', { name: /save password & continue to mfa/i }));

    expect(authApi.changeInitialPassword).toHaveBeenCalledWith(
      'pre-auth-setup-token',
      'NewSecurePass123!'
    );
    expect(await screen.findByText('JBSWY3DPEHPK3PXP')).toBeInTheDocument();
  });
});
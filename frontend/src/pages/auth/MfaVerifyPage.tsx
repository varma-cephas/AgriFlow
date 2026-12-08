import React, { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AuthSplitLayout } from '../../components/AuthSplitLayout';
import { MfaAuthenticatorStep } from '../../components/MfaAuthenticatorStep';
import { getDefaultRouteForUser } from '../../components/ProtectedRoute';
import { useAuth } from '../../context/AuthContext';
import { useT } from '../../i18n/LanguageContext';
import type { AuthResponse, LoginChallengeResponse } from '../../types/auth';

interface MfaLocationState {
  challenge?: LoginChallengeResponse;
  keepSignedIn?: boolean;
  origin?: 'Login' | 'Register';
}

export const MfaVerifyPage: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, token, setSession } = useAuth();
  const { t } = useT();

  const state = (location.state as MfaLocationState) ?? {};
  const challenge = state.challenge;
  const keepSignedIn = state.keepSignedIn ?? true;

  // Navigate only after AuthContext has committed the session
  useEffect(() => {
    if (token && user) {
      const targetRoute = getDefaultRouteForUser(user.role, user.verificationStatus);
      navigate(targetRoute, { replace: true });
      return;
    }

    if (!challenge?.mfaToken) {
      navigate('/login', { replace: true });
    }
  }, [token, user, challenge, navigate]);

  if (!challenge?.mfaToken) return null;

  const handleAuthenticated = (auth: AuthResponse) => {
    setSession(auth, keepSignedIn);
  };

  const handleCancel = () => {
    navigate(state.origin === 'Register' ? '/register' : '/login', { replace: true });
  };

  return (
    <AuthSplitLayout
      headline={
        challenge.role === 'Buyer' ? t('auth.headlineBuyer') : t('auth.headlineFarmer')
      }
    >
      <div className="max-w-[440px] mx-auto">
        <MfaAuthenticatorStep
          challenge={challenge}
          onAuthenticated={handleAuthenticated}
          onCancel={handleCancel}
        />
      </div>
    </AuthSplitLayout>
  );
};
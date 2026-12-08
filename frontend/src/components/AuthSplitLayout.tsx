import React from 'react';
import { Sprout, Store, ShieldCheck } from 'lucide-react';
import { useT } from '../i18n/LanguageContext';
import { LanguageSwitcher } from '../i18n/LanguageSwitcher';

interface AuthSplitLayoutProps {
  headline: string;
  subtitle?: string;
  thirdBulletText?: string;
  children: React.ReactNode;
}

export const AuthSplitLayout: React.FC<AuthSplitLayoutProps> = ({
  headline,
  subtitle,
  thirdBulletText,
  children,
}) => {
  const { t } = useT();
  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-white">
      {/* Left Emerald Brand Panel */}
      <aside className="relative lg:w-[38%] xl:w-[36%] bg-gradient-to-b from-agri-700 via-agri-800 to-agri-900 text-white p-8 lg:p-12 flex flex-col justify-between overflow-hidden shrink-0">
        {/* Decorative subtle circles matching Figma */}
        <div className="pointer-events-none absolute -top-20 -right-20 w-80 h-80 rounded-full bg-white/[0.04]" />
        <div className="pointer-events-none absolute -bottom-24 -left-20 w-72 h-72 rounded-full bg-white/[0.04]" />

        <div className="relative z-10">
          {/* Logo */}
          <div className="flex items-center gap-2.5 text-lg font-semibold tracking-tight mb-12 lg:mb-16">
            <Sprout className="w-6 h-6 text-emerald-300" />
            <span>AgriFlow</span>
          </div>

          {/* Hero Copy */}
          <h1 className="text-3xl lg:text-[34px] font-bold leading-tight tracking-tight mb-4">
            {headline}
          </h1>
          <p className="text-sm text-emerald-100/85 leading-relaxed mb-10 max-w-md">
            {subtitle ?? t('auth.subtitle')}
          </p>

          {/* 3 Feature Highlights */}
          <div className="space-y-5">
            <div className="flex items-start gap-3.5">
              <div className="w-9 h-9 rounded-lg bg-emerald-400/20 border border-emerald-300/20 flex items-center justify-center shrink-0 mt-0.5">
                <Sprout className="w-4 h-4 text-emerald-200" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-white">{t('auth.farmersTitle')}</h3>
                <p className="text-xs text-emerald-100/75 mt-0.5 leading-relaxed">
                  {t('auth.farmersText')}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <div className="w-9 h-9 rounded-lg bg-emerald-400/20 border border-emerald-300/20 flex items-center justify-center shrink-0 mt-0.5">
                <Store className="w-4 h-4 text-emerald-200" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-white">{t('auth.businessesTitle')}</h3>
                <p className="text-xs text-emerald-100/75 mt-0.5 leading-relaxed">
                  {t('auth.businessesText')}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <div className="w-9 h-9 rounded-lg bg-emerald-400/20 border border-emerald-300/20 flex items-center justify-center shrink-0 mt-0.5">
                <ShieldCheck className="w-4 h-4 text-emerald-200" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-white">{t('auth.verifiedTitle')}</h3>
                <p className="text-xs text-emerald-100/75 mt-0.5 leading-relaxed">
                  {thirdBulletText ?? t('auth.buyerChecked')}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="relative z-10 pt-10 text-xs text-emerald-200/60">
          © 2026 AgriFlow · Rwanda
        </div>
      </aside>

      {/* Right Content Workspace */}
      <main className="relative flex-1 flex items-center justify-center p-6 sm:p-10 lg:p-14 overflow-y-auto">
        <LanguageSwitcher className="absolute top-4 right-4 sm:top-6 sm:right-6" />
        <div className="w-full max-w-[540px] pt-8 lg:pt-0">{children}</div>
      </main>
    </div>
  );
};
import React from 'react';
import { Languages } from 'lucide-react';
import { LANGUAGES, useT } from './LanguageContext';

// Two-button toggle: RW | EN. tone="dark" for the green sidebars, "light" for white pages.
export const LanguageSwitcher: React.FC<{ tone?: 'light' | 'dark'; className?: string }> = ({ tone = 'light', className = '' }) => {
  const { language, setLanguage, t } = useT();
  const dark = tone === 'dark';

  return (
    <div role="group" aria-label={t('language.label')} className={`inline-flex items-center gap-1.5 ${className}`}>
      <Languages aria-hidden="true" className={`w-4 h-4 ${dark ? 'text-[#a7c6b3]' : 'text-slate-400'}`} />
      <div className={`inline-flex rounded-lg p-0.5 ${dark ? 'bg-white/10' : 'bg-slate-100'}`}>
        {LANGUAGES.map((l) => {
          const active = l.code === language;
          return (
            <button
              key={l.code}
              type="button"
              lang={l.code}
              title={l.label}
              aria-pressed={active}
              onClick={() => setLanguage(l.code)}
              className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition cursor-pointer ${
                active
                  ? dark ? 'bg-white text-[#163A28]' : 'bg-white text-slate-900 shadow-sm'
                  : dark ? 'text-[#d4e5db] hover:text-white' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {l.short}
            </button>
          );
        })}
      </div>
    </div>
  );
};

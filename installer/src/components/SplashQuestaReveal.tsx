import React, { useEffect, useState } from 'react';
import type { Lang } from '../i18n';

interface Props {
  lang: Lang;
  onComplete: () => void;
}

export const SplashQuestaReveal: React.FC<Props> = ({ lang, onComplete }) => {
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      const t = window.setTimeout(onComplete, 80);
      return () => window.clearTimeout(t);
    }

    const fadeTimer = window.setTimeout(() => setExiting(true), 1120);
    const doneTimer = window.setTimeout(onComplete, 1380);
    const onKey = () => onComplete();
    window.addEventListener('keydown', onKey, { once: true });
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
      window.removeEventListener('keydown', onKey);
    };
  }, [onComplete]);

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={lang === 'ar' ? 'انقر للتخطي' : 'Click to skip intro'}
      onClick={onComplete}
      className={`absolute inset-0 z-40 flex cursor-pointer flex-col items-center justify-center overflow-hidden bg-[#07080C] transition-opacity duration-250 ease-out ${
        exiting ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
    >
      {/* Pre-feathered warm amber-gold atmospheric radial bloom */}
      <div
        className="q-aurora-gold pointer-events-none absolute h-[420px] w-[420px] rounded-full"
        aria-hidden="true"
      />

      {/* Subtle horizon gold accent line */}
      <div
        className="q-horizon-pulse pointer-events-none absolute h-[1px] w-[320px]"
        style={{ background: 'linear-gradient(90deg, transparent, #F7CF75, transparent)' }}
        aria-hidden="true"
      />

      {/* Geometric Questa Q Emblem with pure CSS stroke-dashoffset draw + light sheen */}
      <div className="q-pop-in relative z-10 flex h-24 w-24 items-center justify-center overflow-hidden rounded-[26px] border border-amber-400/30 bg-[#0D0E12] shadow-[0_24px_60px_-18px_rgba(229,169,60,0.45)]">
        <svg viewBox="0 0 64 64" fill="none" className="h-16 w-16" aria-hidden="true">
          <path
            d="M44.5 23.5A15.5 15.5 0 1 0 42.2 43.2L49 50"
            stroke="#E5A93C"
            strokeWidth="5.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray="112"
            className="q-stroke-draw"
            style={{ ['--q-dash' as string]: 112 }}
          />
          <circle
            cx="31.5"
            cy="31.5"
            r="5"
            fill="#F7CF75"
            className="q-pop-in"
            style={{ transformOrigin: '31.5px 31.5px', animationDelay: '420ms' }}
          />
        </svg>

        <div
          className="q-splash-sheen pointer-events-none absolute inset-y-0 left-0 w-10 bg-gradient-to-r from-transparent via-white/30 to-transparent"
          style={{ transform: 'translate3d(-160%, 0, 0) skewX(-22deg)' }}
        />
      </div>

      {/* Bilingual Wordmark Glide-Up */}
      <div
        className="q-fade-up relative z-10 mt-5 flex items-baseline gap-2.5"
        style={{ animationDelay: '420ms' }}
        dir="ltr"
      >
        <span className="font-display text-2xl font-bold tracking-tight text-white">Questa</span>
        <span className="text-amber-400/60">·</span>
        <span
          className="text-2xl font-bold text-[#F7CF75]"
          style={{ fontFamily: '"IBM Plex Sans Arabic", sans-serif' }}
        >
          كويستا
        </span>
      </div>

      <p
        className="q-fade-up relative z-10 mt-2 text-[11px] font-medium text-slate-400"
        style={{ animationDelay: '680ms' }}
      >
        {lang === 'ar' ? 'انقر في أي مكان للتخطي' : 'Click anywhere to skip'}
      </p>
    </div>
  );
};

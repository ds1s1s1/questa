import React, { useEffect } from 'react';
import { motion } from 'motion/react';
import type { Lang } from '../i18n';

interface Props {
  lang: Lang;
  onComplete: () => void;
}

export const SplashQuestaReveal: React.FC<Props> = ({ lang, onComplete }) => {
  useEffect(() => {
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timer = window.setTimeout(onComplete, reduced ? 120 : 1380);
    const onKey = () => onComplete();
    window.addEventListener('keydown', onKey, { once: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
    };
  }, [onComplete]);

  return (
    <motion.div
      role="button"
      tabIndex={0}
      aria-label={lang === 'ar' ? 'انقر للتخطي' : 'Click to skip intro'}
      onClick={onComplete}
      initial={{ opacity: 1 }}
      animate={{ opacity: 1 }}
      exit={{
        opacity: 0,
        transition: { duration: 0.28, ease: [0.16, 1, 0.3, 1] },
      }}
      className="absolute inset-0 z-40 flex cursor-pointer flex-col items-center justify-center overflow-hidden bg-[#07080C]"
    >
      {/* Warm amber-gold atmospheric radial bloom */}
      <motion.div
        initial={{ opacity: 0, scale: 0.72 }}
        animate={{ opacity: [0, 0.92, 0.76], scale: [0.72, 1.06, 1] }}
        transition={{ duration: 1.15, ease: [0.16, 1, 0.3, 1] }}
        className="pointer-events-none absolute h-[380px] w-[380px] rounded-full"
        style={{
          background:
            'radial-gradient(circle, rgba(229,169,60,0.28) 0%, rgba(229,169,60,0.06) 46%, transparent 72%)',
        }}
      />

      {/* Subtle horizon gold accent line */}
      <motion.div
        initial={{ scaleX: 0, opacity: 0 }}
        animate={{ scaleX: [0, 1, 0.55], opacity: [0, 0.85, 0] }}
        transition={{ duration: 0.95, ease: [0.16, 1, 0.3, 1] }}
        className="pointer-events-none absolute h-[1px] w-[320px]"
        style={{ background: 'linear-gradient(90deg, transparent, #F7CF75, transparent)' }}
      />

      {/* Geometric Questa Q Emblem with live SVG stroke-dashoffset draw + light sheen */}
      <motion.div
        initial={{ scale: 0.88, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 flex h-24 w-24 items-center justify-center overflow-hidden rounded-[26px] border border-amber-400/30 bg-[#0D0E12] shadow-[0_24px_60px_-18px_rgba(229,169,60,0.45)]"
      >
        <svg viewBox="0 0 64 64" fill="none" className="h-16 w-16" aria-hidden="true">
          <motion.path
            d="M44.5 23.5A15.5 15.5 0 1 0 42.2 43.2L49 50"
            stroke="#E5A93C"
            strokeWidth="5.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray="112"
            initial={{ strokeDashoffset: 112 }}
            animate={{ strokeDashoffset: 0 }}
            transition={{ duration: 0.72, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
          />
          <motion.circle
            cx="31.5"
            cy="31.5"
            r="5"
            fill="#F7CF75"
            initial={{ scale: 0, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: 'spring', bounce: 0.25, duration: 0.45, delay: 0.46 }}
          />
        </svg>

        {/* Soft specular light sweep across tile */}
        <motion.div
          initial={{ x: '-140%' }}
          animate={{ x: '220%' }}
          transition={{ duration: 0.72, delay: 0.48, ease: [0.16, 1, 0.3, 1] }}
          className="pointer-events-none absolute inset-y-0 left-0 w-10 skew-x-[-20deg] bg-gradient-to-r from-transparent via-white/30 to-transparent"
        />
      </motion.div>

      {/* Bilingual Wordmark Glide-Up */}
      <motion.div
        initial={{ y: 14, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.52, delay: 0.44, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 mt-5 flex items-baseline gap-2.5"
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
      </motion.div>

      <motion.p
        initial={{ opacity: 0 }}
        animate={{ opacity: 0.72 }}
        transition={{ duration: 0.4, delay: 0.74 }}
        className="relative z-10 mt-2 text-[11px] font-medium text-slate-400"
      >
        {lang === 'ar' ? 'انقر في أي مكان للتخطي' : 'Click anywhere to skip'}
      </motion.p>
    </motion.div>
  );
};

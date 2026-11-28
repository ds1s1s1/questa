import React from 'react';

/**
 * Pure geometric Questa "Q" monogram: Warm Obsidian rounded tile + Desert Gold open ring & detached tail.
 * Zero intersecting lines, zero crosses, zero religious/fantasy motifs.
 */
export const QuestaLogo: React.FC<{ className?: string }> = ({ className = 'h-7 w-7' }) => (
  <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
    <rect
      x="3"
      y="3"
      width="58"
      height="58"
      rx="14"
      fill="#0D0E12"
      stroke="var(--khatma-accent, #E5A93C)"
      strokeOpacity="0.28"
      strokeWidth="1.5"
    />
    <path
      d="M 43.1 43.1 A 15.8 15.8 0 1 1 45.9 24.6"
      stroke="var(--khatma-accent, #E5A93C)"
      strokeWidth="5.5"
      strokeLinecap="round"
    />
    <path
      d="M 43.1 43.1 L 50 50"
      stroke="var(--khatma-accent, #E5A93C)"
      strokeWidth="5.5"
      strokeLinecap="round"
    />
    <circle cx="32" cy="32" r="4.2" fill="#F3C969" />
  </svg>
);

/**
 * Pure geometric Rank medallion: concentric minimal ring + tier progress dots (no shields, wings, or crosses).
 */
export const RankInsignia: React.FC<{ xp: number; className?: string }> = ({
  xp,
  className = 'h-9 w-9',
}) => {
  const tier = xp >= 4000 ? 4 : xp >= 2000 ? 3 : xp >= 900 ? 2 : xp >= 300 ? 1 : 0;
  const palette = ['#94a3b8', '#38bdf8', '#7dd3fc', '#f43f5e', '#e5a93c'][tier];

  return (
    <svg viewBox="0 0 40 40" fill="none" className={className} aria-hidden="true">
      <rect
        x="2"
        y="2"
        width="36"
        height="36"
        rx="11"
        fill="#11131a"
        stroke={palette}
        strokeOpacity="0.35"
        strokeWidth="1.4"
      />
      <circle
        cx="20"
        cy="20"
        r="10.5"
        stroke={palette}
        strokeWidth="2.2"
        strokeDasharray={tier === 0 ? '44 22' : '66 0'}
        strokeLinecap="round"
      />
      <circle cx="20" cy="20" r={tier >= 3 ? '4.2' : '3'} fill={palette} />
      {tier >= 1 && <circle cx="20" cy="9.5" r="2" fill="#f3c969" />}
      {tier >= 2 && <circle cx="30.5" cy="20" r="2" fill="#f3c969" />}
      {tier >= 4 && <circle cx="9.5" cy="20" r="2" fill="#f3c969" />}
    </svg>
  );
};

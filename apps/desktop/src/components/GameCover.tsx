import React, { useEffect, useState } from 'react';

interface Props {
  appId?: number;
  src?: string;
  alt: string;
  variant?: 'portrait' | 'header';
  className?: string;
}

function toCachedMediaUrl(rawUrl: string): string {
  if (
    typeof window !== 'undefined' &&
    Boolean(window.khatma) &&
    rawUrl.startsWith('https://')
  ) {
    return `questa-media://cache?url=${encodeURIComponent(rawUrl)}`;
  }
  return rawUrl;
}

export const GameCover: React.FC<Props> = React.memo(({
  appId,
  src,
  alt,
  variant = 'portrait',
  className = '',
}) => {
  const candidates = React.useMemo(() => {
    const rawList: string[] = [];
    if (src) rawList.push(src);
    if (appId) {
      if (variant === 'header') {
        rawList.push(
          `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appId}/header.jpg`,
          `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appId}/capsule_184x69.jpg`
        );
      } else {
        rawList.push(
          `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appId}/library_600x900.jpg`,
          `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appId}/header.jpg`
        );
      }
    }
    const dedup = Array.from(new Set(rawList));
    const expanded: string[] = [];
    for (const u of dedup) {
      const cached = toCachedMediaUrl(u);
      expanded.push(cached);
      if (cached !== u) expanded.push(u);
    }
    return expanded;
  }, [appId, src, variant]);

  const [idx, setIdx] = useState(0);

  useEffect(() => {
    setIdx(0);
  }, [candidates]);

  const activeSrc = candidates[idx];

  if (!activeSrc) {
    // Bespoke editorial typographic cover fallback
    const initials = (alt || 'Q')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? '')
      .join('');
    return (
      <div
        className={`on-dark relative flex flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-[#1b1f2c] via-[#131620] to-[#0b0d13] p-2 text-center ${className}`}
        aria-label={alt}
      >
        <span className="font-display text-lg font-black tracking-tight text-white/30">
          {initials || 'Q'}
        </span>
        <span className="mt-1 line-clamp-2 text-[9px] font-semibold leading-tight text-slate-400" dir="auto">
          {alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={activeSrc}
      alt={alt}
      loading="lazy"
      decoding="async"
      className={`object-cover ${className}`}
      onError={() => setIdx((prev) => prev + 1)}
    />
  );
});

GameCover.displayName = 'GameCover';

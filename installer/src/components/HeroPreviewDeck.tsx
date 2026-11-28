import React from 'react';
import { Clock3, Play, Sparkles, Trophy } from 'lucide-react';
import type { Lang } from '../i18n';

export const HeroPreviewDeck: React.FC<{ lang: Lang }> = ({ lang }) => {
  const isAr = lang === 'ar';

  return (
    <div className="relative flex h-[226px] w-[262px] shrink-0 items-center justify-center" aria-hidden="true">
      {/* Pre-feathered ambient gold glow behind deck (zero GPU blur cost) */}
      <div
        className="pointer-events-none absolute -inset-2 rounded-full"
        style={{
          background:
            'radial-gradient(circle, rgba(229,169,60,0.26) 0%, rgba(59,75,133,0.14) 45%, transparent 72%)',
        }}
      />

      <div className="q-float-slow relative h-[210px] w-[246px]">
        {/* Back tilted cover card (Left/Indigo) */}
        <div
          className="absolute top-5 left-1 h-[124px] w-[86px] rounded-xl border border-indigo-400/25 p-2.5 shadow-2xl"
          style={{
            background: 'linear-gradient(155deg, #1d2542 0%, #0d101d 100%)',
            transform: 'rotate(-10deg)',
          }}
        >
          <div className="flex h-full flex-col justify-between">
            <span className="h-2 w-10 rounded-full bg-indigo-300/35" />
            <div className="space-y-1">
              <span className="block h-1.5 w-12 rounded-full bg-white/40" />
              <span className="block h-1 w-8 rounded-full bg-indigo-300/40" />
            </div>
          </div>
        </div>

        {/* Back tilted cover card (Right/Crimson-Amber) */}
        <div
          className="absolute top-4 right-1 h-[124px] w-[86px] rounded-xl border border-amber-400/25 p-2.5 shadow-2xl"
          style={{
            background: 'linear-gradient(155deg, #33201b 0%, #110d12 100%)',
            transform: 'rotate(9deg)',
          }}
        >
          <div className="flex h-full flex-col justify-between">
            <Trophy className="h-3.5 w-3.5 text-amber-300/80" />
            <div className="space-y-1">
              <span className="block h-1.5 w-11 rounded-full bg-amber-200/45" />
              <span className="block h-1 w-7 rounded-full bg-white/25" />
            </div>
          </div>
        </div>

        {/* Center Foreground Floating Glass App Preview Card */}
        <div
          className="q-glass absolute inset-x-3 bottom-1 rounded-2xl p-3.5"
          style={{ transform: 'perspective(700px) rotateX(4deg)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              {isAr ? 'جاهز للعب' : 'Ready to Play'}
            </span>
            <span className="flex items-center gap-1 text-[10px] font-bold text-amber-300 tabular-nums">
              <Sparkles className="h-3 w-3" />
              HLTB
            </span>
          </div>

          <div className="mt-3 flex items-center gap-3">
            {/* Stylized mini 2:3 game cover */}
            <div
              className="flex h-14 w-10 shrink-0 flex-col items-center justify-center rounded-lg border border-amber-400/35 shadow-lg"
              style={{ background: 'linear-gradient(160deg, #252c44 0%, #10131e 70%, #2a1f10 100%)' }}
            >
              <Play className="h-3.5 w-3.5 fill-amber-300 text-amber-300" />
            </div>

            <div className="min-w-0 flex-1">
              <p dir="ltr" className="truncate text-xs font-extrabold text-white">
                Hollow Knight
              </p>
              <p className="mt-0.5 flex items-center gap-1 text-[10px] text-slate-300 tabular-nums">
                <Clock3 className="h-3 w-3 text-amber-400" />
                {isAr ? 'متبقي ~7.5 ساعة' : '~7.5h remaining'}
              </p>
              {/* Golden HLTB completion progress bar */}
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.1]">
                <div
                  className="h-full w-[72%] rounded-full"
                  style={{ background: 'linear-gradient(90deg, #c98c24, #F7CF75)' }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

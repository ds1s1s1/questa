import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  HardDrive,
  Play,
  RefreshCw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  getBackloggdGameUrl,
  getPlayedHours,
  getProgressPercent,
  getRemainingHours,
  getTargetHours,
  isNearFinish,
  type CompletionStyle,
  type GameItem,
  type GameStatus,
  type Season,
} from '@khatma/shared';
import { GameCover } from './GameCover.js';
import { QuestaSelect } from './QuestaSelect.js';

interface Props {
  game: GameItem | null;
  seasons: Season[];
  onClose: () => void;
  onUpdateGame: (updated: GameItem) => void;
  onDeleteGame: (id: string) => void;
  onLaunchSteam: (appId: number) => void;
  onEnrichCover: (appId: number) => void;
  onRefreshHltb?: (gameId: string) => Promise<void>;
  onOpenExternal: (url: string) => void;
  onCompleteGame: (game: GameItem) => void;
}

const STATUS_OPTIONS: Array<{ value: GameStatus; label: string }> = [
  { value: 'playing', label: 'ألعبها الآن' },
  { value: 'side', label: 'لعبة جانبية' },
  { value: 'up_next', label: 'التالي في الدور' },
  { value: 'on_hold', label: 'مؤجلة' },
  { value: 'completed', label: 'مختمة' },
  { value: 'dropped', label: 'متروكة' },
];

const STYLE_OPTIONS: Array<{ value: CompletionStyle; label: string }> = [
  { value: 'main', label: 'القصة الرئيسية' },
  { value: 'extras', label: 'قصة + جانبيات' },
  { value: 'completionist', label: 'تختيم كامل 100%' },
];

export const GameInspectorDrawer: React.FC<Props> = ({
  game,
  seasons,
  onClose,
  onUpdateGame,
  onDeleteGame,
  onLaunchSteam,
  onEnrichCover,
  onRefreshHltb,
  onOpenExternal,
  onCompleteGame,
}) => {
  const [refreshingHltb, setRefreshingHltb] = useState(false);

  const seasonOptions = [
    { value: '', label: 'بدون موسم' },
    ...seasons.map((s) => ({ value: s.id, label: s.name })),
  ];

  const handleStylePick = (style: CompletionStyle) => {
    if (!game) return;
    const nextEst =
      style === 'main'
        ? game.hltbMainHours ?? game.estimatedHours
        : style === 'extras'
          ? game.hltbExtrasHours ?? Number(((game.hltbMainHours ?? game.estimatedHours) * 1.4).toFixed(1))
          : game.hltbCompletionistHours ??
            Number(((game.hltbMainHours ?? game.estimatedHours) * 2.1).toFixed(1));
    onUpdateGame({
      ...game,
      completionStyle: style,
      manualEstimatedHours: undefined,
      estimatedHours: Math.max(0.5, Number(nextEst.toFixed(1))),
      updatedAt: new Date().toISOString(),
    });
  };

  return (
    <AnimatePresence>
      {game && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-sm"
        >
          <motion.aside
            initial={{ x: '-100%' }}
            animate={{ x: 0 }}
            exit={{ x: '-100%' }}
            transition={{ type: 'spring', stiffness: 360, damping: 34 }}
            onClick={(e) => e.stopPropagation()}
            className="khatma-glass flex h-full w-full max-w-md flex-col justify-between overflow-y-auto p-6"
          >
            <div className="space-y-5">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-black text-white">تفاصيل وتخصيص اللعبة</h3>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="إغلاق"
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="flex gap-4">
                <GameCover
                  appId={game.appId}
                  src={game.coverUrl}
                  alt={game.title}
                  className="aspect-[2/3] w-24 shrink-0 rounded-2xl shadow-lg"
                />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <h4 className="text-lg font-black text-white">{game.title}</h4>
                  <p
                    className="text-xs font-bold tabular-nums"
                    style={{ color: 'var(--khatma-accent)' }}
                  >
                    {isNearFinish(game)
                      ? `قريب جداً من النهاية (${getPlayedHours(game)} / ${getTargetHours(game)} س)`
                      : `منجز ${getProgressPercent(game)}% • متبقي ${getRemainingHours(game)} ساعة`}
                  </p>
                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    {game.isInstalled && game.sizeOnDiskBytes > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 px-2 py-0.5 font-bold text-emerald-300 tabular-nums">
                        <HardDrive className="h-3 w-3" />
                        {(game.sizeOnDiskBytes / 1024 ** 3).toFixed(1)} GB
                      </span>
                    )}
                    {game.releaseYear && (
                      <span className="rounded-lg bg-white/[0.06] px-2 py-0.5 text-slate-300 tabular-nums">
                        {game.releaseYear}
                      </span>
                    )}
                    {game.metacritic && (
                      <span className="rounded-lg bg-amber-400/15 px-2 py-0.5 font-bold text-amber-300 tabular-nums">
                        MC {game.metacritic}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* 3-Column HLTB Time-to-Beat Breakdown Card */}
              <div className="space-y-2.5 rounded-2xl border border-white/[0.08] bg-black/35 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-extrabold text-white">
                    <Clock className="h-3.5 w-3.5" style={{ color: 'var(--khatma-accent)' }} />
                    تقدير وقت التختيم (HLTB)
                  </span>
                  {onRefreshHltb && (
                    <button
                      type="button"
                      disabled={refreshingHltb}
                      onClick={async () => {
                        setRefreshingHltb(true);
                        try {
                          await onRefreshHltb(game.id);
                        } finally {
                          setRefreshingHltb(false);
                        }
                      }}
                      className="pressable inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-bold text-slate-200 hover:border-white/25 disabled:opacity-50"
                    >
                      <RefreshCw className={`h-3 w-3 ${refreshingHltb ? 'animate-spin' : ''}`} />
                      تحديث من HLTB
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2 text-center">
                  {(
                    [
                      ['main', 'القصة الرئيسية', game.hltbMainHours ?? game.estimatedHours],
                      [
                        'extras',
                        'قصة + جانبيات',
                        game.hltbExtrasHours ?? Number((game.estimatedHours * 1.4).toFixed(1)),
                      ],
                      [
                        'completionist',
                        'تختيم 100%',
                        game.hltbCompletionistHours ?? Number((game.estimatedHours * 2.1).toFixed(1)),
                      ],
                    ] as const
                  ).map(([style, label, hrs]) => {
                    const active = game.completionStyle === style && !game.manualEstimatedHours;
                    return (
                      <button
                        key={style}
                        type="button"
                        onClick={() => handleStylePick(style)}
                        className={`pressable rounded-xl border p-2.5 transition-colors ${
                          active
                            ? 'border-[var(--khatma-accent)] bg-[var(--khatma-accent-soft)]'
                            : 'border-white/[0.07] bg-black/30 hover:border-white/20'
                        }`}
                      >
                        <p className="text-[10px] text-slate-400">{label}</p>
                        <p className="mt-0.5 font-display text-sm font-black text-white tabular-nums">
                          {hrs} س
                        </p>
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
                  <span>لعبت حتى الآن في Steam: {getPlayedHours(game)} س</span>
                  <span className="font-bold text-amber-300">
                    المتبقي: {getRemainingHours(game)} س
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="space-y-1">
                  <span className="block text-slate-400">الحالة</span>
                  <QuestaSelect
                    value={game.status}
                    options={STATUS_OPTIONS}
                    ariaLabel="حالة اللعبة"
                    size="md"
                    className="w-full"
                    onChange={(val) =>
                      onUpdateGame({
                        ...game,
                        status: val as GameStatus,
                        updatedAt: new Date().toISOString(),
                      })
                    }
                  />
                </div>

                <div className="space-y-1">
                  <span className="block text-slate-400">نمط التختيم</span>
                  <QuestaSelect
                    value={game.completionStyle}
                    options={STYLE_OPTIONS}
                    ariaLabel="نمط التختيم"
                    size="md"
                    className="w-full"
                    onChange={(val) => handleStylePick(val as CompletionStyle)}
                  />
                </div>

                <label className="space-y-1">
                  <span className="text-slate-400">تعديل الساعات يدوياً</span>
                  <input
                    type="number"
                    min={0.5}
                    max={1000}
                    step={0.5}
                    value={getTargetHours(game)}
                    onChange={(e) => {
                      const val = Math.max(0.5, Number(e.target.value) || 1);
                      onUpdateGame({
                        ...game,
                        manualEstimatedHours: val,
                        estimatedHours: val,
                        hltbSource: 'manual',
                        updatedAt: new Date().toISOString(),
                      });
                    }}
                    className="w-full rounded-xl border border-white/10 bg-[#0b0d14] px-3 py-2 text-white tabular-nums"
                  />
                </label>

                <div className="space-y-1">
                  <span className="block text-slate-400">الموسم</span>
                  <QuestaSelect
                    value={game.seasonId ?? ''}
                    options={seasonOptions}
                    ariaLabel="الموسم"
                    size="md"
                    className="w-full"
                    onChange={(val) =>
                      onUpdateGame({
                        ...game,
                        seasonId: val || undefined,
                        updatedAt: new Date().toISOString(),
                      })
                    }
                  />
                </div>
              </div>

              <label className="block space-y-1 text-xs">
                <span className="text-slate-400">مفكرة وين وقفت؟</span>
                <textarea
                  rows={3}
                  value={game.whereLeftOff}
                  onChange={(e) =>
                    onUpdateGame({
                      ...game,
                      whereLeftOff: e.target.value,
                      updatedAt: new Date().toISOString(),
                    })
                  }
                  placeholder="اكتب ملاحظة سريعة لتكمل من نفس النقطة..."
                  className="w-full rounded-xl border border-white/10 bg-[#0b0d14] p-3 text-white"
                />
              </label>

              <div className="flex flex-wrap gap-2">
                {game.appId && (
                  <button
                    type="button"
                    onClick={() => onEnrichCover(game.appId!)}
                    className="pressable inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-bold text-slate-200 hover:border-amber-400/50"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                    غلاف HD (SteamGridDB)
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onOpenExternal(getBackloggdGameUrl(game.title))}
                  className="pressable inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-bold text-rose-200 hover:bg-rose-500/20"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  فتح في Backloggd
                </button>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-between gap-2 border-t border-white/[0.08] pt-4">
              <button
                type="button"
                onClick={() => {
                  onDeleteGame(game.id);
                  onClose();
                }}
                className="pressable inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 px-3 py-2 text-xs font-bold text-rose-300 hover:bg-rose-500/15"
              >
                <Trash2 className="h-4 w-4" />
                حذف
              </button>

              <div className="flex gap-2">
                {game.status !== 'completed' && (
                  <button
                    type="button"
                    onClick={() => {
                      onCompleteGame(game);
                      onClose();
                    }}
                    className="pressable inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-extrabold text-slate-950"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    ختمتها
                  </button>
                )}
                {game.appId && (
                  <button
                    type="button"
                    onClick={() => onLaunchSteam(game.appId!)}
                    className="pressable inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold"
                    style={{
                      backgroundColor: 'var(--khatma-accent)',
                      color: 'var(--khatma-accent-fg)',
                    }}
                  >
                    <Play className="h-4 w-4 fill-current" />
                    شغّل على Steam
                  </button>
                )}
              </div>
            </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

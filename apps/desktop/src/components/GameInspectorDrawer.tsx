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
  type LanguageCode,
  type Season,
} from '@khatma/shared';
import { useDialog } from '../lib/useDialog.js';
import { GameCover } from './GameCover.js';
import { NoteField } from './NoteField.js';
import { NumberField } from './NumberField.js';
import { QuestaSelect } from './QuestaSelect.js';

interface Props {
  game: GameItem | null;
  language: LanguageCode;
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

const STATUS_OPTIONS: Array<{ value: GameStatus; ar: string; en: string }> = [
  { value: 'playing', ar: 'ألعبها الآن', en: 'Playing now' },
  { value: 'side', ar: 'لعبة جانبية', en: 'Side game' },
  { value: 'up_next', ar: 'التالي في الدور', en: 'Up next' },
  { value: 'on_hold', ar: 'مؤجلة', en: 'On hold' },
  { value: 'completed', ar: 'مختمة', en: 'Completed' },
  { value: 'dropped', ar: 'متروكة', en: 'Dropped' },
];

const STYLE_OPTIONS: Array<{ value: CompletionStyle; ar: string; en: string }> = [
  { value: 'main', ar: 'القصة الرئيسية', en: 'Main story' },
  { value: 'extras', ar: 'قصة + جانبيات', en: 'Story + extras' },
  { value: 'completionist', ar: 'تختيم كامل 100%', en: '100% completion' },
];

export const GameInspectorDrawer: React.FC<Props> = ({
  game,
  language,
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
  const [confirmDeleteId, setConfirmDeleteId] = useState('');
  const isAr = language === 'ar';
  const dialog = useDialog(Boolean(game), onClose);
  const label = (o: { value: string; ar: string; en: string }) => ({
    value: o.value,
    label: isAr ? o.ar : o.en,
  });

  const seasonOptions = [
    { value: '', label: isAr ? 'بدون موسم' : 'No season' },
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
            {...dialog}
            aria-label={isAr ? 'تفاصيل وتخصيص اللعبة' : 'Game details'}
            initial={{ x: isAr ? '-100%' : '100%' }}
            animate={{ x: 0 }}
            exit={{ x: isAr ? '-100%' : '100%' }}
            transition={{ type: 'spring', stiffness: 360, damping: 34 }}
            onClick={(e) => e.stopPropagation()}
            className="khatma-glass flex h-full w-full max-w-md flex-col justify-between overflow-y-auto p-6"
          >
            <div className="space-y-5">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-black text-white">{isAr ? 'تفاصيل وتخصيص اللعبة' : 'Game details'}</h3>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label={isAr ? 'إغلاق' : 'Close'}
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
                  <h4 className="text-lg font-black text-white" dir="auto">{game.title}</h4>
                  <p
                    className="text-xs font-bold tabular-nums"
                    style={{ color: 'var(--khatma-accent)' }}
                  >
                    {isNearFinish(game)
                      ? isAr ? `قريب جداً من النهاية (${getPlayedHours(game)} / ${getTargetHours(game)} س)` : `Almost done (${getPlayedHours(game)} / ${getTargetHours(game)} h)`
                      : isAr ? `منجز ${getProgressPercent(game)}% • متبقي ${getRemainingHours(game)} ساعة` : `${getProgressPercent(game)}% done • ${getRemainingHours(game)} h left`}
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
                    {isAr ? 'تقدير وقت التختيم (HLTB)' : 'Time to beat (HLTB)'}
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
                      {isAr ? 'تحديث من HLTB' : 'Update from HLTB'}
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2 text-center">
                  {(
                    [
                      ['main', isAr ? 'القصة الرئيسية' : 'Main story', game.hltbMainHours ?? game.estimatedHours],
                      [
                        'extras',
                        isAr ? 'قصة + جانبيات' : 'Story + extras',
                        game.hltbExtrasHours ?? Number((game.estimatedHours * 1.4).toFixed(1)),
                      ],
                      [
                        'completionist',
                        isAr ? 'تختيم 100%' : '100% completion',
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
                          {hrs} {isAr ? 'س' : 'h'}
                        </p>
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
                  <span>
                    {isAr
                      ? `لعبت حتى الآن في Steam: ${getPlayedHours(game)} س`
                      : `Played on Steam: ${getPlayedHours(game)} h`}
                  </span>
                  <span className="font-bold text-amber-300">
                    {isAr
                      ? `المتبقي: ${getRemainingHours(game)} س`
                      : `Left: ${getRemainingHours(game)} h`}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="space-y-1">
                  <span className="block text-slate-400">{isAr ? 'الحالة' : 'Status'}</span>
                  <QuestaSelect
                    value={game.status}
                    options={STATUS_OPTIONS.map(label)}
                    ariaLabel={isAr ? 'حالة اللعبة' : 'Game status'}
                    size="md"
                    className="w-full"
                    onChange={(val) =>
                      onUpdateGame({
                        ...game,
                        status: val as GameStatus,
                        completedAt:
                          val === 'completed'
                            ? game.completedAt ?? new Date().toISOString()
                            : game.completedAt,
                        updatedAt: new Date().toISOString(),
                      })
                    }
                  />
                </div>

                <div className="space-y-1">
                  <span className="block text-slate-400">{isAr ? 'نمط التختيم' : 'Completion style'}</span>
                  <QuestaSelect
                    value={game.completionStyle}
                    options={STYLE_OPTIONS.map(label)}
                    ariaLabel={isAr ? 'نمط التختيم' : 'Completion style'}
                    size="md"
                    className="w-full"
                    onChange={(val) => handleStylePick(val as CompletionStyle)}
                  />
                </div>

                <label className="space-y-1">
                  <span className="text-slate-400">{isAr ? 'تعديل الساعات يدوياً' : 'Set the hours yourself'}</span>
                  <NumberField
                    min={0.5}
                    max={1000}
                    step={0.5}
                    value={getTargetHours(game)}
                    onCommit={(val) => {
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
                  <span className="block text-slate-400">{isAr ? 'الموسم' : 'Season'}</span>
                  <QuestaSelect
                    value={game.seasonId ?? ''}
                    options={seasonOptions}
                    ariaLabel={isAr ? 'الموسم' : 'Season'}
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
                <span className="text-slate-400">{isAr ? 'مفكرة وين وقفت؟' : 'Where did you stop?'}</span>
                <NoteField
                  key={game.id}
                  rows={3}
                  value={game.whereLeftOff}
                  onCommit={(whereLeftOff) =>
                    onUpdateGame({ ...game, whereLeftOff, updatedAt: new Date().toISOString() })
                  }
                  placeholder={isAr ? 'اكتب ملاحظة سريعة لتكمل من نفس النقطة...' : 'A quick note so you can pick up from the same spot...'}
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
                    {isAr ? 'غلاف HD (SteamGridDB)' : 'HD cover (SteamGridDB)'}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onOpenExternal(getBackloggdGameUrl(game.title))}
                  className="pressable inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-bold text-rose-200 hover:bg-rose-500/20"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  {isAr ? 'فتح في Backloggd' : 'Open in Backloggd'}
                </button>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-between gap-2 border-t border-white/[0.08] pt-4">
              <button
                type="button"
                onClick={() => {
                  if (confirmDeleteId !== game.id) {
                    setConfirmDeleteId(game.id);
                    return;
                  }
                  onDeleteGame(game.id);
                  onClose();
                }}
                onBlur={() => setConfirmDeleteId('')}
                className="pressable inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 px-3 py-2 text-xs font-bold text-rose-300 hover:bg-rose-500/15"
              >
                <Trash2 className="h-4 w-4" />
                {confirmDeleteId === game.id
                  ? isAr
                    ? 'اضغط مرة أخرى للحذف نهائيًا'
                    : 'Click again to delete for good'
                  : isAr
                    ? 'حذف'
                    : 'Delete'}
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
                    {isAr ? 'ختمتها' : 'I finished it'}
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
                    {isAr ? 'شغّل على Steam' : 'Play on Steam'}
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

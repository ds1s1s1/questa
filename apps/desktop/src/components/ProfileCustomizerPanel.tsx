import React, { useState } from 'react';
import {
  DndContext,
  PointerSensor,
  closestCenter,
  KeyboardSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { errorText } from '../lib/errorText.js';
import { motion } from 'motion/react';
import {
  Check,
  Code2,
  Download,
  Eye,
  EyeOff,
  GripVertical,
  ImagePlus,
  Layout,
  Palette,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react';
import {
  DEFAULT_PROFILE_CUSTOMIZATION,
  PROFILE_STYLE_PRESETS,
  sanitizeScopedProfileCss,
  validateProfileThemeImport,
  type LanguageCode,
  type ProfileCustomizationConfig,
  type ProfileModuleConfig,
  type ProfileModuleType,
  type ProfileSidebarVisibility,
} from '@khatma/shared';
import { QuestaSelect, type QuestaSelectOption } from './QuestaSelect.js';

interface Props {
  open: boolean;
  config: ProfileCustomizationConfig;
  language: LanguageCode;
  onChange: (next: ProfileCustomizationConfig) => void;
  onSave: (next: ProfileCustomizationConfig) => void;
  onClose: () => void;
  onPickAvatar: () => Promise<string | null>;
  onPickMedia: () => Promise<{ url: string; mediaType: 'image' | 'video' } | null>;
}

type StudioTab = 'bg' | 'identity' | 'layout' | 'advanced';

const MODULE_LABELS: Record<ProfileModuleType, { ar: string; en: string; group: 'steam' | 'questa' }> = {
  steam_artwork: { ar: 'معرض الأعمال الفنية (Artwork)', en: 'Artwork Showcase', group: 'steam' },
  steam_review: { ar: 'معرض المراجعة (Review)', en: 'Review Showcase', group: 'steam' },
  steam_favorite_game: { ar: 'اللعبة المفضلة (Favorite)', en: 'Favorite Game', group: 'steam' },
  steam_game_collector: { ar: 'جامع الألعاب (Collector)', en: 'Game Collector', group: 'steam' },
  steam_achievements: { ar: 'الإنجازات (Achievements)', en: 'Achievement Showcase', group: 'steam' },
  steam_completionist: { ar: 'المختم (Completionist)', en: 'Completionist Showcase', group: 'steam' },
  steam_other_showcases: { ar: 'واجهات Steam الأخرى', en: 'Other Steam Showcases', group: 'steam' },
  steam_recent_activity: { ar: 'النشاط الأخير (Recent)', en: 'Recent Activity', group: 'steam' },
  questa_now_playing: { ar: 'ألعبها الآن (كويستا)', en: 'Now Playing Hero', group: 'questa' },
  questa_schedule_preview: { ar: 'جدول التختيم القادم', en: 'Active Schedule Preview', group: 'questa' },
  questa_hall_of_fame: { ar: 'قاعة المشاهير', en: 'Hall of Fame', group: 'questa' },
  questa_heatmap: { ar: 'خريطة نشاط 52 أسبوع', en: '52-Week Heatmap', group: 'questa' },
  questa_favorites_grid: { ar: 'شبكة الألعاب المفضلة', en: 'Favorite Games Grid', group: 'questa' },
  questa_custom_text: { ar: 'صندوق نص مخصص', en: 'Custom Info Box', group: 'questa' },
  questa_custom_banner: { ar: 'بانر صورة / GIF مخصص', en: 'Custom Image / GIF Banner', group: 'questa' },
  questa_social_links: { ar: 'روابط التواصل الاجتماعي', en: 'Social Links', group: 'questa' },
};

const ADDABLE_QUESTA_MODULES: ProfileModuleType[] = [
  'questa_custom_text',
  'questa_custom_banner',
  'questa_social_links',
  'questa_now_playing',
  'questa_schedule_preview',
  'questa_hall_of_fame',
  'questa_heatmap',
  'questa_favorites_grid',
];

const SIDEBAR_TOGGLE_LABELS: Array<{ key: keyof ProfileSidebarVisibility; ar: string; en: string }> = [
  { key: 'status', ar: 'حالة الاتصال', en: 'Online Status' },
  { key: 'badges', ar: 'الشارات (Badges)', en: 'Badges' },
  { key: 'games', ar: 'الألعاب (Games)', en: 'Games' },
  { key: 'screenshots', ar: 'لقطات الشاشة', en: 'Screenshots' },
  { key: 'workshopItems', ar: 'الورشة (Workshop)', en: 'Workshop Items' },
  { key: 'reviews', ar: 'المراجعات (Reviews)', en: 'Reviews' },
  { key: 'artwork', ar: 'الأعمال الفنية', en: 'Artwork' },
  { key: 'groups', ar: 'المجموعات (Groups)', en: 'Groups' },
  { key: 'friends', ar: 'الأصدقاء (Friends)', en: 'Friends' },
];

const SliderRow: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  unit?: string;
  onChange: (v: number) => void;
}> = ({ label, value, min, max, unit = '', onChange }) => (
  <div className="space-y-1">
    <div className="flex items-center justify-between text-[11px]">
      <span className="font-semibold text-slate-300">{label}</span>
      <span className="font-mono font-bold text-white tabular-nums">
        {value}
        {unit}
      </span>
    </div>
    <input
      type="range"
      aria-label={label}
      min={min}
      max={max}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-white/15 accent-[var(--khatma-accent)]"
    />
  </div>
);

const SortableModuleRow: React.FC<{
  mod: ProfileModuleConfig;
  isAr: boolean;
  onUpdate: (patch: Partial<ProfileModuleConfig>) => void;
  onRemove?: () => void;
  onPickBanner?: () => Promise<void>;
}> = ({ mod, isAr, onUpdate, onRemove, onPickBanner }) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: mod.id,
  });
  const [expanded, setExpanded] = useState(false);

  const meta = MODULE_LABELS[mod.type];
  const label = mod.title?.trim() || (isAr ? meta.ar : meta.en);
  const hasExtraOptions =
    mod.type === 'steam_artwork' ||
    mod.type === 'questa_custom_text' ||
    mod.type === 'questa_custom_banner' ||
    mod.type === 'questa_social_links';

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.5 : 1,
      }}
      className="rounded-xl border border-white/[0.08] bg-black/45 p-2"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <button
            type="button"
            {...attributes}
            {...listeners}
            aria-label={isAr ? 'سحب للترتيب' : 'Drag to reorder'}
            className="cursor-grab rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white active:cursor-grabbing"
          >
            <GripVertical className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => hasExtraOptions && setExpanded((v) => !v)}
            className="min-w-0 flex-1 text-start"
          >
            <p className="truncate text-[11px] font-bold text-slate-100">{label}</p>
            <p className="text-[9px] text-slate-400">
              {meta.group === 'steam' ? 'Steam' : 'Questa'}
              {hasExtraOptions ? (isAr ? ' • اضغط للتخصيص' : ' • click to edit') : ''}
            </p>
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onUpdate({ enabled: !mod.enabled })}
            aria-label={
              mod.enabled
                ? isAr
                  ? 'إخفاء القسم'
                  : 'Hide section'
                : isAr
                  ? 'إظهار القسم'
                  : 'Show section'
            }
            className={`rounded-lg p-1.5 transition-colors ${
              mod.enabled
                ? 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
                : 'bg-white/[0.05] text-slate-400 hover:text-slate-200'
            }`}
          >
            {mod.enabled ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
          </button>

          {onRemove && (
            <button
              type="button"
              onClick={onRemove}
              aria-label={isAr ? 'حذف القسم' : 'Remove module'}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-300"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {expanded && hasExtraOptions && (
        <div className="mt-2 space-y-2 border-t border-white/[0.06] pt-2 text-[11px]">
          {mod.type === 'steam_artwork' && (
            <>
              <label className="flex items-center justify-between gap-2 text-slate-300">
                <span>{isAr ? 'إخفاء شريط العنوان' : 'Hide Showcase Title Bar'}</span>
                <input
                  type="checkbox"
                  checked={Boolean(mod.hideHeader)}
                  onChange={(e) => onUpdate({ hideHeader: e.target.checked })}
                  className="accent-[var(--khatma-accent)]"
                />
              </label>
              <label className="flex items-center justify-between gap-2 text-slate-300">
                <span>{isAr ? 'تقسيم ستيم الدقيق (506+100)' : 'Exact 506+100 Steam Split'}</span>
                <input
                  type="checkbox"
                  checked={mod.exactSteamSplit ?? true}
                  onChange={(e) => onUpdate({ exactSteamSplit: e.target.checked })}
                  className="accent-[var(--khatma-accent)]"
                />
              </label>
            </>
          )}

          {mod.type === 'questa_custom_text' && (
            <div className="space-y-1.5">
              <input
                type="text"
                value={mod.title || ''}
                onChange={(e) => onUpdate({ title: e.target.value })}
                placeholder={isAr ? 'عنوان الصندوق...' : 'Box Title...'}
                className="w-full rounded-lg border border-white/10 bg-[#0a0c12] px-2.5 py-1.5 text-xs text-white"
              />
              <textarea
                rows={3}
                value={mod.customText || ''}
                onChange={(e) => onUpdate({ customText: e.target.value })}
                placeholder={isAr ? 'اكتب النص أو النبذة المخصصة هنا...' : 'Write your custom text...'}
                className="w-full rounded-lg border border-white/10 bg-[#0a0c12] px-2.5 py-1.5 text-xs text-white"
              />
            </div>
          )}

          {mod.type === 'questa_custom_banner' && (
            <div className="space-y-1.5">
              <input
                type="text"
                value={mod.title || ''}
                onChange={(e) => onUpdate({ title: e.target.value })}
                placeholder={isAr ? 'عنوان البانر (اختياري)...' : 'Banner title (optional)...'}
                className="w-full rounded-lg border border-white/10 bg-[#0a0c12] px-2.5 py-1.5 text-xs text-white"
              />
              {onPickBanner && (
                <button
                  type="button"
                  onClick={() => void onPickBanner()}
                  className="pressable flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.06] py-1.5 text-xs font-bold text-white hover:border-white/35"
                >
                  <ImagePlus className="h-3.5 w-3.5" style={{ color: 'var(--khatma-accent)' }} />
                  {isAr ? 'رفع صورة / GIF للبانر' : 'Upload Banner Image / GIF'}
                </button>
              )}
            </div>
          )}

          {mod.type === 'questa_social_links' && (
            <div className="space-y-1.5">
              {(mod.links ?? []).map((lnk, idx) => (
                <div key={idx} className="flex items-center gap-1">
                  <input
                    type="text"
                    value={lnk.label}
                    onChange={(e) => {
                      const next = (mod.links ?? []).slice();
                      next[idx] = { ...lnk, label: e.target.value };
                      onUpdate({ links: next });
                    }}
                    placeholder="Label"
                    className="w-24 rounded-lg border border-white/10 bg-[#0a0c12] px-2 py-1 text-[11px] text-white"
                  />
                  <input
                    type="url"
                    dir="ltr"
                    value={lnk.url}
                    onChange={(e) => {
                      const next = (mod.links ?? []).slice();
                      next[idx] = { ...lnk, url: e.target.value };
                      onUpdate({ links: next });
                    }}
                    placeholder="https://..."
                    className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#0a0c12] px-2 py-1 text-[11px] text-white"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const next = (mod.links ?? []).filter((_, i) => i !== idx);
                      onUpdate({ links: next });
                    }}
                    aria-label={isAr ? 'حذف الرابط' : 'Remove link'}
                    className="p-1 text-slate-400 hover:text-rose-300"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  onUpdate({
                    links: [...(mod.links ?? []), { label: 'Link', url: 'https://' }],
                  })
                }
                className="inline-flex items-center gap-1 rounded-lg bg-white/[0.06] px-2.5 py-1 text-[11px] font-bold text-slate-200 hover:bg-white/10"
              >
                <Plus className="h-3 w-3" />
                {isAr ? 'إضافة رابط' : 'Add Link'}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const ProfileCustomizerPanel: React.FC<Props> = ({
  open,
  config,
  language,
  onChange,
  onSave,
  onClose,
  onPickAvatar,
  onPickMedia,
}) => {
  const isAr = language === 'ar';
  const [activeTab, setActiveTab] = useState<StudioTab>('bg');
  const [addModType, setAddModType] = useState<ProfileModuleType>('questa_custom_text');
  const [statusMsg, setStatusMsg] = useState('');

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  if (!open) return null;

  const patch = (partial: Partial<ProfileCustomizationConfig>) => {
    onChange({ ...config, ...partial });
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIdx = config.modules.findIndex((m) => m.id === active.id);
    const newIdx = config.modules.findIndex((m) => m.id === over.id);
    if (oldIdx === -1 || newIdx === -1) return;
    patch({ modules: arrayMove(config.modules, oldIdx, newIdx) });
  };

  const handleAddModule = () => {
    const newMod: ProfileModuleConfig = {
      id: `mod-${addModType}-${Date.now()}`,
      type: addModType,
      enabled: true,
      title: isAr ? MODULE_LABELS[addModType].ar : MODULE_LABELS[addModType].en,
      customText: addModType === 'questa_custom_text' ? '' : undefined,
      links: addModType === 'questa_social_links' ? [{ label: 'Steam', url: 'https://steamcommunity.com' }] : undefined,
    };
    patch({ modules: [...config.modules, newMod] });
  };

  const handleExportTheme = () => {
    const payload = JSON.stringify(
      { schemaVersion: 1, exportedAt: new Date().toISOString(), customization: config },
      null,
      2
    );
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'questa-theme.questaprofile.json';
    a.click();
    URL.revokeObjectURL(url);
    setStatusMsg(isAr ? 'تم تصدير ملف الثيم (.questaprofile.json)' : 'Exported theme JSON.');
  };

  const handleImportTheme = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const validated = validateProfileThemeImport(text);
      onChange(validated);
      setStatusMsg(isAr ? 'تم استيراد الثيم وتطبيقه مباشرة!' : 'Theme imported and applied!');
    } catch (err) {
      setStatusMsg(String(err));
    }
    e.target.value = '';
  };

  const fitOptions: QuestaSelectOption[] = [
    { value: 'steam-native', label: isAr ? 'أصلي مثل ستيم (1920px)' : 'Steam Native (1920px)' },
    { value: 'cover', label: isAr ? 'ملء الشاشة (Cover)' : 'Cover' },
    { value: 'contain', label: isAr ? 'احتواء كامل (Contain)' : 'Contain' },
  ];

  const widthOptions: QuestaSelectOption[] = [
    { value: 'steam-936', label: isAr ? 'عرض ستيم الأصلي (936px)' : 'Steam Authentic (936px)' },
    { value: 'wide-1140', label: isAr ? 'واسع (1140px)' : 'Wide (1140px)' },
    { value: 'full', label: isAr ? 'كامل الشاشة (Full)' : 'Full Width' },
  ];

  const sidebarPosOptions: QuestaSelectOption[] = [
    { value: 'right', label: isAr ? 'يمين (مثل ستيم)' : 'Right (Steam)' },
    { value: 'left', label: isAr ? 'يسار' : 'Left' },
    { value: 'hidden', label: isAr ? 'مخفي' : 'Hidden' },
  ];

  const addModuleOptions: QuestaSelectOption[] = ADDABLE_QUESTA_MODULES.map((t) => ({
    value: t,
    label: isAr ? MODULE_LABELS[t].ar : MODULE_LABELS[t].en,
  }));

  const sanitizedPreviewCount = sanitizeScopedProfileCss(config.customCss)
    .split('\n')
    .filter(Boolean).length;

  return (
    <motion.aside
      initial={{ opacity: 0, x: isAr ? -24 : 24 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: isAr ? -24 : 24 }}
      transition={{ duration: 0.18, ease: 'easeOut' }}
      dir={isAr ? 'rtl' : 'ltr'}
      aria-label={isAr ? 'استوديو تخصيص البروفايل' : 'Profile Customization Studio'}
      className={`fixed top-12 bottom-3 z-40 flex w-[372px] max-w-[92vw] flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0c0e15]/95 shadow-2xl backdrop-blur-xl ${
        isAr ? 'left-3' : 'right-3'
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-white/[0.08] bg-black/40 px-4 py-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4" style={{ color: 'var(--khatma-accent)' }} />
          <div>
            <h2 className="text-xs font-black text-white">
              {isAr ? 'استوديو تخصيص البروفايل' : 'Profile Customization Studio'}
            </h2>
            <p className="text-[10px] text-slate-400">
              {isAr ? 'معاينة فورية حية لكل تعديل' : 'Live real-time preview'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={isAr ? 'إغلاق الاستوديو' : 'Close studio'}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* 4 Studio Tabs */}
      <div className="grid grid-cols-4 gap-1 border-b border-white/[0.08] bg-black/25 p-1.5">
        {(
          [
            ['bg', isAr ? 'الخلفية' : 'Visuals', <Palette className="h-3.5 w-3.5" key="bg" />],
            ['identity', isAr ? 'الهوية' : 'Identity', <User className="h-3.5 w-3.5" key="id" />],
            ['layout', isAr ? 'التخطيط' : 'Layout', <Layout className="h-3.5 w-3.5" key="ly" />],
            ['advanced', isAr ? 'متقدم' : 'Advanced', <Code2 className="h-3.5 w-3.5" key="ad" />],
          ] as const
        ).map(([key, label, icon]) => {
          const active = activeTab === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setActiveTab(key)}
              className={`flex flex-col items-center gap-1 rounded-xl py-1.5 text-[10px] font-bold transition-colors ${
                active ? '' : 'text-slate-400 hover:bg-white/[0.05] hover:text-white'
              }`}
              style={
                active
                  ? {
                      backgroundColor: 'var(--khatma-accent)',
                      color: 'var(--khatma-accent-fg)',
                    }
                  : undefined
              }
            >
              {icon}
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
        {/* TAB 1: BACKGROUND & TRANSPARENCY */}
        {activeTab === 'bg' && (
          <>
            <div className="space-y-2">
              <p className="text-[11px] font-extrabold text-slate-300">
                {isAr ? 'قوالب جاهزة بضغطة زر' : '1-Click Style Presets'}
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {PROFILE_STYLE_PRESETS.map((p) => {
                  const active = config.preset === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => patch(p.patch)}
                      className={`flex items-center justify-between rounded-xl border px-2.5 py-2 text-[11px] font-bold transition-colors ${
                        active
                          ? 'border-[var(--khatma-accent)] bg-[var(--khatma-accent-soft)] text-white'
                          : 'border-white/10 bg-black/35 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <span className="truncate">{isAr ? p.labelAr : p.labelEn}</span>
                      {active && <Check className="h-3 w-3 shrink-0" style={{ color: 'var(--khatma-accent)' }} />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2 border-t border-white/[0.06] pt-3">
              <p className="text-[11px] font-extrabold text-slate-300">
                {isAr ? 'مصدر الخلفية' : 'Background Source'}
              </p>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    ['steam', isAr ? 'خلفية ستيم' : 'Steam BG'],
                    ['custom', isAr ? 'رفع ملف' : 'Upload'],
                    ['color', isAr ? 'لون ثابت' : 'Solid Color'],
                  ] as const
                ).map(([src, lbl]) => (
                  <button
                    key={src}
                    type="button"
                    onClick={() => patch({ backgroundSource: src })}
                    className={`rounded-xl border py-1.5 text-[11px] font-bold ${
                      config.backgroundSource === src
                        ? 'border-[var(--khatma-accent)] bg-[var(--khatma-accent-soft)] text-white'
                        : 'border-white/10 bg-black/35 text-slate-400 hover:text-white'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>

              {config.backgroundSource === 'custom' && (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const picked = await onPickMedia();
                      if (picked) {
                        patch({
                          backgroundSource: 'custom',
                          customBackgroundUrl: picked.url,
                          customBackgroundType: picked.mediaType,
                        });
                        setStatusMsg(isAr ? 'تم رفع الخلفية المخصصة!' : 'Custom background uploaded!');
                      }
                    } catch (err) {
                      setStatusMsg(errorText(err));
                    }
                  }}
                  className="pressable flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] py-2 text-[11px] font-bold text-white hover:border-white/35"
                >
                  <ImagePlus className="h-3.5 w-3.5" style={{ color: 'var(--khatma-accent)' }} />
                  {isAr ? 'اختر صورة / GIF / فيديو (MP4/WebM)' : 'Pick Image / GIF / Video'}
                </button>
              )}

              {config.backgroundSource === 'color' && (
                <label className="flex items-center justify-between rounded-xl border border-white/10 bg-black/35 px-3 py-2 text-[11px]">
                  <span className="text-slate-300">{isAr ? 'لون الخلفية' : 'Background Color'}</span>
                  <input
                    type="color"
                    value={config.backgroundColor}
                    onChange={(e) => patch({ backgroundColor: e.target.value })}
                    className="h-6 w-10 cursor-pointer rounded border-0 bg-transparent"
                  />
                </label>
              )}

              <div className="space-y-1.5 pt-1">
                <span className="text-[11px] font-semibold text-slate-300">
                  {isAr ? 'وضع احتواء الخلفية' : 'Background Fit'}
                </span>
                <QuestaSelect
                  value={config.backgroundFit}
                  options={fitOptions}
                  ariaLabel={isAr ? 'وضع احتواء الخلفية' : 'Background Fit'}
                  onChange={(v) => patch({ backgroundFit: v as ProfileCustomizationConfig['backgroundFit'] })}
                />
              </div>

              <SliderRow
                label={isAr ? 'إزاحة عمودية لمحاذاة Artwork' : 'Vertical Offset (Artwork Align)'}
                value={config.backgroundOffsetY}
                min={-150}
                max={150}
                unit="px"
                onChange={(v) => patch({ backgroundOffsetY: v })}
              />
              <SliderRow
                label={isAr ? 'تمويه الخلفية (Blur)' : 'Background Blur'}
                value={config.backgroundBlur}
                min={0}
                max={24}
                unit="px"
                onChange={(v) => patch({ backgroundBlur: v })}
              />
              <SliderRow
                label={isAr ? 'تعتيم الخلفية (Dim)' : 'Background Dim'}
                value={config.backgroundDim}
                min={0}
                max={85}
                unit="%"
                onChange={(v) => patch({ backgroundDim: v })}
              />
            </div>

            <div className="space-y-2.5 border-t border-white/[0.06] pt-3">
              <p className="text-[11px] font-extrabold text-slate-300">
                {isAr ? 'الشفافية والزجاج (مستقل لكل قسم)' : 'Independent Transparency & Glass'}
              </p>
              <SliderRow
                label={isAr ? 'شفافية الهيدر (Header)' : 'Header Opacity'}
                value={config.headerOpacity}
                min={0}
                max={100}
                unit="%"
                onChange={(v) => patch({ headerOpacity: v })}
              />
              <SliderRow
                label={isAr ? 'شفافية الواجهات (Showcases)' : 'Showcases Opacity'}
                value={config.showcaseOpacity}
                min={0}
                max={100}
                unit="%"
                onChange={(v) => patch({ showcaseOpacity: v })}
              />
              <SliderRow
                label={isAr ? 'شفافية الشريط الجانبي (Sidebar)' : 'Sidebar Rail Opacity'}
                value={config.sidebarOpacity}
                min={0}
                max={100}
                unit="%"
                onChange={(v) => patch({ sidebarOpacity: v })}
              />
              <SliderRow
                label={isAr ? 'قوة زجاج Blur' : 'Glass Blur'}
                value={config.glassBlur}
                min={0}
                max={24}
                unit="px"
                onChange={(v) => patch({ glassBlur: v })}
              />
              <SliderRow
                label={isAr ? 'وضوح الحدود (Border)' : 'Border Opacity'}
                value={config.borderOpacity}
                min={0}
                max={100}
                unit="%"
                onChange={(v) => patch({ borderOpacity: v })}
              />
              <SliderRow
                label={isAr ? 'استدارة الزوايا (Radius)' : 'Corner Radius'}
                value={config.cardRadius}
                min={0}
                max={24}
                unit="px"
                onChange={(v) => patch({ cardRadius: v })}
              />
            </div>

            <div className="space-y-2 border-t border-white/[0.06] pt-3">
              <p className="text-[11px] font-extrabold text-slate-300">
                {isAr ? 'الألوان المخصصة' : 'Color Overrides'}
              </p>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    ['accentColor', isAr ? 'التمييز' : 'Accent'],
                    ['panelTintColor', isAr ? 'البطاقات' : 'Panel'],
                    ['textColor', isAr ? 'النص' : 'Text'],
                  ] as const
                ).map(([key, lbl]) => (
                  <label
                    key={key}
                    className="flex flex-col items-center gap-1 rounded-xl border border-white/10 bg-black/35 p-2 text-[10px] text-slate-300"
                  >
                    <input
                      type="color"
                      value={config[key]}
                      onChange={(e) => patch({ [key]: e.target.value })}
                      className="h-6 w-10 cursor-pointer rounded border-0 bg-transparent"
                    />
                    <span>{lbl}</span>
                  </label>
                ))}
              </div>
            </div>
          </>
        )}

        {/* TAB 2: IDENTITY, AVATAR & HEADER */}
        {activeTab === 'identity' && (
          <>
            <div className="space-y-2.5">
              <p className="text-[11px] font-extrabold text-slate-300">
                {isAr ? 'مصدر وشكل الأفاتار' : 'Avatar Source & Frame'}
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => patch({ avatarSource: 'steam' })}
                  className={`rounded-xl border py-2 text-[11px] font-bold ${
                    config.avatarSource === 'steam'
                      ? 'border-[var(--khatma-accent)] bg-[var(--khatma-accent-soft)] text-white'
                      : 'border-white/10 bg-black/35 text-slate-400'
                  }`}
                >
                  {isAr ? 'أفاتار ستيم' : 'Steam Avatar'}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const dataUrl = await onPickAvatar();
                      if (dataUrl) patch({ avatarSource: 'custom', customAvatarUrl: dataUrl });
                    } catch (err) {
                      setStatusMsg(errorText(err));
                    }
                  }}
                  className={`rounded-xl border py-2 text-[11px] font-bold ${
                    config.avatarSource === 'custom'
                      ? 'border-[var(--khatma-accent)] bg-[var(--khatma-accent-soft)] text-white'
                      : 'border-white/10 bg-black/35 text-slate-400 hover:text-white'
                  }`}
                >
                  {isAr ? 'رفع أفاتار مخصص' : 'Custom Upload'}
                </button>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    ['steam', isAr ? 'إطار ستيم' : 'Steam Frame'],
                    ['accent', isAr ? 'حلقة ملونة' : 'Accent Ring'],
                    ['none', isAr ? 'بدون إطار' : 'No Frame'],
                  ] as const
                ).map(([m, lbl]) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => patch({ avatarFrameMode: m })}
                    className={`rounded-xl border py-1.5 text-[10px] font-bold ${
                      config.avatarFrameMode === m
                        ? 'border-[var(--khatma-accent)] bg-[var(--khatma-accent-soft)] text-white'
                        : 'border-white/10 bg-black/35 text-slate-400'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    ['square', isAr ? 'مربع (ستيم)' : 'Square'],
                    ['rounded', isAr ? 'زوايا ناعمة' : 'Rounded'],
                    ['circle', isAr ? 'دائري' : 'Circle'],
                  ] as const
                ).map(([sh, lbl]) => (
                  <button
                    key={sh}
                    type="button"
                    onClick={() => patch({ avatarShape: sh })}
                    className={`rounded-xl border py-1.5 text-[10px] font-bold ${
                      config.avatarShape === sh
                        ? 'border-[var(--khatma-accent)] bg-[var(--khatma-accent-soft)] text-white'
                        : 'border-white/10 bg-black/35 text-slate-400'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>

              <SliderRow
                label={isAr ? 'حجم الأفاتار' : 'Avatar Size'}
                value={config.avatarSize}
                min={112}
                max={184}
                unit="px"
                onChange={(v) => patch({ avatarSize: v })}
              />
            </div>

            <div className="space-y-2.5 border-t border-white/[0.06] pt-3">
              <p className="text-[11px] font-extrabold text-slate-300">
                {isAr ? 'النصوص والشارات' : 'Text & Badges'}
              </p>

              <label className="block space-y-1">
                <span className="text-[11px] text-slate-400">
                  {isAr ? 'تغيير الاسم المعروض (اختياري)' : 'Display Name Override (optional)'}
                </span>
                <input
                  type="text"
                  value={config.displayNameOverride}
                  onChange={(e) => patch({ displayNameOverride: e.target.value })}
                  placeholder={isAr ? 'اتركه فارغاً لاستخدام اسم Steam' : 'Leave blank for Steam name'}
                  className="w-full rounded-xl border border-white/10 bg-black/45 px-3 py-2 text-xs text-white"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] text-slate-400">
                  {isAr ? 'نبذة مخصصة (تبقى فارغة ما لم تكتبها)' : 'Custom Bio (empty by default)'}
                </span>
                <textarea
                  rows={3}
                  value={config.customBio}
                  onChange={(e) => patch({ customBio: e.target.value })}
                  placeholder={isAr ? 'اكتب نبذتك هنا أو اتركها فارغة...' : 'Optional custom bio...'}
                  className="w-full rounded-xl border border-white/10 bg-black/45 px-3 py-2 text-xs text-white"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] text-slate-400">
                  {isAr ? 'فقاعة الحالة / المزاج (اختياري)' : 'Custom Status / Mood Bubble'}
                </span>
                <input
                  type="text"
                  value={config.customStatus}
                  onChange={(e) => patch({ customStatus: e.target.value })}
                  placeholder={isAr ? 'مثال: أختم ألعاب السولز حالياً...' : 'e.g. Hunting 100% completions'}
                  className="w-full rounded-xl border border-white/10 bg-black/45 px-3 py-2 text-xs text-white"
                />
              </label>

              <div className="space-y-1.5 pt-1">
                <label className="flex items-center justify-between rounded-xl border border-white/[0.07] bg-black/35 px-3 py-2 text-[11px]">
                  <span className="text-slate-200">{isAr ? 'إظهار حلقة مستوى Steam' : 'Show Steam Level Ring'}</span>
                  <input
                    type="checkbox"
                    checked={config.showLevelRing}
                    onChange={(e) => patch({ showLevelRing: e.target.checked })}
                    className="accent-[var(--khatma-accent)]"
                  />
                </label>
                <label className="flex items-center justify-between rounded-xl border border-white/[0.07] bg-black/35 px-3 py-2 text-[11px]">
                  <span className="text-slate-200">{isAr ? 'إظهار الشارة المميزة' : 'Show Featured Badge'}</span>
                  <input
                    type="checkbox"
                    checked={config.showFeaturedBadge}
                    onChange={(e) => patch({ showFeaturedBadge: e.target.checked })}
                    className="accent-[var(--khatma-accent)]"
                  />
                </label>
              </div>
            </div>
          </>
        )}

        {/* TAB 3: LAYOUT, SHOWCASES & DRAG-AND-DROP */}
        {activeTab === 'layout' && (
          <>
            <div className="space-y-2.5">
              <p className="text-[11px] font-extrabold text-slate-300">
                {isAr ? 'تخطيط الصفحة والاتجاه' : 'Canvas Direction & Geometry'}
              </p>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => patch({ direction: 'ltr' })}
                  className={`rounded-xl border py-1.5 text-[11px] font-bold ${
                    config.direction === 'ltr'
                      ? 'border-[var(--khatma-accent)] bg-[var(--khatma-accent-soft)] text-white'
                      : 'border-white/10 bg-black/35 text-slate-400'
                  }`}
                >
                  {isAr ? 'ستيم الأصلي (LTR)' : 'Steam Authentic LTR'}
                </button>
                <button
                  type="button"
                  onClick={() => patch({ direction: 'rtl' })}
                  className={`rounded-xl border py-1.5 text-[11px] font-bold ${
                    config.direction === 'rtl'
                      ? 'border-[var(--khatma-accent)] bg-[var(--khatma-accent-soft)] text-white'
                      : 'border-white/10 bg-black/35 text-slate-400'
                  }`}
                >
                  {isAr ? 'عربي (RTL)' : 'Arabic RTL'}
                </button>
              </div>

              <QuestaSelect
                value={config.containerWidth}
                options={widthOptions}
                ariaLabel={isAr ? 'عرض الحاوية' : 'Container Width'}
                onChange={(v) => patch({ containerWidth: v as ProfileCustomizationConfig['containerWidth'] })}
              />

              <QuestaSelect
                value={config.sidebarPosition}
                options={sidebarPosOptions}
                ariaLabel={isAr ? 'موقع الشريط الجانبي' : 'Sidebar Position'}
                onChange={(v) => patch({ sidebarPosition: v as ProfileCustomizationConfig['sidebarPosition'] })}
              />

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => patch({ toolbarMode: 'visible' })}
                  className={`rounded-xl border py-1.5 text-[10px] font-bold ${
                    config.toolbarMode === 'visible'
                      ? 'border-[var(--khatma-accent)] bg-[var(--khatma-accent-soft)] text-white'
                      : 'border-white/10 bg-black/35 text-slate-400'
                  }`}
                >
                  {isAr ? 'الشريط العلوي: ظاهر' : 'Toolbar: Visible'}
                </button>
                <button
                  type="button"
                  onClick={() => patch({ toolbarMode: 'autohide' })}
                  className={`rounded-xl border py-1.5 text-[10px] font-bold ${
                    config.toolbarMode === 'autohide'
                      ? 'border-[var(--khatma-accent)] bg-[var(--khatma-accent-soft)] text-white'
                      : 'border-white/10 bg-black/35 text-slate-400'
                  }`}
                >
                  {isAr ? 'شريط علوي: إخفاء تلقائي' : 'Toolbar: Auto-Hide'}
                </button>
              </div>
            </div>

            {/* Drag-and-Drop Module Manager */}
            <div className="space-y-2 border-t border-white/[0.06] pt-3">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-extrabold text-slate-300">
                  {isAr ? 'ترتيب الواجهات والأقسام (سحب وإفلات)' : 'Showcases & Modules (Drag)'}
                </p>
              </div>

              <div className="flex items-center gap-1.5">
                <div className="min-w-0 flex-1">
                  <QuestaSelect
                    value={addModType}
                    options={addModuleOptions}
                    ariaLabel={isAr ? 'إضافة قسم جديد' : 'Add module'}
                    onChange={(v) => setAddModType(v as ProfileModuleType)}
                  />
                </div>
                <button
                  type="button"
                  onClick={handleAddModule}
                  className="pressable inline-flex items-center gap-1 rounded-xl px-3 py-2 text-[11px] font-black"
                  style={{
                    backgroundColor: 'var(--khatma-accent)',
                    color: 'var(--khatma-accent-fg)',
                  }}
                >
                  <Plus className="h-3.5 w-3.5" />
                  {isAr ? 'إضافة' : 'Add'}
                </button>
              </div>

              <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                <SortableContext
                  items={config.modules.map((m) => m.id)}
                  strategy={verticalListSortingStrategy}
                >
                  <div className="space-y-1.5">
                    {config.modules.map((mod) => {
                      const isRemovable =
                        mod.type === 'questa_custom_text' ||
                        mod.type === 'questa_custom_banner' ||
                        mod.type === 'questa_social_links';
                      return (
                        <SortableModuleRow
                          key={mod.id}
                          mod={mod}
                          isAr={isAr}
                          onUpdate={(p) =>
                            patch({
                              modules: config.modules.map((m) => (m.id === mod.id ? { ...m, ...p } : m)),
                            })
                          }
                          onRemove={
                            isRemovable
                              ? () => patch({ modules: config.modules.filter((m) => m.id !== mod.id) })
                              : undefined
                          }
                          onPickBanner={
                            mod.type === 'questa_custom_banner'
                              ? async () => {
                                  const picked = await onPickMedia().catch((err) => {
                                    setStatusMsg(errorText(err));
                                    return null;
                                  });
                                  if (picked) {
                                    patch({
                                      modules: config.modules.map((m) =>
                                        m.id === mod.id ? { ...m, customBannerUrl: picked.url } : m
                                      ),
                                    });
                                  }
                                }
                              : undefined
                          }
                        />
                      );
                    })}
                  </div>
                </SortableContext>
              </DndContext>
            </div>

            {/* Individual Sidebar Visibility Toggles */}
            <div className="space-y-1.5 border-t border-white/[0.06] pt-3">
              <p className="text-[11px] font-extrabold text-slate-300">
                {isAr ? 'عناصر الشريط الجانبي (Sidebar)' : 'Sidebar Items Visibility'}
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {SIDEBAR_TOGGLE_LABELS.map((item) => (
                  <label
                    key={item.key}
                    className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-black/35 px-2.5 py-1.5 text-[10px] text-slate-200"
                  >
                    <span className="truncate">{isAr ? item.ar : item.en}</span>
                    <input
                      type="checkbox"
                      checked={config.sidebarItems[item.key]}
                      onChange={(e) =>
                        patch({
                          sidebarItems: { ...config.sidebarItems, [item.key]: e.target.checked },
                        })
                      }
                      className="accent-[var(--khatma-accent)]"
                    />
                  </label>
                ))}
              </div>
            </div>
          </>
        )}

        {/* TAB 4: ADVANCED & PRESETS */}
        {activeTab === 'advanced' && (
          <>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-extrabold text-slate-300">
                  {isAr ? 'محرر CSS المخصص (معزول وآمن)' : 'Scoped Custom CSS'}
                </p>
                <span className="text-[10px] text-emerald-400 tabular-nums">
                  {sanitizedPreviewCount} {isAr ? 'قاعدة مفعّلة' : 'active rules'}
                </span>
              </div>
              <p className="text-[10px] leading-relaxed text-slate-400">
                {isAr
                  ? 'يُطبّق تلقائياً داخل .questa-profile-root فقط مع حظر @import و url() وأي أكواد غير آمنة.'
                  : 'Automatically scoped to .questa-profile-root; @import, external url(), and script vectors are stripped.'}
              </p>
              <textarea
                rows={7}
                dir="ltr"
                value={config.customCss}
                onChange={(e) => patch({ customCss: e.target.value })}
                placeholder={`.questa-profile-name {\n  letter-spacing: 0.04em;\n}`}
                className="w-full rounded-xl border border-white/10 bg-[#07090f] p-2.5 font-mono text-[11px] text-sky-200 focus:border-[var(--khatma-accent)] focus:outline-none"
              />
            </div>

            <div className="space-y-2 border-t border-white/[0.06] pt-3">
              <p className="text-[11px] font-extrabold text-slate-300">
                {isAr ? 'مشاركة واستعادة الثيم' : 'Export / Import Theme'}
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleExportTheme}
                  className="pressable inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] py-2 text-[11px] font-bold text-white hover:border-white/30"
                >
                  <Download className="h-3.5 w-3.5" style={{ color: 'var(--khatma-accent)' }} />
                  {isAr ? 'تصدير JSON' : 'Export Theme'}
                </button>
                <label className="pressable inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] py-2 text-[11px] font-bold text-white hover:border-white/30">
                  <Upload className="h-3.5 w-3.5 text-emerald-400" />
                  {isAr ? 'استيراد JSON' : 'Import Theme'}
                  <input
                    type="file"
                    accept=".json,.questaprofile.json"
                    onChange={(e) => void handleImportTheme(e)}
                    className="hidden"
                  />
                </label>
              </div>

              <button
                type="button"
                onClick={() => {
                  onChange({ ...DEFAULT_PROFILE_CUSTOMIZATION });
                  setStatusMsg(isAr ? 'تمت إعادة التخصيص لوضع ستيم الافتراضي.' : 'Reset to Steam default.');
                }}
                className="pressable flex w-full items-center justify-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 py-2 text-[11px] font-bold text-rose-200 hover:bg-rose-500/20"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {isAr ? 'إعادة تعيين لوضع Steam الافتراضي' : 'Reset to Steam Default'}
              </button>
            </div>
          </>
        )}

        {statusMsg && (
          <p className="rounded-xl border border-white/10 bg-black/50 px-3 py-2 text-[11px] text-amber-200">
            {statusMsg}
          </p>
        )}
      </div>

      {/* Footer Save Bar */}
      <div className="flex items-center justify-between gap-2 border-t border-white/[0.08] bg-black/50 px-4 py-3">
        <button
          type="button"
          onClick={onClose}
          className="rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-[11px] font-bold text-slate-300 hover:text-white"
        >
          {isAr ? 'إغلاق' : 'Close'}
        </button>
        <button
          type="button"
          onClick={() => {
            onSave(config);
            setStatusMsg(isAr ? 'تم حفظ التخصيص في قاعدة البيانات!' : 'Saved to database!');
          }}
          className="pressable inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-[11px] font-black"
          style={{
            backgroundColor: 'var(--khatma-accent)',
            color: 'var(--khatma-accent-fg)',
          }}
        >
          <Save className="h-3.5 w-3.5" />
          {isAr ? 'حفظ التخصيص' : 'Save Changes'}
        </button>
      </div>
    </motion.aside>
  );
};

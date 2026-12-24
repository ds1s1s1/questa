import React, { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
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
import { motion } from 'motion/react';
import {
  CheckCircle2,
  ExternalLink,
  GripVertical,
  LayoutGrid,
  List,
  LogIn,
  LogOut,
  Share2,
  Trophy,
} from 'lucide-react';
import {
  applyScheduleOrder,
  buildPlayHeatmap,
  calculateSchedule,
  computeProfileStats,
  DEFAULT_BUDGET,
  formatDisplayDate,
  getBackloggdProfileUrl,
  getProgressPercent,
  getRemainingHours,
  type GameItem,
  type UserProfile,
} from '@khatma/shared';
import {
  findPublicUidByUsername,
  isFirebaseWebConfigured,
  signInWebGoogle,
  signOutWeb,
  subscribeAuth,
  subscribeUserSync,
  updateWebGame,
} from './firebaseClient.js';
import { QuestaLogo, RankInsignia } from './components/BrandMark.js';

const DEMO_PROFILE: UserProfile = {
  uid: 'demo',
  username: 'player1',
  displayName: 'اللاعب الأول (معاينة)',
  avatarUrl: '',
  bannerUrl: '',
  bio: 'أرتب مكتبة Steam وأختم الألعاب بالترتيب — أي تعديل هنا يتزامن مع تطبيق Electron.',
  themeAccent: '#22d3ee',
  steamId: '76561198000000000',
  backloggdUsername: 'player1',
  isPublic: true,
  showcaseAppIds: [367520, 814380],
  stats: {
    completedCount: 1,
    totalHoursLogged: 65,
    xp: 475,
    rankTitleAr: 'مغامر صاعد',
    rankTitleEn: 'Quest Seeker',
    streakDays: 3,
  },
  updatedAt: '2026-11-28T00:00:00Z',
};

const DEMO_GAMES: GameItem[] = [
  {
    id: 'steam-367520',
    appId: 367520,
    title: 'Hollow Knight',
    status: 'playing',
    order: 1,
    playtimeMinutes: 1380,
    estimatedHours: 27,
    completionStyle: 'main',
    genres: ['Metroidvania'],
    tags: [],
    coverUrl: 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/367520/library_600x900.jpg',
    isInstalled: true,
    sizeOnDiskBytes: 0,
    whereLeftOff: 'وقفت عند City of Tears',
    source: 'steam_api',
    updatedAt: '2026-11-28T00:00:00Z',
  },
  {
    id: 'steam-620',
    appId: 620,
    title: 'Portal 2',
    status: 'up_next',
    order: 2,
    playtimeMinutes: 120,
    estimatedHours: 8.5,
    completionStyle: 'main',
    genres: ['Puzzle'],
    tags: [],
    coverUrl: 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/620/library_600x900.jpg',
    isInstalled: false,
    sizeOnDiskBytes: 0,
    whereLeftOff: '',
    source: 'steam_api',
    updatedAt: '2026-11-28T00:00:00Z',
  },
  {
    id: 'steam-814380',
    appId: 814380,
    title: 'Sekiro: Shadows Die Twice',
    status: 'completed',
    order: 3,
    playtimeMinutes: 2100,
    estimatedHours: 32,
    completionStyle: 'main',
    genres: ['Action'],
    tags: [],
    coverUrl: 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/814380/library_600x900.jpg',
    isInstalled: true,
    sizeOnDiskBytes: 0,
    whereLeftOff: '',
    rating: 10,
    memoryNote: 'أفضل مواجهة زعيم!',
    completedAt: '2026-11-20T21:00:00Z',
    source: 'steam_api',
    updatedAt: '2026-11-20T21:00:00Z',
  },
];

const SortableWebRow: React.FC<{
  game: GameItem;
  rank: number;
  eta?: string;
  canEdit: boolean;
  onComplete: (g: GameItem) => void;
}> = ({ game, rank, eta, canEdit, onComplete }) => {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({
    id: game.id,
    disabled: !canEdit,
  });
  const style = { transform: CSS.Transform.toString(transform), transition };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className="khatma-glass flex flex-wrap items-center justify-between gap-3 rounded-2xl p-3 transition hover:border-cyan-400/35"
    >
      <div className="flex items-center gap-3">
        {canEdit && (
          <button
            type="button"
            {...attributes}
            {...listeners}
            className="cursor-grab touch-none p-1 text-slate-400 hover:text-white"
            aria-label={`ترتيب ${game.title}`}
          >
            <GripVertical className="h-4 w-4" />
          </button>
        )}
        <span className="w-8 text-center text-xs font-black text-cyan-400 tabular-nums">#{rank}</span>
        <img
          src={game.coverUrl || undefined}
          alt=""
          className="h-14 w-10 rounded-lg bg-slate-800 object-cover"
        />
        <div>
          <h4 className="text-sm font-bold text-white">{game.title}</h4>
          <p className="text-xs text-slate-400 tabular-nums">
            {getProgressPercent(game)}% • متبقي {getRemainingHours(game)}س
            {eta ? ` • تنتهي ${formatDisplayDate(eta, 'ar')}` : ''}
          </p>
        </div>
      </div>

      {canEdit && (
        <button
          type="button"
          onClick={() => onComplete(game)}
          className="inline-flex items-center gap-1 rounded-xl bg-amber-400/90 px-3 py-1.5 text-xs font-extrabold text-slate-950"
        >
          <CheckCircle2 className="h-3.5 w-3.5" />
          ختمتها
        </button>
      )}
    </div>
  );
};

/** The name in an address such as #/@player1 */
function usernameFromHash(hash: string): string | null {
  const raw = hash.match(/\/@([^/?#]+)/)?.[1];
  if (!raw) return null;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

const watchHash = (onChange: () => void) => {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
};

export const App: React.FC = () => {
  const [viewMode, setViewMode] = useState<'public' | 'dashboard'>('public');
  const [layoutMode, setLayoutMode] = useState<'list' | 'grid'>('list');
  const [authUid, setAuthUid] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserProfile>(DEMO_PROFILE);
  const [games, setGames] = useState<GameItem[]>(DEMO_GAMES);
  const [copiedLink, setCopiedLink] = useState(false);
  const [shownUid, setShownUid] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const username = usernameFromHash(useSyncExternalStore(watchHash, () => window.location.hash));

  const showError = (err: unknown) => {
    console.error(err);
    setNotice('صار خطأ في الاتصال بالسحابة. تأكد من الإنترنت وجرّب مرة ثانية.');
  };

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  useEffect(() => {
    return subscribeAuth((user) => {
      setAuthUid(user?.uid ?? null);
    });
  }, []);

  useEffect(() => {
    if (!isFirebaseWebConfigured) return;
    let cancelled = false;
    let unsub = () => {};
    // Signing out or opening another profile must not leave the previous one on the page
    setProfile(DEMO_PROFILE);
    setGames(DEMO_GAMES);
    setShownUid(null);
    setNotice('');
    const load = async () => {
      const uid = username ? await findPublicUidByUsername(username) : authUid;
      if (cancelled) return;
      if (username && !uid) setNotice(`ما لقينا بروفايل عام باسم @${username}. اللي تشوفه تحت مثال.`);
      if (!uid) return;
      setShownUid(uid);
      unsub = subscribeUserSync(
        uid,
        (p, g) => {
          if (p) setProfile(p);
          if (g) setGames(g);
        },
        showError
      );
    };
    load().catch(showError);
    return () => {
      cancelled = true;
      unsub();
    };
  }, [authUid, username]);

  const schedule = useMemo(() => calculateSchedule(games, DEFAULT_BUDGET), [games]);
  const stats = useMemo(() => computeProfileStats(games, []), [games]);
  const heatmap = useMemo(() => buildPlayHeatmap([], games), [games]);
  const completed = useMemo(() => games.filter((g) => g.status === 'completed'), [games]);

  const canEdit =
    viewMode === 'dashboard' && (!isFirebaseWebConfigured || (authUid !== null && shownUid === authUid));

  const saveGames = async (next: GameItem[]) => {
    const changed = next.filter((g) => !games.includes(g));
    setGames(next);
    if (!authUid) return;
    try {
      await Promise.all(changed.map((g) => updateWebGame(authUid, g)));
    } catch (err) {
      showError(err);
    }
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const activeGames = schedule.map((s) => s.game);
    const oldIdx = activeGames.findIndex((g) => g.id === active.id);
    const newIdx = activeGames.findIndex((g) => g.id === over.id);
    if (oldIdx === -1 || newIdx === -1) return;

    await saveGames(applyScheduleOrder(games, arrayMove(activeGames, oldIdx, newIdx)));
  };

  return (
    <div className="khatma-ambient-bg min-h-screen bg-[#0a0b0f] text-slate-100">
      <header className="sticky top-0 z-30 border-b border-white/[0.07] bg-[#0a0b0f]/95 px-4 py-3 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <QuestaLogo className="h-9 w-9" />
            <div>
              <span className="font-display text-base font-black text-white">كويستا ويب • Questa</span>
              <p className="text-[11px] text-slate-400">بروفايل عام + مزامنة لحظية مع Electron</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                ['public', 'البروفايل العام'],
                ['dashboard', 'لوحة التعديل والمزامنة'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setViewMode(k)}
                className={`relative rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                  viewMode === k ? 'text-slate-950' : 'bg-white/[0.05] text-slate-300'
                }`}
              >
                {viewMode === k && (
                  <motion.div
                    layoutId="webModePill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-xl bg-cyan-400"
                  />
                )}
                <span className="relative z-10">{label}</span>
              </button>
            ))}

            {isFirebaseWebConfigured &&
              (authUid ? (
                <button
                  type="button"
                  onClick={() => void signOutWeb().catch(showError)}
                  className="inline-flex items-center gap-1 rounded-xl border border-white/10 px-3 py-1.5 text-xs text-slate-300"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  خروج
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    void signInWebGoogle().catch((err) => {
                      // Closing the Google window is a choice, not an error
                      if (!/popup-closed|cancelled-popup/.test(String(err?.code))) showError(err);
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-extrabold text-slate-950"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  دخول Google
                </button>
              ))}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6">
        {!isFirebaseWebConfigured && (
          <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
            وضع المعاينة التفاعلية مفعّل — أضف متغيرات <code>VITE_FIREBASE_*</code> في <code>apps/web/.env</code> لتفعيل المزامنة الحية مع تطبيق Electron.
          </div>
        )}

        {notice && (
          <div role="status" className="rounded-2xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
            {notice}
          </div>
        )}

        {/* Public Profile Card */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="khatma-glass overflow-hidden rounded-3xl"
        >
          <div
            className="h-24 w-full bg-gradient-to-l from-cyan-950/70 via-slate-900 to-slate-950"
            style={{ borderBottom: `2px solid ${profile.themeAccent}` }}
          />
          <div className="flex flex-wrap items-center justify-between gap-4 p-6">
            <div className="flex items-center gap-4">
              {profile.avatarUrl ? (
                <img
                  src={profile.avatarUrl}
                  alt={profile.displayName}
                  className="h-16 w-16 rounded-2xl border border-white/10 object-cover"
                />
              ) : (
                <RankInsignia xp={stats.xp} className="h-16 w-16" />
              )}
              <div>
                <h1 className="text-xl font-black text-white">{profile.displayName}</h1>
                <p className="text-xs text-cyan-300 tabular-nums">
                  @{profile.username} • {stats.rankTitleAr} ({stats.xp} XP)
                </p>
                <p className="mt-1 text-xs text-slate-400">{profile.bio}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {profile.backloggdUsername && (
                <a
                  href={getBackloggdProfileUrl(profile.backloggdUsername)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-bold text-rose-200"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Backloggd
                </a>
              )}
              <button
                type="button"
                onClick={async () => {
                  const { origin, pathname } = window.location;
                  const shareUrl = `${origin}${pathname}#/@${encodeURIComponent(profile.username)}`;
                  try {
                    await navigator.clipboard.writeText(shareUrl);
                    setCopiedLink(true);
                    setTimeout(() => setCopiedLink(false), 2000);
                  } catch {
                    setNotice(`انسخ الرابط: ${shareUrl}`);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/[0.08] px-3 py-1.5 text-xs font-bold text-white"
              >
                <Share2 className="h-3.5 w-3.5 text-cyan-400" />
                {copiedLink ? 'تم نسخ الرابط ✓' : 'مشاركة البروفايل'}
              </button>
            </div>
          </div>
        </motion.section>

        {/* Ranked Completion Queue */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-extrabold text-white">
              جدول التختيم المرتب ({schedule.length})
            </h2>
            <div className="flex rounded-xl border border-white/10 bg-slate-950 p-0.5">
              <button
                type="button"
                onClick={() => setLayoutMode('list')}
                aria-label="قائمة"
                className={`rounded-lg p-1.5 ${layoutMode === 'list' ? 'bg-cyan-400 text-slate-950' : 'text-slate-400'}`}
              >
                <List className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setLayoutMode('grid')}
                aria-label="شبكة"
                className={`rounded-lg p-1.5 ${layoutMode === 'grid' ? 'bg-cyan-400 text-slate-950' : 'text-slate-400'}`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {layoutMode === 'grid' ? (
            <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3">
              {schedule.map((entry) => (
                <div key={entry.game.id} className="khatma-glass overflow-hidden rounded-2xl">
                  <div className="relative h-48 bg-slate-900">
                    <img
                      src={entry.game.coverUrl || undefined}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                    <span className="absolute top-2 right-2 rounded-lg bg-slate-950/90 px-2 py-0.5 text-xs font-black text-cyan-300 tabular-nums">
                      #{entry.rank}
                    </span>
                  </div>
                  <div className="p-3.5">
                    <h4 className="truncate text-sm font-bold text-white">{entry.game.title}</h4>
                    <p className="mt-1 text-xs text-slate-400 tabular-nums">
                      {entry.progressPercent}% • تنتهي {formatDisplayDate(entry.projectedEndDate, 'ar')}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
              <SortableContext
                items={schedule.map((s) => s.game.id)}
                strategy={verticalListSortingStrategy}
              >
                <div className="space-y-2">
                  {schedule.map((entry) => (
                    <SortableWebRow
                      key={entry.game.id}
                      game={entry.game}
                      rank={entry.rank}
                      eta={entry.projectedEndDate}
                      canEdit={canEdit}
                      onComplete={async (g) => {
                        const updated: GameItem = {
                          ...g,
                          status: 'completed',
                          completedAt: new Date().toISOString(),
                          updatedAt: new Date().toISOString(),
                        };
                        await saveGames(games.map((x) => (x.id === g.id ? updated : x)));
                      }}
                    />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          )}
        </section>

        {/* Hall of Fame + Heatmap */}
        <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="khatma-glass rounded-3xl p-5">
            <div className="mb-3 flex items-center gap-2">
              <Trophy className="h-5 w-5 text-amber-400" />
              <h3 className="text-sm font-extrabold text-white">
                أحدث التختيمات ({completed.length})
              </h3>
            </div>
            <div className="space-y-2">
              {completed.map((g) => (
                <div
                  key={g.id}
                  className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-black/35 p-3 text-xs"
                >
                  <div>
                    <p className="font-bold text-white">{g.title}</p>
                    {g.memoryNote && <p className="text-slate-400">“{g.memoryNote}”</p>}
                  </div>
                  {g.rating && <span className="font-black text-amber-300 tabular-nums">{g.rating}/10</span>}
                </div>
              ))}
            </div>
          </div>

          <div className="khatma-glass rounded-3xl p-5">
            <h3 className="mb-3 text-sm font-extrabold text-white">خريطة النشاط السنوية</h3>
            <div className="grid grid-flow-col grid-rows-7 gap-1 overflow-x-auto pb-2">
              {heatmap.map((d) => (
                <div
                  key={d.date}
                  className={`h-2.5 w-2.5 rounded-[2px] ${
                    d.level === 4
                      ? 'bg-amber-400'
                      : d.level >= 2
                        ? 'bg-cyan-500'
                        : d.level === 1
                          ? 'bg-cyan-900'
                          : 'bg-slate-800'
                  }`}
                />
              ))}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
};

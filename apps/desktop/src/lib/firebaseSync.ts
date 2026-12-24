import { deleteApp, initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { getAuth, signInAnonymously, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  onSnapshot,
  setDoc,
  Timestamp,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import {
  computeTasteMatch,
  type FirebaseWebConfig,
  type FriendSummary,
  type GameItem,
  type PlaySession,
  type Season,
  type UserProfile,
} from '@khatma/shared';
import { gamesForCloud, webUrl } from './cloudMerge.js';

let appInstance: FirebaseApp | null = null;
let dbInstance: Firestore | null = null;

export function ensureFirebase(config?: FirebaseWebConfig): Firestore | null {
  if (!config?.apiKey || !config.projectId || !config.appId) return null;
  if (appInstance && appInstance.options.apiKey !== config.apiKey) {
    void deleteApp(appInstance);
    appInstance = null;
  }
  if (!appInstance) {
    const existing = getApps().find((a) => a.name === 'khatma-sync');
    appInstance = existing ?? initializeApp(config, 'khatma-sync');
    dbInstance = getFirestore(appInstance);
  }
  return dbInstance;
}

/** Google sign-in is not offered: Firebase refuses it from any page that is not http(s), such as questa-app:// */
export async function signInFirebase(config: FirebaseWebConfig): Promise<User | null> {
  ensureFirebase(config);
  if (!appInstance) return null;
  const res = await signInAnonymously(getAuth(appInstance));
  return res.user;
}

export async function getCurrentFirebaseUser(config?: FirebaseWebConfig): Promise<User | null> {
  if (!config) return null;
  ensureFirebase(config);
  if (!appInstance) return null;
  const auth = getAuth(appInstance);
  // The saved session is read from disk after start; without waiting it always looks signed out
  await auth.authStateReady();
  return auth.currentUser;
}

function toTimestamp(iso?: string): Timestamp {
  const d = iso ? new Date(iso) : new Date();
  return Timestamp.fromDate(Number.isNaN(d.getTime()) ? new Date() : d);
}

function fromTimestamp(val: unknown): string {
  if (val && typeof val === 'object' && 'toDate' in val) {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

/**
 * Pushes local profile, queue, seasons, and public Steam index to Firestore,
 * strictly matching the allowlists in firebase/firestore.rules.
 */
export async function pushToFirestore(
  config: FirebaseWebConfig,
  uid: string,
  profile: UserProfile,
  games: GameItem[],
  seasons: Season[]
): Promise<void> {
  const db = ensureFirebase(config);
  if (!db) throw new Error('Firebase is not configured');

  const completedGames = games.filter((g) => g.status === 'completed');
  const playingGames = games.filter((g) => g.status === 'playing');
  const upNextGames = games.filter((g) => g.status === 'up_next');
  const sideGames = games.filter((g) => g.status === 'side');
  const onHoldGames = games.filter((g) => g.status === 'on_hold');
  const droppedGames = games.filter((g) => g.status === 'dropped');
  const totalMinutes = games.reduce((s, g) => s + Math.max(0, g.playtimeMinutes), 0);

  const profileDoc = {
    uid,
    username: (profile.username || 'player').slice(0, 32),
    displayName: (profile.displayName || 'Player').slice(0, 64),
    avatarUrl: webUrl(profile.avatarUrl),
    bannerUrl: webUrl(profile.bannerUrl),
    bio: (profile.bio || '').slice(0, 300),
    themeAccent: (profile.themeAccent || '#22d3ee').slice(0, 32),
    steamId: (profile.steamId || '').slice(0, 17),
    backloggdUsername: (profile.backloggdUsername || '').slice(0, 32),
    isPublic: Boolean(profile.isPublic),
    showcaseAppIds: (profile.showcaseAppIds || []).slice(0, 12),
    stats: {
      totalGames: games.length,
      completedCount: completedGames.length,
      playingCount: playingGames.length,
      upNextCount: upNextGames.length,
      sideCount: sideGames.length,
      onHoldCount: onHoldGames.length,
      droppedCount: droppedGames.length,
      totalHours: Math.round(totalMinutes / 60),
      totalPlaytimeMinutes: totalMinutes,
      currentStreak: profile.stats.streakDays,
    },
    updatedAt: toTimestamp(profile.updatedAt),
  };

  await setDoc(doc(db, 'profiles', uid), profileDoc);

  const steamIndexRef = /^\d{17}$/.test(profile.steamId) ? doc(db, 'steamIndex', profile.steamId) : null;
  if (steamIndexRef && !profile.isPublic) {
    // Every signed-in user can read this index, so a private profile must not be in it
    if ((await getDoc(steamIndexRef)).data()?.uid === uid) await deleteDoc(steamIndexRef);
  } else if (steamIndexRef) {
    const nowPlaying = playingGames[0] ?? upNextGames[0];
    await setDoc(steamIndexRef, {
      uid,
      username: profileDoc.username,
      displayName: profileDoc.displayName,
      avatarUrl: profileDoc.avatarUrl,
      steamId: profile.steamId,
      nowPlayingAppId: nowPlaying?.appId ?? null,
      nowPlayingTitle: nowPlaying?.title.slice(0, 200) ?? null,
      recentCompletions: gamesForCloud(completedGames).slice(0, 10).map((g) => ({
        appId: g.appId ?? 0,
        title: g.title.slice(0, 200),
        completedAt: toTimestamp(g.completedAt),
        playtimeMinutes: Math.max(0, g.playtimeMinutes),
      })),
      libraryAppIds: games
        .map((g) => g.appId)
        .filter((id): id is number => Boolean(id))
        .slice(0, 1500),
      updatedAt: Timestamp.now(),
    });
  }

  const queue = collection(db, 'users', uid, 'queue');
  const cloudGames = gamesForCloud(games);
  const keep = new Set(cloudGames.map((g) => g.id));
  const stale = (await getDocs(queue)).docs.filter((d) => !keep.has(d.id));
  // Firestore takes at most 500 writes at once
  for (let i = 0; i < stale.length; i += 400) {
    const removal = writeBatch(db);
    stale.slice(i, i + 400).forEach((d) => removal.delete(d.ref));
    await removal.commit();
  }

  const batch = writeBatch(db);
  for (const g of cloudGames) {
    batch.set(doc(db, 'users', uid, 'queue', g.id), {
      id: g.id.slice(0, 128),
      ...(g.appId ? { appId: g.appId } : {}),
      title: g.title.slice(0, 200),
      status: g.status,
      order: Math.max(0, g.order),
      playtimeMinutes: Math.max(0, g.playtimeMinutes),
      estimatedHours: Math.min(2000, Math.max(0, g.estimatedHours)),
      rating: g.rating ?? null,
      note: (g.whereLeftOff || g.memoryNote || '').slice(0, 500) || null,
      coverUrl: webUrl(g.coverUrl),
      headerUrl: webUrl(g.heroUrl),
      seasonId: g.seasonId ?? null,
      tags: (g.tags || []).slice(0, 20).map((t) => t.slice(0, 32)),
      ...(g.completedAt ? { completedAt: toTimestamp(g.completedAt) } : {}),
      updatedAt: toTimestamp(g.updatedAt),
    });
  }

  for (const s of seasons.slice(0, 50)) {
    batch.set(doc(db, 'users', uid, 'seasons', s.id), {
      id: s.id.slice(0, 128),
      name: s.name.slice(0, 80),
      description: (s.description || '').slice(0, 300),
      gameIds: s.gameIds.slice(0, 200),
      color: (s.color || '#22d3ee').slice(0, 32),
      createdAt: toTimestamp(s.createdAt),
      updatedAt: toTimestamp(s.updatedAt),
    });
  }

  await batch.commit();
}

export function subscribeTwoWaySync(
  config: FirebaseWebConfig,
  uid: string,
  onRemoteUpdate: (update: {
    profile?: Partial<UserProfile>;
    games?: Array<Partial<GameItem> & { id: string }>;
  }) => void,
  onError: (err: unknown) => void
): () => void {
  const db = ensureFirebase(config);
  if (!db) return () => {};

  const unsubProfile = onSnapshot(doc(db, 'profiles', uid), (snap) => {
    if (!snap.exists()) return;
    const d = snap.data();
    onRemoteUpdate({
      profile: {
        uid,
        username: d.username,
        displayName: d.displayName,
        avatarUrl: d.avatarUrl ?? '',
        bannerUrl: d.bannerUrl ?? '',
        bio: d.bio ?? '',
        themeAccent: d.themeAccent ?? '#22d3ee',
        steamId: d.steamId ?? '',
        backloggdUsername: d.backloggdUsername ?? '',
        isPublic: Boolean(d.isPublic),
        showcaseAppIds: Array.isArray(d.showcaseAppIds) ? d.showcaseAppIds : [],
        updatedAt: fromTimestamp(d.updatedAt),
      },
    });
  }, onError);

  const unsubQueue = onSnapshot(collection(db, 'users', uid, 'queue'), (snap) => {
    if (snap.empty) return;
    const remoteGames: Array<Partial<GameItem> & { id: string }> = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      remoteGames.push({
        id: docSnap.id,
        appId: d.appId,
        title: d.title,
        status: d.status,
        order: d.order,
        playtimeMinutes: d.playtimeMinutes,
        estimatedHours: d.estimatedHours,
        rating: d.rating ?? undefined,
        whereLeftOff: d.note ?? '',
        coverUrl: d.coverUrl ?? '',
        heroUrl: d.headerUrl ?? '',
        seasonId: d.seasonId ?? undefined,
        completedAt: d.completedAt ? fromTimestamp(d.completedAt) : undefined,
        updatedAt: fromTimestamp(d.updatedAt),
      });
    });
    onRemoteUpdate({ games: remoteGames });
  }, onError);

  return () => {
    unsubProfile();
    unsubQueue();
  };
}

export async function matchSteamFriendsWithApp(
  config: FirebaseWebConfig,
  steamFriends: Array<{ steamid: string; personaname: string; avatarfull: string }>,
  myGames: GameItem[]
): Promise<FriendSummary[]> {
  const db = ensureFirebase(config);
  if (!db) return [];

  const matched: FriendSummary[] = [];
  const found = await Promise.all(
    steamFriends.map(async (friend) => ({
      friend,
      snap: await getDoc(doc(db, 'steamIndex', friend.steamid)),
    }))
  );
  for (const { friend, snap } of found) {
    if (!snap.exists()) continue;
    const d = snap.data();
    const libIds = Array.isArray(d.libraryAppIds) ? (d.libraryAppIds as number[]) : [];
    const completions = Array.isArray(d.recentCompletions)
      ? d.recentCompletions.map((c: Record<string, unknown>) => ({
          appId: Number(c.appId || 0) || undefined,
          title: String(c.title ?? ''),
          completedAt: fromTimestamp(c.completedAt),
        }))
      : [];

    const taste = computeTasteMatch(myGames, libIds, completions);
    matched.push({
      uid: String(d.uid),
      steamId: friend.steamid,
      username: String(d.username || friend.personaname),
      displayName: String(d.displayName || friend.personaname),
      avatarUrl: String(d.avatarUrl || friend.avatarfull || ''),
      nowPlayingAppId: d.nowPlayingAppId ? Number(d.nowPlayingAppId) : undefined,
      nowPlayingTitle: d.nowPlayingTitle ? String(d.nowPlayingTitle) : undefined,
      recentCompletions: completions,
      libraryAppIds: libIds,
      tasteMatchPercent: taste.tasteMatchPercent,
      sharedAppIds: taste.sharedAppIds,
      isAppUser: true,
    });
  }

  return matched.sort((a, b) => b.tasteMatchPercent - a.tasteMatchPercent);
}

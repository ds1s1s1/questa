import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  query,
  setDoc,
  Timestamp,
  where,
  type Firestore,
} from 'firebase/firestore';
import type { GameItem, UserProfile } from '@khatma/shared';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY ?? '',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ?? '',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID ?? '',
  appId: import.meta.env.VITE_FIREBASE_APP_ID ?? '',
};

export const isFirebaseWebConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId
);

let app: FirebaseApp | null = null;
let db: Firestore | null = null;

function ensureWebDb(): Firestore | null {
  if (!isFirebaseWebConfigured) return null;
  if (!app) {
    app = getApps().find((a) => a.name === 'khatma-web') ?? initializeApp(firebaseConfig, 'khatma-web');
    db = getFirestore(app);
  }
  return db;
}

export function subscribeAuth(cb: (user: User | null) => void): () => void {
  if (!ensureWebDb() || !app) {
    cb(null);
    return () => {};
  }
  return onAuthStateChanged(getAuth(app), cb);
}

export async function signInWebGoogle(): Promise<User | null> {
  if (!ensureWebDb() || !app) return null;
  const res = await signInWithPopup(getAuth(app), new GoogleAuthProvider());
  return res.user;
}

export async function signOutWeb(): Promise<void> {
  if (!app) return;
  await signOut(getAuth(app));
}

export async function findPublicUidByUsername(username: string): Promise<string | null> {
  const firestore = ensureWebDb();
  if (!firestore) return null;
  const q = query(
    collection(firestore, 'profiles'),
    where('username', '==', username),
    where('isPublic', '==', true),
    limit(1)
  );
  const snap = await getDocs(q);
  if (snap.empty) return null;
  return snap.docs[0].id;
}

export function subscribeUserSync(
  uid: string,
  onData: (profile: UserProfile | null, games: GameItem[] | null) => void,
  onError: (err: unknown) => void
): () => void {
  const firestore = ensureWebDb();
  if (!firestore) return () => {};

  let latestProfile: UserProfile | null = null;
  let latestGames: GameItem[] | null = null;

  const unsubP = onSnapshot(doc(firestore, 'profiles', uid), (snap) => {
    if (snap.exists()) {
      const d = snap.data();
      latestProfile = {
        uid,
        username: d.username ?? 'player',
        displayName: d.displayName ?? 'Player',
        avatarUrl: d.avatarUrl ?? '',
        bannerUrl: d.bannerUrl ?? '',
        bio: d.bio ?? '',
        themeAccent: d.themeAccent ?? '#22d3ee',
        steamId: d.steamId ?? '',
        backloggdUsername: d.backloggdUsername ?? '',
        isPublic: Boolean(d.isPublic),
        showcaseAppIds: Array.isArray(d.showcaseAppIds) ? d.showcaseAppIds : [],
        stats: {
          completedCount: d.stats?.completedCount ?? 0,
          totalHoursLogged: d.stats?.totalHours ?? 0,
          xp: 0,
          rankTitleAr: 'لاعب ختمة',
          rankTitleEn: 'Khatma Player',
          streakDays: d.stats?.currentStreak ?? 0,
        },
        updatedAt: new Date().toISOString(),
      };
    }
    onData(latestProfile, latestGames);
  }, onError);

  const unsubQ = onSnapshot(collection(firestore, 'users', uid, 'queue'), (snap) => {
    const list: GameItem[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      list.push({
        id: docSnap.id,
        appId: d.appId,
        title: d.title,
        status: d.status,
        order: d.order ?? 1,
        playtimeMinutes: d.playtimeMinutes ?? 0,
        estimatedHours: d.estimatedHours ?? 12,
        completionStyle: 'main',
        genres: ['Steam'],
        tags: Array.isArray(d.tags) ? d.tags : [],
        coverUrl: d.coverUrl ?? '',
        heroUrl: d.headerUrl ?? '',
        isInstalled: false,
        sizeOnDiskBytes: 0,
        whereLeftOff: d.note ?? '',
        memoryNote: d.status === 'completed' ? (d.note ?? undefined) : undefined,
        completedAt: d.completedAt?.toDate?.().toISOString(),
        rating: d.rating ?? undefined,
        source: 'steam_api',
        updatedAt: new Date().toISOString(),
      });
    });
    latestGames = list.sort((a, b) => a.order - b.order);
    onData(latestProfile, latestGames);
  }, onError);

  return () => {
    unsubP();
    unsubQ();
  };
}

export async function updateWebGame(uid: string, game: GameItem): Promise<void> {
  const firestore = ensureWebDb();
  if (!firestore) return;
  // merge: the desktop app stores fields here that this page does not know
  await setDoc(doc(firestore, 'users', uid, 'queue', game.id), {
    id: game.id,
    ...(game.appId ? { appId: game.appId } : {}),
    title: game.title.slice(0, 200),
    status: game.status,
    order: Math.max(0, game.order),
    playtimeMinutes: Math.max(0, game.playtimeMinutes),
    estimatedHours: Math.min(2000, Math.max(0, game.estimatedHours)),
    rating: game.rating ?? null,
    note: (game.whereLeftOff || game.memoryNote || '').slice(0, 500) || null,
    coverUrl: (game.coverUrl || '').slice(0, 512),
    headerUrl: (game.heroUrl || '').slice(0, 512),
    ...(game.completedAt ? { completedAt: Timestamp.fromDate(new Date(game.completedAt)) } : {}),
    updatedAt: Timestamp.now(),
  }, { merge: true });
}

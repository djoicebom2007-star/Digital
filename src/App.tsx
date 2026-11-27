import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  increment,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  BadgeCheck,
  Bell,
  BellRing,
  ChevronDown,
  ChevronUp,
  Church as ChurchIcon,
  Clock,
  Compass,
  Film,
  Hash,
  HeartHandshake,
  LogIn,
  LogOut,
  Megaphone,
  Moon,
  PlusSquare,
  Radio,
  Repeat2,
  Search,
  ShieldCheck,
  Sun,
  Trash2,
  User as UserIcon,
  X,
} from 'lucide-react';
import { AdminDashboard } from './components/AdminDashboard';
import { AudioSeriesModal } from './components/AudioSeriesModal';
import { AuthModal } from './components/AuthModal';
import { ChurchesDirectory } from './components/ChurchesDirectory';
import { CommentsDrawer } from './components/CommentsDrawer';
import { DuetModal } from './components/DuetModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { InboxPanel } from './components/InboxPanel';
import { ActiveBroadcastConfig, LiveRoom } from './components/LiveRoom';
import { PrayerCorner } from './components/PrayerCorner';
import { PublishStudio } from './components/PublishStudio';
import { ReminderModal } from './components/ReminderModal';
import { VideoCard } from './components/VideoCard';
import {
  DEFAULT_PLATFORM_SETTINGS,
  PLATFORM_OWNER_EMAIL,
  SEED_ACTIVITIES,
  SEED_CHURCHES,
  SEED_VIDEOS,
  TRENDING_HASHTAGS,
} from './data/seedCatalog';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  signOutAccount,
  testFirestoreConnection,
} from './firebase';
import {
  ActivityItem,
  AnonymousPrayerRequest,
  Church,
  ChurchVideo,
  LiveStream,
  PlatformSettings,
  PrayerStatus,
  VideoReminder,
} from './types';

type MainView = 'feed' | 'live' | 'churches' | 'publish' | 'prayer' | 'inbox' | 'admin' | 'profile';
type FeedFilter = 'para-ti' | 'a-seguir' | 'completos' | 'curtos';
type ThemeMode = 'dark' | 'light';

const VIEW_TITLES: Record<MainView, string> = {
  feed: 'Para Ti',
  live: 'Em Direto',
  churches: 'Igrejas e Comunidades',
  publish: 'Publicar / Live',
  prayer: 'Canto de Oração',
  inbox: 'Atividade',
  admin: 'Gestão da Plataforma',
  profile: 'Perfil e Guardados',
};

function matchesChurchQuery(church: Church, q: string): boolean {
  return (
    church.name.toLowerCase().includes(q) ||
    church.city.toLowerCase().includes(q) ||
    church.denomination.toLowerCase().includes(q) ||
    church.handle.toLowerCase().includes(q)
  );
}

function matchesVideoQuery(video: ChurchVideo, q: string): boolean {
  return (
    video.title.toLowerCase().includes(q) ||
    video.churchName.toLowerCase().includes(q) ||
    video.category.toLowerCase().includes(q) ||
    video.audioTitle.toLowerCase().includes(q) ||
    Boolean(video.hashtags?.some((tag) => tag.toLowerCase().includes(q)))
  );
}

function AppShell() {
  const feedContainerRef = useRef<HTMLDivElement | null>(null);
  const globalSearchRef = useRef<HTMLDivElement | null>(null);
  const globalSearchInputRef = useRef<HTMLInputElement | null>(null);
  const pendingScrollVideoIdRef = useRef<string | null>(null);

  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      return localStorage.getItem('altar_theme') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authReason, setAuthReason] = useState<string | undefined>(undefined);

  const [mainView, setMainView] = useState<MainView>('feed');
  const [feedFilter, setFeedFilter] = useState<FeedFilter>('para-ti');
  const [activeHashtag, setActiveHashtag] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [autoAdvance, setAutoAdvance] = useState(false);

  const [firestoreChurches, setFirestoreChurches] = useState<Church[]>([]);
  const [firestoreVideos, setFirestoreVideos] = useState<ChurchVideo[]>([]);
  const [seedVideosState, setSeedVideosState] = useState<ChurchVideo[]>(SEED_VIDEOS);
  const [seedChurchesState, setSeedChurchesState] = useState<Church[]>(SEED_CHURCHES);
  const [liveRooms, setLiveRooms] = useState<LiveStream[]>([]);
  const [platformSettings, setPlatformSettings] = useState<PlatformSettings>(
    DEFAULT_PLATFORM_SETTINGS,
  );
  const [announcementDismissed, setAnnouncementDismissed] = useState(false);
  const [activities, setActivities] = useState<ActivityItem[]>(SEED_ACTIVITIES);
  const [firestorePrayerMap, setFirestorePrayerMap] = useState<
    Record<string, AnonymousPrayerRequest[]>
  >({});
  const [seedPrayerRequests, setSeedPrayerRequests] = useState<AnonymousPrayerRequest[]>([]);

  const [likedVideoIds, setLikedVideoIds] = useState<Set<string>>(new Set());
  const [savedVideoIds, setSavedVideoIds] = useState<Set<string>>(new Set());
  const [repostedVideoIds, setRepostedVideoIds] = useState<Set<string>>(new Set());
  const [followedChurchIds, setFollowedChurchIds] = useState<Set<string>>(new Set());
  const [selectedUserChurchId, setSelectedUserChurchId] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState(true);
  const [activeVideoIndex, setActiveVideoIndex] = useState(0);

  const [commentsVideo, setCommentsVideo] = useState<ChurchVideo | null>(null);
  const [duetSourceVideo, setDuetSourceVideo] = useState<ChurchVideo | null>(null);
  const [reminderVideo, setReminderVideo] = useState<ChurchVideo | null>(null);
  const [reminders, setReminders] = useState<VideoReminder[]>(() => {
    try {
      const raw = localStorage.getItem('mdd_video_reminders');
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as VideoReminder[]) : [];
    } catch {
      return [];
    }
  });
  const [dueReminderAlert, setDueReminderAlert] = useState<VideoReminder | null>(null);
  const [audioModalTitle, setAudioModalTitle] = useState<string | null>(null);
  const [selectedChurchId, setSelectedChurchId] = useState<string | null>(null);
  const [selectedLiveRoomId, setSelectedLiveRoomId] = useState<string | null>(null);
  const [broadcastConfig, setBroadcastConfig] = useState<ActiveBroadcastConfig | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('altar_theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3000);
  }, []);

  const pushActivity = useCallback((item: Omit<ActivityItem, 'id' | 'timeLabel'>) => {
    setActivities((prev) => [
      {
        ...item,
        id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timeLabel: 'agora',
        unread: true,
      },
      ...prev,
    ]);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('mdd_video_reminders', JSON.stringify(reminders));
    } catch {
      // ignore storage errors
    }
  }, [reminders]);

  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowTick(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const due = reminders.filter((r) => !r.notified && r.remindAtMs <= nowTick);
    if (due.length === 0) return;

    const dueIds = new Set(due.map((d) => d.id));
    setReminders((prev) => prev.map((r) => (dueIds.has(r.id) ? { ...r, notified: true } : r)));
    setDueReminderAlert(due[due.length - 1]);

    due.forEach((item) => {
      pushActivity({
        type: 'reminder',
        actorName: item.churchName,
        text: `Lembrete de culto: "${item.videoTitle}"`,
        targetVideoId: item.videoId,
      });
      if (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'granted'
      ) {
        try {
          new Notification('Hora do Culto — Mundo Didigital Djoice', {
            body: `${item.videoTitle} (${item.churchName})`,
          });
        } catch {
          // ignore notification API constraints
        }
      }
    });
  }, [reminders, nowTick, pushActivity]);

  const fetchLiveRooms = useCallback(async () => {
    try {
      const res = await fetch('/api/live-rooms');
      if (!res.ok) return;
      const data = (await res.json()) as { rooms?: LiveStream[] };
      if (Array.isArray(data.rooms)) {
        setLiveRooms(data.rooms);
      }
    } catch {
      // ignore transient network error
    }
  }, []);

  useEffect(() => {
    testFirestoreConnection();
    fetchLiveRooms();

    const unsubAuth = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);

      if (firebaseUser) {
        try {
          const userRef = doc(db, 'users', firebaseUser.uid);
          const snap = await getDoc(userRef);
          if (!snap.exists()) {
            await setDoc(userRef, {
              uid: firebaseUser.uid,
              displayName: (firebaseUser.displayName || 'Membro').slice(0, 80),
              photoURL: (firebaseUser.photoURL || '').slice(0, 500),
              accountType: 'member',
              churchId: '',
              bio: '',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          await setDoc(
            doc(db, 'users', firebaseUser.uid, 'private', 'info'),
            {
              email: (firebaseUser.email || '').slice(0, 200),
              updatedAt: serverTimestamp(),
            },
            { merge: true },
          );
        } catch {
          // non-fatal profile sync error
        }
      } else {
        setFollowedChurchIds(new Set());
        setSelectedUserChurchId(null);
      }
    });

    return () => unsubAuth();
  }, [fetchLiveRooms]);

  useEffect(() => {
    const churchesQuery = query(
      collection(db, 'churches'),
      where('visibility', '==', 'public'),
    );
    const unsubChurches = onSnapshot(
      churchesQuery,
      (snap) => {
        setFirestoreChurches(snap.docs.map((d) => d.data() as Church));
      },
      (err) => {
        if ((err as { code?: string })?.code === 'unavailable') {
          console.warn('Firestore temporariamente indisponível ao listar igrejas.');
          return;
        }
        handleFirestoreError(err, OperationType.LIST, 'churches');
      },
    );

    const videosQuery = query(
      collection(db, 'videos'),
      where('visibility', '==', 'public'),
    );
    const unsubVideos = onSnapshot(
      videosQuery,
      (snap) => {
        setFirestoreVideos(snap.docs.map((d) => d.data() as ChurchVideo));
      },
      (err) => {
        if ((err as { code?: string })?.code === 'unavailable') {
          console.warn('Firestore temporariamente indisponível ao listar vídeos.');
          return;
        }
        handleFirestoreError(err, OperationType.LIST, 'videos');
      },
    );

    const settingsRef = doc(db, 'platformConfig', 'settings');
    const unsubSettings = onSnapshot(
      settingsRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Partial<PlatformSettings>;
          setPlatformSettings({
            announcement: data.announcement || '',
            allowMemberLive: data.allowMemberLive ?? true,
            allowChurchRegistration: data.allowChurchRegistration ?? true,
            maxUploadMb: typeof data.maxUploadMb === 'number' ? data.maxUploadMb : 500,
          });
          setAnnouncementDismissed(false);
        }
      },
      () => {
        // fallback cleanly to default platform settings
      },
    );

    return () => {
      unsubChurches();
      unsubVideos();
      unsubSettings();
    };
  }, []);

  useEffect(() => {
    if (!authReady || !user) return;
    const followsQuery = query(
      collection(db, 'follows'),
      where('followerId', '==', user.uid),
    );
    const unsub = onSnapshot(
      followsQuery,
      (snap) => {
        const ids = new Set<string>();
        snap.docs.forEach((d) => {
          const data = d.data() as { churchId?: string };
          if (data.churchId) ids.add(data.churchId);
        });
        setFollowedChurchIds(ids);
      },
      (err) => {
        if ((err as { code?: string })?.code === 'unavailable') {
          console.warn('Firestore temporariamente indisponível ao carregar seguidores.');
          return;
        }
        handleFirestoreError(err, OperationType.LIST, 'follows');
      },
    );
    return () => unsub();
  }, [authReady, user]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      fetchLiveRooms();
    }, 8000);
    return () => clearInterval(timer);
  }, [fetchLiveRooms]);

  const allChurches = useMemo(() => {
    const map = new Map<string, Church>();
    seedChurchesState.forEach((c) => map.set(c.id, c));
    firestoreChurches.forEach((c) => map.set(c.id, c));
    return Array.from(map.values());
  }, [seedChurchesState, firestoreChurches]);

  const churchById = useMemo(() => {
    const map = new Map<string, Church>();
    allChurches.forEach((c) => map.set(c.id, c));
    return map;
  }, [allChurches]);

  const allVideos = useMemo(() => {
    const map = new Map<string, ChurchVideo>();
    firestoreVideos.forEach((v) => map.set(v.id, v));
    seedVideosState.forEach((v) => {
      if (!map.has(v.id)) map.set(v.id, v);
    });
    return Array.from(map.values());
  }, [firestoreVideos, seedVideosState]);

  const visibleFeedVideos = useMemo(() => {
    let list = allVideos.filter((v) => {
      const ch = churchById.get(v.churchId);
      return ch?.status !== 'suspended';
    });

    if (feedFilter === 'a-seguir') {
      list = list.filter((v) => followedChurchIds.has(v.churchId));
    } else if (feedFilter === 'completos') {
      list = list.filter((v) => v.format === 'full');
    } else if (feedFilter === 'curtos') {
      list = list.filter((v) => v.format === 'short');
    }

    if (activeHashtag) {
      const target = activeHashtag.toLowerCase();
      list = list.filter((v) =>
        v.hashtags?.some((tag) => tag.toLowerCase() === target),
      );
    }

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter((v) => matchesVideoQuery(v, q));
    }

    return [...list].sort((a, b) => Number(Boolean(b.isFeatured)) - Number(Boolean(a.isFeatured)));
  }, [allVideos, churchById, feedFilter, followedChurchIds, activeHashtag, searchQuery]);

  const globalMatchingChurches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return allChurches.filter(
      (c) => c.status !== 'suspended' && matchesChurchQuery(c, q),
    );
  }, [allChurches, searchQuery]);

  const globalMatchingVideos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return allVideos
      .filter((v) => {
        const ch = churchById.get(v.churchId);
        return ch?.status !== 'suspended' && matchesVideoQuery(v, q);
      })
      .sort((a, b) => Number(Boolean(b.isFeatured)) - Number(Boolean(a.isFeatured)));
  }, [allVideos, churchById, searchQuery]);

  const userChurches = useMemo(() => {
    if (!user) return [];
    return allChurches.filter((c) => c.ownerId === user.uid);
  }, [allChurches, user]);

  const ownedFirestoreChurchIdsKey = useMemo(
    () =>
      userChurches
        .filter((c) => !c.isSeed)
        .map((c) => c.id)
        .sort()
        .join(','),
    [userChurches],
  );

  useEffect(() => {
    if (!authReady || !user || !user.emailVerified || !ownedFirestoreChurchIdsKey) {
      setFirestorePrayerMap({});
      return;
    }

    const churchIds = ownedFirestoreChurchIdsKey.split(',').filter(Boolean);
    const unsubs = churchIds.map((churchId) => {
      const prayerCol = collection(db, 'churches', churchId, 'prayerRequests');
      return onSnapshot(
        prayerCol,
        (snap) => {
          const items = snap.docs.map((d) => d.data() as AnonymousPrayerRequest);
          setFirestorePrayerMap((prev) => ({ ...prev, [churchId]: items }));
        },
        (err) => {
          if ((err as { code?: string })?.code === 'unavailable') {
            console.warn('Firestore temporariamente indisponível ao carregar pedidos de oração.');
            return;
          }
          handleFirestoreError(err, OperationType.LIST, `churches/${churchId}/prayerRequests`);
        },
      );
    });

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, user, ownedFirestoreChurchIdsKey]);

  const followedChurches = useMemo(
    () =>
      allChurches.filter((c) => followedChurchIds.has(c.id) && c.status !== 'suspended'),
    [allChurches, followedChurchIds],
  );

  const adminPrayerRequests = useMemo(() => {
    const ownedIds = new Set(userChurches.map((c) => c.id));
    if (ownedIds.size === 0) return [];
    const fromFirestore = Object.entries(firestorePrayerMap)
      .filter(([cid]) => ownedIds.has(cid))
      .flatMap(([, list]) => list);
    const fromSeed = seedPrayerRequests.filter((r) => ownedIds.has(r.churchId));
    const combined = [...fromFirestore, ...fromSeed];
    const toMs = (val: unknown): number => {
      if (val && typeof val === 'object' && 'toMillis' in val) {
        return (val as { toMillis: () => number }).toMillis();
      }
      if (val instanceof Date) return val.getTime();
      return 0;
    };
    return combined.sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt));
  }, [userChurches, firestorePrayerMap, seedPrayerRequests]);

  const pendingAdminPrayerCount = useMemo(
    () => adminPrayerRequests.filter((r) => r.status === 'pending').length,
    [adminPrayerRequests],
  );

  const activeUserChurch = useMemo(() => {
    if (userChurches.length === 0) return null;
    if (selectedUserChurchId) {
      const found = userChurches.find((c) => c.id === selectedUserChurchId);
      if (found) return found;
    }
    return userChurches[0];
  }, [userChurches, selectedUserChurchId]);

  const isOwner = Boolean(user?.emailVerified && user.email === PLATFORM_OWNER_EMAIL);
  const unreadActivitiesCount = useMemo(
    () => activities.filter((a) => a.unread).length,
    [activities],
  );

  useEffect(() => {
    const active = visibleFeedVideos[activeVideoIndex];
    if (!active || active.isSeed || !user) return;

    getDoc(doc(db, 'videos', active.id, 'likes', user.uid))
      .then((snap) => {
        if (snap.exists()) {
          setLikedVideoIds((prev) => new Set(prev).add(active.id));
        }
      })
      .catch(() => {});

    getDoc(doc(db, 'videos', active.id, 'saves', user.uid))
      .then((snap) => {
        if (snap.exists()) {
          setSavedVideoIds((prev) => new Set(prev).add(active.id));
        }
      })
      .catch(() => {});
  }, [activeVideoIndex, visibleFeedVideos, user]);

  const handleFeedScroll = () => {
    const el = feedContainerRef.current;
    if (!el) return;
    const h = el.clientHeight || 1;
    const idx = Math.round(el.scrollTop / h);
    if (idx !== activeVideoIndex && idx >= 0 && idx < visibleFeedVideos.length) {
      setActiveVideoIndex(idx);
    }
  };

  const scrollToVideoIndex = useCallback(
    (idx: number) => {
      const clamped = Math.max(0, Math.min(visibleFeedVideos.length - 1, idx));
      setActiveVideoIndex(clamped);
      const el = feedContainerRef.current;
      if (el) {
        el.scrollTo({ top: clamped * el.clientHeight, behavior: 'smooth' });
      }
    },
    [visibleFeedVideos.length],
  );

  useEffect(() => {
    const handlePointerDown = (e: MouseEvent) => {
      if (
        globalSearchRef.current &&
        !globalSearchRef.current.contains(e.target as Node)
      ) {
        setGlobalSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, []);

  useEffect(() => {
    if (mainView !== 'feed' || !pendingScrollVideoIdRef.current) return;
    const targetId = pendingScrollVideoIdRef.current;
    const idx = visibleFeedVideos.findIndex((v) => v.id === targetId);
    if (idx >= 0) {
      pendingScrollVideoIdRef.current = null;
      window.setTimeout(() => {
        scrollToVideoIndex(idx);
      }, 40);
    }
  }, [mainView, visibleFeedVideos, scrollToVideoIndex]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setGlobalSearchOpen(false);
        setSearchOpen(false);
        return;
      }
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === '/' && !commentsVideo && !authModalOpen && !audioModalTitle && !duetSourceVideo) {
        e.preventDefault();
        setGlobalSearchOpen(true);
        globalSearchInputRef.current?.focus();
        return;
      }
      if (mainView !== 'feed' || commentsVideo || authModalOpen || audioModalTitle || duetSourceVideo) {
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        scrollToVideoIndex(activeVideoIndex + 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        scrollToVideoIndex(activeVideoIndex - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    mainView,
    activeVideoIndex,
    scrollToVideoIndex,
    commentsVideo,
    authModalOpen,
    audioModalTitle,
    duetSourceVideo,
  ]);

  const requireAuth = useCallback((reason: string) => {
    setAuthReason(reason);
    setAuthModalOpen(true);
  }, []);

  const handleSwitchAccount = useCallback(async () => {
    if (user) {
      await signOutAccount();
    }
    requireAuth('Inicia sessão com outra conta Google de igreja ou membro.');
  }, [user, requireAuth]);

  const handleToggleLike = async (video: ChurchVideo) => {
    const currentlyLiked = likedVideoIds.has(video.id);

    if (video.isSeed) {
      setLikedVideoIds((prev) => {
        const next = new Set(prev);
        if (currentlyLiked) next.delete(video.id);
        else next.add(video.id);
        return next;
      });
      setSeedVideosState((prev) =>
        prev.map((v) =>
          v.id === video.id
            ? { ...v, likesCount: Math.max(0, v.likesCount + (currentlyLiked ? -1 : 1)) }
            : v,
        ),
      );
      return;
    }

    if (!user) {
      requireAuth('Inicia sessão com o Google para enviar o teu Amém aos vídeos.');
      return;
    }

    const likeRef = doc(db, 'videos', video.id, 'likes', user.uid);
    const videoRef = doc(db, 'videos', video.id);
    const batch = writeBatch(db);

    try {
      if (currentlyLiked) {
        batch.delete(likeRef);
        batch.update(videoRef, {
          likesCount: increment(-1),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(likeRef, {
          userId: user.uid,
          videoId: video.id,
          createdAt: serverTimestamp(),
        });
        batch.update(videoRef, {
          likesCount: increment(1),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      setLikedVideoIds((prev) => {
        const next = new Set(prev);
        if (currentlyLiked) next.delete(video.id);
        else next.add(video.id);
        return next;
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `videos/${video.id}/likes/${user.uid}`);
    }
  };

  const handleToggleSave = async (video: ChurchVideo) => {
    const currentlySaved = savedVideoIds.has(video.id);

    if (video.isSeed) {
      setSavedVideoIds((prev) => {
        const next = new Set(prev);
        if (currentlySaved) next.delete(video.id);
        else next.add(video.id);
        return next;
      });
      setSeedVideosState((prev) =>
        prev.map((v) =>
          v.id === video.id
            ? { ...v, savesCount: Math.max(0, v.savesCount + (currentlySaved ? -1 : 1)) }
            : v,
        ),
      );
      showToast(currentlySaved ? 'Removido dos guardados' : 'Culto guardado nos teus favoritos');
      return;
    }

    if (!user) {
      requireAuth('Inicia sessão para guardar cultos completos na tua biblioteca.');
      return;
    }

    const saveRef = doc(db, 'videos', video.id, 'saves', user.uid);
    const videoRef = doc(db, 'videos', video.id);
    const batch = writeBatch(db);

    try {
      if (currentlySaved) {
        batch.delete(saveRef);
        batch.update(videoRef, {
          savesCount: increment(-1),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(saveRef, {
          userId: user.uid,
          videoId: video.id,
          createdAt: serverTimestamp(),
        });
        batch.update(videoRef, {
          savesCount: increment(1),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      setSavedVideoIds((prev) => {
        const next = new Set(prev);
        if (currentlySaved) next.delete(video.id);
        else next.add(video.id);
        return next;
      });
      showToast(currentlySaved ? 'Removido dos guardados' : 'Culto guardado nos teus favoritos');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `videos/${video.id}/saves/${user.uid}`);
    }
  };

  const handleToggleRepost = async (video: ChurchVideo) => {
    const currentlyReposted = repostedVideoIds.has(video.id);
    setRepostedVideoIds((prev) => {
      const next = new Set(prev);
      if (currentlyReposted) next.delete(video.id);
      else next.add(video.id);
      return next;
    });

    if (!currentlyReposted) {
      pushActivity({
        type: 'repost',
        actorName: user?.displayName || 'Tu',
        text: `republicou "${video.title}"`,
        targetVideoId: video.id,
        targetChurchId: video.churchId,
      });
      showToast('Vídeo republicado no teu perfil!');
    } else {
      showToast('Republicação removida.');
    }

    if (video.isSeed) {
      setSeedVideosState((prev) =>
        prev.map((v) =>
          v.id === video.id
            ? { ...v, sharesCount: Math.max(0, v.sharesCount + (currentlyReposted ? -1 : 1)) }
            : v,
        ),
      );
    } else if (user) {
      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'videos', video.id), {
          sharesCount: increment(currentlyReposted ? -1 : 1),
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
      } catch {
        // non-fatal
      }
    }
  };

  const handleToggleFollow = async (churchId: string, churchName: string) => {
    const currentlyFollowing = followedChurchIds.has(churchId);
    const targetChurch = churchById.get(churchId);

    if (targetChurch?.isSeed) {
      setFollowedChurchIds((prev) => {
        const next = new Set(prev);
        if (currentlyFollowing) next.delete(churchId);
        else next.add(churchId);
        return next;
      });
      setSeedChurchesState((prev) =>
        prev.map((c) =>
          c.id === churchId
            ? { ...c, followersCount: Math.max(0, c.followersCount + (currentlyFollowing ? -1 : 1)) }
            : c,
        ),
      );
      showToast(currentlyFollowing ? `Deixaste de seguir ${churchName}` : `A seguir ${churchName}`);
      return;
    }

    if (!user) {
      requireAuth('Inicia sessão com o Google para seguir esta igreja.');
      return;
    }

    const followId = `${user.uid}_${churchId}`;
    const followRef = doc(db, 'follows', followId);
    const churchRef = doc(db, 'churches', churchId);
    const batch = writeBatch(db);

    try {
      if (currentlyFollowing) {
        batch.delete(followRef);
        batch.update(churchRef, {
          followersCount: increment(-1),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(followRef, {
          followerId: user.uid,
          churchId,
          churchName: churchName.slice(0, 100),
          createdAt: serverTimestamp(),
        });
        batch.update(churchRef, {
          followersCount: increment(1),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      showToast(currentlyFollowing ? `Deixaste de seguir ${churchName}` : `A seguir ${churchName}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `follows/${followId}`);
    }
  };

  const handleShareVideo = async (video: ChurchVideo) => {
    const shareUrl = `${window.location.origin}/?video=${encodeURIComponent(video.id)}`;
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(shareUrl);
      }
      showToast('Ligação do culto copiada para partilhar!');
    } catch {
      showToast('Ligação pronta para partilha.');
    }

    if (video.isSeed) {
      setSeedVideosState((prev) =>
        prev.map((v) => (v.id === video.id ? { ...v, sharesCount: v.sharesCount + 1 } : v)),
      );
    } else if (user) {
      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'videos', video.id), {
          sharesCount: increment(1),
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
      } catch {
        // non-fatal
      }
    }
  };

  const handleOpenVideoInFeed = (videoId: string) => {
    pendingScrollVideoIdRef.current = videoId;
    setFeedFilter('para-ti');
    setActiveHashtag(null);
    setSearchQuery('');
    setGlobalSearchOpen(false);
    setSearchOpen(false);
    setMainView('feed');
  };

  const handleOpenChurch = (churchId: string) => {
    setSelectedChurchId(churchId);
    setGlobalSearchOpen(false);
    setSearchOpen(false);
    setMainView('churches');
  };

  const handleGlobalSearchChange = (value: string, openPopover = true) => {
    setSearchQuery(value);
    setActiveVideoIndex(0);
    setGlobalSearchOpen(openPopover);
    if (mainView === 'churches' && selectedChurchId && value.trim()) {
      setSelectedChurchId(null);
    }
  };

  const handleSearchSelectVideo = (videoId: string) => {
    pendingScrollVideoIdRef.current = videoId;
    setFeedFilter('para-ti');
    setActiveHashtag(null);
    setGlobalSearchOpen(false);
    setSearchOpen(false);
    setMainView('feed');
  };

  const handleSearchViewAllVideos = () => {
    setFeedFilter('para-ti');
    setActiveHashtag(null);
    setActiveVideoIndex(0);
    setGlobalSearchOpen(false);
    setSearchOpen(false);
    setMainView('feed');
  };

  const handleSearchViewAllChurches = () => {
    setSelectedChurchId(null);
    setGlobalSearchOpen(false);
    setSearchOpen(false);
    setMainView('churches');
  };

  const handleLaunchLive = (config: ActiveBroadcastConfig) => {
    setBroadcastConfig(config);
    setSelectedLiveRoomId(null);
    setMainView('live');
    pushActivity({
      type: 'live',
      actorName: config.churchName || config.hostName,
      text: `iniciou transmissão ao vivo: "${config.title}"`,
      targetChurchId: config.churchId,
    });
    window.setTimeout(fetchLiveRooms, 500);
  };

  const handleSelectHashtag = (tag: string) => {
    setFeedFilter('para-ti');
    setActiveHashtag((prev) => (prev === tag ? null : tag));
    setActiveVideoIndex(0);
    setMainView('feed');
  };

  const handleSaveReminder = (video: ChurchVideo, remindAtMs: number, note: string) => {
    const newReminder: VideoReminder = {
      id: `rem_${video.id}`,
      videoId: video.id,
      videoTitle: video.title,
      churchName: video.churchName,
      thumbnailUrl: video.thumbnailUrl,
      remindAtMs,
      note: note || undefined,
      notified: false,
      createdAtMs: Date.now(),
    };
    setReminders((prev) => [newReminder, ...prev.filter((r) => r.videoId !== video.id)]);
    const formatted = new Date(remindAtMs).toLocaleString('pt-PT', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
    showToast(`Lembrete agendado para ${formatted}`);
  };

  const handleRemoveReminder = (videoId: string) => {
    setReminders((prev) => prev.filter((r) => r.videoId !== videoId));
    setDueReminderAlert((prev) => (prev?.videoId === videoId ? null : prev));
    showToast('Lembrete removido.');
  };

  const reminderVideoIds = useMemo(
    () => new Set(reminders.filter((r) => !r.notified).map((r) => r.videoId)),
    [reminders],
  );

  const sortedReminders = useMemo(
    () => [...reminders].sort((a, b) => a.remindAtMs - b.remindAtMs),
    [reminders],
  );

  const savedVideosList = useMemo(
    () => allVideos.filter((v) => savedVideoIds.has(v.id)),
    [allVideos, savedVideoIds],
  );

  const repostedVideosList = useMemo(
    () => allVideos.filter((v) => repostedVideoIds.has(v.id)),
    [allVideos, repostedVideoIds],
  );

  const activeChurchVideos = useMemo(() => {
    if (!activeUserChurch) return [];
    return allVideos.filter((v) => v.churchId === activeUserChurch.id);
  }, [allVideos, activeUserChurch]);

  const activeChurchTotals = useMemo(() => {
    return activeChurchVideos.reduce(
      (acc, v) => ({
        views: acc.views + v.viewsCount,
        likes: acc.likes + v.likesCount,
      }),
      { views: 0, likes: 0 },
    );
  }, [activeChurchVideos]);

  const navBtnClass = (active: boolean) =>
    `w-full h-11 px-3.5 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
      active
        ? 'bg-[#D98218]/15 dark:bg-[#E5A93C]/15 text-[#B47409] dark:text-[#E5A93C] font-semibold'
        : 'text-[#4B4943] dark:text-[#D4D2CC] hover:bg-black/5 dark:hover:bg-white/5 hover:text-[#141418] dark:hover:text-white'
    }`;

  return (
    <div className="min-h-[100dvh] bg-[#F7F6F2] dark:bg-[#0B0B0E] text-[#141418] dark:text-[#F4F3EF] flex flex-col lg:flex-row transition-colors duration-200">
      {/* Desktop Left Navigation Rail */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col justify-between border-r border-black/10 dark:border-white/8 bg-[#EFECE4] dark:bg-[#0E0E12] p-5 h-[100dvh] sticky top-0 overflow-y-auto">
        <div className="space-y-5">
          <button
            onClick={() => setMainView('feed')}
            className="text-left block cursor-pointer"
          >
            <span className="font-display text-lg leading-tight font-bold tracking-tight text-[#141418] dark:text-[#F4F3EF]">
              Mundo Didigital Djoice
            </span>
          </button>

          <nav className="space-y-1" aria-label="Navegação principal">
            <button onClick={() => setMainView('feed')} className={navBtnClass(mainView === 'feed')}>
              <Film className="w-5 h-5 shrink-0" />
              <span>Para Ti</span>
            </button>

            <button
              onClick={() => {
                setMainView('live');
                fetchLiveRooms();
              }}
              className={`w-full h-11 px-3.5 rounded-xl flex items-center justify-between text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                mainView === 'live'
                  ? 'bg-[#D98218]/15 dark:bg-[#E5A93C]/15 text-[#B47409] dark:text-[#E5A93C] font-semibold'
                  : 'text-[#4B4943] dark:text-[#D4D2CC] hover:bg-black/5 dark:hover:bg-white/5 hover:text-[#141418] dark:hover:text-white'
              }`}
            >
              <span className="flex items-center gap-3">
                <Radio className="w-5 h-5 shrink-0" />
                <span>Em Direto</span>
              </span>
              {liveRooms.length > 0 && (
                <span className="px-2 py-0.5 rounded-md bg-red-600 text-white text-[11px] font-mono-nums font-semibold">
                  {liveRooms.length}
                </span>
              )}
            </button>

            <button
              onClick={() => {
                setSelectedChurchId(null);
                setMainView('churches');
              }}
              className={navBtnClass(mainView === 'churches')}
            >
              <Compass className="w-5 h-5 shrink-0" />
              <span>Igrejas</span>
            </button>

            <button
              onClick={() => setMainView('publish')}
              className={navBtnClass(mainView === 'publish')}
            >
              <PlusSquare className="w-5 h-5 shrink-0" />
              <span>Publicar / Live</span>
            </button>

            <button
              onClick={() => setMainView('prayer')}
              className={`w-full h-11 px-3.5 rounded-xl flex items-center justify-between text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                mainView === 'prayer'
                  ? 'bg-[#D98218]/15 dark:bg-[#E5A93C]/15 text-[#B47409] dark:text-[#E5A93C] font-semibold'
                  : 'text-[#4B4943] dark:text-[#D4D2CC] hover:bg-black/5 dark:hover:bg-white/5 hover:text-[#141418] dark:hover:text-white'
              }`}
            >
              <span className="flex items-center gap-3">
                <HeartHandshake className="w-5 h-5 shrink-0" />
                <span>Canto de Oração</span>
              </span>
              {pendingAdminPrayerCount > 0 && (
                <span className="px-2 py-0.5 rounded-md bg-[#D98218] dark:bg-[#E5A93C] text-white dark:text-[#0B0B0E] text-[11px] font-mono-nums font-semibold">
                  {pendingAdminPrayerCount}
                </span>
              )}
            </button>

            <button
              onClick={() => setMainView('inbox')}
              className={`w-full h-11 px-3.5 rounded-xl flex items-center justify-between text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                mainView === 'inbox'
                  ? 'bg-[#D98218]/15 dark:bg-[#E5A93C]/15 text-[#B47409] dark:text-[#E5A93C] font-semibold'
                  : 'text-[#4B4943] dark:text-[#D4D2CC] hover:bg-black/5 dark:hover:bg-white/5 hover:text-[#141418] dark:hover:text-white'
              }`}
            >
              <span className="flex items-center gap-3">
                <Bell className="w-5 h-5 shrink-0" />
                <span>Atividade</span>
              </span>
              {unreadActivitiesCount > 0 && (
                <span className="px-2 py-0.5 rounded-md bg-[#D98218] dark:bg-[#E5A93C] text-white dark:text-[#0B0B0E] text-[11px] font-mono-nums font-semibold">
                  {unreadActivitiesCount}
                </span>
              )}
            </button>

            <button
              onClick={() => setMainView('profile')}
              className={navBtnClass(mainView === 'profile')}
            >
              <UserIcon className="w-5 h-5 shrink-0" />
              <span>Perfil e Guardados</span>
            </button>

            <button
              onClick={() => setMainView('admin')}
              className={navBtnClass(mainView === 'admin')}
            >
              <ShieldCheck className="w-5 h-5 shrink-0" />
              <span>Gestão</span>
            </button>
          </nav>

          {/* Featured Churches Quick List */}
          <div className="pt-4 border-t border-black/10 dark:border-white/8 space-y-2.5">
            <p className="text-xs font-medium text-[#6B6962] dark:text-[#78756E] px-2">
              Igrejas em Destaque
            </p>
            <div className="space-y-1">
              {allChurches
                .filter((c) => c.status !== 'suspended')
                .slice(0, 4)
                .map((c) => (
                  <button
                    key={c.id}
                    onClick={() => handleOpenChurch(c.id)}
                    className="w-full px-2 py-2 rounded-xl flex items-center gap-2.5 hover:bg-black/5 dark:hover:bg-white/5 text-left transition-colors cursor-pointer"
                  >
                    <div className="w-8 h-8 rounded-full overflow-hidden bg-black/10 dark:bg-[#1B1B21] shrink-0">
                      {c.avatarUrl ? (
                        <img
                          src={c.avatarUrl}
                          alt={c.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[10px] font-bold text-[#B47409] dark:text-[#E5A93C]">
                          {c.name.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-[#141418] dark:text-[#F4F3EF] truncate flex items-center gap-1">
                        <span className="truncate">{c.name}</span>
                        {c.isVerifiedChurch && (
                          <BadgeCheck className="w-3.5 h-3.5 text-[#B47409] dark:text-[#E5A93C] shrink-0" />
                        )}
                      </p>
                      <p className="text-[11px] text-[#6B6962] dark:text-[#78756E] truncate">
                        {c.city}
                      </p>
                    </div>
                  </button>
                ))}
            </div>
          </div>
        </div>

        {/* Theme Switcher & Account Footer */}
        <div className="pt-4 border-t border-black/10 dark:border-white/8 space-y-3">
          {/* Light / Dark Segmented Theme Switcher */}
          <div
            className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-white/80 dark:bg-[#141419] border border-black/10 dark:border-white/10"
            role="group"
            aria-label="Selecionar tema"
          >
            <button
              onClick={() => setTheme('light')}
              className={`h-9 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                theme === 'light'
                  ? 'bg-[#D98218] text-white'
                  : 'text-[#5A5852] dark:text-[#A6A39B] hover:text-[#141418] dark:hover:text-white'
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
              <span>Claro</span>
            </button>
            <button
              onClick={() => setTheme('dark')}
              className={`h-9 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                theme === 'dark'
                  ? 'bg-[#E5A93C] text-[#0B0B0E]'
                  : 'text-[#5A5852] dark:text-[#A6A39B] hover:text-[#141418] dark:hover:text-white'
              }`}
            >
              <Moon className="w-3.5 h-3.5" />
              <span>Escuro</span>
            </button>
          </div>

          {user ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 p-2 rounded-xl bg-white dark:bg-[#141419] border border-black/10 dark:border-white/8">
                <button
                  onClick={() => setMainView('profile')}
                  className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                >
                  <div className="w-9 h-9 rounded-full overflow-hidden bg-black/5 dark:bg-[#1B1B21] shrink-0 flex items-center justify-center">
                    {user.photoURL ? (
                      <img
                        src={user.photoURL}
                        alt={user.displayName || 'Utilizador'}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <UserIcon className="w-4 h-4 text-[#B47409] dark:text-[#E5A93C]" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#141418] dark:text-[#F4F3EF] truncate">
                      {user.displayName || 'Membro'}
                    </p>
                    <p className="text-[11px] text-[#5A5852] dark:text-[#A6A39B] truncate">
                      {activeUserChurch ? activeUserChurch.name : 'Conta pessoal'}
                    </p>
                  </div>
                </button>
                <button
                  onClick={() => signOutAccount()}
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#5A5852] dark:text-[#A6A39B] hover:text-[#141418] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                  title="Terminar sessão"
                  aria-label="Terminar sessão"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>

              <button
                onClick={handleSwitchAccount}
                className="w-full h-9 rounded-xl border border-black/10 dark:border-white/10 text-[11px] font-medium text-[#5A5852] dark:text-[#A6A39B] hover:text-[#141418] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
              >
                Trocar conta / Outra igreja
              </button>
            </div>
          ) : (
            <button
              onClick={() =>
                requireAuth('Entra como igreja ou membro para publicar vídeos completos ou iniciar uma live.')
              }
              className="w-full h-11 rounded-xl bg-[#D98218] dark:bg-[#E5A93C] text-white dark:text-[#0B0B0E] text-sm font-semibold flex items-center justify-center gap-2 hover:brightness-105 transition-all cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              <span>Entrar / Igrejas</span>
            </button>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 relative flex flex-col">
        {/* Global Platform Announcement Banner */}
        {platformSettings.announcement && !announcementDismissed && (
          <div className="bg-[#D98218] dark:bg-[#E5A93C] text-white dark:text-[#0B0B0E] px-4 py-2 text-xs font-semibold flex items-center justify-between gap-3 z-30">
            <div className="flex items-center gap-2 min-w-0">
              <Megaphone className="w-4 h-4 shrink-0" />
              <span className="truncate">{platformSettings.announcement}</span>
            </div>
            <button
              onClick={() => setAnnouncementDismissed(true)}
              className="p-1 rounded hover:bg-black/10 cursor-pointer shrink-0"
              aria-label="Fechar aviso"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Desktop Global Top Bar (All Views: Navigation Context / Feed Filters + Global Search) */}
        <div className="hidden lg:flex items-center justify-between gap-4 px-6 py-2.5 border-b border-black/10 dark:border-white/8 bg-[#F7F6F2]/95 dark:bg-[#0B0B0E]/90 backdrop-blur-md z-30 relative">
          {mainView === 'feed' ? (
            <div className="flex items-center gap-3 min-w-0 overflow-x-auto no-scrollbar">
              <div className="flex items-center gap-1 p-1 bg-white dark:bg-[#141419] rounded-xl border border-black/10 dark:border-white/8 shrink-0">
                {(
                  [
                    ['para-ti', 'Para Ti'],
                    ['a-seguir', 'A Seguir'],
                    ['completos', 'Cultos Completos'],
                    ['curtos', 'Destaques'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    onClick={() => {
                      setFeedFilter(key);
                      setActiveVideoIndex(0);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      feedFilter === key
                        ? 'bg-[#D98218] dark:bg-[#E5A93C] text-white dark:text-[#0B0B0E] font-semibold'
                        : 'text-[#5A5852] dark:text-[#A6A39B] hover:text-[#141418] dark:hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {TRENDING_HASHTAGS.slice(0, 4).map((tag) => {
                  const selected = activeHashtag === tag;
                  return (
                    <button
                      key={tag}
                      onClick={() => handleSelectHashtag(tag)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer flex items-center gap-1 ${
                        selected
                          ? 'bg-[#D98218]/15 dark:bg-[#E5A93C]/20 text-[#B47409] dark:text-[#E5A93C] border border-[#D98218]/40 dark:border-[#E5A93C]/40'
                          : 'bg-white/70 dark:bg-[#141419] text-[#5A5852] dark:text-[#A6A39B] border border-black/8 dark:border-white/8 hover:text-[#141418] dark:hover:text-white'
                      }`}
                    >
                      <Hash className="w-3 h-3" />
                      <span>{tag.replace('#', '')}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-3 min-w-0">
              <h1 className="text-sm font-semibold text-[#141418] dark:text-[#F4F3EF] truncate">
                {VIEW_TITLES[mainView]}
              </h1>
              {searchQuery.trim() && (
                <span className="text-xs text-[#5A5852] dark:text-[#A6A39B] truncate">
                  · Filtro: "{searchQuery.trim()}"
                </span>
              )}
            </div>
          )}

          {/* Global Search Input + Instant Results Dropdown */}
          <div ref={globalSearchRef} className="relative w-72 xl:w-80 shrink-0">
            <Search className="w-4 h-4 text-[#6B6962] dark:text-[#78756E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={globalSearchInputRef}
              type="text"
              value={searchQuery}
              onFocus={() => setGlobalSearchOpen(true)}
              onChange={(e) => handleGlobalSearchChange(e.target.value)}
              placeholder="Buscar igrejas, cultos ou #tema..."
              aria-label="Busca global de igrejas e vídeos"
              className="w-full h-9 pl-9 pr-8 rounded-xl bg-white dark:bg-[#141419] border border-black/10 dark:border-white/10 text-xs text-[#141418] dark:text-white placeholder:text-[#78756E] focus:outline-none focus:border-[#D98218] dark:focus:border-[#E5A93C]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setActiveVideoIndex(0);
                  globalSearchInputRef.current?.focus();
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#5A5852] dark:text-[#A6A39B] hover:text-[#141418] dark:hover:text-white cursor-pointer"
                aria-label="Limpar busca"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}

            {globalSearchOpen && searchQuery.trim().length > 0 && (
              <div className="absolute right-0 top-full mt-2 w-[380px] max-h-[70vh] overflow-y-auto rounded-2xl bg-white dark:bg-[#141419] border border-black/15 dark:border-white/15 shadow-2xl p-3 space-y-3 z-50">
                {globalMatchingChurches.length === 0 && globalMatchingVideos.length === 0 ? (
                  <div className="py-6 px-3 text-center space-y-2">
                    <p className="text-xs font-semibold text-[#141418] dark:text-[#F4F3EF]">
                      Sem resultados para "{searchQuery.trim()}"
                    </p>
                    <p className="text-[11px] text-[#5A5852] dark:text-[#A6A39B]">
                      Tenta procurar pelo nome da igreja, cidade, título do culto ou #hashtag.
                    </p>
                  </div>
                ) : (
                  <>
                    {globalMatchingChurches.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between px-1.5">
                          <span className="text-[11px] font-semibold text-[#5A5852] dark:text-[#A6A39B]">
                            Igrejas ({globalMatchingChurches.length})
                          </span>
                          <button
                            type="button"
                            onClick={handleSearchViewAllChurches}
                            className="text-[11px] font-semibold text-[#B47409] dark:text-[#E5A93C] hover:underline cursor-pointer"
                          >
                            Ver em Igrejas
                          </button>
                        </div>
                        <div className="space-y-1">
                          {globalMatchingChurches.slice(0, 4).map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => handleOpenChurch(c.id)}
                              className="w-full p-2 rounded-xl flex items-center gap-2.5 text-left hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
                            >
                              <div className="w-9 h-9 rounded-full overflow-hidden bg-black/10 dark:bg-[#1B1B21] shrink-0">
                                {c.avatarUrl ? (
                                  <img
                                    src={c.avatarUrl}
                                    alt={c.name}
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center text-[10px] font-bold text-[#B47409] dark:text-[#E5A93C]">
                                    {c.name.slice(0, 2).toUpperCase()}
                                  </div>
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-semibold text-[#141418] dark:text-[#F4F3EF] truncate flex items-center gap-1">
                                  <span className="truncate">{c.name}</span>
                                  {c.isVerifiedChurch && (
                                    <BadgeCheck className="w-3.5 h-3.5 text-[#B47409] dark:text-[#E5A93C] shrink-0" />
                                  )}
                                </p>
                                <p className="text-[11px] text-[#5A5852] dark:text-[#A6A39B] truncate">
                                  {c.city} · {c.denomination}
                                </p>
                              </div>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {globalMatchingVideos.length > 0 && (
                      <div className="space-y-1.5 pt-2 border-t border-black/8 dark:border-white/8">
                        <div className="flex items-center justify-between px-1.5">
                          <span className="text-[11px] font-semibold text-[#5A5852] dark:text-[#A6A39B]">
                            Vídeos e Cultos ({globalMatchingVideos.length})
                          </span>
                          <button
                            type="button"
                            onClick={handleSearchViewAllVideos}
                            className="text-[11px] font-semibold text-[#B47409] dark:text-[#E5A93C] hover:underline cursor-pointer"
                          >
                            Filtrar Feed
                          </button>
                        </div>
                        <div className="space-y-1">
                          {globalMatchingVideos.slice(0, 5).map((v) => (
                            <button
                              key={v.id}
                              type="button"
                              onClick={() => handleSearchSelectVideo(v.id)}
                              className="w-full p-2 rounded-xl flex items-center gap-2.5 text-left hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
                            >
                              <div className="w-12 h-8 rounded-lg overflow-hidden bg-black shrink-0">
                                {v.thumbnailUrl && (
                                  <img
                                    src={v.thumbnailUrl}
                                    alt={v.title}
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-cover"
                                  />
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-semibold text-[#141418] dark:text-[#F4F3EF] truncate">
                                  {v.title}
                                </p>
                                <p className="text-[11px] text-[#5A5852] dark:text-[#A6A39B] truncate">
                                  {v.churchName} · {v.category}
                                </p>
                              </div>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Mobile Compact Top Header (<= 52px) */}
        {mainView === 'feed' ? (
          <header className="lg:hidden fixed top-0 inset-x-0 z-30 h-13 px-3 flex items-center justify-between bg-gradient-to-b from-black/80 to-transparent">
            <span className="font-display text-sm font-bold text-white truncate max-w-[130px] shrink-0">
              Mundo Didigital Djoice
            </span>

            <div className="flex items-center gap-2.5 text-xs font-semibold">
              <button
                onClick={() => {
                  setFeedFilter('a-seguir');
                  setActiveVideoIndex(0);
                }}
                className={`whitespace-nowrap shrink-0 cursor-pointer ${
                  feedFilter === 'a-seguir' ? 'text-white underline underline-offset-4' : 'text-white/70'
                }`}
              >
                A Seguir
              </button>
              <button
                onClick={() => {
                  setFeedFilter('para-ti');
                  setActiveVideoIndex(0);
                }}
                className={`whitespace-nowrap shrink-0 cursor-pointer ${
                  feedFilter === 'para-ti' ? 'text-white underline underline-offset-4' : 'text-white/70'
                }`}
              >
                Para Ti
              </button>
              <button
                onClick={() => {
                  setFeedFilter('completos');
                  setActiveVideoIndex(0);
                }}
                className={`whitespace-nowrap shrink-0 cursor-pointer ${
                  feedFilter === 'completos'
                    ? 'text-[#E5A93C] underline underline-offset-4'
                    : 'text-white/70'
                }`}
              >
                Completos
              </button>
            </div>

            <div className="flex items-center">
              <button
                onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
                className="min-h-[44px] min-w-[40px] flex items-center justify-center text-white cursor-pointer"
                aria-label="Alternar tema"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
              <button
                onClick={() => setSearchOpen((prev) => !prev)}
                className="min-h-[44px] min-w-[40px] flex items-center justify-center text-white cursor-pointer"
                aria-label="Busca global"
              >
                <Search className="w-5 h-5" />
              </button>
            </div>
          </header>
        ) : (
          !(mainView === 'live' && (selectedLiveRoomId || broadcastConfig)) && (
            <header className="lg:hidden sticky top-0 z-30 h-13 px-4 flex items-center justify-between border-b border-black/10 dark:border-white/10 bg-[#F7F6F2]/95 dark:bg-[#0B0B0E]/95 backdrop-blur-md">
              <span className="font-display text-base font-bold text-[#141418] dark:text-[#F4F3EF] truncate">
                {VIEW_TITLES[mainView]}
              </span>
              <div className="flex items-center">
                <button
                  onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
                  className="min-h-[44px] min-w-[40px] flex items-center justify-center text-[#141418] dark:text-white cursor-pointer"
                  aria-label="Alternar tema"
                >
                  {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                </button>
                <button
                  onClick={() => setSearchOpen((prev) => !prev)}
                  className="min-h-[44px] min-w-[40px] flex items-center justify-center text-[#141418] dark:text-white cursor-pointer"
                  aria-label="Busca global"
                >
                  <Search className="w-5 h-5" />
                </button>
              </div>
            </header>
          )
        )}

        {/* Mobile Global Search Expandable Overlay (All Views) */}
        {searchOpen && (
          <div className="lg:hidden fixed top-13 inset-x-3 z-40 rounded-2xl bg-white/95 dark:bg-[#141419]/95 backdrop-blur-xl border border-black/15 dark:border-white/15 shadow-2xl overflow-hidden">
            <div className="p-2 flex items-center gap-2 border-b border-black/8 dark:border-white/8">
              <Search className="w-4 h-4 text-[#5A5852] dark:text-[#A6A39B] ml-2 shrink-0" />
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => handleGlobalSearchChange(e.target.value)}
                placeholder="Buscar igrejas, cultos ou #tema..."
                className="flex-1 h-9 bg-transparent text-sm text-[#141418] dark:text-white focus:outline-none"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="p-1.5 text-[#5A5852] dark:text-[#A6A39B]"
                  aria-label="Limpar busca"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
              <button
                onClick={() => setSearchOpen(false)}
                className="px-2.5 py-1.5 text-xs font-semibold text-[#B47409] dark:text-[#E5A93C]"
              >
                Fechar
              </button>
            </div>

            {searchQuery.trim().length > 0 && (
              <div className="max-h-[60vh] overflow-y-auto p-3 space-y-3">
                {globalMatchingChurches.length === 0 && globalMatchingVideos.length === 0 ? (
                  <p className="text-xs text-center text-[#5A5852] dark:text-[#A6A39B] py-4">
                    Nenhum resultado encontrado para "{searchQuery.trim()}".
                  </p>
                ) : (
                  <>
                    {globalMatchingChurches.length > 0 && (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between px-1">
                          <span className="text-[11px] font-semibold text-[#5A5852] dark:text-[#A6A39B]">
                            Igrejas ({globalMatchingChurches.length})
                          </span>
                          <button
                            onClick={handleSearchViewAllChurches}
                            className="text-[11px] font-semibold text-[#B47409] dark:text-[#E5A93C]"
                          >
                            Ver todas
                          </button>
                        </div>
                        {globalMatchingChurches.slice(0, 3).map((c) => (
                          <button
                            key={c.id}
                            onClick={() => handleOpenChurch(c.id)}
                            className="w-full p-2 rounded-xl flex items-center gap-2.5 text-left hover:bg-black/5 dark:hover:bg-white/5"
                          >
                            <div className="w-8 h-8 rounded-full overflow-hidden bg-black/10 dark:bg-[#1B1B21] shrink-0">
                              {c.avatarUrl && (
                                <img
                                  src={c.avatarUrl}
                                  alt={c.name}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-semibold text-[#141418] dark:text-[#F4F3EF] truncate">
                                {c.name}
                              </p>
                              <p className="text-[11px] text-[#5A5852] dark:text-[#A6A39B] truncate">
                                {c.city} · {c.denomination}
                              </p>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}

                    {globalMatchingVideos.length > 0 && (
                      <div className="space-y-1 pt-2 border-t border-black/8 dark:border-white/8">
                        <div className="flex items-center justify-between px-1">
                          <span className="text-[11px] font-semibold text-[#5A5852] dark:text-[#A6A39B]">
                            Vídeos ({globalMatchingVideos.length})
                          </span>
                          <button
                            onClick={handleSearchViewAllVideos}
                            className="text-[11px] font-semibold text-[#B47409] dark:text-[#E5A93C]"
                          >
                            Filtrar Feed
                          </button>
                        </div>
                        {globalMatchingVideos.slice(0, 4).map((v) => (
                          <button
                            key={v.id}
                            onClick={() => handleSearchSelectVideo(v.id)}
                            className="w-full p-2 rounded-xl flex items-center gap-2.5 text-left hover:bg-black/5 dark:hover:bg-white/5"
                          >
                            <div className="w-11 h-7 rounded-lg overflow-hidden bg-black shrink-0">
                              {v.thumbnailUrl && (
                                <img
                                  src={v.thumbnailUrl}
                                  alt={v.title}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-semibold text-[#141418] dark:text-[#F4F3EF] truncate">
                                {v.title}
                              </p>
                              <p className="text-[11px] text-[#5A5852] dark:text-[#A6A39B] truncate">
                                {v.churchName}
                              </p>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {/* FEED VIEW (TikTok Vertical Snap) */}
        {mainView === 'feed' && (
          <div className="relative flex-1 h-[100dvh] lg:h-[calc(100dvh-57px)] overflow-hidden">
            {/* Active Hashtag / Search Filter Banner */}
            {(activeHashtag || searchQuery.trim()) && (
              <div className="fixed lg:absolute top-14 lg:top-3 inset-x-3 lg:left-6 lg:right-auto z-20 flex flex-wrap items-center gap-2 pointer-events-none">
                {activeHashtag && (
                  <button
                    onClick={() => setActiveHashtag(null)}
                    className="pointer-events-auto inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#D98218] dark:bg-[#E5A93C] text-white dark:text-[#0B0B0E] text-xs font-semibold shadow-md cursor-pointer"
                  >
                    <span>Tema: {activeHashtag}</span>
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
                {searchQuery.trim() && (
                  <button
                    onClick={() => {
                      setSearchQuery('');
                      setActiveVideoIndex(0);
                    }}
                    className="pointer-events-auto inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white/95 dark:bg-[#1B1B21]/95 border border-black/15 dark:border-white/15 text-[#141418] dark:text-[#F4F3EF] text-xs font-semibold shadow-md cursor-pointer"
                  >
                    <span>Busca: "{searchQuery.trim()}"</span>
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}

            {/* Vertical Snap Feed */}
            {visibleFeedVideos.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center p-6 text-center space-y-4">
                <ChurchIcon className="w-10 h-10 text-[#B47409] dark:text-[#E5A93C]" />
                <div className="space-y-1 max-w-sm">
                  <h3 className="text-lg font-semibold text-[#141418] dark:text-[#F4F3EF]">
                    {feedFilter === 'a-seguir'
                      ? 'Ainda não segues nenhuma igreja'
                      : 'Nenhum vídeo encontrado'}
                  </h3>
                  <p className="text-sm text-[#5A5852] dark:text-[#A6A39B]">
                    {feedFilter === 'a-seguir'
                      ? 'Explora o diretório de igrejas e segue as tuas comunidades favoritas para acompanhar os cultos aqui.'
                      : 'Tenta outro termo de pesquisa, hashtag ou muda o filtro acima.'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {activeHashtag && (
                    <button
                      onClick={() => setActiveHashtag(null)}
                      className="h-11 px-5 rounded-xl bg-black/5 dark:bg-white/10 text-sm font-semibold text-[#141418] dark:text-white cursor-pointer"
                    >
                      Limpar {activeHashtag}
                    </button>
                  )}
                  {feedFilter === 'a-seguir' && (
                    <button
                      onClick={() => setMainView('churches')}
                      className="h-11 px-5 rounded-xl bg-[#D98218] dark:bg-[#E5A93C] text-white dark:text-[#0B0B0E] text-sm font-semibold cursor-pointer"
                    >
                      Explorar Igrejas
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div
                ref={feedContainerRef}
                onScroll={handleFeedScroll}
                className="h-[calc(100dvh-60px)] lg:h-[calc(100dvh-57px)] w-full overflow-y-scroll snap-y snap-mandatory no-scrollbar"
              >
                {visibleFeedVideos.map((video, idx) => (
                  <div
                    key={video.id}
                    className="w-full h-[calc(100dvh-60px)] lg:h-[calc(100dvh-57px)] snap-start snap-always"
                  >
                    <VideoCard
                      video={video}
                      isChurchVerified={Boolean(churchById.get(video.churchId)?.isVerifiedChurch)}
                      isActive={idx === activeVideoIndex}
                      isLiked={likedVideoIds.has(video.id)}
                      isSaved={savedVideoIds.has(video.id)}
                      isReposted={repostedVideoIds.has(video.id)}
                      isFollowing={followedChurchIds.has(video.churchId)}
                      isMuted={isMuted}
                      hasReminder={reminderVideoIds.has(video.id)}
                      autoAdvance={autoAdvance}
                      onToggleAutoAdvance={() => {
                        setAutoAdvance((prev) => {
                          const next = !prev;
                          showToast(
                            next ? 'Avanço automático ativado' : 'Avanço automático desativado',
                          );
                          return next;
                        });
                      }}
                      onVideoEnded={() => {
                        if (activeVideoIndex < visibleFeedVideos.length - 1) {
                          scrollToVideoIndex(activeVideoIndex + 1);
                        }
                      }}
                      onToggleMute={() => setIsMuted((prev) => !prev)}
                      onToggleLike={handleToggleLike}
                      onToggleSave={handleToggleSave}
                      onToggleRepost={handleToggleRepost}
                      onToggleFollow={handleToggleFollow}
                      onOpenComments={(v) => setCommentsVideo(v)}
                      onOpenDuet={(v) => setDuetSourceVideo(v)}
                      onOpenReminder={(v) => setReminderVideo(v)}
                      onShare={handleShareVideo}
                      onOpenChurch={handleOpenChurch}
                      onOpenAudio={(audioTitle) => setAudioModalTitle(audioTitle)}
                      onSelectHashtag={handleSelectHashtag}
                    />
                  </div>
                ))}
              </div>
            )}

            {/* Desktop Up/Down Quick Stepper */}
            {visibleFeedVideos.length > 1 && (
              <div className="hidden lg:flex flex-col gap-2 fixed right-6 top-1/2 -translate-y-1/2 z-20">
                <button
                  onClick={() => scrollToVideoIndex(activeVideoIndex - 1)}
                  disabled={activeVideoIndex <= 0}
                  className="w-11 h-11 rounded-full bg-white/95 dark:bg-[#141419]/90 border border-black/15 dark:border-white/10 flex items-center justify-center text-[#141418] dark:text-white hover:bg-[#EFECE4] dark:hover:bg-[#1B1B21] disabled:opacity-30 shadow-md transition-colors cursor-pointer"
                  aria-label="Vídeo anterior"
                >
                  <ChevronUp className="w-5 h-5" />
                </button>
                <button
                  onClick={() => scrollToVideoIndex(activeVideoIndex + 1)}
                  disabled={activeVideoIndex >= visibleFeedVideos.length - 1}
                  className="w-11 h-11 rounded-full bg-white/95 dark:bg-[#141419]/90 border border-black/15 dark:border-white/10 flex items-center justify-center text-[#141418] dark:text-white hover:bg-[#EFECE4] dark:hover:bg-[#1B1B21] disabled:opacity-30 shadow-md transition-colors cursor-pointer"
                  aria-label="Próximo vídeo"
                >
                  <ChevronDown className="w-5 h-5" />
                </button>
              </div>
            )}
          </div>
        )}

        {/* LIVE ROOM VIEW */}
        {mainView === 'live' && (
          <LiveRoom
            activeRooms={liveRooms}
            selectedRoomId={selectedLiveRoomId}
            broadcastConfig={broadcastConfig}
            followedChurchIds={followedChurchIds}
            onSelectRoom={(id) => {
              setBroadcastConfig(null);
              setSelectedLiveRoomId(id);
            }}
            onStopBroadcast={() => {
              setBroadcastConfig(null);
              setSelectedLiveRoomId(null);
            }}
            onStartQuickLive={() => setMainView('publish')}
            onToggleFollow={handleToggleFollow}
            onRequireAuth={requireAuth}
            onRefreshRooms={fetchLiveRooms}
          />
        )}

        {/* CHURCHES DIRECTORY VIEW */}
        {mainView === 'churches' && (
          <div className="flex-1 overflow-y-auto">
            <ChurchesDirectory
              churches={allChurches}
              videos={allVideos}
              followedChurchIds={followedChurchIds}
              selectedChurchId={selectedChurchId}
              searchQuery={searchQuery}
              onSearchChange={(val) => handleGlobalSearchChange(val, false)}
              onSelectChurch={setSelectedChurchId}
              onToggleFollow={handleToggleFollow}
              onOpenVideoInFeed={handleOpenVideoInFeed}
            />
          </div>
        )}

        {/* PUBLISH & GO LIVE STUDIO VIEW */}
        {mainView === 'publish' && (
          <div className="flex-1 overflow-y-auto">
            <PublishStudio
              userChurches={userChurches}
              activeChurch={activeUserChurch}
              platformSettings={platformSettings}
              onSelectChurch={(cid) => setSelectedUserChurchId(cid)}
              onRequireAuth={requireAuth}
              onChurchCreated={(church) => {
                setSelectedUserChurchId(church.id);
                showToast(`Canal ${church.name} criado com sucesso!`);
              }}
              onVideoPublished={(videoId) => {
                showToast('Culto publicado no feed!');
                handleOpenVideoInFeed(videoId);
              }}
              onLaunchLive={handleLaunchLive}
            />
          </div>
        )}

        {/* INBOX / ACTIVITY VIEW */}
        {mainView === 'inbox' && (
          <div className="flex-1 overflow-y-auto">
            <InboxPanel
              activities={activities}
              onOpenVideo={handleOpenVideoInFeed}
              onOpenChurch={handleOpenChurch}
              onMarkAllRead={() => {
                setActivities((prev) => prev.map((a) => ({ ...a, unread: false })));
                showToast('Notificações marcadas como lidas.');
              }}
            />
          </div>
        )}

        {/* PLATFORM OWNER ADMIN VIEW */}
        {mainView === 'admin' && (
          <div className="flex-1 overflow-y-auto">
            <AdminDashboard
              isOwner={isOwner}
              userEmail={user?.email || null}
              churches={allChurches}
              videos={allVideos}
              liveRooms={liveRooms}
              settings={platformSettings}
              onRequireAuth={requireAuth}
              onUpdateSeedChurch={(churchId, patch) => {
                setSeedChurchesState((prev) =>
                  prev.map((c) => (c.id === churchId ? { ...c, ...patch } : c)),
                );
              }}
              onUpdateSeedVideo={(videoId, patch) => {
                setSeedVideosState((prev) =>
                  prev.map((v) => (v.id === videoId ? { ...v, ...patch } : v)),
                );
              }}
              onDeleteSeedVideo={(videoId) => {
                setSeedVideosState((prev) => prev.filter((v) => v.id !== videoId));
              }}
              onRefreshLiveRooms={fetchLiveRooms}
              onNotify={showToast}
            />
          </div>
        )}

        {/* PRAYER CORNER VIEW */}
        {mainView === 'prayer' && (
          <div className="flex-1 overflow-y-auto">
            <PrayerCorner
              followedChurches={followedChurches}
              userChurches={userChurches}
              adminPrayerRequests={adminPrayerRequests}
              onExploreChurches={() => {
                setSelectedChurchId(null);
                setMainView('churches');
              }}
              onRequireAuth={requireAuth}
              onSeedPrayerSubmitted={(req) => {
                setSeedPrayerRequests((prev) => [req, ...prev]);
              }}
              onUpdateSeedPrayerStatus={(requestId, status: PrayerStatus) => {
                setSeedPrayerRequests((prev) =>
                  prev.map((r) => (r.id === requestId ? { ...r, status } : r)),
                );
              }}
              onDeleteSeedPrayer={(requestId) => {
                setSeedPrayerRequests((prev) => prev.filter((r) => r.id !== requestId));
              }}
              onNotify={showToast}
            />
          </div>
        )}

        {/* PROFILE, CHURCH PANEL, REPOSTS & SAVED SERMONS VIEW */}
        {mainView === 'profile' && (
          <div className="flex-1 overflow-y-auto">
            <div className="w-full max-w-4xl mx-auto px-4 sm:px-6 py-6 pb-24 lg:pb-10 space-y-6">
              {/* Account Header Card */}
              <div className="rounded-2xl bg-white dark:bg-[#141419] border border-black/10 dark:border-white/10 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm dark:shadow-none">
                <div className="flex items-center gap-4">
                  <div className="w-16 h-16 rounded-full overflow-hidden bg-black/5 dark:bg-[#1B1B21] border border-black/10 dark:border-white/10 flex items-center justify-center shrink-0">
                    {user?.photoURL ? (
                      <img
                        src={user.photoURL}
                        alt={user.displayName || 'Perfil'}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <UserIcon className="w-7 h-7 text-[#B47409] dark:text-[#E5A93C]" />
                    )}
                  </div>
                  <div className="space-y-1">
                    <h2 className="text-xl font-bold text-[#141418] dark:text-[#F4F3EF]">
                      {user ? user.displayName || 'Membro da Comunidade' : 'Visitante'}
                    </h2>
                    <p className="text-xs text-[#5A5852] dark:text-[#A6A39B]">
                      {activeUserChurch
                        ? `Administrador de ${activeUserChurch.name} (${activeUserChurch.handle})`
                        : user
                          ? 'Conta pessoal · Podes seguir igrejas e iniciar lives'
                          : 'Inicia sessão com o Google para sincronizar os teus favoritos ou entrar como igreja'}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {user ? (
                    <>
                      <button
                        onClick={handleSwitchAccount}
                        className="h-10 px-4 rounded-xl bg-black/5 dark:bg-[#1B1B21] border border-black/10 dark:border-white/10 text-xs font-semibold text-[#141418] dark:text-white hover:bg-black/10 dark:hover:bg-[#23232B] cursor-pointer"
                      >
                        Trocar Conta / Igreja
                      </button>
                      <button
                        onClick={() => signOutAccount()}
                        className="h-10 px-4 rounded-xl bg-black/5 dark:bg-[#1B1B21] border border-black/10 dark:border-white/10 text-xs font-semibold text-[#141418] dark:text-white hover:bg-black/10 dark:hover:bg-[#23232B] flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <LogOut className="w-4 h-4" />
                        <span>Sair</span>
                      </button>
                    </>
                  ) : (
                    <button
                      onClick={() =>
                        requireAuth('Entra como igreja ou membro para guardar cultos e transmitir.')
                      }
                      className="h-11 px-5 rounded-xl bg-[#D98218] dark:bg-[#E5A93C] text-white dark:text-[#0B0B0E] text-xs font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <LogIn className="w-4 h-4" />
                      <span>Entrar / Outras Igrejas</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Theme & Quick Access Shortcuts (Great for Mobile) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="rounded-2xl bg-white dark:bg-[#141419] border border-black/10 dark:border-white/10 p-4 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-[#141418] dark:text-[#F4F3EF]">
                      Aparência
                    </p>
                    <p className="text-[11px] text-[#5A5852] dark:text-[#A6A39B]">
                      {theme === 'dark' ? 'Modo Escuro' : 'Modo Claro'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 p-1 rounded-xl bg-black/5 dark:bg-[#1B1B21]">
                    <button
                      onClick={() => setTheme('light')}
                      className={`p-2 rounded-lg cursor-pointer ${
                        theme === 'light'
                          ? 'bg-[#D98218] text-white'
                          : 'text-[#5A5852] dark:text-[#A6A39B]'
                      }`}
                      aria-label="Modo claro"
                    >
                      <Sun className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => setTheme('dark')}
                      className={`p-2 rounded-lg cursor-pointer ${
                        theme === 'dark'
                          ? 'bg-[#E5A93C] text-[#0B0B0E]'
                          : 'text-[#5A5852] dark:text-[#A6A39B]'
                      }`}
                      aria-label="Modo escuro"
                    >
                      <Moon className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <button
                  onClick={() => setMainView('prayer')}
                  className="rounded-2xl bg-white dark:bg-[#141419] border border-black/10 dark:border-white/10 p-4 flex items-center justify-between text-left hover:border-[#D98218]/40 dark:hover:border-[#E5A93C]/40 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <HeartHandshake className="w-5 h-5 text-[#B47409] dark:text-[#E5A93C]" />
                    <div>
                      <p className="text-xs font-semibold text-[#141418] dark:text-[#F4F3EF]">
                        Canto de Oração
                      </p>
                      <p className="text-[11px] text-[#5A5852] dark:text-[#A6A39B]">
                        {pendingAdminPrayerCount > 0
                          ? `${pendingAdminPrayerCount} pedidos novos`
                          : 'Enviar pedido anónimo'}
                      </p>
                    </div>
                  </div>
                </button>

                <button
                  onClick={() => setMainView('inbox')}
                  className="rounded-2xl bg-white dark:bg-[#141419] border border-black/10 dark:border-white/10 p-4 flex items-center justify-between text-left hover:border-[#D98218]/40 dark:hover:border-[#E5A93C]/40 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <Bell className="w-5 h-5 text-[#B47409] dark:text-[#E5A93C]" />
                    <div>
                      <p className="text-xs font-semibold text-[#141418] dark:text-[#F4F3EF]">
                        Atividade
                      </p>
                      <p className="text-[11px] text-[#5A5852] dark:text-[#A6A39B]">
                        {unreadActivitiesCount} notificações por ler
                      </p>
                    </div>
                  </div>
                </button>

                <button
                  onClick={() => setMainView('admin')}
                  className="rounded-2xl bg-white dark:bg-[#141419] border border-black/10 dark:border-white/10 p-4 flex items-center justify-between text-left hover:border-[#D98218]/40 dark:hover:border-[#E5A93C]/40 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <ShieldCheck className="w-5 h-5 text-[#B47409] dark:text-[#E5A93C]" />
                    <div>
                      <p className="text-xs font-semibold text-[#141418] dark:text-[#F4F3EF]">
                        Gestão da Plataforma
                      </p>
                      <p className="text-[11px] text-[#5A5852] dark:text-[#A6A39B]">
                        {isOwner ? 'Acesso de proprietário ativo' : 'Painel do proprietário'}
                      </p>
                    </div>
                  </div>
                </button>
              </div>

              {/* Church Creator Analytics Panel */}
              {activeUserChurch && (
                <div className="rounded-2xl bg-white dark:bg-[#141419] border border-black/10 dark:border-white/10 p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <ChurchIcon className="w-5 h-5 text-[#B47409] dark:text-[#E5A93C]" />
                      <h3 className="text-base font-bold text-[#141418] dark:text-[#F4F3EF]">
                        Painel da Igreja — {activeUserChurch.name}
                      </h3>
                      {activeUserChurch.isVerifiedChurch && (
                        <BadgeCheck className="w-4 h-4 text-[#B47409] dark:text-[#E5A93C]" />
                      )}
                    </div>

                    {userChurches.length > 1 && (
                      <div className="flex flex-wrap gap-1.5">
                        {userChurches.map((ch) => (
                          <button
                            key={ch.id}
                            onClick={() => setSelectedUserChurchId(ch.id)}
                            className={`px-3 py-1 rounded-lg text-xs font-medium cursor-pointer ${
                              activeUserChurch.id === ch.id
                                ? 'bg-[#D98218] dark:bg-[#E5A93C] text-white dark:text-[#0B0B0E]'
                                : 'bg-black/5 dark:bg-[#1B1B21] text-[#5A5852] dark:text-[#A6A39B]'
                            }`}
                          >
                            {ch.name}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    <div className="p-3 rounded-xl bg-[#F7F6F2] dark:bg-[#1B1B21]">
                      <p className="text-[11px] text-[#5A5852] dark:text-[#A6A39B]">Seguidores</p>
                      <p className="text-lg font-bold font-mono-nums text-[#141418] dark:text-[#F4F3EF]">
                        {activeUserChurch.followersCount.toLocaleString('pt-PT')}
                      </p>
                    </div>
                    <div className="p-3 rounded-xl bg-[#F7F6F2] dark:bg-[#1B1B21]">
                      <p className="text-[11px] text-[#5A5852] dark:text-[#A6A39B]">Visualizações</p>
                      <p className="text-lg font-bold font-mono-nums text-[#141418] dark:text-[#F4F3EF]">
                        {activeChurchTotals.views.toLocaleString('pt-PT')}
                      </p>
                    </div>
                    <div className="p-3 rounded-xl bg-[#F7F6F2] dark:bg-[#1B1B21]">
                      <p className="text-[11px] text-[#5A5852] dark:text-[#A6A39B]">Améns</p>
                      <p className="text-lg font-bold font-mono-nums text-[#141418] dark:text-[#F4F3EF]">
                        {activeChurchTotals.likes.toLocaleString('pt-PT')}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Reposted Videos */}
              {repostedVideosList.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-lg font-semibold text-[#141418] dark:text-[#F4F3EF] flex items-center gap-2">
                    <Repeat2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                    <span>Republicados ({repostedVideosList.length})</span>
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {repostedVideosList.map((v) => (
                      <button
                        key={v.id}
                        onClick={() => handleOpenVideoInFeed(v.id)}
                        className="text-left rounded-2xl overflow-hidden bg-white dark:bg-[#141419] border border-black/10 dark:border-white/8 hover:border-emerald-500/40 transition-colors cursor-pointer"
                      >
                        <div className="aspect-video bg-black overflow-hidden">
                          {v.thumbnailUrl && (
                            <img
                              src={v.thumbnailUrl}
                              alt={v.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          )}
                        </div>
                        <div className="p-3.5 space-y-1">
                          <p className="text-sm font-semibold text-[#141418] dark:text-[#F4F3EF] line-clamp-2">
                            {v.title}
                          </p>
                          <p className="text-xs text-[#5A5852] dark:text-[#A6A39B]">
                            {v.churchName}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Scheduled Reminders */}
              <div className="space-y-3">
                <h3 className="text-lg font-semibold text-[#141418] dark:text-[#F4F3EF] flex items-center gap-2">
                  <BellRing className="w-5 h-5 text-[#B47409] dark:text-[#E5A93C]" />
                  <span>Lembretes Agendados ({sortedReminders.length})</span>
                </h3>
                {sortedReminders.length === 0 ? (
                  <div className="p-6 rounded-2xl bg-white dark:bg-[#141419] border border-black/10 dark:border-white/8 text-center text-sm text-[#5A5852] dark:text-[#A6A39B]">
                    Ainda não tens lembretes agendados. Toca em &quot;Lembrar&quot; em qualquer vídeo para receber um aviso mais tarde.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {sortedReminders.map((rem) => {
                      const videoMatch = allVideos.find((v) => v.id === rem.videoId);
                      const timeLabel = new Date(rem.remindAtMs).toLocaleString('pt-PT', {
                        day: '2-digit',
                        month: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      });
                      return (
                        <div
                          key={rem.id}
                          className="p-3.5 rounded-2xl bg-white dark:bg-[#141419] border border-black/10 dark:border-white/10 flex items-center gap-3"
                        >
                          <button
                            type="button"
                            onClick={() => handleOpenVideoInFeed(rem.videoId)}
                            className="w-20 h-14 rounded-xl bg-black overflow-hidden shrink-0 cursor-pointer"
                          >
                            {rem.thumbnailUrl && (
                              <img
                                src={rem.thumbnailUrl}
                                alt={rem.videoTitle}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            )}
                          </button>
                          <div className="min-w-0 flex-1 space-y-1">
                            <button
                              type="button"
                              onClick={() => handleOpenVideoInFeed(rem.videoId)}
                              className="text-left text-xs font-semibold text-[#141418] dark:text-[#F4F3EF] hover:text-[#B47409] dark:hover:text-[#E5A93C] line-clamp-1 cursor-pointer"
                            >
                              {rem.videoTitle}
                            </button>
                            <p className="text-[11px] text-[#5A5852] dark:text-[#A6A39B] truncate">
                              {rem.churchName}
                            </p>
                            <div className="flex items-center gap-2 text-[11px] font-medium text-[#B47409] dark:text-[#E5A93C]">
                              <Clock className="w-3 h-3 shrink-0" />
                              <span>{timeLabel}</span>
                              <span className="text-[#78756E] dark:text-[#8E8B82]">·</span>
                              <span className={rem.notified ? 'text-emerald-600 dark:text-emerald-400' : ''}>
                                {rem.notified ? 'Notificado' : 'Pendente'}
                              </span>
                            </div>
                            {rem.note && (
                              <p className="text-[11px] text-[#5A5852] dark:text-[#A6A39B] italic line-clamp-1">
                                &ldquo;{rem.note}&rdquo;
                              </p>
                            )}
                          </div>
                          <div className="flex flex-col gap-1.5 shrink-0">
                            {videoMatch && (
                              <button
                                type="button"
                                onClick={() => setReminderVideo(videoMatch)}
                                className="px-2.5 py-1.5 rounded-lg bg-black/5 dark:bg-white/5 text-[11px] font-medium text-[#141418] dark:text-[#F4F3EF] hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
                              >
                                Editar
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleRemoveReminder(rem.videoId)}
                              className="px-2.5 py-1.5 rounded-lg bg-red-500/10 text-red-700 dark:text-red-300 hover:bg-red-500/20 flex items-center justify-center cursor-pointer"
                              aria-label="Remover lembrete"
                              title="Remover lembrete"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Saved Videos */}
              <div className="space-y-3">
                <h3 className="text-lg font-semibold text-[#141418] dark:text-[#F4F3EF]">
                  Cultos e Vídeos Guardados ({savedVideosList.length})
                </h3>
                {savedVideosList.length === 0 ? (
                  <div className="p-8 rounded-2xl bg-white dark:bg-[#141419] border border-black/10 dark:border-white/8 text-center text-sm text-[#5A5852] dark:text-[#A6A39B]">
                    Ainda não guardaste nenhum culto. Toca no ícone de marcador em qualquer vídeo para o rever mais tarde.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {savedVideosList.map((v) => (
                      <button
                        key={v.id}
                        onClick={() => handleOpenVideoInFeed(v.id)}
                        className="text-left rounded-2xl overflow-hidden bg-white dark:bg-[#141419] border border-black/10 dark:border-white/8 hover:border-[#D98218]/40 dark:hover:border-[#E5A93C]/40 transition-colors cursor-pointer"
                      >
                        <div className="aspect-video bg-black overflow-hidden">
                          {v.thumbnailUrl && (
                            <img
                              src={v.thumbnailUrl}
                              alt={v.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          )}
                        </div>
                        <div className="p-3.5 space-y-1">
                          <p className="text-sm font-semibold text-[#141418] dark:text-[#F4F3EF] line-clamp-2">
                            {v.title}
                          </p>
                          <p className="text-xs text-[#5A5852] dark:text-[#A6A39B]">
                            {v.churchName}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Mobile Fixed Bottom Tab Bar (<= 60px, 44px+ hitboxes) */}
      <nav
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 h-[60px] bg-white/95 dark:bg-[#0E0E12]/95 backdrop-blur-md border-t border-black/10 dark:border-white/10 grid grid-cols-5 items-center"
        aria-label="Navegação inferior"
      >
        <button
          onClick={() => setMainView('feed')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
            mainView === 'feed'
              ? 'text-[#B47409] dark:text-[#E5A93C]'
              : 'text-[#5A5852] dark:text-[#A6A39B]'
          }`}
        >
          <Film className="w-5 h-5" />
          <span className="text-[10px] font-medium">Início</span>
        </button>

        <button
          onClick={() => {
            setMainView('live');
            fetchLiveRooms();
          }}
          className={`min-h-[44px] relative flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
            mainView === 'live'
              ? 'text-[#B47409] dark:text-[#E5A93C]'
              : 'text-[#5A5852] dark:text-[#A6A39B]'
          }`}
        >
          <Radio className="w-5 h-5" />
          <span className="text-[10px] font-medium">Ao Vivo</span>
          {liveRooms.length > 0 && (
            <span className="absolute top-1.5 right-4 w-2 h-2 rounded-full bg-red-500" />
          )}
        </button>

        <button
          onClick={() => setMainView('publish')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
            mainView === 'publish'
              ? 'text-[#B47409] dark:text-[#E5A93C]'
              : 'text-[#5A5852] dark:text-[#A6A39B]'
          }`}
        >
          <PlusSquare className="w-5 h-5" />
          <span className="text-[10px] font-medium">Publicar</span>
        </button>

        <button
          onClick={() => setMainView('churches')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
            mainView === 'churches'
              ? 'text-[#B47409] dark:text-[#E5A93C]'
              : 'text-[#5A5852] dark:text-[#A6A39B]'
          }`}
        >
          <Compass className="w-5 h-5" />
          <span className="text-[10px] font-medium">Igrejas</span>
        </button>

        <button
          onClick={() => setMainView('profile')}
          className={`min-h-[44px] relative flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
            mainView === 'profile' ||
            mainView === 'admin' ||
            mainView === 'inbox' ||
            mainView === 'prayer'
              ? 'text-[#B47409] dark:text-[#E5A93C]'
              : 'text-[#5A5852] dark:text-[#A6A39B]'
          }`}
        >
          <UserIcon className="w-5 h-5" />
          <span className="text-[10px] font-medium">Perfil</span>
          {unreadActivitiesCount > 0 && (
            <span className="absolute top-1.5 right-4 w-2 h-2 rounded-full bg-[#D98218] dark:bg-[#E5A93C]" />
          )}
        </button>
      </nav>

      {/* Modals & Drawers */}
      <CommentsDrawer
        video={commentsVideo}
        onClose={() => setCommentsVideo(null)}
        onRequireAuth={requireAuth}
        onLocalCommentAdded={(vid) => {
          setSeedVideosState((prev) =>
            prev.map((v) => (v.id === vid ? { ...v, commentsCount: v.commentsCount + 1 } : v)),
          );
        }}
      />

      <DuetModal
        sourceVideo={duetSourceVideo}
        userChurch={activeUserChurch}
        onClose={() => setDuetSourceVideo(null)}
        onRequireAuth={requireAuth}
        onPublished={(vid) => {
          showToast('Testemunho / Dueto publicado no feed!');
          handleOpenVideoInFeed(vid);
        }}
      />

      <AudioSeriesModal
        audioTitle={audioModalTitle}
        videos={allVideos}
        onClose={() => setAudioModalTitle(null)}
        onSelectVideo={handleOpenVideoInFeed}
      />

      <ReminderModal
        video={reminderVideo}
        existingReminder={
          reminderVideo ? reminders.find((r) => r.videoId === reminderVideo.id) || null : null
        }
        onClose={() => setReminderVideo(null)}
        onSaveReminder={handleSaveReminder}
        onRemoveReminder={handleRemoveReminder}
      />

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        reason={authReason}
        onAfterSignIn={(intent) => {
          if (intent === 'church') {
            setMainView('publish');
          }
        }}
      />

      {/* Due Reminder Actionable Toast */}
      {dueReminderAlert && (
        <div
          className="fixed bottom-20 lg:bottom-6 right-4 left-4 sm:left-auto sm:w-96 z-50 p-4 rounded-2xl bg-white dark:bg-[#141419] border border-[#D98218]/60 dark:border-[#E5A93C]/60 shadow-2xl flex items-start gap-3"
          role="status"
          aria-live="polite"
        >
          <div className="w-10 h-10 rounded-xl bg-[#D98218]/15 dark:bg-[#E5A93C]/15 text-[#B47409] dark:text-[#E5A93C] flex items-center justify-center shrink-0">
            <BellRing className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs font-bold text-[#141418] dark:text-[#F4F3EF]">
                Hora do Culto Agendado
              </p>
              <button
                type="button"
                onClick={() => setDueReminderAlert(null)}
                className="text-[#5A5852] dark:text-[#A6A39B] hover:text-[#141418] dark:hover:text-white cursor-pointer"
                aria-label="Dispensar lembrete"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs font-medium text-[#141418] dark:text-[#F4F3EF] line-clamp-1">
              {dueReminderAlert.videoTitle}
            </p>
            <p className="text-[11px] text-[#5A5852] dark:text-[#A6A39B] truncate">
              {dueReminderAlert.churchName}
              {dueReminderAlert.note ? ` · ${dueReminderAlert.note}` : ''}
            </p>
            <div className="pt-1 flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const vid = dueReminderAlert.videoId;
                  setDueReminderAlert(null);
                  handleOpenVideoInFeed(vid);
                }}
                className="px-3 py-1.5 rounded-lg bg-[#D98218] dark:bg-[#E5A93C] text-white dark:text-[#0B0B0E] text-xs font-semibold cursor-pointer"
              >
                Assistir agora
              </button>
              <button
                type="button"
                onClick={() => setDueReminderAlert(null)}
                className="px-3 py-1.5 rounded-lg bg-black/5 dark:bg-white/5 text-xs font-medium text-[#5A5852] dark:text-[#A6A39B] cursor-pointer"
              >
                Depois
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Non-blocking Toast */}
      {toastMessage && (
        <div className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-white dark:bg-[#1B1B21] border border-[#D98218]/40 dark:border-[#E5A93C]/40 text-xs font-medium text-[#141418] dark:text-[#F4F3EF] shadow-xl">
          {toastMessage}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppShell />
    </ErrorBoundary>
  );
}

export type VideoCategory =
  | 'Culto Completo'
  | 'Louvor'
  | 'Palavra'
  | 'Jovens'
  | 'Oração'
  | 'Estudo Bíblico';

export type LiveCategory =
  | 'Culto ao Vivo'
  | 'Louvor'
  | 'Oração'
  | 'Palavra'
  | 'Jovens'
  | 'Testemunho';

export interface VideoChapter {
  timeSeconds: number;
  label: string;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  photoURL: string;
  accountType: 'member' | 'church';
  churchId: string;
  bio: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Church {
  id: string;
  ownerId: string;
  name: string;
  handle: string;
  city: string;
  denomination: string;
  description: string;
  avatarUrl: string;
  coverUrl: string;
  visibility: 'public';
  status?: 'active' | 'suspended';
  isVerifiedChurch?: boolean;
  followersCount: number;
  videosCount: number;
  isSeed?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ChurchVideo {
  id: string;
  churchId: string;
  authorId: string;
  churchName: string;
  churchHandle: string;
  churchAvatar: string;
  title: string;
  description: string;
  category: VideoCategory;
  format: 'full' | 'short';
  visibility: 'public';
  videoUrl: string;
  thumbnailUrl: string;
  durationSeconds: number;
  audioTitle: string;
  likesCount: number;
  commentsCount: number;
  savesCount: number;
  sharesCount: number;
  viewsCount: number;
  chapters: VideoChapter[];
  hashtags?: string[];
  isFeatured?: boolean;
  duetSourceId?: string;
  isSeed?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface VideoComment {
  id: string;
  videoId: string;
  authorId: string;
  authorName: string;
  authorAvatar: string;
  text: string;
  isPrayerRequest: boolean;
  visibility: 'public';
  createdAt?: unknown;
}

export interface LiveStream {
  id: string;
  hostId: string;
  hostName: string;
  hostAvatar: string;
  churchId: string;
  churchName: string;
  title: string;
  category: LiveCategory;
  visibility: 'public';
  pinnedVerse: string;
  goalTitle: string;
  goalTarget: number;
  goalCurrent: number;
  status: 'live' | 'ended';
  viewerCount: number;
  likesCount: number;
  startedAt?: unknown;
  endedAt?: unknown;
  updatedAt?: unknown;
  isDemoRoom?: boolean;
  previewImage?: string;
}

export interface LiveMessage {
  id: string;
  streamId: string;
  senderId: string;
  senderName: string;
  senderAvatar: string;
  text: string;
  type: 'chat' | 'gift' | 'prayer' | 'join';
  giftName: string;
  giftValue: number;
  visibility: 'public';
  createdAtMs?: number;
}

export interface GiftItem {
  id: string;
  name: string;
  subtitle: string;
  points: number;
  emoji: string;
  accentColor: string;
}

export interface CoHostRequest {
  clientId: string;
  userId: string;
  userName: string;
  userAvatar: string;
}

export interface PlatformSettings {
  announcement: string;
  allowMemberLive: boolean;
  allowChurchRegistration: boolean;
  maxUploadMb: number;
}

export interface ActivityItem {
  id: string;
  type: 'like' | 'comment' | 'follow' | 'live' | 'repost' | 'prayer' | 'reminder';
  actorName: string;
  text: string;
  timeLabel: string;
  targetVideoId?: string;
  targetChurchId?: string;
  unread?: boolean;
}

export interface VideoReminder {
  id: string;
  videoId: string;
  videoTitle: string;
  churchName: string;
  thumbnailUrl: string;
  remindAtMs: number;
  note?: string;
  notified: boolean;
  createdAtMs: number;
}

export type PrayerCategory =
  | 'Família'
  | 'Saúde'
  | 'Direção'
  | 'Gratidão'
  | 'Libertação'
  | 'Outro';

export type PrayerStatus = 'pending' | 'praying' | 'answered';

export interface AnonymousPrayerRequest {
  id: string;
  churchId: string;
  churchName: string;
  category: PrayerCategory;
  text: string;
  isAnonymous: true;
  status: PrayerStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
  isLocalSeed?: boolean;
}

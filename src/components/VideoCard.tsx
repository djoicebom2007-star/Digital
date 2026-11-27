import React, { useEffect, useRef, useState } from 'react';
import {
  BadgeCheck,
  BellRing,
  Bookmark,
  Check,
  Disc3,
  Eye,
  EyeOff,
  FastForward,
  Heart,
  Maximize2,
  MessageCircle,
  Minimize2,
  Pause,
  PictureInPicture2,
  Play,
  Plus,
  Repeat2,
  RotateCcw,
  RotateCw,
  Share2,
  SplitSquareHorizontal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ChurchVideo } from '../types';

interface FloatingHeart {
  id: number;
  x: number;
  y: number;
}

interface VideoCardProps {
  video: ChurchVideo;
  isChurchVerified?: boolean;
  isActive: boolean;
  isLiked: boolean;
  isSaved: boolean;
  isReposted: boolean;
  isFollowing: boolean;
  isMuted: boolean;
  hasReminder?: boolean;
  autoAdvance: boolean;
  onToggleAutoAdvance: () => void;
  onVideoEnded: () => void;
  onToggleMute: () => void;
  onToggleLike: (video: ChurchVideo) => void;
  onToggleSave: (video: ChurchVideo) => void;
  onToggleRepost: (video: ChurchVideo) => void;
  onToggleFollow: (churchId: string, churchName: string) => void;
  onOpenComments: (video: ChurchVideo) => void;
  onOpenDuet: (video: ChurchVideo) => void;
  onOpenReminder: (video: ChurchVideo) => void;
  onShare: (video: ChurchVideo) => void;
  onOpenChurch: (churchId: string) => void;
  onOpenAudio: (audioTitle: string) => void;
  onSelectHashtag: (tag: string) => void;
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const mins = Math.floor(sec / 60);
  const secs = Math.floor(sec % 60);
  const hrs = Math.floor(mins / 60);
  if (hrs > 0) {
    const remMins = mins % 60;
    return `${hrs}:${String(remMins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function formatCompactCount(n: number): string {
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

export const VideoCard: React.FC<VideoCardProps> = ({
  video,
  isChurchVerified,
  isActive,
  isLiked,
  isSaved,
  isReposted,
  isFollowing,
  isMuted,
  hasReminder = false,
  autoAdvance,
  onToggleAutoAdvance,
  onVideoEnded,
  onToggleMute,
  onToggleLike,
  onToggleSave,
  onToggleRepost,
  onToggleFollow,
  onOpenComments,
  onOpenDuet,
  onOpenReminder,
  onShare,
  onOpenChurch,
  onOpenAudio,
  onSelectHashtag,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const lastTapRef = useRef<number>(0);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(video.durationSeconds || 20);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isHoldSpeed2x, setIsHoldSpeed2x] = useState(false);
  const [cinemaMode, setCinemaMode] = useState(video.format === 'full');
  const [clearMode, setClearMode] = useState(false);
  const [expandedDesc, setExpandedDesc] = useState(false);
  const [showChapters, setShowChapters] = useState(false);
  const [floatingHearts, setFloatingHearts] = useState<FloatingHeart[]>([]);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.muted = isMuted;
  }, [isMuted]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.playbackRate = isHoldSpeed2x ? 2 : playbackRate;
  }, [playbackRate, isHoldSpeed2x]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (isActive) {
      el.play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    } else {
      el.pause();
      setIsPlaying(false);
    }
  }, [isActive]);

  const spawnFloatingHeart = (clientX: number, clientY: number, container: HTMLElement) => {
    const rect = container.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const id = Date.now() + Math.random();
    setFloatingHearts((prev) => [...prev.slice(-8), { id, x, y }]);
    window.setTimeout(() => {
      setFloatingHearts((prev) => prev.filter((item) => item.id !== id));
    }, 1250);
  };

  const handleVideoSurfaceClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const now = Date.now();
    const el = videoRef.current;

    if (now - lastTapRef.current < 280) {
      spawnFloatingHeart(e.clientX, e.clientY, e.currentTarget);
      if (!isLiked) {
        onToggleLike(video);
      }
      lastTapRef.current = 0;
      return;
    }

    lastTapRef.current = now;
    window.setTimeout(() => {
      if (lastTapRef.current === now && el && !isHoldSpeed2x) {
        if (el.paused) {
          el.play().then(() => setIsPlaying(true)).catch(() => {});
        } else {
          el.pause();
          setIsPlaying(false);
        }
      }
    }, 290);
  };

  const handlePointerDown = () => {
    holdTimerRef.current = window.setTimeout(() => {
      setIsHoldSpeed2x(true);
    }, 380);
  };

  const handlePointerUpOrLeave = () => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (isHoldSpeed2x) {
      setIsHoldSpeed2x(false);
    }
  };

  const handleSeek = (newTime: number) => {
    const el = videoRef.current;
    if (!el) return;
    const clamped = Math.max(0, Math.min(duration || 1, newTime));
    el.currentTime = clamped;
    setCurrentTime(clamped);
  };

  const cyclePlaybackRate = () => {
    const rates = [0.75, 1, 1.25, 1.5, 2];
    const next = rates[(rates.indexOf(playbackRate) + 1) % rates.length];
    setPlaybackRate(next);
  };

  const handlePictureInPicture = async () => {
    const el = videoRef.current;
    if (!el || !('requestPictureInPicture' in el)) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await el.requestPictureInPicture();
      }
    } catch {
      // browser blocked PiP
    }
  };

  const activeChapter =
    video.chapters.length > 0
      ? [...video.chapters].reverse().find((ch) => currentTime >= ch.timeSeconds) || video.chapters[0]
      : null;

  return (
    <article
      className={`relative w-full h-full flex items-center justify-center select-none overflow-hidden ${
        cinemaMode
          ? 'bg-[#EAE6DC] dark:bg-[#0B0B0E] lg:px-6 lg:py-4'
          : 'bg-[#E5E0D5] dark:bg-black'
      }`}
    >
      <div
        className={`relative w-full h-full flex items-center justify-center overflow-hidden bg-black ${
          cinemaMode
            ? 'lg:max-w-5xl lg:aspect-video lg:h-auto lg:max-h-[82vh] lg:rounded-2xl lg:border lg:border-black/15 dark:lg:border-white/10 lg:shadow-xl'
            : 'lg:max-w-[460px] lg:h-[calc(100vh-56px)] lg:rounded-2xl lg:border lg:border-black/15 dark:lg:border-white/10 lg:shadow-xl'
        }`}
      >
        {/* Video element */}
        <div
          className="relative w-full h-full cursor-pointer"
          onClick={handleVideoSurfaceClick}
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerUpOrLeave}
          onPointerLeave={handlePointerUpOrLeave}
        >
          <video
            ref={videoRef}
            src={video.videoUrl}
            poster={video.thumbnailUrl}
            loop={!autoAdvance}
            playsInline
            preload="metadata"
            onEnded={() => {
              if (autoAdvance) onVideoEnded();
            }}
            onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
            onLoadedMetadata={(e) => {
              if (e.currentTarget.duration && Number.isFinite(e.currentTarget.duration)) {
                setDuration(e.currentTarget.duration);
              }
            }}
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            className={`w-full h-full ${cinemaMode ? 'object-contain bg-black' : 'object-cover'}`}
          />

          {/* Center play indicator when paused */}
          {!isPlaying && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none bg-black/20">
              <div className="w-16 h-16 rounded-full bg-black/55 backdrop-blur-md border border-white/15 flex items-center justify-center">
                <Play className="w-7 h-7 text-white fill-white ml-0.5" />
              </div>
            </div>
          )}

          {/* 2x Long-Press Indicator */}
          {isHoldSpeed2x && (
            <div className="absolute top-16 left-1/2 -translate-x-1/2 px-3 py-1 rounded-lg bg-black/75 backdrop-blur-md text-xs font-mono-nums font-medium text-[#E5A93C] pointer-events-none">
              Velocidade 2.0x
            </div>
          )}

          {/* Double-Tap Floating Hearts */}
          {floatingHearts.map((heart) => (
            <div
              key={heart.id}
              style={{ left: heart.x - 20, top: heart.y - 20 }}
              className="absolute pointer-events-none animate-float-heart z-30"
            >
              <Heart className="w-11 h-11 text-[#E5A93C] fill-[#E5A93C] drop-shadow-lg" />
            </div>
          ))}
        </div>

        {/* Top Utility Controls (Lembrete, Auto-Scroll, Mute, Cinema/Vertical, Clear Mode) */}
        <div className="absolute top-14 lg:top-4 right-3 lg:right-4 z-20 flex items-center gap-1.5">
          <button
            onClick={(e) => {
              e.stopPropagation();
              onOpenReminder(video);
            }}
            className={`min-h-[44px] px-2.5 rounded-xl backdrop-blur-md border flex items-center gap-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              hasReminder
                ? 'bg-[#E5A93C] text-[#0B0B0E] border-[#E5A93C] font-semibold'
                : 'bg-black/50 text-white border-white/10 hover:bg-black/70'
            }`}
            title={hasReminder ? 'Lembrete agendado' : 'Agendar lembrete para assistir depois'}
            aria-label="Agendar lembrete"
          >
            <BellRing className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{hasReminder ? 'Agendado' : 'Lembrar'}</span>
          </button>

          <button
            onClick={(e) => {
              e.stopPropagation();
              onToggleAutoAdvance();
            }}
            className={`min-h-[44px] px-2.5 rounded-xl backdrop-blur-md border flex items-center gap-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              autoAdvance
                ? 'bg-[#E5A93C] text-[#0B0B0E] border-[#E5A93C]'
                : 'bg-black/50 text-white border-white/10 hover:bg-black/70'
            }`}
            title="Avanço automático ao terminar"
          >
            <FastForward className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Auto</span>
          </button>

          <button
            onClick={(e) => {
              e.stopPropagation();
              onToggleMute();
            }}
            className="min-h-[44px] min-w-[44px] rounded-xl bg-black/50 backdrop-blur-md border border-white/10 flex items-center justify-center text-white hover:bg-black/70 transition-colors cursor-pointer"
            aria-label={isMuted ? 'Ativar som' : 'Silenciar som'}
            title={isMuted ? 'Ativar som' : 'Silenciar som'}
          >
            {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            onClick={(e) => {
              e.stopPropagation();
              setCinemaMode((prev) => !prev);
            }}
            className="min-h-[44px] px-3 rounded-xl bg-black/50 backdrop-blur-md border border-white/10 flex items-center gap-1.5 text-xs font-medium text-white hover:bg-black/70 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title={cinemaMode ? 'Vista Vertical TikTok' : 'Modo Culto Completo (16:9)'}
          >
            {cinemaMode ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{cinemaMode ? 'Vertical' : 'Cinema'}</span>
          </button>

          <button
            onClick={(e) => {
              e.stopPropagation();
              setClearMode((prev) => !prev);
            }}
            className="min-h-[44px] min-w-[44px] rounded-xl bg-black/50 backdrop-blur-md border border-white/10 flex items-center justify-center text-white hover:bg-black/70 transition-colors cursor-pointer"
            aria-label={clearMode ? 'Mostrar controlos' : 'Modo limpo'}
            title={clearMode ? 'Mostrar sobreposições' : 'Modo limpo'}
          >
            {clearMode ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
          </button>
        </div>

        {/* Contrast Scrim & Bottom Info + TikTok Right Rail */}
        {!clearMode && (
          <>
            <div className="absolute inset-x-0 bottom-0 h-72 bg-gradient-to-t from-black/90 via-black/45 to-transparent pointer-events-none z-10" />

            {/* Right-Side TikTok Action Rail */}
            <div className="absolute right-2.5 lg:right-3 bottom-20 lg:bottom-16 z-20 flex flex-col items-center gap-2.5">
              {/* Church Avatar + Quick Follow */}
              <div className="relative mb-1">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenChurch(video.churchId);
                  }}
                  className="w-11 h-11 rounded-full overflow-hidden border-2 border-white/90 bg-[#1B1B21] flex items-center justify-center cursor-pointer"
                  aria-label={`Ver canal ${video.churchName}`}
                >
                  {!imgError && video.churchAvatar ? (
                    <img
                      src={video.churchAvatar}
                      alt={video.churchName}
                      referrerPolicy="no-referrer"
                      onError={() => setImgError(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-sm font-bold text-[#E5A93C]">
                      {video.churchName.slice(0, 2).toUpperCase()}
                    </span>
                  )}
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleFollow(video.churchId, video.churchName);
                  }}
                  className={`absolute -bottom-2 left-1/2 -translate-x-1/2 w-5 h-5 rounded-full flex items-center justify-center border border-black transition-colors cursor-pointer ${
                    isFollowing ? 'bg-white text-black' : 'bg-[#E5A93C] text-[#0B0B0E]'
                  }`}
                  aria-label={isFollowing ? 'A seguir igreja' : 'Seguir igreja'}
                >
                  {isFollowing ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                </button>
              </div>

              {/* Like / Amém */}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleLike(video);
                }}
                className="min-w-[44px] flex flex-col items-center gap-0.5 cursor-pointer group"
                aria-label="Enviar Amém"
              >
                <div className="w-10 h-10 rounded-full bg-black/45 backdrop-blur-sm flex items-center justify-center group-hover:scale-105 transition-transform">
                  <Heart
                    className={`w-5 h-5 transition-colors ${
                      isLiked ? 'text-[#E5A93C] fill-[#E5A93C]' : 'text-white'
                    }`}
                  />
                </div>
                <span className="text-[11px] font-mono-nums font-medium text-white drop-shadow">
                  {formatCompactCount(video.likesCount)}
                </span>
              </button>

              {/* Comments & Prayer Requests */}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenComments(video);
                }}
                className="min-w-[44px] flex flex-col items-center gap-0.5 cursor-pointer group"
                aria-label="Comentários e pedidos de oração"
              >
                <div className="w-10 h-10 rounded-full bg-black/45 backdrop-blur-sm flex items-center justify-center group-hover:scale-105 transition-transform">
                  <MessageCircle className="w-5 h-5 text-white" />
                </div>
                <span className="text-[11px] font-mono-nums font-medium text-white drop-shadow">
                  {formatCompactCount(video.commentsCount)}
                </span>
              </button>

              {/* Bookmark / Guardar */}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleSave(video);
                }}
                className="min-w-[44px] flex flex-col items-center gap-0.5 cursor-pointer group"
                aria-label="Guardar culto"
              >
                <div className="w-10 h-10 rounded-full bg-black/45 backdrop-blur-sm flex items-center justify-center group-hover:scale-105 transition-transform">
                  <Bookmark
                    className={`w-5 h-5 transition-colors ${
                      isSaved ? 'text-[#E5A93C] fill-[#E5A93C]' : 'text-white'
                    }`}
                  />
                </div>
                <span className="text-[11px] font-mono-nums font-medium text-white drop-shadow">
                  {formatCompactCount(video.savesCount)}
                </span>
              </button>

              {/* Repost (TikTok Repost) */}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleRepost(video);
                }}
                className="min-w-[44px] flex flex-col items-center gap-0.5 cursor-pointer group"
                aria-label="Republicar culto"
                title="Republicar para seguidores"
              >
                <div className="w-10 h-10 rounded-full bg-black/45 backdrop-blur-sm flex items-center justify-center group-hover:scale-105 transition-transform">
                  <Repeat2
                    className={`w-5 h-5 transition-colors ${
                      isReposted ? 'text-[#E5A93C]' : 'text-white'
                    }`}
                  />
                </div>
                <span className="text-[10px] font-medium text-white drop-shadow">
                  {isReposted ? 'Republicado' : 'Repostar'}
                </span>
              </button>

              {/* Duet / Testemunho (TikTok Duet) */}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenDuet(video);
                }}
                className="min-w-[44px] flex flex-col items-center gap-0.5 cursor-pointer group"
                aria-label="Fazer Dueto ou Testemunho"
                title="Dueto em ecrã dividido"
              >
                <div className="w-10 h-10 rounded-full bg-black/45 backdrop-blur-sm flex items-center justify-center group-hover:scale-105 transition-transform">
                  <SplitSquareHorizontal className="w-5 h-5 text-white" />
                </div>
                <span className="text-[10px] font-medium text-white drop-shadow">Dueto</span>
              </button>

              {/* Share */}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onShare(video);
                }}
                className="min-w-[44px] flex flex-col items-center gap-0.5 cursor-pointer group"
                aria-label="Partilhar vídeo"
              >
                <div className="w-10 h-10 rounded-full bg-black/45 backdrop-blur-sm flex items-center justify-center group-hover:scale-105 transition-transform">
                  <Share2 className="w-4 h-4 text-white" />
                </div>
                <span className="text-[11px] font-mono-nums font-medium text-white drop-shadow">
                  {formatCompactCount(video.sharesCount)}
                </span>
              </button>

              {/* TikTok Spinning Worship Audio Disc */}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenAudio(video.audioTitle);
                }}
                className="w-10 h-10 rounded-full bg-[#18181D] border-2 border-white/25 flex items-center justify-center cursor-pointer"
                aria-label="Ver todos os vídeos com este louvor ou série"
                title={video.audioTitle}
              >
                <Disc3 className={`w-5 h-5 text-[#E5A93C] ${isPlaying ? 'animate-spin-disc' : ''}`} />
              </button>
            </div>

            {/* Bottom-Left Info, Clean Unboxed Metadata & Interactive Chapters */}
            <div className="absolute left-3.5 right-16 bottom-16 lg:bottom-14 z-20 space-y-2">
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenChurch(video.churchId);
                  }}
                  className="text-sm font-semibold text-white hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>{video.churchHandle}</span>
                  {isChurchVerified && <BadgeCheck className="w-3.5 h-3.5 text-[#E5A93C]" />}
                </button>
                <span className="text-xs text-[#D4D2CC]" aria-hidden="true">
                  ·
                </span>
                <span className="text-xs text-[#E5A93C] font-medium">
                  {video.format === 'full' ? 'Culto Completo' : video.category}
                </span>
                <span className="text-xs text-[#D4D2CC]" aria-hidden="true">
                  ·
                </span>
                <span className="text-xs font-mono-nums text-[#D4D2CC]">{formatTime(duration)}</span>
              </div>

              <h3 className="text-base font-semibold text-white leading-snug line-clamp-2">
                {video.title}
              </h3>

              {video.description && (
                <div>
                  <p
                    className={`text-xs text-[#D4D2CC] leading-relaxed ${
                      expandedDesc ? '' : 'line-clamp-2'
                    }`}
                  >
                    {video.description}
                  </p>
                  {video.description.length > 90 && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setExpandedDesc((prev) => !prev);
                      }}
                      className="text-xs font-medium text-white/90 mt-0.5 hover:underline cursor-pointer"
                    >
                      {expandedDesc ? 'ver menos' : 'ver mais'}
                    </button>
                  )}
                </div>
              )}

              {/* Clickable Hashtags */}
              {video.hashtags && video.hashtags.length > 0 && (
                <div className="flex items-center gap-2 flex-wrap">
                  {video.hashtags.map((tag) => (
                    <button
                      key={tag}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectHashtag(tag);
                      }}
                      className="text-xs font-medium text-[#E5A93C] hover:underline cursor-pointer"
                    >
                      {tag.startsWith('#') ? tag : `#${tag}`}
                    </button>
                  ))}
                </div>
              )}

              {/* Chapters & Original Audio Row */}
              <div className="flex items-center gap-4 pt-0.5 flex-wrap">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenAudio(video.audioTitle);
                  }}
                  className="flex items-center gap-1.5 text-xs text-white/90 hover:text-[#E5A93C] transition-colors truncate max-w-[260px] cursor-pointer"
                >
                  <Disc3 className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{video.audioTitle}</span>
                </button>

                {video.chapters.length > 0 && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowChapters((prev) => !prev);
                    }}
                    className="text-xs font-medium text-[#E5A93C] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {showChapters ? 'Ocultar capítulos' : `Capítulos (${video.chapters.length})`}
                  </button>
                )}
              </div>

              {/* Expandable Chapter Jump Bar */}
              {showChapters && video.chapters.length > 0 && (
                <div
                  className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1"
                  onClick={(e) => e.stopPropagation()}
                >
                  {video.chapters.map((ch, idx) => {
                    const isCurrent = activeChapter?.label === ch.label;
                    return (
                      <button
                        key={`${ch.timeSeconds}_${idx}`}
                        onClick={() => handleSeek(ch.timeSeconds)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                          isCurrent
                            ? 'bg-[#E5A93C] text-[#0B0B0E]'
                            : 'bg-black/65 text-white border border-white/15 hover:bg-black/80'
                        }`}
                      >
                        <span className="font-mono-nums mr-1.5 opacity-80">
                          {formatTime(ch.timeSeconds)}
                        </span>
                        {ch.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Bottom Full-Length Video Scrubber & +/-15s / Speed / PiP Controls */}
            <div
              className="absolute inset-x-0 bottom-0 z-20 px-3 pb-2.5 pt-2 bg-black/60 backdrop-blur-sm border-t border-white/10 flex items-center gap-2"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                onClick={() => {
                  const el = videoRef.current;
                  if (!el) return;
                  if (el.paused) {
                    el.play().then(() => setIsPlaying(true)).catch(() => {});
                  } else {
                    el.pause();
                    setIsPlaying(false);
                  }
                }}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center text-white hover:text-[#E5A93C] cursor-pointer"
                aria-label={isPlaying ? 'Pausar' : 'Reproduzir'}
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 fill-white" />}
              </button>

              <button
                onClick={() => handleSeek(currentTime - 15)}
                className="hidden sm:flex min-h-[34px] min-w-[34px] items-center justify-center text-white/80 hover:text-white cursor-pointer"
                title="Recuar 15s"
                aria-label="Recuar 15 segundos"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>

              <button
                onClick={() => handleSeek(currentTime + 15)}
                className="hidden sm:flex min-h-[34px] min-w-[34px] items-center justify-center text-white/80 hover:text-white cursor-pointer"
                title="Avançar 15s"
                aria-label="Avançar 15 segundos"
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>

              <span className="text-[11px] font-mono-nums text-white/85 shrink-0">
                {formatTime(currentTime)} / {formatTime(duration)}
              </span>

              <input
                type="range"
                min={0}
                max={duration || 1}
                step={0.1}
                value={currentTime}
                onChange={(e) => handleSeek(Number(e.target.value))}
                aria-label="Progresso do vídeo"
                className="flex-1 h-1.5 accent-[#E5A93C] cursor-pointer bg-white/25 rounded-lg"
              />

              <button
                onClick={cyclePlaybackRate}
                className="px-2 py-1 rounded-md bg-white/10 hover:bg-white/20 text-[11px] font-mono-nums font-medium text-white whitespace-nowrap shrink-0 cursor-pointer"
                title="Alterar velocidade de reprodução"
              >
                {playbackRate}x
              </button>

              <button
                onClick={handlePictureInPicture}
                className="hidden sm:flex min-h-[36px] min-w-[36px] items-center justify-center text-white/80 hover:text-white cursor-pointer"
                title="Modo Picture-in-Picture"
                aria-label="Picture-in-Picture"
              >
                <PictureInPicture2 className="w-4 h-4" />
              </button>
            </div>
          </>
        )}
      </div>
    </article>
  );
};

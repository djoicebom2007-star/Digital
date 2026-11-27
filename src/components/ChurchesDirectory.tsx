import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  Check,
  MapPin,
  Play,
  Plus,
  Search,
  Users,
  Video,
} from 'lucide-react';
import { Church, ChurchVideo } from '../types';

interface ChurchesDirectoryProps {
  churches: Church[];
  videos: ChurchVideo[];
  followedChurchIds: Set<string>;
  selectedChurchId: string | null;
  searchQuery?: string;
  onSearchChange?: (value: string) => void;
  onSelectChurch: (churchId: string | null) => void;
  onToggleFollow: (churchId: string, churchName: string) => void;
  onOpenVideoInFeed: (videoId: string) => void;
}

export const ChurchesDirectory: React.FC<ChurchesDirectoryProps> = ({
  churches,
  videos,
  followedChurchIds,
  selectedChurchId,
  searchQuery,
  onSearchChange,
  onSelectChurch,
  onToggleFollow,
  onOpenVideoInFeed,
}) => {
  const [localSearch, setLocalSearch] = useState('');
  const search = searchQuery !== undefined ? searchQuery : localSearch;
  const setSearch = onSearchChange || setLocalSearch;

  const activeChurches = useMemo(
    () => churches.filter((c) => c.status !== 'suspended'),
    [churches],
  );

  const filteredChurches = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return activeChurches;
    return activeChurches.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.city.toLowerCase().includes(q) ||
        c.denomination.toLowerCase().includes(q) ||
        c.handle.toLowerCase().includes(q),
    );
  }, [activeChurches, search]);

  const activeChurch = selectedChurchId
    ? activeChurches.find((c) => c.id === selectedChurchId) || null
    : null;

  if (activeChurch) {
    const churchVideos = videos.filter((v) => v.churchId === activeChurch.id);
    const isFollowing = followedChurchIds.has(activeChurch.id);

    return (
      <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 py-6 pb-24 lg:pb-10 space-y-6">
        <button
          onClick={() => onSelectChurch(null)}
          className="min-h-[44px] inline-flex items-center gap-2 text-sm text-[#5A5852] dark:text-[#A6A39B] hover:text-[#141418] dark:hover:text-[#F4F3EF] transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Voltar às Igrejas</span>
        </button>

        {/* Church Header Banner */}
        <div className="rounded-2xl overflow-hidden bg-white dark:bg-[#141419] border border-black/10 dark:border-white/10">
          <div className="h-44 sm:h-56 relative bg-[#EFECE4] dark:bg-[#1B1B21]">
            {activeChurch.coverUrl && (
              <img
                src={activeChurch.coverUrl}
                alt={activeChurch.name}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-white dark:from-[#141419] via-white/30 dark:via-[#141419]/30 to-transparent" />
          </div>

          <div className="px-6 pb-6 -mt-12 relative flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="flex items-end gap-4">
              <div className="w-24 h-24 rounded-2xl overflow-hidden border-4 border-white dark:border-[#141419] bg-[#EFECE4] dark:bg-[#1B1B21] shrink-0">
                {activeChurch.avatarUrl ? (
                  <img
                    src={activeChurch.avatarUrl}
                    alt={activeChurch.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-xl font-bold text-[#B47409] dark:text-[#E5A93C]">
                    {activeChurch.name.slice(0, 2).toUpperCase()}
                  </div>
                )}
              </div>
              <div className="space-y-1 pb-1">
                <div className="flex items-center gap-2">
                  <h2 className="text-2xl font-bold text-[#141418] dark:text-[#F4F3EF]">
                    {activeChurch.name}
                  </h2>
                  {activeChurch.isVerifiedChurch && (
                    <BadgeCheck className="w-5 h-5 text-[#B47409] dark:text-[#E5A93C] shrink-0" />
                  )}
                </div>
                <p className="text-xs text-[#5A5852] dark:text-[#A6A39B]">
                  {activeChurch.handle} · {activeChurch.city} · {activeChurch.denomination}
                </p>
              </div>
            </div>

            <button
              onClick={() => onToggleFollow(activeChurch.id, activeChurch.name)}
              className={`h-11 px-5 rounded-xl text-sm font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                isFollowing
                  ? 'bg-[#EFECE4] dark:bg-[#1B1B21] text-[#141418] dark:text-[#F4F3EF] border border-black/10 dark:border-white/15'
                  : 'bg-[#D98218] dark:bg-[#E5A93C] text-white dark:text-[#0B0B0E] hover:opacity-95'
              }`}
            >
              {isFollowing ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              <span>{isFollowing ? 'A Seguir' : 'Seguir Igreja'}</span>
            </button>
          </div>

          <div className="px-6 pb-6 space-y-4">
            <p className="text-sm text-[#3A3833] dark:text-[#D4D2CC] max-w-2xl leading-relaxed">
              {activeChurch.description}
            </p>
            <div className="flex items-center gap-6 text-xs text-[#5A5852] dark:text-[#A6A39B] font-mono-nums">
              <span>{activeChurch.followersCount.toLocaleString('pt-PT')} seguidores</span>
              <span>{churchVideos.length} vídeos completos e destaques</span>
            </div>
          </div>
        </div>

        {/* Church Videos Grid */}
        <div className="space-y-3">
          <h3 className="text-lg font-semibold text-[#141418] dark:text-[#F4F3EF]">
            Cultos e Vídeos Publicados
          </h3>
          {churchVideos.length === 0 ? (
            <div className="p-10 rounded-2xl bg-white dark:bg-[#141419] border border-black/10 dark:border-white/8 text-center text-sm text-[#5A5852] dark:text-[#A6A39B]">
              Esta igreja ainda não publicou vídeos.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {churchVideos.map((v) => (
                <button
                  key={v.id}
                  onClick={() => onOpenVideoInFeed(v.id)}
                  className="group text-left rounded-2xl overflow-hidden bg-white dark:bg-[#141419] border border-black/10 dark:border-white/8 hover:border-[#D98218]/60 dark:hover:border-[#E5A93C]/40 transition-colors cursor-pointer"
                >
                  <div className="relative aspect-video bg-black overflow-hidden">
                    {v.thumbnailUrl ? (
                      <img
                        src={v.thumbnailUrl}
                        alt={v.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-[#1B1B21]">
                        <Video className="w-8 h-8 text-[#A6A39B]" />
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                    <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-xs text-white">
                      <span>{v.format === 'full' ? 'Culto Completo' : v.category}</span>
                      <span className="font-mono-nums">
                        {Math.floor(v.durationSeconds / 60)}:
                        {String(v.durationSeconds % 60).padStart(2, '0')}
                      </span>
                    </div>
                    <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                      <div className="w-12 h-12 rounded-full bg-black/65 flex items-center justify-center">
                        <Play className="w-5 h-5 text-white fill-white ml-0.5" />
                      </div>
                    </div>
                  </div>
                  <div className="p-4 space-y-1.5">
                    <h4 className="text-sm font-semibold text-[#141418] dark:text-[#F4F3EF] line-clamp-2">
                      {v.title}
                    </h4>
                    <p className="text-xs text-[#5A5852] dark:text-[#A6A39B] font-mono-nums">
                      {v.likesCount.toLocaleString('pt-PT')} améns · {v.commentsCount} comentários
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 pb-24 lg:pb-10 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-2xl font-bold text-[#141418] dark:text-[#F4F3EF]">
            Igrejas e Comunidades
          </h2>
          <p className="text-sm text-[#5A5852] dark:text-[#A6A39B]">
            Descobre canais oficiais de igrejas que partilham cultos completos e transmissões ao vivo.
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-[#7A7770] dark:text-[#78756E] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Procurar igreja ou cidade..."
            className="w-full h-11 pl-10 pr-4 rounded-xl bg-white dark:bg-[#141419] border border-black/10 dark:border-white/10 text-sm text-[#141418] dark:text-[#F4F3EF] placeholder:text-[#7A7770] dark:placeholder:text-[#78756E] focus:outline-none focus:border-[#D98218] dark:focus:border-[#E5A93C]"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredChurches.length === 0 && (
          <div className="md:col-span-2 lg:col-span-3 rounded-2xl bg-white dark:bg-[#141419] border border-black/10 dark:border-white/10 p-8 text-center space-y-3">
            <p className="text-sm font-semibold text-[#141418] dark:text-[#F4F3EF]">
              Nenhuma igreja encontrada para "{search.trim()}"
            </p>
            <button
              type="button"
              onClick={() => setSearch('')}
              className="h-9 px-4 rounded-xl bg-black/5 dark:bg-white/10 text-xs font-semibold text-[#141418] dark:text-white cursor-pointer"
            >
              Limpar pesquisa
            </button>
          </div>
        )}
        {filteredChurches.map((church) => {
          const isFollowing = followedChurchIds.has(church.id);
          const countVideos = videos.filter((v) => v.churchId === church.id).length;

          return (
            <div
              key={church.id}
              className="rounded-2xl overflow-hidden bg-white dark:bg-[#141419] border border-black/10 dark:border-white/8 flex flex-col justify-between"
            >
              <button
                onClick={() => onSelectChurch(church.id)}
                className="text-left cursor-pointer group"
              >
                <div className="h-32 relative bg-[#EFECE4] dark:bg-[#1B1B21] overflow-hidden">
                  {church.coverUrl && (
                    <img
                      src={church.coverUrl}
                      alt={church.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-white dark:from-[#141419] via-white/20 dark:via-[#141419]/20 to-transparent" />
                </div>

                <div className="px-5 pb-4 -mt-8 relative space-y-2.5">
                  <div className="w-16 h-16 rounded-2xl overflow-hidden border-2 border-white dark:border-[#141419] bg-[#EFECE4] dark:bg-[#1B1B21]">
                    {church.avatarUrl ? (
                      <img
                        src={church.avatarUrl}
                        alt={church.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center font-bold text-[#B47409] dark:text-[#E5A93C]">
                        {church.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                  </div>

                  <div>
                    <div className="flex items-center gap-1.5">
                      <h3 className="text-base font-semibold text-[#141418] dark:text-[#F4F3EF] group-hover:text-[#B47409] dark:group-hover:text-[#E5A93C] transition-colors truncate">
                        {church.name}
                      </h3>
                      {church.isVerifiedChurch && (
                        <BadgeCheck className="w-4 h-4 text-[#B47409] dark:text-[#E5A93C] shrink-0" />
                      )}
                    </div>
                    <p className="text-xs text-[#5A5852] dark:text-[#A6A39B] flex items-center gap-1.5 mt-0.5">
                      <MapPin className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {church.city} · {church.denomination}
                      </span>
                    </p>
                  </div>

                  <p className="text-xs text-[#3A3833] dark:text-[#D4D2CC] line-clamp-2 leading-relaxed">
                    {church.description}
                  </p>
                </div>
              </button>

              <div className="px-5 py-3.5 border-t border-black/8 dark:border-white/8 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 text-xs text-[#5A5852] dark:text-[#A6A39B] font-mono-nums">
                  <span className="flex items-center gap-1">
                    <Users className="w-3.5 h-3.5" />
                    {church.followersCount.toLocaleString('pt-PT')}
                  </span>
                  <span>·</span>
                  <span>{countVideos} vídeos</span>
                </div>

                <button
                  onClick={() => onToggleFollow(church.id, church.name)}
                  className={`h-9 px-3.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    isFollowing
                      ? 'bg-[#EFECE4] dark:bg-[#1B1B21] text-[#141418] dark:text-[#F4F3EF] border border-black/10 dark:border-white/15'
                      : 'bg-[#D98218] dark:bg-[#E5A93C] text-white dark:text-[#0B0B0E] hover:opacity-95'
                  }`}
                >
                  {isFollowing ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                  <span>{isFollowing ? 'A Seguir' : 'Seguir'}</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

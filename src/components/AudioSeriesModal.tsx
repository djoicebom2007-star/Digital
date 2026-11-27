import React from 'react';
import { Disc3, Play, X } from 'lucide-react';
import { ChurchVideo } from '../types';

interface AudioSeriesModalProps {
  audioTitle: string | null;
  videos: ChurchVideo[];
  onClose: () => void;
  onSelectVideo: (videoId: string) => void;
}

export const AudioSeriesModal: React.FC<AudioSeriesModalProps> = ({
  audioTitle,
  videos,
  onClose,
  onSelectVideo,
}) => {
  if (!audioTitle) return null;

  const matchingVideos = videos.filter(
    (v) => v.audioTitle.toLowerCase() === audioTitle.toLowerCase(),
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/70 backdrop-blur-sm p-0 md:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full md:max-w-lg bg-white dark:bg-[#141419] border-t md:border border-black/10 dark:border-white/10 rounded-t-3xl md:rounded-2xl p-6 space-y-5 max-h-[82vh] flex flex-col">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-14 h-14 rounded-full bg-[#EFECE4] dark:bg-[#1B1B21] border border-[#D98218]/40 dark:border-[#E5A93C]/40 flex items-center justify-center shrink-0">
              <Disc3 className="w-7 h-7 text-[#B47409] dark:text-[#E5A93C] animate-spin-disc" />
            </div>
            <div className="min-w-0">
              <p className="text-xs text-[#5A5852] dark:text-[#A6A39B]">Som / Série Original</p>
              <h3 className="text-lg font-semibold text-[#141418] dark:text-[#F4F3EF] truncate">
                {audioTitle}
              </h3>
              <p className="text-xs text-[#5A5852] dark:text-[#A6A39B] font-mono-nums">
                {matchingVideos.length}{' '}
                {matchingVideos.length === 1 ? 'vídeo publicado' : 'vídeos publicados'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#5A5852] dark:text-[#A6A39B] hover:text-[#141418] dark:hover:text-[#F4F3EF] hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
            aria-label="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto space-y-2.5 pr-1">
          {matchingVideos.map((video) => (
            <button
              key={video.id}
              onClick={() => {
                onSelectVideo(video.id);
                onClose();
              }}
              className="w-full flex items-center gap-3.5 p-2.5 rounded-xl bg-[#F7F6F2] dark:bg-[#1B1B21] hover:bg-[#EFECE4] dark:hover:bg-[#23232B] border border-black/8 dark:border-white/8 text-left transition-colors cursor-pointer"
            >
              <div className="relative w-16 h-20 rounded-lg overflow-hidden bg-black shrink-0">
                <img
                  src={video.thumbnailUrl || video.churchAvatar}
                  alt={video.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-black/30 flex items-center justify-center">
                  <Play className="w-4 h-4 text-white fill-white" />
                </div>
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-sm font-medium text-[#141418] dark:text-[#F4F3EF] line-clamp-2">
                  {video.title}
                </p>
                <p className="text-xs text-[#5A5852] dark:text-[#A6A39B]">
                  {video.churchName} · {video.format === 'full' ? 'Culto Completo' : 'Destaque'}
                </p>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

import React, { useState } from 'react';
import { Bell, BellRing, Heart, HeartHandshake, MessageCircle, Radio, Repeat2, UserPlus } from 'lucide-react';
import { ActivityItem } from '../types';

interface InboxPanelProps {
  activities: ActivityItem[];
  onOpenVideo: (videoId: string) => void;
  onOpenChurch: (churchId: string) => void;
  onMarkAllRead: () => void;
}

export const InboxPanel: React.FC<InboxPanelProps> = ({
  activities,
  onOpenVideo,
  onOpenChurch,
  onMarkAllRead,
}) => {
  const [filter, setFilter] = useState<'all' | 'prayer' | 'live'>('all');

  const filtered = activities.filter((item) => {
    if (filter === 'prayer') return item.type === 'prayer';
    if (filter === 'live') return item.type === 'live';
    return true;
  });

  const renderIcon = (type: ActivityItem['type']) => {
    switch (type) {
      case 'prayer':
        return <HeartHandshake className="w-4 h-4 text-[#B47409] dark:text-[#E5A93C]" />;
      case 'live':
        return <Radio className="w-4 h-4 text-red-600 dark:text-red-400" />;
      case 'follow':
        return <UserPlus className="w-4 h-4 text-sky-600 dark:text-sky-400" />;
      case 'repost':
        return <Repeat2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />;
      case 'comment':
        return <MessageCircle className="w-4 h-4 text-[#5A5852] dark:text-[#A6A39B]" />;
      case 'reminder':
        return <BellRing className="w-4 h-4 text-[#B47409] dark:text-[#E5A93C]" />;
      default:
        return <Heart className="w-4 h-4 text-[#B47409] dark:text-[#E5A93C]" />;
    }
  };

  return (
    <div className="w-full max-w-3xl mx-auto px-4 sm:px-6 py-6 pb-24 lg:pb-12 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-2xl font-bold text-[#141418] dark:text-[#F4F3EF]">
            Caixa de Entrada e Atividade
          </h2>
          <p className="text-sm text-[#5A5852] dark:text-[#A6A39B]">
            Acompanha pedidos de oração, novos cultos, republicações e notificações da comunidade.
          </p>
        </div>
        <button
          onClick={onMarkAllRead}
          className="h-10 px-4 rounded-xl bg-[#EFECE4] dark:bg-[#141419] border border-black/10 dark:border-white/10 text-xs font-semibold text-[#141418] dark:text-[#F4F3EF] whitespace-nowrap shrink-0 cursor-pointer"
        >
          Marcar tudo como lido
        </button>
      </div>

      <div className="inline-flex p-1 bg-[#EFECE4] dark:bg-[#141419] border border-black/10 dark:border-white/10 rounded-xl">
        {(
          [
            ['all', 'Todas'],
            ['prayer', 'Pedidos de Oração'],
            ['live', 'Lives e Alertas'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setFilter(key)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              filter === key
                ? 'bg-white dark:bg-[#E5A93C] text-[#141418] dark:text-[#0B0B0E] shadow-sm'
                : 'text-[#5A5852] dark:text-[#A6A39B]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#141419] border border-black/10 dark:border-white/10 p-10 text-center space-y-2">
          <Bell className="w-8 h-8 text-[#7A7770] dark:text-[#78756E] mx-auto" />
          <p className="text-sm text-[#5A5852] dark:text-[#A6A39B]">
            Sem notificações nesta categoria.
          </p>
        </div>
      ) : (
        <div className="rounded-2xl bg-white dark:bg-[#141419] border border-black/10 dark:border-white/10 divide-y divide-black/6 dark:divide-white/6 overflow-hidden">
          {filtered.map((item) => (
            <button
              key={item.id}
              onClick={() => {
                if (item.targetVideoId) onOpenVideo(item.targetVideoId);
                else if (item.targetChurchId) onOpenChurch(item.targetChurchId);
              }}
              className={`w-full p-4 flex items-start gap-3.5 text-left hover:bg-black/[0.02] dark:hover:bg-white/[0.02] transition-colors cursor-pointer ${
                item.unread ? 'bg-[#D98218]/[0.04] dark:bg-[#E5A93C]/[0.04]' : ''
              }`}
            >
              <div className="w-10 h-10 rounded-full bg-[#EFECE4] dark:bg-[#1B1B21] flex items-center justify-center shrink-0">
                {renderIcon(item.type)}
              </div>
              <div className="flex-1 min-w-0 space-y-0.5">
                <p className="text-sm text-[#141418] dark:text-[#F4F3EF]">
                  <span className="font-semibold">{item.actorName}</span>{' '}
                  <span className="text-[#5A5852] dark:text-[#D4D2CC]">{item.text}</span>
                </p>
                <p className="text-xs font-mono-nums text-[#7A7770] dark:text-[#78756E]">
                  {item.timeLabel}
                </p>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import {
  collection,
  doc,
  increment,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { HeartHandshake, MessageCircle, Send, X } from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { SEED_COMMENTS } from '../data/seedCatalog';
import { ChurchVideo, VideoComment } from '../types';

interface CommentsDrawerProps {
  video: ChurchVideo | null;
  onClose: () => void;
  onRequireAuth: (reason: string) => void;
  onLocalCommentAdded: (videoId: string) => void;
}

export const CommentsDrawer: React.FC<CommentsDrawerProps> = ({
  video,
  onClose,
  onRequireAuth,
  onLocalCommentAdded,
}) => {
  const [comments, setComments] = useState<VideoComment[]>([]);
  const [tab, setTab] = useState<'all' | 'prayer'>('all');
  const [text, setText] = useState('');
  const [isPrayerRequest, setIsPrayerRequest] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!video) return;

    if (video.isSeed) {
      setComments(SEED_COMMENTS[video.id] || []);
      return;
    }

    const path = `videos/${video.id}/comments`;
    const q = query(collection(db, path), orderBy('createdAt', 'desc'));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as VideoComment);
        setComments(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, path);
      },
    );
    return () => unsub();
  }, [video]);

  if (!video) return null;

  const filtered = tab === 'prayer' ? comments.filter((c) => c.isPrayerRequest) : comments;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;

    const currentUser = auth.currentUser;
    if (!currentUser) {
      onRequireAuth('Inicia sessão com o Google para comentar ou enviar um pedido de oração.');
      return;
    }

    if (video.isSeed) {
      const localItem: VideoComment = {
        id: `local_${Date.now()}`,
        videoId: video.id,
        authorId: currentUser.uid,
        authorName: currentUser.displayName || 'Membro',
        authorAvatar: currentUser.photoURL || '',
        text: trimmed.slice(0, 500),
        isPrayerRequest,
        visibility: 'public',
      };
      setComments((prev) => [localItem, ...prev]);
      onLocalCommentAdded(video.id);
      setText('');
      setIsPrayerRequest(false);
      return;
    }

    setSubmitting(true);
    const commentId = `c_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const path = `videos/${video.id}/comments/${commentId}`;

    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'videos', video.id, 'comments', commentId), {
        id: commentId,
        videoId: video.id,
        authorId: currentUser.uid,
        authorName: (currentUser.displayName || 'Membro').slice(0, 80),
        authorAvatar: (currentUser.photoURL || '').slice(0, 500),
        text: trimmed.slice(0, 500),
        isPrayerRequest,
        visibility: 'public',
        createdAt: serverTimestamp(),
      });
      batch.update(doc(db, 'videos', video.id), {
        commentsCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      setText('');
      setIsPrayerRequest(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end lg:items-stretch lg:justify-end bg-black/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full lg:w-[420px] h-[78vh] lg:h-full bg-white dark:bg-[#141419] border-t lg:border-t-0 lg:border-l border-black/10 dark:border-white/10 rounded-t-3xl lg:rounded-none flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b border-black/10 dark:border-white/10">
          <div className="flex items-center gap-2">
            <MessageCircle className="w-4 h-4 text-[#B47409] dark:text-[#E5A93C]" />
            <h3 className="text-base font-semibold text-[#141418] dark:text-[#F4F3EF]">
              Comunidade · <span className="font-mono-nums">{comments.length}</span>
            </h3>
          </div>
          <button
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#5A5852] dark:text-[#A6A39B] hover:text-[#141418] dark:hover:text-[#F4F3EF] hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
            aria-label="Fechar comentários"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Filter Tabs */}
        <div className="px-5 pt-3">
          <div className="grid grid-cols-2 gap-1 p-1 bg-[#EFECE4] dark:bg-[#1B1B21] rounded-xl">
            <button
              onClick={() => setTab('all')}
              className={`py-2 px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'all'
                  ? 'bg-white dark:bg-[#E5A93C] text-[#141418] dark:text-[#0B0B0E] shadow-sm'
                  : 'text-[#5A5852] dark:text-[#A6A39B] hover:text-[#141418] dark:hover:text-[#F4F3EF]'
              }`}
            >
              Todos ({comments.length})
            </button>
            <button
              onClick={() => setTab('prayer')}
              className={`py-2 px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'prayer'
                  ? 'bg-white dark:bg-[#E5A93C] text-[#141418] dark:text-[#0B0B0E] shadow-sm'
                  : 'text-[#5A5852] dark:text-[#A6A39B] hover:text-[#141418] dark:hover:text-[#F4F3EF]'
              }`}
            >
              Pedidos de Oração ({comments.filter((c) => c.isPrayerRequest).length})
            </button>
          </div>
        </div>

        {/* Comments List */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
          {filtered.length === 0 ? (
            <div className="text-center py-12 space-y-2">
              <HeartHandshake className="w-8 h-8 text-[#7A7770] dark:text-[#A6A39B]/50 mx-auto" />
              <p className="text-sm text-[#5A5852] dark:text-[#A6A39B]">
                {tab === 'prayer'
                  ? 'Ainda não há pedidos de oração neste vídeo.'
                  : 'Sê o primeiro a deixar uma palavra de edificação.'}
              </p>
            </div>
          ) : (
            filtered.map((item) => (
              <div
                key={item.id}
                className={`p-3.5 rounded-xl space-y-1.5 ${
                  item.isPrayerRequest
                    ? 'bg-[#D98218]/10 dark:bg-[#E5A93C]/8 border border-[#D98218]/30 dark:border-[#E5A93C]/25'
                    : 'bg-[#F7F6F2] dark:bg-[#1B1B21] border border-black/8 dark:border-white/5'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-6 h-6 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden flex items-center justify-center shrink-0">
                      {item.authorAvatar ? (
                        <img
                          src={item.authorAvatar}
                          alt={item.authorName}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span className="text-[10px] font-semibold text-[#B47409] dark:text-[#E5A93C]">
                          {item.authorName.slice(0, 2).toUpperCase()}
                        </span>
                      )}
                    </div>
                    <span className="text-xs font-semibold text-[#141418] dark:text-[#F4F3EF] truncate">
                      {item.authorName}
                    </span>
                  </div>
                  {item.isPrayerRequest && (
                    <span className="text-[11px] font-medium text-[#B47409] dark:text-[#E5A93C] shrink-0">
                      Pedido de Oração
                    </span>
                  )}
                </div>
                <p className="text-sm text-[#2B2A26] dark:text-[#E5E3DC] leading-relaxed">
                  {item.text}
                </p>
              </div>
            ))
          )}
        </div>

        {/* Composer */}
        <form
          onSubmit={handleSubmit}
          className="p-4 border-t border-black/10 dark:border-white/10 space-y-2.5 bg-white dark:bg-[#141419]"
        >
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setIsPrayerRequest((prev) => !prev)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
                isPrayerRequest
                  ? 'bg-[#D98218] dark:bg-[#E5A93C] text-white dark:text-[#0B0B0E]'
                  : 'bg-[#EFECE4] dark:bg-[#1B1B21] text-[#5A5852] dark:text-[#A6A39B] hover:text-[#141418] dark:hover:text-[#F4F3EF] border border-black/8 dark:border-white/8'
              }`}
            >
              <HeartHandshake className="w-3.5 h-3.5" />
              <span>Marcar como Pedido de Oração</span>
            </button>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={500}
              placeholder={
                isPrayerRequest ? 'Escreve o teu pedido de oração...' : 'Deixa um comentário ou Amém...'
              }
              className="flex-1 h-11 px-3.5 rounded-xl bg-[#F7F6F2] dark:bg-[#1B1B21] border border-black/10 dark:border-white/10 text-sm text-[#141418] dark:text-[#F4F3EF] placeholder:text-[#7A7770] dark:placeholder:text-[#78756E] focus:outline-none focus:border-[#D98218] dark:focus:border-[#E5A93C]"
            />
            <button
              type="submit"
              disabled={submitting || !text.trim()}
              className="h-11 px-4 rounded-xl bg-[#D98218] dark:bg-[#E5A93C] text-white dark:text-[#0B0B0E] font-semibold text-sm flex items-center justify-center disabled:opacity-50 cursor-pointer"
              aria-label="Enviar comentário"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

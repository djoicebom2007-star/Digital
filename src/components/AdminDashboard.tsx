import React, { useMemo, useState } from 'react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  BadgeCheck,
  Ban,
  CheckCircle2,
  Church as ChurchIcon,
  Film,
  Heart,
  Lock,
  Radio,
  Search,
  Settings,
  ShieldCheck,
  Star,
  Trash2,
  Users,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { PLATFORM_OWNER_EMAIL } from '../data/seedCatalog';
import { Church, ChurchVideo, LiveStream, PlatformSettings } from '../types';

interface AdminDashboardProps {
  isOwner: boolean;
  userEmail: string | null;
  churches: Church[];
  videos: ChurchVideo[];
  liveRooms: LiveStream[];
  settings: PlatformSettings;
  onRequireAuth: (reason: string) => void;
  onUpdateSeedChurch: (churchId: string, patch: Partial<Church>) => void;
  onUpdateSeedVideo: (videoId: string, patch: Partial<ChurchVideo>) => void;
  onDeleteSeedVideo: (videoId: string) => void;
  onRefreshLiveRooms: () => void;
  onNotify: (msg: string) => void;
}

type AdminTab = 'churches' | 'videos' | 'lives' | 'settings';

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  isOwner,
  userEmail,
  churches,
  videos,
  liveRooms,
  settings,
  onRequireAuth,
  onUpdateSeedChurch,
  onUpdateSeedVideo,
  onDeleteSeedVideo,
  onRefreshLiveRooms,
  onNotify,
}) => {
  const [tab, setTab] = useState<AdminTab>('churches');
  const [search, setSearch] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [announcementDraft, setAnnouncementDraft] = useState(settings.announcement);
  const [allowMemberLiveDraft, setAllowMemberLiveDraft] = useState(settings.allowMemberLive);
  const [allowChurchRegDraft, setAllowChurchRegDraft] = useState(settings.allowChurchRegistration);
  const [maxUploadDraft, setMaxUploadDraft] = useState(settings.maxUploadMb);
  const [savingSettings, setSavingSettings] = useState(false);

  const totalLikes = useMemo(
    () => videos.reduce((acc, v) => acc + (v.likesCount || 0), 0),
    [videos],
  );

  const filteredChurches = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return churches;
    return churches.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.city.toLowerCase().includes(q) ||
        c.handle.toLowerCase().includes(q),
    );
  }, [churches, search]);

  const filteredVideos = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return videos;
    return videos.filter(
      (v) =>
        v.title.toLowerCase().includes(q) ||
        v.churchName.toLowerCase().includes(q) ||
        v.category.toLowerCase().includes(q),
    );
  }, [videos, search]);

  if (!isOwner) {
    return (
      <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 py-12 pb-24">
        <div className="rounded-2xl bg-white dark:bg-[#141419] border border-black/10 dark:border-white/10 p-8 text-center space-y-5">
          <div className="w-14 h-14 rounded-2xl bg-[#D98218]/10 dark:bg-[#E5A93C]/15 border border-[#D98218]/25 dark:border-[#E5A93C]/30 flex items-center justify-center mx-auto">
            <Lock className="w-7 h-7 text-[#B47409] dark:text-[#E5A93C]" />
          </div>
          <div className="space-y-2">
            <h2 className="text-xl font-bold text-[#141418] dark:text-[#F4F3EF]">
              Gestão do Proprietário da Plataforma
            </h2>
            <p className="text-sm text-[#5A5852] dark:text-[#A6A39B] leading-relaxed">
              Esta área permite ao proprietário ({PLATFORM_OWNER_EMAIL}) verificar igrejas, moderar vídeos, encerrar transmissões ao vivo e configurar regras globais da plataforma.
            </p>
            {userEmail && (
              <p className="text-xs text-[#7A7770] dark:text-[#78756E]">
                Sessão atual: {userEmail}
              </p>
            )}
          </div>
          <button
            onClick={() =>
              onRequireAuth(`Inicia sessão com a conta do proprietário (${PLATFORM_OWNER_EMAIL}) para aceder à gestão.`)
            }
            className="h-11 px-6 rounded-xl bg-[#D98218] dark:bg-[#E5A93C] text-white dark:text-[#0B0B0E] text-sm font-semibold hover:opacity-95 transition-opacity cursor-pointer"
          >
            Entrar com Conta do Proprietário
          </button>
        </div>
      </div>
    );
  }

  const handleToggleVerifyChurch = async (church: Church) => {
    const nextVal = !church.isVerifiedChurch;
    if (church.isSeed) {
      onUpdateSeedChurch(church.id, { isVerifiedChurch: nextVal });
      onNotify(nextVal ? `${church.name} marcada como verificada.` : `Verificação removida de ${church.name}.`);
      return;
    }
    try {
      await updateDoc(doc(db, 'churches', church.id), {
        isVerifiedChurch: nextVal,
        updatedAt: serverTimestamp(),
      });
      onNotify(nextVal ? `${church.name} verificada.` : `Verificação removida.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `churches/${church.id}`);
    }
  };

  const handleToggleSuspendChurch = async (church: Church) => {
    const nextStatus = church.status === 'suspended' ? 'active' : 'suspended';
    if (church.isSeed) {
      onUpdateSeedChurch(church.id, { status: nextStatus });
      onNotify(nextStatus === 'suspended' ? `${church.name} suspensa.` : `${church.name} reativada.`);
      return;
    }
    try {
      await updateDoc(doc(db, 'churches', church.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      onNotify(nextStatus === 'suspended' ? `${church.name} suspensa.` : `${church.name} reativada.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `churches/${church.id}`);
    }
  };

  const handleToggleFeatureVideo = async (video: ChurchVideo) => {
    const nextVal = !video.isFeatured;
    if (video.isSeed) {
      onUpdateSeedVideo(video.id, { isFeatured: nextVal });
      onNotify(nextVal ? 'Vídeo colocado em destaque.' : 'Vídeo removido dos destaques.');
      return;
    }
    try {
      await updateDoc(doc(db, 'videos', video.id), {
        isFeatured: nextVal,
        updatedAt: serverTimestamp(),
      });
      onNotify(nextVal ? 'Vídeo colocado em destaque.' : 'Vídeo removido dos destaques.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `videos/${video.id}`);
    }
  };

  const handleDeleteVideo = async (video: ChurchVideo) => {
    if (video.isSeed) {
      onDeleteSeedVideo(video.id);
      setConfirmDeleteId(null);
      onNotify('Vídeo removido do feed.');
      return;
    }
    try {
      await deleteDoc(doc(db, 'videos', video.id));
      setConfirmDeleteId(null);
      onNotify('Vídeo eliminado da plataforma.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `videos/${video.id}`);
    }
  };

  const handleForceEndLive = async (room: LiveStream) => {
    try {
      await fetch('/api/admin/end-room', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomId: room.id }),
      });
      try {
        await updateDoc(doc(db, 'liveStreams', room.id), {
          status: 'ended',
          endedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch {
        // room may only exist in WS memory
      }
      onRefreshLiveRooms();
      onNotify(`Transmissão "${room.title}" encerrada.`);
    } catch {
      onNotify('Não foi possível encerrar a sala.');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await setDoc(doc(db, 'platformConfig', 'settings'), {
        announcement: announcementDraft.trim().slice(0, 240),
        allowMemberLive: allowMemberLiveDraft,
        allowChurchRegistration: allowChurchRegDraft,
        maxUploadMb: Math.max(50, Math.min(2000, Number(maxUploadDraft) || 500)),
        updatedAt: serverTimestamp(),
      });
      onNotify('Configurações da plataforma guardadas.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'platformConfig/settings');
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 pb-24 lg:pb-12 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-medium text-[#B47409] dark:text-[#E5A93C]">
            <ShieldCheck className="w-4 h-4" />
            <span>Administração Geral · Mundo Didigital Djoice</span>
          </div>
          <h2 className="text-2xl font-bold text-[#141418] dark:text-[#F4F3EF]">
            Gestão da Plataforma
          </h2>
        </div>

        <div className="inline-flex p-1 bg-[#EFECE4] dark:bg-[#141419] border border-black/10 dark:border-white/10 rounded-xl overflow-x-auto no-scrollbar">
          {(
            [
              ['churches', 'Igrejas'],
              ['videos', 'Vídeos'],
              ['lives', `Lives (${liveRooms.length})`],
              ['settings', 'Configurações'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                tab === key
                  ? 'bg-white dark:bg-[#E5A93C] text-[#141418] dark:text-[#0B0B0E] shadow-sm'
                  : 'text-[#5A5852] dark:text-[#A6A39B] hover:text-[#141418] dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="p-4 rounded-2xl bg-white dark:bg-[#141419] border border-black/10 dark:border-white/10 space-y-1">
          <div className="flex items-center justify-between text-xs text-[#5A5852] dark:text-[#A6A39B]">
            <span>Igrejas Registadas</span>
            <ChurchIcon className="w-4 h-4 text-[#B47409] dark:text-[#E5A93C]" />
          </div>
          <p className="text-2xl font-bold font-mono-nums text-[#141418] dark:text-[#F4F3EF]">
            {churches.length}
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-[#141419] border border-black/10 dark:border-white/10 space-y-1">
          <div className="flex items-center justify-between text-xs text-[#5A5852] dark:text-[#A6A39B]">
            <span>Vídeos Publicados</span>
            <Film className="w-4 h-4 text-[#B47409] dark:text-[#E5A93C]" />
          </div>
          <p className="text-2xl font-bold font-mono-nums text-[#141418] dark:text-[#F4F3EF]">
            {videos.length}
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-[#141419] border border-black/10 dark:border-white/10 space-y-1">
          <div className="flex items-center justify-between text-xs text-[#5A5852] dark:text-[#A6A39B]">
            <span>Lives Ativas</span>
            <Radio className="w-4 h-4 text-red-600 dark:text-red-400" />
          </div>
          <p className="text-2xl font-bold font-mono-nums text-[#141418] dark:text-[#F4F3EF]">
            {liveRooms.length}
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-[#141419] border border-black/10 dark:border-white/10 space-y-1">
          <div className="flex items-center justify-between text-xs text-[#5A5852] dark:text-[#A6A39B]">
            <span>Améns Recebidos</span>
            <Heart className="w-4 h-4 text-[#B47409] dark:text-[#E5A93C]" />
          </div>
          <p className="text-2xl font-bold font-mono-nums text-[#141418] dark:text-[#F4F3EF]">
            {totalLikes.toLocaleString('pt-PT')}
          </p>
        </div>
      </div>

      {/* Search bar for churches / videos */}
      {(tab === 'churches' || tab === 'videos') && (
        <div className="relative max-w-sm">
          <Search className="w-4 h-4 text-[#7A7770] dark:text-[#78756E] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tab === 'churches' ? 'Filtrar igrejas...' : 'Filtrar vídeos...'}
            className="w-full h-10 pl-10 pr-4 rounded-xl bg-white dark:bg-[#141419] border border-black/10 dark:border-white/10 text-sm text-[#141418] dark:text-[#F4F3EF] placeholder:text-[#7A7770] dark:placeholder:text-[#78756E] focus:outline-none focus:border-[#D98218] dark:focus:border-[#E5A93C]"
          />
        </div>
      )}

      {/* Churches Table */}
      {tab === 'churches' && (
        <div className="rounded-2xl bg-white dark:bg-[#141419] border border-black/10 dark:border-white/10 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-black/8 dark:border-white/8 text-xs text-[#5A5852] dark:text-[#A6A39B]">
                  <th className="py-3 px-4 font-medium">Igreja</th>
                  <th className="py-3 px-4 font-medium">Cidade</th>
                  <th className="py-3 px-4 font-medium text-right">Seguidores</th>
                  <th className="py-3 px-4 font-medium">Estado</th>
                  <th className="py-3 px-4 font-medium text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/6 dark:divide-white/6 text-sm">
                {filteredChurches.map((church) => {
                  const isSuspended = church.status === 'suspended';
                  return (
                    <tr
                      key={church.id}
                      className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02] transition-colors"
                    >
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-lg overflow-hidden bg-[#EFECE4] dark:bg-[#1B1B21] shrink-0">
                            {church.avatarUrl && (
                              <img
                                src={church.avatarUrl}
                                alt={church.name}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            )}
                          </div>
                          <div>
                            <div className="flex items-center gap-1.5 font-semibold text-[#141418] dark:text-[#F4F3EF]">
                              <span>{church.name}</span>
                              {church.isVerifiedChurch && (
                                <BadgeCheck className="w-4 h-4 text-[#B47409] dark:text-[#E5A93C]" />
                              )}
                            </div>
                            <p className="text-xs text-[#5A5852] dark:text-[#A6A39B]">
                              {church.handle}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-[#5A5852] dark:text-[#A6A39B]">
                        {church.city}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-nums text-xs text-[#141418] dark:text-[#F4F3EF]">
                        {church.followersCount.toLocaleString('pt-PT')}
                      </td>
                      <td className="py-3 px-4 text-xs">
                        {isSuspended ? (
                          <span className="inline-flex items-center gap-1 text-red-600 dark:text-red-400 font-medium">
                            <Ban className="w-3.5 h-3.5" />
                            Suspensa
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Ativa
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            onClick={() => handleToggleVerifyChurch(church)}
                            className="h-9 px-3 rounded-lg bg-[#EFECE4] dark:bg-[#1B1B21] hover:opacity-85 text-xs font-medium text-[#141418] dark:text-[#F4F3EF] whitespace-nowrap cursor-pointer"
                          >
                            {church.isVerifiedChurch ? 'Remover Selo' : 'Verificar'}
                          </button>
                          <button
                            onClick={() => handleToggleSuspendChurch(church)}
                            className={`h-9 px-3 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer ${
                              isSuspended
                                ? 'bg-emerald-600 text-white'
                                : 'bg-red-600/10 text-red-600 dark:text-red-400 hover:bg-red-600/20'
                            }`}
                          >
                            {isSuspended ? 'Reativar' : 'Suspender'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Videos Table */}
      {tab === 'videos' && (
        <div className="rounded-2xl bg-white dark:bg-[#141419] border border-black/10 dark:border-white/10 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-black/8 dark:border-white/8 text-xs text-[#5A5852] dark:text-[#A6A39B]">
                  <th className="py-3 px-4 font-medium">Vídeo / Culto</th>
                  <th className="py-3 px-4 font-medium">Igreja</th>
                  <th className="py-3 px-4 font-medium text-right">Améns</th>
                  <th className="py-3 px-4 font-medium text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/6 dark:divide-white/6 text-sm">
                {filteredVideos.map((v) => (
                  <tr
                    key={v.id}
                    className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02] transition-colors"
                  >
                    <td className="py-3 px-4 max-w-md">
                      <p className="font-semibold text-[#141418] dark:text-[#F4F3EF] line-clamp-1">
                        {v.title}
                      </p>
                      <p className="text-xs text-[#5A5852] dark:text-[#A6A39B]">
                        {v.format === 'full' ? 'Culto Completo' : 'Vertical'} · {v.category}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#5A5852] dark:text-[#A6A39B]">
                      {v.churchName}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-nums text-xs text-[#141418] dark:text-[#F4F3EF]">
                      {v.likesCount.toLocaleString('pt-PT')}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          onClick={() => handleToggleFeatureVideo(v)}
                          className={`h-9 px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                            v.isFeatured
                              ? 'bg-[#D98218] dark:bg-[#E5A93C] text-white dark:text-[#0B0B0E]'
                              : 'bg-[#EFECE4] dark:bg-[#1B1B21] text-[#141418] dark:text-[#F4F3EF]'
                          }`}
                        >
                          <Star className="w-3.5 h-3.5" />
                          <span>{v.isFeatured ? 'Em Destaque' : 'Destacar'}</span>
                        </button>

                        {confirmDeleteId === v.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              onClick={() => handleDeleteVideo(v)}
                              className="h-9 px-3 rounded-lg bg-red-600 text-white text-xs font-semibold cursor-pointer"
                            >
                              Confirmar
                            </button>
                            <button
                              onClick={() => setConfirmDeleteId(null)}
                              className="h-9 px-2.5 rounded-lg bg-[#EFECE4] dark:bg-[#1B1B21] text-xs cursor-pointer"
                            >
                              Cancelar
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => setConfirmDeleteId(v.id)}
                            className="h-9 px-3 rounded-lg bg-red-600/10 text-red-600 dark:text-red-400 hover:bg-red-600/20 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Remover</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Active Live Streams Moderation */}
      {tab === 'lives' && (
        <div className="rounded-2xl bg-white dark:bg-[#141419] border border-black/10 dark:border-white/10 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-[#141418] dark:text-[#F4F3EF]">
              Salas ao Vivo em Curso
            </h3>
            <button
              onClick={onRefreshLiveRooms}
              className="h-9 px-3.5 rounded-lg bg-[#EFECE4] dark:bg-[#1B1B21] text-xs font-medium text-[#141418] dark:text-[#F4F3EF] cursor-pointer"
            >
              Atualizar Lista
            </button>
          </div>

          {liveRooms.length === 0 ? (
            <p className="text-sm text-[#5A5852] dark:text-[#A6A39B] py-8 text-center">
              Nenhuma transmissão ao vivo ativa neste momento.
            </p>
          ) : (
            <div className="space-y-3">
              {liveRooms.map((room) => (
                <div
                  key={room.id}
                  className="p-4 rounded-xl bg-[#F7F6F2] dark:bg-[#1B1B21] border border-black/8 dark:border-white/8 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-semibold text-red-600 dark:text-red-400">AO VIVO</span>
                      <span className="text-[#7A7770] dark:text-[#78756E]">·</span>
                      <span className="text-[#5A5852] dark:text-[#A6A39B]">{room.churchName}</span>
                    </div>
                    <p className="text-sm font-semibold text-[#141418] dark:text-[#F4F3EF]">
                      {room.title}
                    </p>
                    <p className="text-xs font-mono-nums text-[#5A5852] dark:text-[#A6A39B] flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5" />
                      {room.viewerCount} espectadores · {room.likesCount} améns
                    </p>
                  </div>
                  <button
                    onClick={() => handleForceEndLive(room)}
                    className="h-10 px-4 rounded-xl bg-red-600 text-white text-xs font-semibold hover:bg-red-700 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Encerrar Live
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Global Platform Settings */}
      {tab === 'settings' && (
        <form
          onSubmit={handleSaveSettings}
          className="rounded-2xl bg-white dark:bg-[#141419] border border-black/10 dark:border-white/10 p-6 space-y-5 max-w-2xl"
        >
          <div className="flex items-center gap-2.5">
            <Settings className="w-5 h-5 text-[#B47409] dark:text-[#E5A93C]" />
            <h3 className="text-lg font-semibold text-[#141418] dark:text-[#F4F3EF]">
              Configurações Globais
            </h3>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#5A5852] dark:text-[#D4D2CC]">
              Aviso Global no Topo da Plataforma (opcional)
            </label>
            <input
              type="text"
              value={announcementDraft}
              onChange={(e) => setAnnouncementDraft(e.target.value)}
              maxLength={240}
              placeholder="Ex: Vigília Especial de Oração hoje às 21h em direto no Mundo Didigital Djoice."
              className="w-full h-11 px-3.5 rounded-xl bg-[#F7F6F2] dark:bg-[#1B1B21] border border-black/10 dark:border-white/10 text-sm text-[#141418] dark:text-[#F4F3EF] focus:outline-none focus:border-[#D98218] dark:focus:border-[#E5A93C]"
            />
          </div>

          <div className="space-y-3">
            <label className="flex items-center justify-between gap-4 p-3.5 rounded-xl bg-[#F7F6F2] dark:bg-[#1B1B21] border border-black/8 dark:border-white/8 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-[#141418] dark:text-[#F4F3EF]">
                  Permitir Lives de Membros e Convidados
                </p>
                <p className="text-xs text-[#5A5852] dark:text-[#A6A39B]">
                  Quando ativo, qualquer conta autenticada pode iniciar uma sala ao vivo.
                </p>
              </div>
              <input
                type="checkbox"
                checked={allowMemberLiveDraft}
                onChange={(e) => setAllowMemberLiveDraft(e.target.checked)}
                className="w-5 h-5 accent-[#D98218] dark:accent-[#E5A93C]"
              />
            </label>

            <label className="flex items-center justify-between gap-4 p-3.5 rounded-xl bg-[#F7F6F2] dark:bg-[#1B1B21] border border-black/8 dark:border-white/8 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-[#141418] dark:text-[#F4F3EF]">
                  Permitir Registo de Novas Igrejas
                </p>
                <p className="text-xs text-[#5A5852] dark:text-[#A6A39B]">
                  Outras igrejas podem iniciar sessão com o Google e abrir o seu canal oficial.
                </p>
              </div>
              <input
                type="checkbox"
                checked={allowChurchRegDraft}
                onChange={(e) => setAllowChurchRegDraft(e.target.checked)}
                className="w-5 h-5 accent-[#D98218] dark:accent-[#E5A93C]"
              />
            </label>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#5A5852] dark:text-[#D4D2CC]">
              Tamanho Máximo de Vídeo Completo (MB)
            </label>
            <input
              type="number"
              min={50}
              max={2000}
              value={maxUploadDraft}
              onChange={(e) => setMaxUploadDraft(Number(e.target.value) || 500)}
              className="w-40 h-11 px-3.5 rounded-xl bg-[#F7F6F2] dark:bg-[#1B1B21] border border-black/10 dark:border-white/10 text-sm font-mono-nums text-[#141418] dark:text-[#F4F3EF]"
            />
          </div>

          <button
            type="submit"
            disabled={savingSettings}
            className="h-11 px-6 rounded-xl bg-[#D98218] dark:bg-[#E5A93C] text-white dark:text-[#0B0B0E] text-sm font-semibold hover:opacity-95 disabled:opacity-60 transition-opacity cursor-pointer"
          >
            {savingSettings ? 'A guardar...' : 'Guardar Configurações'}
          </button>
        </form>
      )}
    </div>
  );
};

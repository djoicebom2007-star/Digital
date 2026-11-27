import React, { useState } from 'react';
import { doc, increment, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  Camera,
  CheckCircle2,
  Church as ChurchIcon,
  Film,
  Plus,
  Radio,
  Trash2,
  Upload,
} from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { Church, LiveCategory, PlatformSettings, VideoCategory, VideoChapter } from '../types';
import { ActiveBroadcastConfig } from './LiveRoom';

interface PublishStudioProps {
  userChurches: Church[];
  activeChurch: Church | null;
  platformSettings: PlatformSettings;
  onSelectChurch: (churchId: string) => void;
  onRequireAuth: (reason: string) => void;
  onChurchCreated: (church: Church) => void;
  onVideoPublished: (videoId: string) => void;
  onLaunchLive: (config: ActiveBroadcastConfig) => void;
}

const VIDEO_CATEGORIES: VideoCategory[] = [
  'Culto Completo',
  'Louvor',
  'Palavra',
  'Jovens',
  'Oração',
  'Estudo Bíblico',
];

const LIVE_CATEGORIES: LiveCategory[] = [
  'Culto ao Vivo',
  'Louvor',
  'Oração',
  'Palavra',
  'Jovens',
  'Testemunho',
];

export const PublishStudio: React.FC<PublishStudioProps> = ({
  userChurches,
  activeChurch,
  platformSettings,
  onSelectChurch,
  onRequireAuth,
  onChurchCreated,
  onVideoPublished,
  onLaunchLive,
}) => {
  const [mode, setMode] = useState<'video' | 'live' | 'new-church'>('video');

  // Church Onboarding State
  const [churchName, setChurchName] = useState('');
  const [churchHandle, setChurchHandle] = useState('');
  const [churchCity, setChurchCity] = useState('');
  const [churchDenom, setChurchDenom] = useState('Evangélica');
  const [churchDesc, setChurchDesc] = useState('');
  const [savingChurch, setSavingChurch] = useState(false);

  // Full Video Upload State
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [thumbFile, setThumbFile] = useState<File | null>(null);
  const [detectedDuration, setDetectedDuration] = useState<number>(0);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<VideoCategory>('Culto Completo');
  const [format, setFormat] = useState<'full' | 'short'>('full');
  const [audioTitle, setAudioTitle] = useState('');
  const [hashtagsRaw, setHashtagsRaw] = useState('#CultoCompleto #PalavraDeHoje');
  const [chapters, setChapters] = useState<VideoChapter[]>([
    { timeSeconds: 0, label: 'Abertura e Louvor' },
  ]);
  const [newChapterTime, setNewChapterTime] = useState('15:00');
  const [newChapterLabel, setNewChapterLabel] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState(false);

  // Live Setup State
  const [liveTitle, setLiveTitle] = useState('');
  const [liveCategory, setLiveCategory] = useState<LiveCategory>('Culto ao Vivo');
  const [pinnedVerse, setPinnedVerse] = useState(
    'Salmos 122:1 — Alegrei-me quando me disseram: Vamos à casa do Senhor.',
  );
  const [goalTitle, setGoalTitle] = useState('Meta de Orações e Améns');
  const [goalTarget, setGoalTarget] = useState(500);
  const [useCamera, setUseCamera] = useState(true);
  const [startingLive, setStartingLive] = useState(false);

  const currentUser = auth.currentUser;

  const handleCreateChurch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireAuth('Inicia sessão com o Google para registar o canal da tua igreja.');
      return;
    }
    if (!platformSettings.allowChurchRegistration) {
      setUploadError('O registo de novas igrejas está temporariamente pausado pela administração.');
      return;
    }
    if (!churchName.trim() || !churchCity.trim()) return;

    setSavingChurch(true);
    setUploadError(null);
    const churchId = `church_${currentUser.uid.slice(0, 12)}_${Date.now()}`;
    const formattedHandle = churchHandle.trim().startsWith('@')
      ? churchHandle.trim().slice(0, 50)
      : `@${(churchHandle.trim() || churchName.trim().toLowerCase().replace(/[^a-z0-9]/g, '')).slice(0, 48)}`;

    const newChurch: Church = {
      id: churchId,
      ownerId: currentUser.uid,
      name: churchName.trim().slice(0, 100),
      handle: formattedHandle,
      city: churchCity.trim().slice(0, 80),
      denomination: churchDenom.trim().slice(0, 80) || 'Cristã',
      description: churchDesc.trim().slice(0, 500),
      avatarUrl:
        currentUser.photoURL || '/src/assets/images/church_worship_sanctuary_1794994160845.jpg',
      coverUrl: '/src/assets/images/church_worship_sanctuary_1794994160845.jpg',
      visibility: 'public',
      status: 'active',
      isVerifiedChurch: false,
      followersCount: 0,
      videosCount: 0,
    };

    try {
      await setDoc(doc(db, 'churches', churchId), {
        ...newChurch,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await setDoc(
        doc(db, 'users', currentUser.uid),
        {
          uid: currentUser.uid,
          displayName: (currentUser.displayName || newChurch.name).slice(0, 80),
          photoURL: (currentUser.photoURL || '').slice(0, 500),
          accountType: 'church',
          churchId,
          bio: newChurch.description.slice(0, 300),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
      setChurchName('');
      setChurchHandle('');
      setChurchCity('');
      setChurchDesc('');
      onChurchCreated(newChurch);
      setMode('video');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `churches/${churchId}`);
    } finally {
      setSavingChurch(false);
    }
  };

  const handleVideoFileChange = (file: File | null) => {
    setVideoFile(file);
    setUploadSuccess(false);
    setUploadError(null);
    if (!file) return;

    if (file.size > platformSettings.maxUploadMb * 1024 * 1024) {
      setUploadError(
        `O ficheiro excede o limite atual de ${platformSettings.maxUploadMb} MB definido pela plataforma.`,
      );
      return;
    }

    const url = URL.createObjectURL(file);
    const tempVideo = document.createElement('video');
    tempVideo.preload = 'metadata';
    tempVideo.onloadedmetadata = () => {
      if (Number.isFinite(tempVideo.duration)) {
        setDetectedDuration(Math.round(tempVideo.duration));
      }
      URL.revokeObjectURL(url);
    };
    tempVideo.src = url;
  };

  const parseTimeInputToSeconds = (mmss: string): number => {
    const parts = mmss.split(':').map((p) => parseInt(p.trim(), 10) || 0);
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    return parts[0] || 0;
  };

  const handleAddChapter = () => {
    if (!newChapterLabel.trim() || chapters.length >= 20) return;
    const sec = parseTimeInputToSeconds(newChapterTime);
    setChapters((prev) =>
      [...prev, { timeSeconds: sec, label: newChapterLabel.trim().slice(0, 60) }].sort(
        (a, b) => a.timeSeconds - b.timeSeconds,
      ),
    );
    setNewChapterLabel('');
  };

  const handleUploadVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireAuth('Inicia sessão com o Google para publicar vídeos completos da tua igreja.');
      return;
    }
    if (!activeChurch) {
      setUploadError('Regista primeiro o canal da tua igreja.');
      return;
    }
    if (!videoFile || !title.trim()) {
      setUploadError('Seleciona um ficheiro de vídeo e escreve o título do culto ou pregação.');
      return;
    }

    setUploading(true);
    setUploadError(null);
    setUploadSuccess(false);

    try {
      const formData = new FormData();
      formData.append('video', videoFile);
      if (thumbFile) formData.append('thumbnail', thumbFile);

      const uploadRes = await fetch('/api/upload-video', {
        method: 'POST',
        body: formData,
      });

      if (!uploadRes.ok) {
        const errPayload = await uploadRes.json().catch(() => ({}));
        throw new Error(errPayload.error || 'Falha no envio do ficheiro de vídeo.');
      }

      const { videoUrl, thumbnailUrl } = (await uploadRes.json()) as {
        videoUrl: string;
        thumbnailUrl: string;
      };

      const parsedHashtags = hashtagsRaw
        .split(/[\s,]+/)
        .map((t) => t.trim())
        .filter(Boolean)
        .map((t) => (t.startsWith('#') ? t : `#${t}`))
        .slice(0, 10);

      const videoId = `vid_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      await setDoc(doc(db, 'videos', videoId), {
        id: videoId,
        churchId: activeChurch.id,
        authorId: currentUser.uid,
        churchName: activeChurch.name,
        churchHandle: activeChurch.handle,
        churchAvatar: activeChurch.avatarUrl,
        title: title.trim().slice(0, 140),
        description: description.trim().slice(0, 1000),
        category,
        format,
        visibility: 'public',
        videoUrl,
        thumbnailUrl: thumbnailUrl || activeChurch.coverUrl,
        durationSeconds: Math.max(1, detectedDuration || 60),
        audioTitle: (audioTitle.trim() || `${activeChurch.name} — Som Original`).slice(0, 120),
        likesCount: 0,
        commentsCount: 0,
        savesCount: 0,
        sharesCount: 0,
        viewsCount: 0,
        chapters: chapters.slice(0, 20),
        hashtags: parsedHashtags,
        isFeatured: false,
        duetSourceId: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await updateDoc(doc(db, 'churches', activeChurch.id), {
        videosCount: increment(1),
        updatedAt: serverTimestamp(),
      });

      setUploadSuccess(true);
      setTitle('');
      setDescription('');
      setVideoFile(null);
      setThumbFile(null);
      onVideoPublished(videoId);
    } catch (err) {
      if (err instanceof Error && err.message.includes('Firestore')) {
        throw err;
      }
      setUploadError(err instanceof Error ? err.message : 'Erro ao publicar vídeo.');
    } finally {
      setUploading(false);
    }
  };

  const handleStartLive = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireAuth('Inicia sessão com o Google para começar uma transmissão ao vivo.');
      return;
    }
    if (!platformSettings.allowMemberLive && !activeChurch) {
      setUploadError('Neste momento apenas canais de igreja registados podem iniciar transmissões ao vivo.');
      return;
    }

    setStartingLive(true);
    const streamId = `live_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const cleanTitle = (liveTitle.trim() || 'Culto e Oração ao Vivo').slice(0, 140);
    const hostDisplay = activeChurch?.name || currentUser.displayName || 'Transmissão da Comunidade';

    try {
      await setDoc(doc(db, 'liveStreams', streamId), {
        id: streamId,
        hostId: currentUser.uid,
        hostName: (currentUser.displayName || hostDisplay).slice(0, 100),
        hostAvatar: (activeChurch?.avatarUrl || currentUser.photoURL || '').slice(0, 500),
        churchId: activeChurch?.id || '',
        churchName: hostDisplay.slice(0, 100),
        title: cleanTitle,
        category: liveCategory,
        visibility: 'public',
        pinnedVerse: pinnedVerse.trim().slice(0, 240),
        goalTitle: (goalTitle.trim() || 'Meta de Orações').slice(0, 100),
        goalTarget: Math.max(10, Number(goalTarget) || 500),
        goalCurrent: 0,
        status: 'live',
        viewerCount: 1,
        likesCount: 0,
        startedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `liveStreams/${streamId}`);
    } finally {
      setStartingLive(false);
    }

    onLaunchLive({
      id: streamId,
      hostId: currentUser.uid,
      hostName: currentUser.displayName || hostDisplay,
      hostAvatar: activeChurch?.avatarUrl || currentUser.photoURL || '',
      churchId: activeChurch?.id || '',
      churchName: hostDisplay,
      title: cleanTitle,
      category: liveCategory,
      pinnedVerse: pinnedVerse.trim(),
      goalTitle: goalTitle.trim() || 'Meta de Orações',
      goalTarget: Math.max(10, Number(goalTarget) || 500),
      useCamera,
    });
  };

  return (
    <div className="w-full max-w-4xl mx-auto px-4 sm:px-6 py-6 pb-24 lg:pb-12 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-2xl font-bold text-[#141418] dark:text-[#F4F3EF]">
            Estúdio de Publicação
          </h2>
          <p className="text-sm text-[#5A5852] dark:text-[#A6A39B]">
            Carrega cultos completos para o feed, cria canais de igreja ou inicia uma live ao estilo TikTok.
          </p>
        </div>

        {/* Mode Switcher */}
        <div className="inline-flex p-1 bg-[#EFECE4] dark:bg-[#141419] border border-black/10 dark:border-white/10 rounded-xl shrink-0">
          <button
            onClick={() => setMode('video')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              mode === 'video'
                ? 'bg-white dark:bg-[#E5A93C] text-[#141418] dark:text-[#0B0B0E] shadow-sm'
                : 'text-[#5A5852] dark:text-[#A6A39B]'
            }`}
          >
            <Film className="w-4 h-4" />
            <span>Vídeo Completo</span>
          </button>
          <button
            onClick={() => setMode('live')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              mode === 'live'
                ? 'bg-white dark:bg-[#E5A93C] text-[#141418] dark:text-[#0B0B0E] shadow-sm'
                : 'text-[#5A5852] dark:text-[#A6A39B]'
            }`}
          >
            <Radio className="w-4 h-4" />
            <span>Iniciar Live</span>
          </button>
          <button
            onClick={() => setMode('new-church')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              mode === 'new-church'
                ? 'bg-white dark:bg-[#E5A93C] text-[#141418] dark:text-[#0B0B0E] shadow-sm'
                : 'text-[#5A5852] dark:text-[#A6A39B]'
            }`}
          >
            <ChurchIcon className="w-4 h-4" />
            <span>+ Igreja</span>
          </button>
        </div>
      </div>

      {!currentUser && (
        <div className="p-5 rounded-2xl bg-white dark:bg-[#141419] border border-[#D98218]/35 dark:border-[#E5A93C]/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-[#141418] dark:text-[#F4F3EF]">
              Outras igrejas e contas podem iniciar sessão aqui
            </h3>
            <p className="text-xs text-[#5A5852] dark:text-[#A6A39B]">
              Liga a conta Google da tua igreja ou conta pessoal para abrir o teu canal, enviar cultos completos ou iniciar lives.
            </p>
          </div>
          <button
            onClick={() =>
              onRequireAuth('Entra com a conta Google da tua igreja para publicar no Mundo Didigital Djoice.')
            }
            className="h-11 px-5 rounded-xl bg-[#D98218] dark:bg-[#E5A93C] text-white dark:text-[#0B0B0E] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            Entrar como Igreja
          </button>
        </div>
      )}

      {/* Multi-Church Switcher if user owns multiple churches */}
      {currentUser && userChurches.length > 0 && mode !== 'new-church' && (
        <div className="p-4 rounded-2xl bg-white dark:bg-[#141419] border border-black/10 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-[#B47409] dark:text-[#E5A93C]">
              Canal de Igreja Ativo
            </p>
            <p className="text-sm font-semibold text-[#141418] dark:text-[#F4F3EF]">
              {activeChurch?.name} ({activeChurch?.handle})
            </p>
          </div>
          {userChurches.length > 1 && (
            <select
              value={activeChurch?.id || ''}
              onChange={(e) => onSelectChurch(e.target.value)}
              className="h-10 px-3 rounded-xl bg-[#F7F6F2] dark:bg-[#1B1B21] border border-black/10 dark:border-white/10 text-xs font-medium text-[#141418] dark:text-[#F4F3EF]"
            >
              {userChurches.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.city})
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      {mode === 'new-church' || (mode === 'video' && !activeChurch) ? (
        <form
          onSubmit={handleCreateChurch}
          className="rounded-2xl bg-white dark:bg-[#141419] border border-black/10 dark:border-white/10 p-6 space-y-5"
        >
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-[#D98218]/10 dark:bg-[#E5A93C]/15 border border-[#D98218]/25 dark:border-[#E5A93C]/30 flex items-center justify-center shrink-0">
              <ChurchIcon className="w-5 h-5 text-[#B47409] dark:text-[#E5A93C]" />
            </div>
            <div>
              <h3 className="text-lg font-semibold text-[#141418] dark:text-[#F4F3EF]">
                Registar Canal da Igreja
              </h3>
              <p className="text-xs text-[#5A5852] dark:text-[#A6A39B] mt-0.5">
                Cria o perfil oficial da tua igreja para publicar cultos completos com capítulos e seguidores.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#5A5852] dark:text-[#D4D2CC]">
                Nome da Igreja *
              </label>
              <input
                type="text"
                required
                value={churchName}
                onChange={(e) => setChurchName(e.target.value)}
                maxLength={100}
                placeholder="Ex: Igreja Nova Aliança"
                className="w-full h-11 px-3.5 rounded-xl bg-[#F7F6F2] dark:bg-[#1B1B21] border border-black/10 dark:border-white/10 text-sm text-[#141418] dark:text-white focus:outline-none focus:border-[#D98218] dark:focus:border-[#E5A93C]"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#5A5852] dark:text-[#D4D2CC]">
                Identificador (@handle)
              </label>
              <input
                type="text"
                value={churchHandle}
                onChange={(e) => setChurchHandle(e.target.value)}
                maxLength={50}
                placeholder="@novaalianca.lisboa"
                className="w-full h-11 px-3.5 rounded-xl bg-[#F7F6F2] dark:bg-[#1B1B21] border border-black/10 dark:border-white/10 text-sm text-[#141418] dark:text-white focus:outline-none focus:border-[#D98218] dark:focus:border-[#E5A93C]"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#5A5852] dark:text-[#D4D2CC]">
                Cidade *
              </label>
              <input
                type="text"
                required
                value={churchCity}
                onChange={(e) => setChurchCity(e.target.value)}
                maxLength={80}
                placeholder="Ex: Lisboa / Luanda / São Paulo"
                className="w-full h-11 px-3.5 rounded-xl bg-[#F7F6F2] dark:bg-[#1B1B21] border border-black/10 dark:border-white/10 text-sm text-[#141418] dark:text-white focus:outline-none focus:border-[#D98218] dark:focus:border-[#E5A93C]"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#5A5852] dark:text-[#D4D2CC]">
                Denominação / Ministério
              </label>
              <input
                type="text"
                value={churchDenom}
                onChange={(e) => setChurchDenom(e.target.value)}
                maxLength={80}
                placeholder="Ex: Batista, Pentecostal, Católica..."
                className="w-full h-11 px-3.5 rounded-xl bg-[#F7F6F2] dark:bg-[#1B1B21] border border-black/10 dark:border-white/10 text-sm text-[#141418] dark:text-white focus:outline-none focus:border-[#D98218] dark:focus:border-[#E5A93C]"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#5A5852] dark:text-[#D4D2CC]">
              Descrição da Comunidade
            </label>
            <textarea
              rows={3}
              value={churchDesc}
              onChange={(e) => setChurchDesc(e.target.value)}
              maxLength={500}
              placeholder="Horários de culto, missão e visão da igreja..."
              className="w-full p-3.5 rounded-xl bg-[#F7F6F2] dark:bg-[#1B1B21] border border-black/10 dark:border-white/10 text-sm text-[#141418] dark:text-white focus:outline-none focus:border-[#D98218] dark:focus:border-[#E5A93C]"
            />
          </div>

          {uploadError && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/25 text-xs text-red-700 dark:text-red-300">
              {uploadError}
            </div>
          )}

          <button
            type="submit"
            disabled={savingChurch}
            className="h-11 px-6 rounded-xl bg-[#D98218] dark:bg-[#E5A93C] text-white dark:text-[#0B0B0E] text-sm font-semibold hover:opacity-95 disabled:opacity-60 transition-opacity cursor-pointer"
          >
            {savingChurch ? 'A criar canal...' : 'Criar Canal da Igreja'}
          </button>
        </form>
      ) : mode === 'video' && activeChurch ? (
        <form
          onSubmit={handleUploadVideo}
          className="rounded-2xl bg-white dark:bg-[#141419] border border-black/10 dark:border-white/10 p-6 space-y-6"
        >
          <div className="flex items-center justify-between gap-3 pb-4 border-b border-black/8 dark:border-white/8">
            <div>
              <p className="text-xs text-[#B47409] dark:text-[#E5A93C] font-medium">
                A publicar como
              </p>
              <h3 className="text-base font-semibold text-[#141418] dark:text-[#F4F3EF]">
                {activeChurch.name} ({activeChurch.handle})
              </h3>
            </div>
            <span className="text-xs text-[#5A5852] dark:text-[#A6A39B] font-mono-nums">
              Até {platformSettings.maxUploadMb} MB por vídeo
            </span>
          </div>

          {/* File Dropzone */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="p-5 rounded-2xl border border-dashed border-black/20 dark:border-white/20 hover:border-[#D98218] dark:hover:border-[#E5A93C] bg-[#F7F6F2] dark:bg-[#1B1B21] flex flex-col items-center justify-center text-center gap-2 cursor-pointer transition-colors">
              <Upload className="w-6 h-6 text-[#B47409] dark:text-[#E5A93C]" />
              <span className="text-sm font-medium text-[#141418] dark:text-[#F4F3EF]">
                {videoFile ? videoFile.name : 'Selecionar Vídeo Completo (MP4 / WebM / MOV)'}
              </span>
              <span className="text-xs text-[#5A5852] dark:text-[#A6A39B]">
                {videoFile
                  ? `${(videoFile.size / (1024 * 1024)).toFixed(1)} MB`
                  : 'Ideal para cultos completos ou clipes verticais'}
              </span>
              <input
                type="file"
                accept="video/mp4,video/webm,video/quicktime,video/*"
                className="hidden"
                onChange={(e) => handleVideoFileChange(e.target.files?.[0] || null)}
              />
            </label>

            <label className="p-5 rounded-2xl border border-dashed border-black/20 dark:border-white/20 hover:border-[#D98218] dark:hover:border-[#E5A93C] bg-[#F7F6F2] dark:bg-[#1B1B21] flex flex-col items-center justify-center text-center gap-2 cursor-pointer transition-colors">
              <Camera className="w-6 h-6 text-[#5A5852] dark:text-[#A6A39B]" />
              <span className="text-sm font-medium text-[#141418] dark:text-[#F4F3EF]">
                {thumbFile ? thumbFile.name : 'Capa do Vídeo (Opcional)'}
              </span>
              <span className="text-xs text-[#5A5852] dark:text-[#A6A39B]">JPG, PNG ou WebP</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => setThumbFile(e.target.files?.[0] || null)}
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5 sm:col-span-2">
              <label className="text-xs font-medium text-[#5A5852] dark:text-[#D4D2CC]">
                Título do Culto ou Mensagem *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={140}
                placeholder="Ex: Culto de Domingo Completo — O Poder da Perseverança"
                className="w-full h-11 px-3.5 rounded-xl bg-[#F7F6F2] dark:bg-[#1B1B21] border border-black/10 dark:border-white/10 text-sm text-[#141418] dark:text-white focus:outline-none focus:border-[#D98218] dark:focus:border-[#E5A93C]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#5A5852] dark:text-[#D4D2CC]">
                Categoria
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as VideoCategory)}
                className="w-full h-11 px-3.5 rounded-xl bg-[#F7F6F2] dark:bg-[#1B1B21] border border-black/10 dark:border-white/10 text-sm text-[#141418] dark:text-white focus:outline-none focus:border-[#D98218] dark:focus:border-[#E5A93C]"
              >
                {VIDEO_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#5A5852] dark:text-[#D4D2CC]">
                Formato de Apresentação
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setFormat('full')}
                  className={`h-11 rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                    format === 'full'
                      ? 'bg-[#D98218]/15 dark:bg-[#E5A93C]/15 border-[#D98218] dark:border-[#E5A93C] text-[#B47409] dark:text-[#E5A93C]'
                      : 'bg-[#F7F6F2] dark:bg-[#1B1B21] border-black/10 dark:border-white/10 text-[#5A5852] dark:text-[#A6A39B]'
                  }`}
                >
                  Culto Completo (16:9)
                </button>
                <button
                  type="button"
                  onClick={() => setFormat('short')}
                  className={`h-11 rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                    format === 'short'
                      ? 'bg-[#D98218]/15 dark:bg-[#E5A93C]/15 border-[#D98218] dark:border-[#E5A93C] text-[#B47409] dark:text-[#E5A93C]'
                      : 'bg-[#F7F6F2] dark:bg-[#1B1B21] border-black/10 dark:border-white/10 text-[#5A5852] dark:text-[#A6A39B]'
                  }`}
                >
                  Vertical TikTok (9:16)
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#5A5852] dark:text-[#D4D2CC]">
                Nome do Louvor / Série
              </label>
              <input
                type="text"
                value={audioTitle}
                onChange={(e) => setAudioTitle(e.target.value)}
                maxLength={120}
                placeholder={`Ex: ${activeChurch.name} — Série Restauração`}
                className="w-full h-11 px-3.5 rounded-xl bg-[#F7F6F2] dark:bg-[#1B1B21] border border-black/10 dark:border-white/10 text-sm text-[#141418] dark:text-white focus:outline-none focus:border-[#D98218] dark:focus:border-[#E5A93C]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#5A5852] dark:text-[#D4D2CC]">
                Hashtags de Descoberta
              </label>
              <input
                type="text"
                value={hashtagsRaw}
                onChange={(e) => setHashtagsRaw(e.target.value)}
                maxLength={140}
                placeholder="#CultoCompleto #LouvorAoVivo"
                className="w-full h-11 px-3.5 rounded-xl bg-[#F7F6F2] dark:bg-[#1B1B21] border border-black/10 dark:border-white/10 text-sm text-[#141418] dark:text-white focus:outline-none focus:border-[#D98218] dark:focus:border-[#E5A93C]"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <label className="text-xs font-medium text-[#5A5852] dark:text-[#D4D2CC]">
                Notas da Pregação / Descrição
              </label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={1000}
                placeholder="Referências bíblicas, resumo da mensagem e pedidos de oração..."
                className="w-full p-3.5 rounded-xl bg-[#F7F6F2] dark:bg-[#1B1B21] border border-black/10 dark:border-white/10 text-sm text-[#141418] dark:text-white focus:outline-none focus:border-[#D98218] dark:focus:border-[#E5A93C]"
              />
            </div>
          </div>

          {/* Chapters Builder */}
          <div className="space-y-3 pt-2 border-t border-black/8 dark:border-white/8">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-[#141418] dark:text-[#F4F3EF]">
                Capítulos do Vídeo Completo (opcional)
              </label>
              <span className="text-xs text-[#5A5852] dark:text-[#A6A39B] font-mono-nums">
                {chapters.length}/20
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              {chapters.map((ch, idx) => (
                <div
                  key={`${ch.timeSeconds}_${idx}`}
                  className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#F7F6F2] dark:bg-[#1B1B21] border border-black/10 dark:border-white/10 text-xs text-[#141418] dark:text-white"
                >
                  <span className="font-mono-nums text-[#B47409] dark:text-[#E5A93C]">
                    {Math.floor(ch.timeSeconds / 60)}:{String(ch.timeSeconds % 60).padStart(2, '0')}
                  </span>
                  <span>{ch.label}</span>
                  <button
                    type="button"
                    onClick={() => setChapters((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-[#5A5852] dark:text-[#A6A39B] hover:text-red-500 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={newChapterTime}
                onChange={(e) => setNewChapterTime(e.target.value)}
                placeholder="15:00"
                className="w-24 h-10 px-3 rounded-xl bg-[#F7F6F2] dark:bg-[#1B1B21] border border-black/10 dark:border-white/10 text-xs font-mono-nums text-[#141418] dark:text-white focus:outline-none focus:border-[#D98218] dark:focus:border-[#E5A93C]"
              />
              <input
                type="text"
                value={newChapterLabel}
                onChange={(e) => setNewChapterLabel(e.target.value)}
                placeholder="Ex: Início da Palavra"
                className="flex-1 min-w-[180px] h-10 px-3 rounded-xl bg-[#F7F6F2] dark:bg-[#1B1B21] border border-black/10 dark:border-white/10 text-xs text-[#141418] dark:text-white focus:outline-none focus:border-[#D98218] dark:focus:border-[#E5A93C]"
              />
              <button
                type="button"
                onClick={handleAddChapter}
                className="h-10 px-3.5 rounded-xl bg-[#EFECE4] dark:bg-white/10 hover:opacity-85 text-xs font-medium text-[#141418] dark:text-white flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Adicionar</span>
              </button>
            </div>
          </div>

          {uploadError && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/25 text-xs text-red-700 dark:text-red-300">
              {uploadError}
            </div>
          )}

          {uploadSuccess && (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" />
              <span>Vídeo publicado com sucesso no feed da comunidade!</span>
            </div>
          )}

          <button
            type="submit"
            disabled={uploading}
            className="w-full sm:w-auto h-12 px-8 rounded-xl bg-[#D98218] dark:bg-[#E5A93C] text-white dark:text-[#0B0B0E] text-sm font-semibold hover:opacity-95 disabled:opacity-60 transition-opacity cursor-pointer"
          >
            {uploading ? 'A carregar e publicar vídeo...' : 'Publicar Vídeo Completo'}
          </button>
        </form>
      ) : (
        /* GO LIVE SETUP */
        <form
          onSubmit={handleStartLive}
          className="rounded-2xl bg-white dark:bg-[#141419] border border-black/10 dark:border-white/10 p-6 space-y-5"
        >
          <div className="space-y-1">
            <h3 className="text-lg font-semibold text-[#141418] dark:text-[#F4F3EF]">
              Configurar Sala ao Vivo
            </h3>
            <p className="text-xs text-[#5A5852] dark:text-[#A6A39B]">
              Transmite ao vivo com chat em tempo real, pedidos de oração, presentes simbólicos e participação de convidados em ecrã dividido.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5 sm:col-span-2">
              <label className="text-xs font-medium text-[#5A5852] dark:text-[#D4D2CC]">
                Título da Live *
              </label>
              <input
                type="text"
                required
                value={liveTitle}
                onChange={(e) => setLiveTitle(e.target.value)}
                maxLength={140}
                placeholder="Ex: Oração da Noite e Palavra ao Vivo"
                className="w-full h-11 px-3.5 rounded-xl bg-[#F7F6F2] dark:bg-[#1B1B21] border border-black/10 dark:border-white/10 text-sm text-[#141418] dark:text-white focus:outline-none focus:border-[#D98218] dark:focus:border-[#E5A93C]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#5A5852] dark:text-[#D4D2CC]">
                Tema / Categoria
              </label>
              <select
                value={liveCategory}
                onChange={(e) => setLiveCategory(e.target.value as LiveCategory)}
                className="w-full h-11 px-3.5 rounded-xl bg-[#F7F6F2] dark:bg-[#1B1B21] border border-black/10 dark:border-white/10 text-sm text-[#141418] dark:text-white focus:outline-none focus:border-[#D98218] dark:focus:border-[#E5A93C]"
              >
                {LIVE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#5A5852] dark:text-[#D4D2CC]">
                Fonte de Vídeo
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setUseCamera(true)}
                  className={`h-11 rounded-xl text-xs font-medium border cursor-pointer ${
                    useCamera
                      ? 'bg-[#D98218]/15 dark:bg-[#E5A93C]/15 border-[#D98218] dark:border-[#E5A93C] text-[#B47409] dark:text-[#E5A93C]'
                      : 'bg-[#F7F6F2] dark:bg-[#1B1B21] border-black/10 dark:border-white/10 text-[#5A5852] dark:text-[#A6A39B]'
                  }`}
                >
                  Câmara + Mic
                </button>
                <button
                  type="button"
                  onClick={() => setUseCamera(false)}
                  className={`h-11 rounded-xl text-xs font-medium border cursor-pointer ${
                    !useCamera
                      ? 'bg-[#D98218]/15 dark:bg-[#E5A93C]/15 border-[#D98218] dark:border-[#E5A93C] text-[#B47409] dark:text-[#E5A93C]'
                      : 'bg-[#F7F6F2] dark:bg-[#1B1B21] border-black/10 dark:border-white/10 text-[#5A5852] dark:text-[#A6A39B]'
                  }`}
                >
                  Estúdio Áudio/Texto
                </button>
              </div>
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <label className="text-xs font-medium text-[#5A5852] dark:text-[#D4D2CC]">
                Versículo Fixado no Ecrã
              </label>
              <input
                type="text"
                value={pinnedVerse}
                onChange={(e) => setPinnedVerse(e.target.value)}
                maxLength={240}
                className="w-full h-11 px-3.5 rounded-xl bg-[#F7F6F2] dark:bg-[#1B1B21] border border-black/10 dark:border-white/10 text-sm text-[#141418] dark:text-white focus:outline-none focus:border-[#D98218] dark:focus:border-[#E5A93C]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#5A5852] dark:text-[#D4D2CC]">
                Meta da Live
              </label>
              <input
                type="text"
                value={goalTitle}
                onChange={(e) => setGoalTitle(e.target.value)}
                maxLength={100}
                className="w-full h-11 px-3.5 rounded-xl bg-[#F7F6F2] dark:bg-[#1B1B21] border border-black/10 dark:border-white/10 text-sm text-[#141418] dark:text-white focus:outline-none focus:border-[#D98218] dark:focus:border-[#E5A93C]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#5A5852] dark:text-[#D4D2CC]">
                Objetivo (Améns / Pontos)
              </label>
              <input
                type="number"
                min={10}
                max={100000}
                value={goalTarget}
                onChange={(e) => setGoalTarget(Number(e.target.value) || 500)}
                className="w-full h-11 px-3.5 rounded-xl bg-[#F7F6F2] dark:bg-[#1B1B21] border border-black/10 dark:border-white/10 text-sm font-mono-nums text-[#141418] dark:text-white focus:outline-none focus:border-[#D98218] dark:focus:border-[#E5A93C]"
              />
            </div>
          </div>

          {uploadError && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/25 text-xs text-red-700 dark:text-red-300">
              {uploadError}
            </div>
          )}

          <button
            type="submit"
            disabled={startingLive}
            className="w-full sm:w-auto h-12 px-8 rounded-xl bg-[#D98218] dark:bg-[#E5A93C] text-white dark:text-[#0B0B0E] text-sm font-semibold flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-60 transition-opacity cursor-pointer"
          >
            <Radio className="w-4 h-4" />
            <span>{startingLive ? 'A abrir sala ao vivo...' : 'Entrar Ao Vivo Agora'}</span>
          </button>
        </form>
      )}
    </div>
  );
};

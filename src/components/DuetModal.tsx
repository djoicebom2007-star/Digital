import React, { useEffect, useRef, useState } from 'react';
import { doc, increment, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Camera, CircleDot, Square, Upload, X } from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { Church, ChurchVideo } from '../types';

interface DuetModalProps {
  sourceVideo: ChurchVideo | null;
  userChurch: Church | null;
  onClose: () => void;
  onRequireAuth: (reason: string) => void;
  onPublished: (videoId: string) => void;
}

export const DuetModal: React.FC<DuetModalProps> = ({
  sourceVideo,
  userChurch,
  onClose,
  onRequireAuth,
  onPublished,
}) => {
  const camVideoRef = useRef<HTMLVideoElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);

  const [recording, setRecording] = useState(false);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!sourceVideo) return;
    setTitle(`Testemunho / Dueto: ${sourceVideo.title.slice(0, 60)}`);

    let active = true;
    navigator.mediaDevices
      ?.getUserMedia({ video: { facingMode: 'user' }, audio: true })
      .then((stream) => {
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (camVideoRef.current) {
          camVideoRef.current.srcObject = stream;
        }
      })
      .catch(() => {
        setError('Não foi possível aceder à câmara. Podes carregar um vídeo gravado abaixo.');
      });

    return () => {
      active = false;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [sourceVideo]);

  if (!sourceVideo) return null;

  const startRecording = () => {
    if (!streamRef.current) return;
    chunksRef.current = [];
    const rec = new MediaRecorder(streamRef.current);
    rec.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunksRef.current.push(ev.data);
    };
    rec.onstop = () => {
      const blob = new Blob(chunksRef.current, { type: 'video/webm' });
      setRecordedBlob(blob);
      setRecordedUrl(URL.createObjectURL(blob));
    };
    recorderRef.current = rec;
    rec.start();
    setRecording(true);
  };

  const stopRecording = () => {
    recorderRef.current?.stop();
    setRecording(false);
  };

  const handlePublishDuet = async () => {
    const user = auth.currentUser;
    if (!user) {
      onRequireAuth('Inicia sessão para publicar o teu dueto ou testemunho.');
      return;
    }
    if (!userChurch) {
      setError('Regista primeiro um canal de igreja no separador Publicar para publicar duetos no feed.');
      return;
    }
    if (!recordedBlob) {
      setError('Grava ou seleciona um vídeo primeiro.');
      return;
    }

    setPublishing(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.append('video', recordedBlob, `dueto_${Date.now()}.webm`);
      const res = await fetch('/api/upload-video', { method: 'POST', body: formData });
      if (!res.ok) throw new Error('Falha ao enviar gravação.');
      const { videoUrl } = (await res.json()) as { videoUrl: string };

      const videoId = `duet_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      await setDoc(doc(db, 'videos', videoId), {
        id: videoId,
        churchId: userChurch.id,
        authorId: user.uid,
        churchName: userChurch.name,
        churchHandle: userChurch.handle,
        churchAvatar: userChurch.avatarUrl,
        title: title.trim().slice(0, 140) || `Dueto com ${sourceVideo.churchHandle}`,
        description: `Dueto / Testemunho em resposta a "${sourceVideo.title}" (${sourceVideo.churchHandle}).`,
        category: sourceVideo.category,
        format: 'short',
        visibility: 'public',
        videoUrl,
        thumbnailUrl: sourceVideo.thumbnailUrl,
        durationSeconds: 15,
        audioTitle: sourceVideo.audioTitle,
        likesCount: 0,
        commentsCount: 0,
        savesCount: 0,
        sharesCount: 0,
        viewsCount: 0,
        chapters: [],
        hashtags: ['#Dueto', '#Testemunho'],
        isFeatured: false,
        duetSourceId: sourceVideo.id,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await updateDoc(doc(db, 'churches', userChurch.id), {
        videosCount: increment(1),
        updatedAt: serverTimestamp(),
      });

      onPublished(videoId);
      onClose();
    } catch (err) {
      if (err instanceof Error && err.message.includes('Firestore')) {
        handleFirestoreError(err, OperationType.WRITE, 'videos');
      }
      setError(err instanceof Error ? err.message : 'Erro ao publicar dueto.');
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-2xl bg-white dark:bg-[#141419] border border-black/10 dark:border-white/10 rounded-2xl p-5 sm:p-6 space-y-5 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold text-[#141418] dark:text-[#F4F3EF]">
              Dueto e Testemunho (Ecrã Dividido)
            </h3>
            <p className="text-xs text-[#5A5852] dark:text-[#A6A39B]">
              Grava uma reação, louvor em harmonia ou testemunho ao lado de {sourceVideo.churchHandle}
            </p>
          </div>
          <button
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#5A5852] dark:text-[#A6A39B] hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Split-Screen Preview */}
        <div className="grid grid-cols-2 gap-2 rounded-2xl overflow-hidden bg-black aspect-video border border-black/10 dark:border-white/10">
          <div className="relative bg-black">
            <video
              src={sourceVideo.videoUrl}
              controls
              playsInline
              className="w-full h-full object-cover"
            />
            <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-black/70 text-[10px] text-white">
              Original · {sourceVideo.churchHandle}
            </span>
          </div>
          <div className="relative bg-[#1B1B21] flex items-center justify-center">
            {recordedUrl ? (
              <video src={recordedUrl} controls playsInline className="w-full h-full object-cover" />
            ) : (
              <video
                ref={camVideoRef}
                autoPlay
                muted
                playsInline
                className="w-full h-full object-cover"
              />
            )}
            <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-black/70 text-[10px] text-[#E5A93C]">
              A tua câmara
            </span>
          </div>
        </div>

        <div className="space-y-3">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={140}
            className="w-full h-11 px-3.5 rounded-xl bg-[#F7F6F2] dark:bg-[#1B1B21] border border-black/10 dark:border-white/10 text-sm text-[#141418] dark:text-[#F4F3EF]"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {!recording ? (
                <button
                  type="button"
                  onClick={startRecording}
                  disabled={!streamRef.current}
                  className="h-10 px-4 rounded-xl bg-red-600 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
                >
                  <CircleDot className="w-4 h-4" />
                  <span>{recordedBlob ? 'Regravar' : 'Gravar Dueto'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopRecording}
                  className="h-10 px-4 rounded-xl bg-red-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Square className="w-4 h-4 fill-white" />
                  <span>Parar Gravação</span>
                </button>
              )}

              <label className="h-10 px-3.5 rounded-xl bg-[#EFECE4] dark:bg-[#1B1B21] border border-black/10 dark:border-white/10 text-xs font-medium text-[#141418] dark:text-[#F4F3EF] flex items-center gap-1.5 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>Carregar Ficheiro</span>
                <input
                  type="file"
                  accept="video/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      setRecordedBlob(f);
                      setRecordedUrl(URL.createObjectURL(f));
                    }
                  }}
                />
              </label>
            </div>

            <button
              type="button"
              onClick={handlePublishDuet}
              disabled={publishing || !recordedBlob}
              className="h-10 px-5 rounded-xl bg-[#D98218] dark:bg-[#E5A93C] text-white dark:text-[#0B0B0E] text-xs font-semibold disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
            >
              <Camera className="w-4 h-4" />
              <span>{publishing ? 'A publicar...' : 'Publicar Dueto'}</span>
            </button>
          </div>
        </div>

        {error && (
          <p className="text-xs text-red-600 dark:text-red-400">{error}</p>
        )}
      </div>
    </div>
  );
};

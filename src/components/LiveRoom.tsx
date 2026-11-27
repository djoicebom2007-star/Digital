import React, { useEffect, useRef, useState } from 'react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import {
  BookOpen,
  Camera,
  CameraOff,
  Check,
  Gift,
  Heart,
  HeartHandshake,
  Mic,
  MicOff,
  MonitorUp,
  PhoneOff,
  Plus,
  Radio,
  Send,
  Sparkles,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { auth, db } from '../firebase';
import { QUICK_LIVE_REACTIONS, TIKTOK_CHURCH_GIFTS } from '../data/seedCatalog';
import { CoHostRequest, GiftItem, LiveCategory, LiveMessage, LiveStream } from '../types';

export interface ActiveBroadcastConfig {
  id: string;
  hostId: string;
  hostName: string;
  hostAvatar: string;
  churchId: string;
  churchName: string;
  title: string;
  category: LiveCategory;
  pinnedVerse: string;
  goalTitle: string;
  goalTarget: number;
  useCamera: boolean;
}

interface LiveRoomProps {
  activeRooms: LiveStream[];
  selectedRoomId: string | null;
  broadcastConfig: ActiveBroadcastConfig | null;
  followedChurchIds: Set<string>;
  onSelectRoom: (roomId: string | null) => void;
  onStopBroadcast: () => void;
  onStartQuickLive: () => void;
  onToggleFollow: (churchId: string, churchName: string) => void;
  onRequireAuth: (reason: string) => void;
  onRefreshRooms: () => void;
}

interface FloatingHeartItem {
  id: number;
  rightOffset: number;
}

export const LiveRoom: React.FC<LiveRoomProps> = ({
  activeRooms,
  selectedRoomId,
  broadcastConfig,
  followedChurchIds,
  onSelectRoom,
  onStopBroadcast,
  onStartQuickLive,
  onToggleFollow,
  onRequireAuth,
  onRefreshRooms,
}) => {
  const isBroadcaster = Boolean(broadcastConfig);
  const activeRoomId = broadcastConfig?.id || selectedRoomId;

  const wsRef = useRef<WebSocket | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const peerConnectionsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const viewerPeerRef = useRef<RTCPeerConnection | null>(null);
  const frameIntervalRef = useRef<number | null>(null);
  const captureCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const [roomMeta, setRoomMeta] = useState<LiveStream | null>(null);
  const [messages, setMessages] = useState<LiveMessage[]>([]);
  const [viewerCount, setViewerCount] = useState(1);
  const [likesCount, setLikesCount] = useState(0);
  const [goalCurrent, setGoalCurrent] = useState(0);
  const [remoteFrame, setRemoteFrame] = useState<string | null>(null);
  const [hasRemoteRtcStream, setHasRemoteRtcStream] = useState(false);
  const [coHost, setCoHost] = useState<{
    clientId: string;
    userId: string;
    userName: string;
    userAvatar: string;
  } | null>(null);
  const [coHostFrame, setCoHostFrame] = useState<string | null>(null);
  const [pendingCoHosts, setPendingCoHosts] = useState<CoHostRequest[]>([]);
  const [myClientId, setMyClientId] = useState<string>('');
  const [roomEnded, setRoomEnded] = useState(false);

  const [chatText, setChatText] = useState('');
  const [isPrayerChat, setIsPrayerChat] = useState(false);
  const [showGifts, setShowGifts] = useState(false);
  const [showVerseEditor, setShowVerseEditor] = useState(false);
  const [verseDraft, setVerseDraft] = useState('');
  const [goalDraft, setGoalDraft] = useState('');
  const [activeGiftBanner, setActiveGiftBanner] = useState<{
    senderName: string;
    giftName: string;
    giftEmoji: string;
  } | null>(null);
  const [floatingHearts, setFloatingHearts] = useState<FloatingHeartItem[]>([]);

  const [camEnabled, setCamEnabled] = useState(true);
  const [micEnabled, setMicEnabled] = useState(true);
  const [studioModeLabel, setStudioModeLabel] = useState<string>('Câmara ao Vivo');
  const [coHostRequested, setCoHostRequested] = useState(false);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const spawnHearts = (count = 3) => {
    const batch: FloatingHeartItem[] = Array.from({ length: count }).map((_, idx) => ({
      id: Date.now() + Math.random() + idx,
      rightOffset: 14 + Math.floor(Math.random() * 44),
    }));
    setFloatingHearts((prev) => [...prev.slice(-16), ...batch]);
    window.setTimeout(() => {
      const ids = new Set(batch.map((b) => b.id));
      setFloatingHearts((prev) => prev.filter((item) => !ids.has(item.id)));
    }, 1250);
  };

  // Initialize broadcaster media (camera/mic or fallback animated sanctuary canvas)
  useEffect(() => {
    if (!broadcastConfig) return;

    let cancelled = false;

    const startMedia = async () => {
      let stream: MediaStream | null = null;
      if (broadcastConfig.useCamera && navigator.mediaDevices?.getUserMedia) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 1280 } },
            audio: true,
          });
          setStudioModeLabel('Câmara ao Vivo');
          setCamEnabled(true);
          setMicEnabled(true);
        } catch {
          stream = null;
        }
      }

      if (!stream) {
        // Fallback studio canvas stream when no camera is attached or permission denied
        const canvas = document.createElement('canvas');
        canvas.width = 540;
        canvas.height = 960;
        const ctx = canvas.getContext('2d');
        let tick = 0;
        const drawLoop = () => {
          if (cancelled || !ctx) return;
          tick += 0.02;
          const grad = ctx.createLinearGradient(0, 0, 540, 960);
          grad.addColorStop(0, '#141218');
          grad.addColorStop(0.5, '#1D1812');
          grad.addColorStop(1, '#0B0B0E');
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, 540, 960);

          const pulse = 130 + Math.sin(tick) * 24;
          const rad = ctx.createRadialGradient(270, 380, 10, 270, 380, pulse * 2);
          rad.addColorStop(0, 'rgba(229, 169, 60, 0.38)');
          rad.addColorStop(1, 'rgba(229, 169, 60, 0)');
          ctx.fillStyle = rad;
          ctx.fillRect(0, 0, 540, 960);

          ctx.fillStyle = '#F4F3EF';
          ctx.font = '600 28px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(broadcastConfig.churchName, 270, 420);

          ctx.fillStyle = '#E5A93C';
          ctx.font = '500 18px sans-serif';
          ctx.fillText('Estúdio de Transmissão ao Vivo', 270, 460);

          if (!cancelled) requestAnimationFrame(drawLoop);
        };
        drawLoop();
        stream = canvas.captureStream(15);
        setStudioModeLabel('Estúdio Sem Câmara');
        setCamEnabled(false);
      }

      if (cancelled) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      localStreamRef.current = stream;
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }
    };

    startMedia();

    return () => {
      cancelled = true;
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
        localStreamRef.current = null;
      }
    };
  }, [broadcastConfig]);

  // Connect WebSocket for Live Room (Broadcaster or Viewer)
  useEffect(() => {
    if (!activeRoomId) return;

    setRoomEnded(false);
    setHasRemoteRtcStream(false);
    setRemoteFrame(null);
    setCoHost(null);
    setCoHostFrame(null);
    setCoHostRequested(false);

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
    wsRef.current = ws;

    const createRtcPeer = (targetClientId: string, initiator: boolean) => {
      const pc = new RTCPeerConnection({
        iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
      });

      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => {
          pc.addTrack(track, localStreamRef.current!);
        });
      }

      pc.onicecandidate = (ev) => {
        if (ev.candidate && ws.readyState === WebSocket.OPEN) {
          ws.send(
            JSON.stringify({
              type: 'webrtc-ice',
              targetClientId,
              candidate: ev.candidate,
            }),
          );
        }
      };

      pc.ontrack = (ev) => {
        const [remoteStream] = ev.streams;
        if (remoteStream && remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = remoteStream;
          setHasRemoteRtcStream(true);
        }
      };

      if (initiator) {
        pc.createOffer()
          .then((offer) => pc.setLocalDescription(offer).then(() => offer))
          .then((offer) => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(
                JSON.stringify({
                  type: 'webrtc-offer',
                  targetClientId,
                  offer,
                }),
              );
            }
          })
          .catch(() => {});
      }

      return pc;
    };

    ws.onopen = () => {
      if (broadcastConfig) {
        ws.send(
          JSON.stringify({
            type: 'start-broadcast',
            room: broadcastConfig,
          }),
        );
      } else if (selectedRoomId) {
        const currentUser = auth.currentUser;
        ws.send(
          JSON.stringify({
            type: 'join-room',
            roomId: selectedRoomId,
            userId: currentUser?.uid || `guest_${Date.now()}`,
            userName: currentUser?.displayName || 'Visitante',
            userAvatar: currentUser?.photoURL || '',
          }),
        );
      }
    };

    ws.onmessage = async (event) => {
      try {
        const data = JSON.parse(event.data as string) as Record<string, any>;

        if (data.type === 'room-joined') {
          setMyClientId(String(data.clientId || ''));
          const rm = data.room as LiveStream;
          setRoomMeta(rm);
          setVerseDraft(rm.pinnedVerse || '');
          setGoalDraft(rm.goalTitle || '');
          setViewerCount(rm.viewerCount || 1);
          setLikesCount(rm.likesCount || 0);
          setGoalCurrent(rm.goalCurrent || 0);
          setMessages(Array.isArray(data.messages) ? data.messages : []);
          if (data.coHost) setCoHost(data.coHost);
          if (data.lastFrame) setRemoteFrame(String(data.lastFrame));
          if (Array.isArray(data.pendingCoHosts)) setPendingCoHosts(data.pendingCoHosts);
        } else if (data.type === 'room-not-found') {
          setRoomEnded(true);
          onRefreshRooms();
        } else if (data.type === 'chat-message' && data.message) {
          setMessages((prev) => [...prev.slice(-45), data.message as LiveMessage]);
        } else if (data.type === 'viewer-count') {
          setViewerCount(Number(data.count) || 1);
        } else if (data.type === 'like-burst') {
          setLikesCount(Number(data.likesCount) || 0);
          setGoalCurrent(Number(data.goalCurrent) || 0);
          spawnHearts(2);
        } else if (data.type === 'gift-received') {
          if (data.message) {
            setMessages((prev) => [...prev.slice(-45), data.message as LiveMessage]);
            setActiveGiftBanner({
              senderName: data.message.senderName,
              giftName: data.message.giftName,
              giftEmoji: String(data.giftEmoji || '🕯️'),
            });
            window.setTimeout(() => setActiveGiftBanner(null), 3200);
          }
          if (typeof data.goalCurrent === 'number') {
            setGoalCurrent(data.goalCurrent);
          }
          spawnHearts(5);
        } else if (data.type === 'room-meta-updated' && data.room) {
          setRoomMeta(data.room as LiveStream);
        } else if (data.type === 'live-frame' && typeof data.frame === 'string') {
          setRemoteFrame(data.frame);
        } else if (data.type === 'cohost-frame' && typeof data.frame === 'string') {
          setCoHostFrame(data.frame);
        } else if (data.type === 'cohost-requests-updated') {
          setPendingCoHosts(Array.isArray(data.pendingCoHosts) ? data.pendingCoHosts : []);
        } else if (data.type === 'cohost-updated') {
          setCoHost(data.coHost || null);
          if (!data.coHost) setCoHostFrame(null);
        } else if (data.type === 'broadcast-ended') {
          setRoomEnded(true);
          onRefreshRooms();
        } else if (data.type === 'viewer-joined-rtc' && broadcastConfig && data.viewerClientId) {
          const pc = createRtcPeer(String(data.viewerClientId), true);
          peerConnectionsRef.current.set(String(data.viewerClientId), pc);
        } else if (data.type === 'webrtc-offer' && data.offer && data.fromClientId) {
          const pc = createRtcPeer(String(data.fromClientId), false);
          viewerPeerRef.current = pc;
          await pc.setRemoteDescription(new RTCSessionDescription(data.offer));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          ws.send(
            JSON.stringify({
              type: 'webrtc-answer',
              targetClientId: data.fromClientId,
              answer,
            }),
          );
        } else if (data.type === 'webrtc-answer' && data.answer && data.fromClientId) {
          const pc = peerConnectionsRef.current.get(String(data.fromClientId));
          if (pc) {
            await pc.setRemoteDescription(new RTCSessionDescription(data.answer));
          }
        } else if (data.type === 'webrtc-ice' && data.candidate) {
          const pc =
            peerConnectionsRef.current.get(String(data.fromClientId)) || viewerPeerRef.current;
          if (pc) {
            await pc.addIceCandidate(new RTCIceCandidate(data.candidate)).catch(() => {});
          }
        }
      } catch {
        // ignore parse errors
      }
    };

    // Frame relay fallback for broadcaster (6 fps compressed JPEG) so preview & proxy viewers always see video
    if (broadcastConfig) {
      const canvas = document.createElement('canvas');
      canvas.width = 360;
      canvas.height = 640;
      captureCanvasRef.current = canvas;

      frameIntervalRef.current = window.setInterval(() => {
        const videoEl = localVideoRef.current;
        if (!videoEl || videoEl.readyState < 2 || ws.readyState !== WebSocket.OPEN) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
        const frame = canvas.toDataURL('image/jpeg', 0.55);
        ws.send(JSON.stringify({ type: 'live-frame', frame }));
      }, 180);
    }

    return () => {
      if (frameIntervalRef.current) {
        clearInterval(frameIntervalRef.current);
        frameIntervalRef.current = null;
      }
      peerConnectionsRef.current.forEach((pc) => pc.close());
      peerConnectionsRef.current.clear();
      viewerPeerRef.current?.close();
      viewerPeerRef.current = null;
      if (ws.readyState === WebSocket.OPEN) {
        if (broadcastConfig) {
          ws.send(JSON.stringify({ type: 'end-broadcast' }));
        }
        ws.close();
      }
    };
  }, [activeRoomId, broadcastConfig, selectedRoomId]);

  const handleSendChat = (textToSend: string, prayerFlag = isPrayerChat) => {
    const clean = textToSend.trim();
    if (!clean || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    const user = auth.currentUser;
    wsRef.current.send(
      JSON.stringify({
        type: 'chat-message',
        senderId: user?.uid || myClientId || 'visitante',
        senderName: user?.displayName || 'Visitante',
        senderAvatar: user?.photoURL || '',
        text: clean,
        isPrayer: prayerFlag,
      }),
    );
    setChatText('');
    setIsPrayerChat(false);
  };

  const handleSendLike = () => {
    spawnHearts(3);
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'like-burst',
          amount: 1,
          senderName: auth.currentUser?.displayName || 'Visitante',
        }),
      );
    }
  };

  const handleSendGift = (gift: GiftItem) => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    const user = auth.currentUser;
    wsRef.current.send(
      JSON.stringify({
        type: 'send-gift',
        senderId: user?.uid || myClientId || 'visitante',
        senderName: user?.displayName || 'Visitante',
        senderAvatar: user?.photoURL || '',
        giftName: gift.name,
        giftEmoji: gift.emoji,
        giftValue: gift.points,
      }),
    );
    setShowGifts(false);
  };

  const handleToggleCamera = () => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const videoTrack = stream.getVideoTracks()[0];
    if (videoTrack) {
      videoTrack.enabled = !videoTrack.enabled;
      setCamEnabled(videoTrack.enabled);
    }
  };

  const handleToggleMic = () => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const audioTrack = stream.getAudioTracks()[0];
    if (audioTrack) {
      audioTrack.enabled = !audioTrack.enabled;
      setMicEnabled(audioTrack.enabled);
    }
  };

  const handleShareScreen = async () => {
    if (!navigator.mediaDevices?.getDisplayMedia) return;
    try {
      const screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      localStreamRef.current = screenStream;
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = screenStream;
      }
      setStudioModeLabel('Partilha de Ecrã');
      setCamEnabled(true);
    } catch {
      // user cancelled screen share
    }
  };

  const handleSaveVerseAndGoal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(
      JSON.stringify({
        type: 'update-room-meta',
        pinnedVerse: verseDraft,
        goalTitle: goalDraft,
      }),
    );
    setShowVerseEditor(false);
  };

  const handleRequestCoHost = () => {
    const user = auth.currentUser;
    if (!user) {
      onRequireAuth('Inicia sessão para pedir participação ao vivo com o pregador.');
      return;
    }
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(
      JSON.stringify({
        type: 'request-cohost',
        userId: user.uid,
        userName: user.displayName || 'Convidado',
        userAvatar: user.photoURL || '',
      }),
    );
    setCoHostRequested(true);
  };

  const handleCoHostDecision = (targetClientId: string, accepted: boolean) => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(
      JSON.stringify({
        type: 'cohost-response',
        targetClientId,
        accepted,
      }),
    );
  };

  const handleEndStream = async () => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'end-broadcast' }));
    }
    if (broadcastConfig && auth.currentUser) {
      try {
        await updateDoc(doc(db, 'liveStreams', broadcastConfig.id), {
          status: 'ended',
          endedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch {
        // stream may have been local/offline
      }
    }
    onStopBroadcast();
    onRefreshRooms();
  };

  // LOBBY VIEW when no live room is currently open
  if (!activeRoomId) {
    return (
      <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 pb-24 lg:pb-10 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-2xl font-bold text-[#141418] dark:text-[#F4F3EF]">
              Transmissões ao Vivo
            </h2>
            <p className="text-sm text-[#5A5852] dark:text-[#A6A39B]">
              Entra num culto ao vivo ou começa a tua própria live interativa ao estilo TikTok.
            </p>
          </div>
          <button
            onClick={onStartQuickLive}
            className="h-11 px-5 rounded-xl bg-[#D98218] dark:bg-[#E5A93C] text-white dark:text-[#0B0B0E] font-semibold text-sm flex items-center gap-2 hover:opacity-95 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Radio className="w-4 h-4" />
            <span>Iniciar Live Agora</span>
          </button>
        </div>

        {activeRooms.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-[#141419] border border-black/10 dark:border-white/10 p-10 sm:p-14 text-center space-y-4">
            <div className="w-16 h-16 rounded-2xl bg-[#D98218]/10 dark:bg-[#E5A93C]/12 border border-[#D98218]/25 dark:border-[#E5A93C]/30 flex items-center justify-center mx-auto">
              <Radio className="w-8 h-8 text-[#B47409] dark:text-[#E5A93C]" />
            </div>
            <div className="space-y-1.5 max-w-md mx-auto">
              <h3 className="text-lg font-semibold text-[#141418] dark:text-[#F4F3EF]">
                Nenhuma live ativa neste instante
              </h3>
              <p className="text-sm text-[#5A5852] dark:text-[#A6A39B] leading-relaxed">
                Sê o primeiro a abrir uma sala ao vivo para louvor, palavra ou vigília de oração com chat em tempo real, metas de oração e participação de convidados.
              </p>
            </div>
            <button
              onClick={onStartQuickLive}
              className="h-11 px-6 rounded-xl bg-[#D98218] dark:bg-[#E5A93C] text-white dark:text-[#0B0B0E] font-semibold text-sm inline-flex items-center gap-2 hover:opacity-95 transition-opacity cursor-pointer"
            >
              <Radio className="w-4 h-4" />
              <span>Começar Transmissão</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {activeRooms.map((room) => (
              <button
                key={room.id}
                onClick={() => onSelectRoom(room.id)}
                className="group relative aspect-[9/14] max-h-[460px] w-full rounded-2xl overflow-hidden bg-white dark:bg-[#141419] border border-black/10 dark:border-white/10 text-left cursor-pointer"
              >
                {room.previewImage ? (
                  <img
                    src={room.previewImage}
                    alt={room.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-[#1C1812] to-[#0B0B0E]" />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-black/30" />

                <div className="absolute top-3.5 left-3.5 right-3.5 flex items-center justify-between gap-2">
                  <span className="px-2.5 py-1 rounded-md bg-red-600 text-white text-[11px] font-semibold tracking-wide flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                    AO VIVO
                  </span>
                  <span className="px-2.5 py-1 rounded-md bg-black/60 backdrop-blur-sm text-xs font-mono-nums text-white flex items-center gap-1">
                    <Users className="w-3.5 h-3.5" />
                    {room.viewerCount}
                  </span>
                </div>

                <div className="absolute bottom-4 left-4 right-4 space-y-1.5">
                  <p className="text-xs font-medium text-[#E5A93C]">{room.category}</p>
                  <h3 className="text-base font-semibold text-white line-clamp-2">{room.title}</h3>
                  <p className="text-xs text-[#D4D2CC] truncate">{room.churchName || room.hostName}</p>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  // LIVE STREAM ROOM (TikTok Live Experience)
  const room = roomMeta || {
    id: activeRoomId,
    hostId: broadcastConfig?.hostId || '',
    hostName: broadcastConfig?.hostName || 'Igreja',
    hostAvatar: broadcastConfig?.hostAvatar || '',
    churchId: broadcastConfig?.churchId || '',
    churchName: broadcastConfig?.churchName || broadcastConfig?.hostName || 'Igreja',
    title: broadcastConfig?.title || 'Culto ao Vivo',
    category: broadcastConfig?.category || 'Culto ao Vivo',
    visibility: 'public' as const,
    pinnedVerse: broadcastConfig?.pinnedVerse || '',
    goalTitle: broadcastConfig?.goalTitle || 'Meta de Orações',
    goalTarget: broadcastConfig?.goalTarget || 500,
    goalCurrent,
    status: 'live' as const,
    viewerCount,
    likesCount,
  };

  const goalPct = Math.min(100, Math.round((goalCurrent / Math.max(1, room.goalTarget)) * 100));
  const isFollowingHost = room.churchId ? followedChurchIds.has(room.churchId) : false;

  return (
    <div className="relative w-full h-[calc(100dvh-56px)] lg:h-[100dvh] bg-[#EAE6DC] dark:bg-black flex items-center justify-center overflow-hidden">
      <div className="relative w-full h-full lg:max-w-[490px] lg:h-[calc(100vh-32px)] lg:rounded-3xl overflow-hidden bg-[#111116] lg:border lg:border-black/15 dark:lg:border-white/10 shadow-2xl">
        {/* Video Stage (Split-Screen if Co-Host active!) */}
        <div
          className={`w-full h-full grid ${coHost ? 'grid-rows-2' : 'grid-rows-1'}`}
          onDoubleClick={handleSendLike}
        >
          <div className="relative w-full h-full bg-[#121217] overflow-hidden">
            {isBroadcaster ? (
              <video
                ref={localVideoRef}
                autoPlay
                muted
                playsInline
                className="w-full h-full object-cover"
              />
            ) : hasRemoteRtcStream ? (
              <video
                ref={remoteVideoRef}
                autoPlay
                playsInline
                className="w-full h-full object-cover"
              />
            ) : remoteFrame ? (
              <img
                src={remoteFrame}
                alt={room.title}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center gap-3 p-6 text-center bg-gradient-to-b from-[#1A1610] to-[#0B0B0E]">
                <Radio className="w-10 h-10 text-[#E5A93C]" />
                <p className="text-sm font-medium text-[#F4F3EF]">{room.title}</p>
                <p className="text-xs text-[#A6A39B]">A ligar ao sinal da transmissão...</p>
              </div>
            )}
          </div>

          {coHost && (
            <div className="relative w-full h-full bg-[#181820] border-t border-white/15 overflow-hidden flex items-center justify-center">
              {coHostFrame ? (
                <img src={coHostFrame} alt={coHost.userName} className="w-full h-full object-cover" />
              ) : (
                <div className="flex flex-col items-center gap-2 text-center p-4">
                  <div className="w-16 h-16 rounded-full bg-[#E5A93C]/15 border border-[#E5A93C]/40 flex items-center justify-center text-lg font-bold text-[#E5A93C]">
                    {coHost.userName.slice(0, 2).toUpperCase()}
                  </div>
                  <p className="text-sm font-semibold text-white">{coHost.userName}</p>
                  <p className="text-xs text-[#A6A39B]">Convidado em Co-Host</p>
                </div>
              )}
              {(isBroadcaster || coHost.clientId === myClientId) && (
                <button
                  onClick={() => wsRef.current?.send(JSON.stringify({ type: 'end-cohost' }))}
                  className="absolute top-3 right-3 px-2.5 py-1 rounded-lg bg-black/70 text-xs text-white hover:bg-red-600 transition-colors cursor-pointer"
                >
                  Encerrar Dueto
                </button>
              )}
            </div>
          )}
        </div>

        {/* Top Contrast Scrim & Floating TikTok Live Header */}
        <div className="absolute inset-x-0 top-0 h-36 bg-gradient-to-b from-black/80 via-black/35 to-transparent pointer-events-none z-10" />
        <div className="absolute top-3.5 left-3.5 right-3.5 z-20 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            {/* Host Pill */}
            <div className="flex items-center gap-2.5 p-1 pr-3 rounded-full bg-black/55 backdrop-blur-md border border-white/10 min-w-0">
              <div className="w-9 h-9 rounded-full overflow-hidden bg-[#1B1B21] shrink-0 flex items-center justify-center">
                {room.hostAvatar ? (
                  <img
                    src={room.hostAvatar}
                    alt={room.churchName}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="text-xs font-bold text-[#E5A93C]">
                    {room.churchName.slice(0, 2).toUpperCase()}
                  </span>
                )}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white truncate max-w-[130px]">
                  {room.churchName}
                </p>
                <p className="text-[11px] font-mono-nums text-[#E5A93C]">
                  {likesCount.toLocaleString('pt-PT')} améns
                </p>
              </div>
              {!isBroadcaster && room.churchId && (
                <button
                  onClick={() => onToggleFollow(room.churchId, room.churchName)}
                  className={`ml-1 px-2.5 py-1 rounded-full text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
                    isFollowingHost ? 'bg-white/20 text-white' : 'bg-[#E5A93C] text-[#0B0B0E]'
                  }`}
                >
                  {isFollowingHost ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                  <span>{isFollowingHost ? 'A Seguir' : 'Seguir'}</span>
                </button>
              )}
            </div>

            {/* Viewer Count & Close/End */}
            <div className="flex items-center gap-1.5 shrink-0">
              <div className="px-2.5 py-1.5 rounded-full bg-red-600/90 text-white text-[11px] font-semibold flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                <span>AO VIVO</span>
              </div>
              <div className="px-2.5 py-1.5 rounded-full bg-black/55 backdrop-blur-md text-xs font-mono-nums text-white flex items-center gap-1">
                <Users className="w-3.5 h-3.5" />
                <span>{viewerCount}</span>
              </div>
              <button
                onClick={isBroadcaster ? handleEndStream : () => onSelectRoom(null)}
                className="min-h-[38px] min-w-[38px] rounded-full bg-black/55 backdrop-blur-md flex items-center justify-center text-white hover:bg-red-600/80 transition-colors cursor-pointer"
                aria-label={isBroadcaster ? 'Terminar live' : 'Sair da live'}
              >
                {isBroadcaster ? <PhoneOff className="w-4 h-4" /> : <X className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Live Goal Progress Bar (TikTok Live Goal) */}
          <div className="flex items-center gap-3 px-3 py-2 rounded-xl bg-black/50 backdrop-blur-md border border-white/10">
            <Sparkles className="w-4 h-4 text-[#E5A93C] shrink-0" />
            <div className="flex-1 min-w-0 space-y-1">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-medium text-white truncate">{room.goalTitle}</span>
                <span className="font-mono-nums text-[#E5A93C] shrink-0">
                  {goalCurrent} / {room.goalTarget}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-white/15 overflow-hidden">
                <div
                  className="h-full bg-[#E5A93C] transition-all duration-300"
                  style={{ width: `${goalPct}%` }}
                />
              </div>
            </div>
          </div>

          {/* Pinned Bible Verse Banner */}
          {room.pinnedVerse && (
            <div className="px-3 py-2 rounded-xl bg-[#E5A93C]/18 backdrop-blur-md border border-[#E5A93C]/35 flex items-start gap-2">
              <BookOpen className="w-4 h-4 text-[#E5A93C] shrink-0 mt-0.5" />
              <p className="text-xs text-[#F4F3EF] leading-snug">{room.pinnedVerse}</p>
            </div>
          )}

          {/* Broadcaster Pending Co-Host Requests */}
          {isBroadcaster && pendingCoHosts.length > 0 && (
            <div className="p-2.5 rounded-xl bg-black/75 backdrop-blur-md border border-[#E5A93C]/40 space-y-2">
              <p className="text-[11px] font-semibold text-[#E5A93C]">
                Pedidos de Participação ({pendingCoHosts.length})
              </p>
              {pendingCoHosts.map((req) => (
                <div key={req.clientId} className="flex items-center justify-between gap-2">
                  <span className="text-xs text-white truncate">{req.userName}</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => handleCoHostDecision(req.clientId, true)}
                      className="px-2.5 py-1 rounded-lg bg-[#E5A93C] text-[#0B0B0E] text-[11px] font-semibold cursor-pointer"
                    >
                      Aceitar
                    </button>
                    <button
                      onClick={() => handleCoHostDecision(req.clientId, false)}
                      className="px-2.5 py-1 rounded-lg bg-white/10 text-white text-[11px] cursor-pointer"
                    >
                      Recusar
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Animated Gift Celebration Toast */}
        {activeGiftBanner && (
          <div className="absolute top-1/3 left-4 z-30 px-4 py-2.5 rounded-2xl bg-gradient-to-r from-[#E5A93C] to-[#D97706] text-[#0B0B0E] shadow-xl flex items-center gap-2.5 animate-bounce">
            <span className="text-2xl">{activeGiftBanner.giftEmoji}</span>
            <div>
              <p className="text-xs font-bold">{activeGiftBanner.senderName}</p>
              <p className="text-[11px] font-medium">enviou {activeGiftBanner.giftName}</p>
            </div>
          </div>
        )}

        {/* Floating Hearts Container */}
        <div className="absolute bottom-24 right-4 w-20 h-60 pointer-events-none z-30">
          {floatingHearts.map((h) => (
            <div
              key={h.id}
              style={{ right: h.rightOffset }}
              className="absolute bottom-0 animate-float-heart"
            >
              <Heart className="w-8 h-8 text-[#E5A93C] fill-[#E5A93C]" />
            </div>
          ))}
        </div>

        {/* Broadcaster Media Controls */}
        {isBroadcaster && (
          <div className="absolute right-3.5 top-1/2 -translate-y-1/2 z-20 flex flex-col gap-2.5">
            <button
              onClick={handleToggleCamera}
              className="w-11 h-11 rounded-full bg-black/55 backdrop-blur-md border border-white/15 flex items-center justify-center text-white hover:bg-black/75 cursor-pointer"
              title={camEnabled ? 'Desligar câmara' : 'Ligar câmara'}
            >
              {camEnabled ? <Camera className="w-5 h-5" /> : <CameraOff className="w-5 h-5 text-red-400" />}
            </button>
            <button
              onClick={handleToggleMic}
              className="w-11 h-11 rounded-full bg-black/55 backdrop-blur-md border border-white/15 flex items-center justify-center text-white hover:bg-black/75 cursor-pointer"
              title={micEnabled ? 'Silenciar microfone' : 'Ativar microfone'}
            >
              {micEnabled ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5 text-red-400" />}
            </button>
            <button
              onClick={handleShareScreen}
              className="w-11 h-11 rounded-full bg-black/55 backdrop-blur-md border border-white/15 flex items-center justify-center text-white hover:bg-black/75 cursor-pointer"
              title="Partilhar ecrã (letras / Bíblia)"
            >
              <MonitorUp className="w-5 h-5" />
            </button>
            <button
              onClick={() => setShowVerseEditor((prev) => !prev)}
              className="w-11 h-11 rounded-full bg-black/55 backdrop-blur-md border border-white/15 flex items-center justify-center text-[#E5A93C] hover:bg-black/75 cursor-pointer"
              title="Alterar versículo fixado e meta"
            >
              <BookOpen className="w-5 h-5" />
            </button>
          </div>
        )}

        {/* Bottom Chat Overlay + Quick Reactions + Gifts + Composer */}
        <div className="absolute inset-x-0 bottom-0 h-80 bg-gradient-to-t from-black/95 via-black/60 to-transparent pointer-events-none z-10" />
        <div className="absolute inset-x-0 bottom-0 z-20 p-3.5 space-y-2.5">
          {isBroadcaster && (
            <p className="text-[11px] text-[#A6A39B] px-1">{studioModeLabel}</p>
          )}

          {/* Scrolling Live Chat */}
          <div className="max-h-40 overflow-y-auto no-scrollbar space-y-1.5 pr-12">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`inline-block max-w-full px-3 py-1.5 rounded-xl text-xs leading-snug ${
                  m.type === 'gift'
                    ? 'bg-[#E5A93C]/25 border border-[#E5A93C]/45 text-[#FDE68A]'
                    : m.type === 'prayer'
                      ? 'bg-sky-500/20 border border-sky-400/35 text-sky-100'
                      : m.type === 'join'
                        ? 'bg-white/10 text-[#D4D2CC]'
                        : 'bg-black/45 text-white'
                }`}
              >
                <span className="font-semibold text-[#E5A93C] mr-1.5">{m.senderName}</span>
                <span>{m.text}</span>
              </div>
            ))}
            <div ref={chatEndRef} />
          </div>

          {/* Quick Amém / Prayer Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {QUICK_LIVE_REACTIONS.map((chip) => (
              <button
                key={chip}
                onClick={() => handleSendChat(chip, chip.includes('Orem'))}
                className="px-3 py-1.5 rounded-full bg-white/12 hover:bg-white/20 text-xs text-white whitespace-nowrap shrink-0 backdrop-blur-sm cursor-pointer"
              >
                {chip}
              </button>
            ))}
          </div>

          {/* Bottom Interactive Action Bar */}
          <div className="flex items-center gap-2">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendChat(chatText);
              }}
              className="flex-1 flex items-center gap-1.5 bg-black/60 backdrop-blur-md border border-white/15 rounded-full px-3 h-11"
            >
              <button
                type="button"
                onClick={() => setIsPrayerChat((prev) => !prev)}
                className={`p-1.5 rounded-full transition-colors cursor-pointer ${
                  isPrayerChat ? 'text-[#E5A93C]' : 'text-[#A6A39B] hover:text-white'
                }`}
                title="Marcar mensagem como pedido de oração"
              >
                <HeartHandshake className="w-4 h-4" />
              </button>
              <input
                type="text"
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                maxLength={250}
                placeholder={isPrayerChat ? 'Pedido de oração...' : 'Comenta na live...'}
                className="flex-1 bg-transparent text-xs text-white placeholder:text-[#9A968E] focus:outline-none"
              />
              {chatText.trim() && (
                <button type="submit" className="text-[#E5A93C] p-1 cursor-pointer" aria-label="Enviar">
                  <Send className="w-4 h-4" />
                </button>
              )}
            </form>

            {!isBroadcaster && !coHost && (
              <button
                onClick={handleRequestCoHost}
                disabled={coHostRequested}
                className="h-11 px-3 rounded-full bg-black/60 backdrop-blur-md border border-white/15 text-xs font-medium text-white hover:bg-white/15 disabled:opacity-60 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                title="Pedir para entrar em split-screen com o pregador"
              >
                <UserPlus className="w-4 h-4 text-[#E5A93C]" />
                <span className="hidden sm:inline">{coHostRequested ? 'Pedido enviado' : 'Participar'}</span>
              </button>
            )}

            <button
              onClick={() => setShowGifts((prev) => !prev)}
              className="w-11 h-11 rounded-full bg-black/60 backdrop-blur-md border border-white/15 flex items-center justify-center text-[#E5A93C] hover:bg-white/15 shrink-0 cursor-pointer"
              title="Enviar Bênção / Presente"
              aria-label="Presentes e Bênçãos"
            >
              <Gift className="w-5 h-5" />
            </button>

            <button
              onClick={handleSendLike}
              className="w-11 h-11 rounded-full bg-[#E5A93C] flex items-center justify-center text-[#0B0B0E] hover:bg-[#eab654] active:scale-95 transition-transform shrink-0 cursor-pointer"
              title="Enviar Amém"
              aria-label="Enviar Amém"
            >
              <Heart className="w-5 h-5 fill-[#0B0B0E]" />
            </button>
          </div>
        </div>

        {/* Gifts / Blessings Tray */}
        {showGifts && (
          <div className="absolute inset-x-0 bottom-0 z-40 bg-[#141419]/95 backdrop-blur-xl border-t border-white/15 rounded-t-3xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-semibold text-[#F4F3EF]">Presentes e Bênçãos</h4>
                <p className="text-xs text-[#A6A39B]">Contribui para a meta desta transmissão</p>
              </div>
              <button
                onClick={() => setShowGifts(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center text-[#A6A39B] hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2.5">
              {TIKTOK_CHURCH_GIFTS.map((gift) => (
                <button
                  key={gift.id}
                  onClick={() => handleSendGift(gift)}
                  className="p-3 rounded-2xl bg-[#1B1B21] hover:bg-[#24242D] border border-white/10 flex flex-col items-center gap-1 text-center transition-colors cursor-pointer"
                >
                  <span className="text-2xl">{gift.emoji}</span>
                  <span className="text-[11px] font-medium text-[#F4F3EF] line-clamp-1">
                    {gift.name}
                  </span>
                  <span className="text-[11px] font-mono-nums text-[#E5A93C]">
                    +{gift.points} pts
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Host Pinned Verse & Goal Editor */}
        {showVerseEditor && isBroadcaster && (
          <form
            onSubmit={handleSaveVerseAndGoal}
            className="absolute inset-x-3 top-24 z-40 bg-[#141419]/95 backdrop-blur-xl border border-white/15 rounded-2xl p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold text-[#F4F3EF]">Destaque da Transmissão</h4>
              <button
                type="button"
                onClick={() => setShowVerseEditor(false)}
                className="text-[#A6A39B] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2">
              <label className="block text-xs text-[#A6A39B]">Versículo Fixado</label>
              <input
                type="text"
                value={verseDraft}
                onChange={(e) => setVerseDraft(e.target.value)}
                maxLength={240}
                placeholder="Ex: Salmos 23:1 — O Senhor é o meu pastor..."
                className="w-full h-10 px-3 rounded-xl bg-[#1B1B21] border border-white/10 text-xs text-white focus:outline-none focus:border-[#E5A93C]"
              />
            </div>
            <div className="space-y-2">
              <label className="block text-xs text-[#A6A39B]">Título da Meta</label>
              <input
                type="text"
                value={goalDraft}
                onChange={(e) => setGoalDraft(e.target.value)}
                maxLength={100}
                className="w-full h-10 px-3 rounded-xl bg-[#1B1B21] border border-white/10 text-xs text-white focus:outline-none focus:border-[#E5A93C]"
              />
            </div>
            <button
              type="submit"
              className="w-full h-10 rounded-xl bg-[#E5A93C] text-[#0B0B0E] text-xs font-semibold cursor-pointer"
            >
              Atualizar na Live
            </button>
          </form>
        )}

        {/* Broadcast Ended Overlay */}
        {roomEnded && !isBroadcaster && (
          <div className="absolute inset-0 z-50 bg-black/85 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center space-y-4">
            <Radio className="w-10 h-10 text-[#A6A39B]" />
            <div className="space-y-1">
              <h3 className="text-lg font-semibold text-white">Transmissão terminada</h3>
              <p className="text-sm text-[#A6A39B]">Esta sala ao vivo já foi encerrada pelo anfitrião.</p>
            </div>
            <button
              onClick={() => onSelectRoom(null)}
              className="h-11 px-6 rounded-xl bg-[#E5A93C] text-[#0B0B0E] text-sm font-semibold cursor-pointer"
            >
              Voltar às Lives
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

import express from 'express';
import fs from 'fs';
import http from 'http';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const UPLOADS_ROOT = path.resolve(__dirname, 'uploads');
const SEED_DIR = path.join(UPLOADS_ROOT, 'seed');
const VIDEOS_DIR = path.join(UPLOADS_ROOT, 'videos');
const THUMBNAILS_DIR = path.join(UPLOADS_ROOT, 'thumbnails');

for (const dir of [UPLOADS_ROOT, SEED_DIR, VIDEOS_DIR, THUMBNAILS_DIR]) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

const storage = multer.diskStorage({
  destination: (_req, file, cb) => {
    if (file.fieldname === 'thumbnail') {
      cb(null, THUMBNAILS_DIR);
    } else {
      cb(null, VIDEOS_DIR);
    }
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || (file.fieldname === 'thumbnail' ? '.jpg' : '.mp4');
    const safeBase = path
      .basename(file.originalname, ext)
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 48);
    cb(null, `${Date.now()}_${safeBase}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: 500 * 1024 * 1024, // 500MB for full-length church services
  },
  fileFilter: (_req, file, cb) => {
    if (file.fieldname === 'video') {
      const ok = /\.(mp4|webm|mov|m4v|ogg)$/i.test(file.originalname) || file.mimetype.startsWith('video/');
      cb(null, ok);
      return;
    }
    if (file.fieldname === 'thumbnail') {
      const ok = /\.(jpg|jpeg|png|webp)$/i.test(file.originalname) || file.mimetype.startsWith('image/');
      cb(null, ok);
      return;
    }
    cb(null, false);
  },
});

interface LiveClient {
  ws: WebSocket;
  clientId: string;
  userName: string;
  userAvatar: string;
  role: 'host' | 'viewer' | 'cohost';
}

interface ServerLiveRoom {
  id: string;
  hostClientId: string;
  hostId: string;
  hostName: string;
  hostAvatar: string;
  churchId: string;
  churchName: string;
  title: string;
  category: string;
  pinnedVerse: string;
  goalTitle: string;
  goalTarget: number;
  goalCurrent: number;
  likesCount: number;
  startedAt: number;
  lastFrame: string | null;
  coHost: {
    clientId: string;
    userId: string;
    userName: string;
    userAvatar: string;
  } | null;
  pendingCoHosts: Map<string, { clientId: string; userId: string; userName: string; userAvatar: string }>;
  clients: Map<string, LiveClient>;
  messages: Array<{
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
    createdAtMs: number;
  }>;
}

const activeRooms = new Map<string, ServerLiveRoom>();

function broadcastRoom(room: ServerLiveRoom, payload: Record<string, unknown>, excludeClientId?: string) {
  const encoded = JSON.stringify(payload);
  for (const [cid, client] of room.clients.entries()) {
    if (excludeClientId && cid === excludeClientId) continue;
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(encoded);
    }
  }
}

function serializeRoomSummary(room: ServerLiveRoom) {
  return {
    id: room.id,
    hostId: room.hostId,
    hostName: room.hostName,
    hostAvatar: room.hostAvatar,
    churchId: room.churchId,
    churchName: room.churchName,
    title: room.title,
    category: room.category,
    visibility: 'public',
    pinnedVerse: room.pinnedVerse,
    goalTitle: room.goalTitle,
    goalTarget: room.goalTarget,
    goalCurrent: room.goalCurrent,
    status: 'live',
    viewerCount: Math.max(1, room.clients.size),
    likesCount: room.likesCount,
    previewImage: room.lastFrame || room.hostAvatar,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', activeLives: activeRooms.size });
  });

  app.get('/api/live-rooms', (_req, res) => {
    const rooms = Array.from(activeRooms.values()).map(serializeRoomSummary);
    res.json({ rooms });
  });

  app.post('/api/admin/end-room', (req, res) => {
    const roomId = String(req.body?.roomId || '');
    const room = activeRooms.get(roomId);
    if (!room) {
      res.status(404).json({ error: 'Sala não encontrada.' });
      return;
    }
    broadcastRoom(room, { type: 'broadcast-ended' });
    activeRooms.delete(roomId);
    res.json({ ok: true });
  });

  app.post(
    '/api/upload-video',
    upload.fields([
      { name: 'video', maxCount: 1 },
      { name: 'thumbnail', maxCount: 1 },
    ]),
    (req, res) => {
      const files = req.files as Record<string, Express.Multer.File[]> | undefined;
      const videoFile = files?.video?.[0];
      const thumbFile = files?.thumbnail?.[0];

      if (!videoFile) {
        res.status(400).json({ error: 'Nenhum ficheiro de vídeo válido foi enviado.' });
        return;
      }

      res.json({
        videoUrl: `/api/media/videos/${videoFile.filename}`,
        thumbnailUrl: thumbFile ? `/api/media/thumbnails/${thumbFile.filename}` : '',
        size: videoFile.size,
      });
    },
  );

  app.get('/api/media/:folder/:filename', (req, res) => {
    const { folder, filename } = req.params;
    if (!['seed', 'videos', 'thumbnails'].includes(folder)) {
      res.status(403).send('Pasta inválida');
      return;
    }

    const safeName = path.basename(filename);
    const filePath = path.join(UPLOADS_ROOT, folder, safeName);
    if (!fs.existsSync(filePath)) {
      res.status(404).send('Ficheiro não encontrado');
      return;
    }

    const ext = path.extname(safeName).toLowerCase();
    const mimeMap: Record<string, string> = {
      '.mp4': 'video/mp4',
      '.m4v': 'video/mp4',
      '.webm': 'video/webm',
      '.mov': 'video/quicktime',
      '.ogg': 'video/ogg',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.webp': 'image/webp',
    };
    const contentType = mimeMap[ext] || 'application/octet-stream';
    const stat = fs.statSync(filePath);
    const fileSize = stat.size;
    const range = req.headers.range;

    if (range && contentType.startsWith('video/')) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
      const chunkSize = end - start + 1;
      const stream = fs.createReadStream(filePath, { start, end });
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${fileSize}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunkSize,
        'Content-Type': contentType,
      });
      stream.pipe(res);
    } else {
      res.writeHead(200, {
        'Content-Length': fileSize,
        'Accept-Ranges': 'bytes',
        'Content-Type': contentType,
      });
      fs.createReadStream(filePath).pipe(res);
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    let joinedRoomId: string | null = null;
    let clientId = `c_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as Record<string, any>;
        const type = msg.type as string;

        if (type === 'start-broadcast') {
          const roomData = msg.room as Record<string, any>;
          const roomId = String(roomData.id || `live_${Date.now()}`);
          const room: ServerLiveRoom = {
            id: roomId,
            hostClientId: clientId,
            hostId: String(roomData.hostId || clientId),
            hostName: String(roomData.hostName || 'Igreja'),
            hostAvatar: String(roomData.hostAvatar || ''),
            churchId: String(roomData.churchId || ''),
            churchName: String(roomData.churchName || roomData.hostName || 'Igreja'),
            title: String(roomData.title || 'Transmissão ao Vivo'),
            category: String(roomData.category || 'Culto ao Vivo'),
            pinnedVerse: String(roomData.pinnedVerse || ''),
            goalTitle: String(roomData.goalTitle || 'Meta de Orações e Améns'),
            goalTarget: Math.max(1, Number(roomData.goalTarget) || 500),
            goalCurrent: 0,
            likesCount: 0,
            startedAt: Date.now(),
            lastFrame: null,
            coHost: null,
            pendingCoHosts: new Map(),
            clients: new Map(),
            messages: [
              {
                id: `sys_${Date.now()}`,
                streamId: roomId,
                senderId: 'system',
                senderName: 'Altar ao Vivo',
                senderAvatar: '',
                text: 'A transmissão começou! Envia o teu Amém ou pedido de oração.',
                type: 'join',
                giftName: '',
                giftValue: 0,
                visibility: 'public',
                createdAtMs: Date.now(),
              },
            ],
          };

          room.clients.set(clientId, {
            ws,
            clientId,
            userName: room.hostName,
            userAvatar: room.hostAvatar,
            role: 'host',
          });
          activeRooms.set(roomId, room);
          joinedRoomId = roomId;

          ws.send(
            JSON.stringify({
              type: 'room-joined',
              clientId,
              room: serializeRoomSummary(room),
              messages: room.messages,
              coHost: room.coHost,
              pendingCoHosts: Array.from(room.pendingCoHosts.values()),
            }),
          );
          return;
        }

        if (type === 'join-room') {
          const roomId = String(msg.roomId || '');
          const room = activeRooms.get(roomId);
          if (!room) {
            ws.send(JSON.stringify({ type: 'room-not-found', roomId }));
            return;
          }
          joinedRoomId = roomId;
          const userName = String(msg.userName || 'Visitante');
          const userAvatar = String(msg.userAvatar || '');
          const userId = String(msg.userId || clientId);

          room.clients.set(clientId, {
            ws,
            clientId,
            userName,
            userAvatar,
            role: 'viewer',
          });

          const joinMsg = {
            id: `join_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            streamId: roomId,
            senderId: userId,
            senderName: userName,
            senderAvatar: userAvatar,
            text: 'entrou na transmissão',
            type: 'join' as const,
            giftName: '',
            giftValue: 0,
            visibility: 'public' as const,
            createdAtMs: Date.now(),
          };
          room.messages = [...room.messages.slice(-45), joinMsg];

          ws.send(
            JSON.stringify({
              type: 'room-joined',
              clientId,
              room: serializeRoomSummary(room),
              messages: room.messages,
              coHost: room.coHost,
              lastFrame: room.lastFrame,
            }),
          );

          broadcastRoom(room, { type: 'chat-message', message: joinMsg });
          broadcastRoom(room, { type: 'viewer-count', count: Math.max(1, room.clients.size) });

          // Notify host so host can initiate WebRTC offer for this viewer
          const hostClient = room.clients.get(room.hostClientId);
          if (hostClient && hostClient.ws.readyState === WebSocket.OPEN && clientId !== room.hostClientId) {
            hostClient.ws.send(JSON.stringify({ type: 'viewer-joined-rtc', viewerClientId: clientId }));
          }
          return;
        }

        if (!joinedRoomId) return;
        const room = activeRooms.get(joinedRoomId);
        if (!room) return;

        if (type === 'live-frame') {
          if (clientId === room.hostClientId && typeof msg.frame === 'string') {
            room.lastFrame = msg.frame;
            broadcastRoom(room, { type: 'live-frame', frame: msg.frame }, clientId);
          }
          return;
        }

        if (type === 'cohost-frame') {
          if (room.coHost && clientId === room.coHost.clientId && typeof msg.frame === 'string') {
            broadcastRoom(room, { type: 'cohost-frame', frame: msg.frame }, clientId);
          }
          return;
        }

        if (type === 'webrtc-offer' || type === 'webrtc-answer' || type === 'webrtc-ice') {
          const targetId = String(msg.targetClientId || '');
          const target = room.clients.get(targetId);
          if (target && target.ws.readyState === WebSocket.OPEN) {
            target.ws.send(
              JSON.stringify({
                ...msg,
                fromClientId: clientId,
              }),
            );
          }
          return;
        }

        if (type === 'chat-message') {
          const chatMsg = {
            id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            streamId: room.id,
            senderId: String(msg.senderId || clientId),
            senderName: String(msg.senderName || 'Visitante').slice(0, 80),
            senderAvatar: String(msg.senderAvatar || ''),
            text: String(msg.text || '').slice(0, 300),
            type: (msg.isPrayer ? 'prayer' : 'chat') as 'chat' | 'prayer',
            giftName: '',
            giftValue: 0,
            visibility: 'public' as const,
            createdAtMs: Date.now(),
          };
          if (!chatMsg.text.trim()) return;
          room.messages = [...room.messages.slice(-45), chatMsg];
          broadcastRoom(room, { type: 'chat-message', message: chatMsg });
          return;
        }

        if (type === 'send-gift') {
          const giftValue = Math.max(1, Number(msg.giftValue) || 10);
          const giftName = String(msg.giftName || 'Luz da Esperança');
          const giftEmoji = String(msg.giftEmoji || '🕯️');
          room.goalCurrent += giftValue;

          const giftMsg = {
            id: `gift_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            streamId: room.id,
            senderId: String(msg.senderId || clientId),
            senderName: String(msg.senderName || 'Visitante').slice(0, 80),
            senderAvatar: String(msg.senderAvatar || ''),
            text: `enviou ${giftEmoji} ${giftName}`,
            type: 'gift' as const,
            giftName,
            giftValue,
            visibility: 'public' as const,
            createdAtMs: Date.now(),
          };
          room.messages = [...room.messages.slice(-45), giftMsg];
          broadcastRoom(room, {
            type: 'gift-received',
            message: giftMsg,
            giftEmoji,
            goalCurrent: room.goalCurrent,
          });
          return;
        }

        if (type === 'like-burst') {
          const amount = Math.min(10, Math.max(1, Number(msg.amount) || 1));
          room.likesCount += amount;
          room.goalCurrent += amount;
          broadcastRoom(room, {
            type: 'like-burst',
            likesCount: room.likesCount,
            goalCurrent: room.goalCurrent,
            senderName: String(msg.senderName || ''),
          });
          return;
        }

        if (type === 'update-room-meta' && clientId === room.hostClientId) {
          if (typeof msg.pinnedVerse === 'string') room.pinnedVerse = msg.pinnedVerse.slice(0, 240);
          if (typeof msg.goalTitle === 'string') room.goalTitle = msg.goalTitle.slice(0, 100);
          if (typeof msg.goalTarget === 'number') room.goalTarget = Math.max(1, msg.goalTarget);
          broadcastRoom(room, { type: 'room-meta-updated', room: serializeRoomSummary(room) });
          return;
        }

        if (type === 'request-cohost') {
          const reqItem = {
            clientId,
            userId: String(msg.userId || clientId),
            userName: String(msg.userName || 'Convidado'),
            userAvatar: String(msg.userAvatar || ''),
          };
          room.pendingCoHosts.set(clientId, reqItem);
          const hostClient = room.clients.get(room.hostClientId);
          if (hostClient && hostClient.ws.readyState === WebSocket.OPEN) {
            hostClient.ws.send(
              JSON.stringify({
                type: 'cohost-requests-updated',
                pendingCoHosts: Array.from(room.pendingCoHosts.values()),
              }),
            );
          }
          return;
        }

        if (type === 'cohost-response' && clientId === room.hostClientId) {
          const targetClientId = String(msg.targetClientId || '');
          const accepted = Boolean(msg.accepted);
          const reqItem = room.pendingCoHosts.get(targetClientId);
          room.pendingCoHosts.delete(targetClientId);

          if (accepted && reqItem) {
            room.coHost = reqItem;
            const targetClient = room.clients.get(targetClientId);
            if (targetClient) {
              targetClient.role = 'cohost';
            }
            broadcastRoom(room, { type: 'cohost-updated', coHost: room.coHost });
          }

          ws.send(
            JSON.stringify({
              type: 'cohost-requests-updated',
              pendingCoHosts: Array.from(room.pendingCoHosts.values()),
            }),
          );
          return;
        }

        if (type === 'end-cohost') {
          if (clientId === room.hostClientId || (room.coHost && clientId === room.coHost.clientId)) {
            room.coHost = null;
            broadcastRoom(room, { type: 'cohost-updated', coHost: null });
          }
          return;
        }

        if (type === 'end-broadcast' && clientId === room.hostClientId) {
          broadcastRoom(room, { type: 'broadcast-ended' });
          activeRooms.delete(room.id);
          joinedRoomId = null;
        }
      } catch {
        // ignore malformed frames
      }
    });

    ws.on('close', () => {
      if (!joinedRoomId) return;
      const room = activeRooms.get(joinedRoomId);
      if (!room) return;

      room.clients.delete(clientId);
      room.pendingCoHosts.delete(clientId);

      if (room.coHost && room.coHost.clientId === clientId) {
        room.coHost = null;
        broadcastRoom(room, { type: 'cohost-updated', coHost: null });
      }

      if (clientId === room.hostClientId) {
        broadcastRoom(room, { type: 'broadcast-ended' });
        activeRooms.delete(room.id);
      } else {
        broadcastRoom(room, { type: 'viewer-count', count: Math.max(1, room.clients.size) });
      }
    });
  });

  const PORT = 3000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Altar server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

import React, { useEffect, useState } from 'react';
import { BellRing, CalendarPlus, Clock, Trash2, X } from 'lucide-react';
import { ChurchVideo, VideoReminder } from '../types';

interface ReminderModalProps {
  video: ChurchVideo | null;
  existingReminder: VideoReminder | null;
  onClose: () => void;
  onSaveReminder: (video: ChurchVideo, remindAtMs: number, note: string) => void;
  onRemoveReminder: (videoId: string) => void;
}

function toLocalDateTimeInputValue(ms: number): string {
  const dt = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

function downloadIcsFile(video: ChurchVideo, remindAtMs: number, note: string) {
  const formatUtc = (ms: number) => {
    const d = new Date(ms);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
  };
  const durationMs = Math.max(15 * 60 * 1000, (video.durationSeconds || 1800) * 1000);
  const summary = `Assistir: ${video.title} (${video.churchName})`.replace(/[\r\n,;]/g, ' ');
  const desc = (note ? `${note} - ` : '') + window.location.origin;
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Mundo Didigital Djoice//Lembretes//PT',
    'BEGIN:VEVENT',
    `UID:mdd-${video.id}-${remindAtMs}@mundodidigitaldjoice`,
    `DTSTAMP:${formatUtc(Date.now())}`,
    `DTSTART:${formatUtc(remindAtMs)}`,
    `DTEND:${formatUtc(remindAtMs + durationMs)}`,
    `SUMMARY:${summary}`,
    `DESCRIPTION:${desc.replace(/[\r\n]/g, ' ')}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `lembrete-culto-${video.id.slice(0, 20)}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const ReminderModal: React.FC<ReminderModalProps> = ({
  video,
  existingReminder,
  onClose,
  onSaveReminder,
  onRemoveReminder,
}) => {
  const [dateTimeStr, setDateTimeStr] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [browserNotifySupported] = useState(
    () => typeof window !== 'undefined' && 'Notification' in window,
  );
  const [browserPermission, setBrowserPermission] = useState<NotificationPermission>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'denied',
  );

  useEffect(() => {
    if (!video) return;
    setError(null);
    if (existingReminder && existingReminder.remindAtMs > Date.now()) {
      setDateTimeStr(toLocalDateTimeInputValue(existingReminder.remindAtMs));
      setNote(existingReminder.note || '');
    } else {
      setDateTimeStr(toLocalDateTimeInputValue(Date.now() + 60 * 60 * 1000));
      setNote('');
    }
  }, [video, existingReminder]);

  if (!video) return null;

  const applyPreset = (targetMs: number) => {
    setError(null);
    setDateTimeStr(toLocalDateTimeInputValue(targetMs));
  };

  const getEveningTodayMs = () => {
    const d = new Date();
    d.setHours(20, 0, 0, 0);
    if (d.getTime() <= Date.now()) {
      d.setDate(d.getDate() + 1);
    }
    return d.getTime();
  };

  const getTomorrowMorningMs = () => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(9, 0, 0, 0);
    return d.getTime();
  };

  const handleRequestBrowserAlerts = async () => {
    if (!browserNotifySupported) return;
    try {
      const perm = await Notification.requestPermission();
      setBrowserPermission(perm);
    } catch {
      // ignore unsupported permission prompt
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = new Date(dateTimeStr).getTime();
    if (!Number.isFinite(parsed) || parsed <= Date.now()) {
      setError('Escolhe uma data e hora futuras para o lembrete.');
      return;
    }
    onSaveReminder(video, parsed, note.trim());
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reminder-modal-title"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white dark:bg-[#141419] border border-black/10 dark:border-white/10 rounded-2xl p-6 space-y-5 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h2
              id="reminder-modal-title"
              className="text-lg font-semibold text-[#141418] dark:text-[#F4F3EF] flex items-center gap-2"
            >
              <BellRing className="w-5 h-5 text-[#B47409] dark:text-[#E5A93C]" />
              <span>Agendar Lembrete</span>
            </h2>
            <p className="text-xs text-[#5A5852] dark:text-[#A6A39B]">
              Recebe um aviso (toast) na plataforma ou adiciona à tua agenda para ver este culto depois.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#5A5852] dark:text-[#A6A39B] hover:text-[#141418] dark:hover:text-[#F4F3EF] hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
            aria-label="Fechar janela de lembrete"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Video Preview Row */}
        <div className="flex items-center gap-3 p-3 rounded-xl bg-[#F7F6F2] dark:bg-[#1B1B21] border border-black/8 dark:border-white/8">
          <div className="w-16 h-11 rounded-lg overflow-hidden bg-black shrink-0">
            {video.thumbnailUrl && (
              <img
                src={video.thumbnailUrl}
                alt={video.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-[#141418] dark:text-[#F4F3EF] line-clamp-1">
              {video.title}
            </p>
            <p className="text-[11px] text-[#5A5852] dark:text-[#A6A39B] truncate">
              {video.churchName}
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Quick Presets */}
          <div className="space-y-2">
            <span className="text-xs font-semibold text-[#141418] dark:text-[#F4F3EF] block">
              Atalhos rápidos
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => applyPreset(Date.now() + 15 * 60 * 1000)}
                className="h-9 px-3 rounded-xl bg-[#F7F6F2] dark:bg-[#1B1B21] border border-black/8 dark:border-white/10 text-xs font-medium text-[#141418] dark:text-[#F4F3EF] hover:border-[#D98218] dark:hover:border-[#E5A93C] transition-colors cursor-pointer"
              >
                Daqui a 15 min
              </button>
              <button
                type="button"
                onClick={() => applyPreset(Date.now() + 60 * 60 * 1000)}
                className="h-9 px-3 rounded-xl bg-[#F7F6F2] dark:bg-[#1B1B21] border border-black/8 dark:border-white/10 text-xs font-medium text-[#141418] dark:text-[#F4F3EF] hover:border-[#D98218] dark:hover:border-[#E5A93C] transition-colors cursor-pointer"
              >
                Daqui a 1 hora
              </button>
              <button
                type="button"
                onClick={() => applyPreset(getEveningTodayMs())}
                className="h-9 px-3 rounded-xl bg-[#F7F6F2] dark:bg-[#1B1B21] border border-black/8 dark:border-white/10 text-xs font-medium text-[#141418] dark:text-[#F4F3EF] hover:border-[#D98218] dark:hover:border-[#E5A93C] transition-colors cursor-pointer"
              >
                Às 20:00
              </button>
              <button
                type="button"
                onClick={() => applyPreset(getTomorrowMorningMs())}
                className="h-9 px-3 rounded-xl bg-[#F7F6F2] dark:bg-[#1B1B21] border border-black/8 dark:border-white/10 text-xs font-medium text-[#141418] dark:text-[#F4F3EF] hover:border-[#D98218] dark:hover:border-[#E5A93C] transition-colors cursor-pointer"
              >
                Amanhã às 09:00
              </button>
            </div>
          </div>

          {/* Custom DateTime */}
          <div className="space-y-1.5">
            <label
              htmlFor="reminder-datetime"
              className="text-xs font-semibold text-[#141418] dark:text-[#F4F3EF] flex items-center gap-1.5"
            >
              <Clock className="w-3.5 h-3.5 text-[#B47409] dark:text-[#E5A93C]" />
              <span>Data e hora do lembrete</span>
            </label>
            <input
              id="reminder-datetime"
              type="datetime-local"
              value={dateTimeStr}
              onChange={(e) => {
                setError(null);
                setDateTimeStr(e.target.value);
              }}
              className="w-full h-11 px-3.5 rounded-xl bg-[#F7F6F2] dark:bg-[#1B1B21] border border-black/10 dark:border-white/10 text-sm text-[#141418] dark:text-[#F4F3EF] focus:outline-none focus:border-[#D98218] dark:focus:border-[#E5A93C]"
            />
          </div>

          {/* Optional Note */}
          <div className="space-y-1.5">
            <label
              htmlFor="reminder-note"
              className="text-xs font-semibold text-[#141418] dark:text-[#F4F3EF] block"
            >
              Nota pessoal (opcional)
            </label>
            <input
              id="reminder-note"
              type="text"
              maxLength={120}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ex: Assistir com a família após o jantar"
              className="w-full h-10 px-3.5 rounded-xl bg-[#F7F6F2] dark:bg-[#1B1B21] border border-black/10 dark:border-white/10 text-xs text-[#141418] dark:text-[#F4F3EF] placeholder:text-[#78756E] focus:outline-none focus:border-[#D98218] dark:focus:border-[#E5A93C]"
            />
          </div>

          {browserNotifySupported && browserPermission === 'default' && (
            <button
              type="button"
              onClick={handleRequestBrowserAlerts}
              className="w-full py-2 px-3 rounded-xl bg-black/5 dark:bg-white/5 text-[11px] font-medium text-[#5A5852] dark:text-[#A6A39B] hover:text-[#141418] dark:hover:text-white transition-colors text-left cursor-pointer"
            >
              Ativar também notificações do navegador para este agendamento
            </button>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
            <button
              type="submit"
              className="flex-1 h-11 px-4 rounded-xl bg-[#D98218] dark:bg-[#E5A93C] text-white dark:text-[#0B0B0E] text-xs font-semibold flex items-center justify-center gap-2 hover:brightness-105 transition-all cursor-pointer"
            >
              <BellRing className="w-4 h-4" />
              <span>{existingReminder ? 'Atualizar Lembrete' : 'Agendar Lembrete'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const parsed = new Date(dateTimeStr).getTime();
                downloadIcsFile(
                  video,
                  Number.isFinite(parsed) && parsed > Date.now()
                    ? parsed
                    : Date.now() + 60 * 60 * 1000,
                  note.trim(),
                );
              }}
              className="h-11 px-3.5 rounded-xl bg-[#F7F6F2] dark:bg-[#1B1B21] border border-black/10 dark:border-white/10 text-xs font-semibold text-[#141418] dark:text-[#F4F3EF] flex items-center justify-center gap-1.5 hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
              title="Descarregar evento para o teu calendário (.ics)"
            >
              <CalendarPlus className="w-4 h-4" />
              <span>Calendário</span>
            </button>

            {existingReminder && (
              <button
                type="button"
                onClick={() => {
                  onRemoveReminder(video.id);
                  onClose();
                }}
                className="h-11 px-3.5 rounded-xl bg-red-500/10 text-red-700 dark:text-red-300 text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-red-500/20 cursor-pointer"
                aria-label="Remover lembrete"
                title="Remover lembrete"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};

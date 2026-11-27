import React, { useMemo, useState } from 'react';
import {
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  CheckCircle2,
  Compass,
  HeartHandshake,
  Lock,
  Send,
  Shield,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  AnonymousPrayerRequest,
  Church,
  PrayerCategory,
  PrayerStatus,
} from '../types';

interface PrayerCornerProps {
  followedChurches: Church[];
  userChurches: Church[];
  adminPrayerRequests: AnonymousPrayerRequest[];
  onExploreChurches: () => void;
  onRequireAuth: (reason: string) => void;
  onSeedPrayerSubmitted: (req: AnonymousPrayerRequest) => void;
  onUpdateSeedPrayerStatus: (requestId: string, status: PrayerStatus) => void;
  onDeleteSeedPrayer: (requestId: string) => void;
  onNotify: (msg: string) => void;
}

const PRAYER_CATEGORIES: PrayerCategory[] = [
  'Família',
  'Saúde',
  'Direção',
  'Gratidão',
  'Libertação',
  'Outro',
];

function formatCreatedAt(createdAt: unknown): string {
  if (!createdAt) return 'Agora mesmo';
  if (typeof createdAt === 'object' && createdAt !== null && 'toDate' in createdAt) {
    const dt = (createdAt as { toDate: () => Date }).toDate();
    return dt.toLocaleDateString('pt-PT', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  if (createdAt instanceof Date) {
    return createdAt.toLocaleDateString('pt-PT', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return 'Recente';
}

const STATUS_LABELS: Record<PrayerStatus, string> = {
  pending: 'Novo pedido',
  praying: 'Em oração',
  answered: 'Respondido',
};

export const PrayerCorner: React.FC<PrayerCornerProps> = ({
  followedChurches,
  userChurches,
  adminPrayerRequests,
  onExploreChurches,
  onRequireAuth,
  onSeedPrayerSubmitted,
  onUpdateSeedPrayerStatus,
  onDeleteSeedPrayer,
  onNotify,
}) => {
  const isChurchAdmin = userChurches.length > 0;
  const [activeTab, setActiveTab] = useState<'submit' | 'admin'>('submit');

  // Member submission state
  const [targetScope, setTargetScope] = useState<string>('all');
  const [category, setCategory] = useState<PrayerCategory>('Família');
  const [text, setText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedSuccessCount, setSubmittedSuccessCount] = useState<number | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Admin inbox state
  const [adminChurchFilter, setAdminChurchFilter] = useState<string>('all');
  const [adminStatusFilter, setAdminStatusFilter] = useState<'all' | PrayerStatus>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const selectedTargets = useMemo(() => {
    if (followedChurches.length === 0) return [];
    if (targetScope === 'all') return followedChurches;
    const match = followedChurches.find((c) => c.id === targetScope);
    return match ? [match] : [followedChurches[0]];
  }, [followedChurches, targetScope]);

  const filteredAdminRequests = useMemo(() => {
    return adminPrayerRequests.filter((req) => {
      if (adminChurchFilter !== 'all' && req.churchId !== adminChurchFilter) return false;
      if (adminStatusFilter !== 'all' && req.status !== adminStatusFilter) return false;
      return true;
    });
  }, [adminPrayerRequests, adminChurchFilter, adminStatusFilter]);

  const adminCounts = useMemo(() => {
    return {
      total: adminPrayerRequests.length,
      pending: adminPrayerRequests.filter((r) => r.status === 'pending').length,
      praying: adminPrayerRequests.filter((r) => r.status === 'praying').length,
      answered: adminPrayerRequests.filter((r) => r.status === 'answered').length,
    };
  }, [adminPrayerRequests]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setSubmittedSuccessCount(null);

    const trimmed = text.trim();
    if (trimmed.length < 3 || trimmed.length > 600) {
      setSubmitError('Escreve o teu pedido de oração (entre 3 e 600 caracteres).');
      return;
    }

    if (selectedTargets.length === 0) {
      setSubmitError('Segue pelo menos uma igreja para enviar o pedido.');
      return;
    }

    const hasFirestoreTarget = selectedTargets.some((c) => !c.isSeed);
    if (hasFirestoreTarget && !auth.currentUser) {
      onRequireAuth(
        'Inicia sessão para confirmar que segues a igreja. O teu pedido continuará totalmente anónimo para os administradores.',
      );
      return;
    }

    setSubmitting(true);
    let delivered = 0;

    try {
      for (const church of selectedTargets) {
        const reqId = `pr_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

        if (church.isSeed) {
          onSeedPrayerSubmitted({
            id: reqId,
            churchId: church.id,
            churchName: church.name.slice(0, 100),
            category,
            text: trimmed.slice(0, 600),
            isAnonymous: true,
            status: 'pending',
            createdAt: new Date(),
            updatedAt: new Date(),
            isLocalSeed: true,
          });
          delivered += 1;
        } else {
          try {
            await setDoc(doc(db, 'churches', church.id, 'prayerRequests', reqId), {
              id: reqId,
              churchId: church.id,
              churchName: church.name.slice(0, 100),
              category,
              text: trimmed.slice(0, 600),
              isAnonymous: true,
              status: 'pending',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            delivered += 1;
          } catch (err) {
            handleFirestoreError(
              err,
              OperationType.CREATE,
              `churches/${church.id}/prayerRequests/${reqId}`,
            );
          }
        }
      }

      setText('');
      setSubmittedSuccessCount(delivered);
      onNotify(
        delivered === 1
          ? 'Pedido anónimo enviado ao administrador da igreja.'
          : `Pedido anónimo enviado aos administradores de ${delivered} igrejas.`,
      );
    } catch {
      setSubmitError('Não foi possível enviar o pedido neste momento. Tenta novamente.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateStatus = async (req: AnonymousPrayerRequest, status: PrayerStatus) => {
    if (req.isLocalSeed) {
      onUpdateSeedPrayerStatus(req.id, status);
      onNotify(`Pedido marcado como "${STATUS_LABELS[status]}".`);
      return;
    }

    setBusyId(req.id);
    try {
      await updateDoc(doc(db, 'churches', req.churchId, 'prayerRequests', req.id), {
        status,
        updatedAt: serverTimestamp(),
      });
      onNotify(`Pedido marcado como "${STATUS_LABELS[status]}".`);
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.UPDATE,
        `churches/${req.churchId}/prayerRequests/${req.id}`,
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteRequest = async (req: AnonymousPrayerRequest) => {
    if (req.isLocalSeed) {
      onDeleteSeedPrayer(req.id);
      setConfirmDeleteId(null);
      onNotify('Pedido arquivado.');
      return;
    }

    setBusyId(req.id);
    try {
      await deleteDoc(doc(db, 'churches', req.churchId, 'prayerRequests', req.id));
      setConfirmDeleteId(null);
      onNotify('Pedido arquivado.');
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.DELETE,
        `churches/${req.churchId}/prayerRequests/${req.id}`,
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="w-full max-w-4xl mx-auto px-4 sm:px-6 py-6 pb-24 lg:pb-12 space-y-6">
      {/* Header & Optional Admin Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-2xl font-bold text-[#141418] dark:text-[#F4F3EF] flex items-center gap-2.5">
            <HeartHandshake className="w-6 h-6 text-[#B47409] dark:text-[#E5A93C]" />
            <span>Canto de Oração</span>
          </h2>
          <p className="text-sm text-[#5A5852] dark:text-[#A6A39B]">
            Partilha o teu pedido em sigilo. Apenas os administradores das igrejas que segues podem lê-lo.
          </p>
        </div>

        {isChurchAdmin && (
          <div className="inline-flex p-1 rounded-xl bg-[#EFECE4] dark:bg-[#141419] border border-black/10 dark:border-white/10 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('submit')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                activeTab === 'submit'
                  ? 'bg-[#D98218] dark:bg-[#E5A93C] text-white dark:text-[#0B0B0E]'
                  : 'text-[#5A5852] dark:text-[#A6A39B] hover:text-[#141418] dark:hover:text-white'
              }`}
            >
              Enviar Pedido
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('admin')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'admin'
                  ? 'bg-[#D98218] dark:bg-[#E5A93C] text-white dark:text-[#0B0B0E]'
                  : 'text-[#5A5852] dark:text-[#A6A39B] hover:text-[#141418] dark:hover:text-white'
              }`}
            >
              <span>Recebidos (Admin)</span>
              {adminCounts.pending > 0 && (
                <span className="font-mono-nums text-[11px] opacity-90">
                  ({adminCounts.pending})
                </span>
              )}
            </button>
          </div>
        )}
      </div>

      {/* MEMBER ANONYMOUS PRAYER SUBMISSION */}
      {activeTab === 'submit' && (
        <div className="space-y-5">
          {/* Anonymity & Visibility Guarantee */}
          <div className="rounded-2xl bg-white dark:bg-[#141419] border border-black/10 dark:border-white/10 p-4 sm:p-5 flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-[#D98218]/12 dark:bg-[#E5A93C]/12 flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5 text-[#B47409] dark:text-[#E5A93C]" />
            </div>
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-[#141418] dark:text-[#F4F3EF]">
                Anonimato e Privacidade Garantidos
              </h3>
              <p className="text-xs text-[#5A5852] dark:text-[#A6A39B] leading-relaxed">
                O teu nome, fotografia e e-mail nunca são gravados no pedido de oração. Depois de enviado, o conteúdo fica visível exclusivamente no painel privado dos administradores das igrejas que segues.
              </p>
            </div>
          </div>

          {followedChurches.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-[#141419] border border-black/10 dark:border-white/10 p-8 text-center space-y-4">
              <div className="w-12 h-12 rounded-full bg-[#D98218]/12 dark:bg-[#E5A93C]/12 flex items-center justify-center mx-auto">
                <Compass className="w-6 h-6 text-[#B47409] dark:text-[#E5A93C]" />
              </div>
              <div className="space-y-1 max-w-md mx-auto">
                <h3 className="text-base font-semibold text-[#141418] dark:text-[#F4F3EF]">
                  Ainda não segues nenhuma igreja
                </h3>
                <p className="text-xs text-[#5A5852] dark:text-[#A6A39B] leading-relaxed">
                  Para proteger a comunidade, os pedidos anónimos só podem ser entregues aos administradores das igrejas que decides seguir.
                </p>
              </div>
              <button
                type="button"
                onClick={onExploreChurches}
                className="h-11 px-5 rounded-xl bg-[#D98218] dark:bg-[#E5A93C] text-white dark:text-[#0B0B0E] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <Compass className="w-4 h-4" />
                <span>Explorar e Seguir Igrejas</span>
              </button>
            </div>
          ) : (
            <form
              onSubmit={handleSubmit}
              className="rounded-2xl bg-white dark:bg-[#141419] border border-black/10 dark:border-white/10 p-5 sm:p-6 space-y-5 shadow-sm dark:shadow-none"
            >
              {/* Target Followed Churches */}
              <div className="space-y-2.5">
                <label className="text-xs font-semibold text-[#141418] dark:text-[#F4F3EF] block">
                  Destinatário (apenas igrejas que segues)
                </label>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setTargetScope('all')}
                    className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                      targetScope === 'all'
                        ? 'bg-[#D98218] dark:bg-[#E5A93C] text-white dark:text-[#0B0B0E] border-transparent'
                        : 'bg-[#F7F6F2] dark:bg-[#1B1B21] text-[#5A5852] dark:text-[#D4D2CC] border-black/10 dark:border-white/10 hover:text-[#141418] dark:hover:text-white'
                    }`}
                  >
                    Todas as igrejas que sigo ({followedChurches.length})
                  </button>

                  {followedChurches.map((church) => (
                    <button
                      key={church.id}
                      type="button"
                      onClick={() => setTargetScope(church.id)}
                      className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-medium border flex items-center gap-2 transition-colors cursor-pointer ${
                        targetScope === church.id
                          ? 'bg-[#D98218] dark:bg-[#E5A93C] text-white dark:text-[#0B0B0E] border-transparent font-semibold'
                          : 'bg-[#F7F6F2] dark:bg-[#1B1B21] text-[#5A5852] dark:text-[#D4D2CC] border-black/10 dark:border-white/10 hover:text-[#141418] dark:hover:text-white'
                      }`}
                    >
                      {church.avatarUrl && (
                        <img
                          src={church.avatarUrl}
                          alt={church.name}
                          referrerPolicy="no-referrer"
                          className="w-5 h-5 rounded-full object-cover shrink-0"
                        />
                      )}
                      <span className="truncate max-w-[180px]">{church.name}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Prayer Category */}
              <div className="space-y-2.5">
                <label className="text-xs font-semibold text-[#141418] dark:text-[#F4F3EF] block">
                  Motivo de oração
                </label>
                <div className="flex flex-wrap gap-2">
                  {PRAYER_CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategory(cat)}
                      className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                        category === cat
                          ? 'bg-[#D98218]/15 dark:bg-[#E5A93C]/20 text-[#B47409] dark:text-[#E5A93C] border-[#D98218]/40 dark:border-[#E5A93C]/40 font-semibold'
                          : 'bg-[#F7F6F2] dark:bg-[#1B1B21] text-[#5A5852] dark:text-[#A6A39B] border-black/8 dark:border-white/8 hover:text-[#141418] dark:hover:text-white'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              {/* Prayer Text */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="anonymous-prayer-text"
                    className="text-xs font-semibold text-[#141418] dark:text-[#F4F3EF]"
                  >
                    O teu pedido anónimo
                  </label>
                  <span className="text-[11px] font-mono-nums text-[#6B6962] dark:text-[#78756E]">
                    {text.length} / 600
                  </span>
                </div>
                <textarea
                  id="anonymous-prayer-text"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  maxLength={600}
                  rows={5}
                  placeholder="Escreve aqui pelo que gostarias que os pastores e líderes orassem por ti esta semana..."
                  className="w-full p-3.5 rounded-xl bg-[#F7F6F2] dark:bg-[#1B1B21] border border-black/10 dark:border-white/10 text-sm text-[#141418] dark:text-[#F4F3EF] placeholder:text-[#78756E] focus:outline-none focus:border-[#D98218] dark:focus:border-[#E5A93C] resize-none"
                />
              </div>

              {submitError && (
                <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-xs text-red-700 dark:text-red-300">
                  {submitError}
                </div>
              )}

              {submittedSuccessCount !== null && (
                <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    Pedido enviado anonimamente para {submittedSuccessCount}{' '}
                    {submittedSuccessCount === 1 ? 'igreja seguida' : 'igrejas seguidas'}. Apenas os seus administradores têm acesso a esta mensagem.
                  </span>
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                <span className="text-xs text-[#6B6962] dark:text-[#78756E]">
                  Modo anónimo ativo · Sem identificação do autor
                </span>
                <button
                  type="submit"
                  disabled={submitting || text.trim().length < 3}
                  className="h-11 px-5 rounded-xl bg-[#D98218] dark:bg-[#E5A93C] text-white dark:text-[#0B0B0E] text-xs font-semibold flex items-center justify-center gap-2 hover:brightness-105 disabled:opacity-50 transition-all cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  <span>{submitting ? 'A enviar...' : 'Enviar Pedido Anonimamente'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* CHURCH ADMINISTRATOR PRIVATE INBOX */}
      {activeTab === 'admin' && isChurchAdmin && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-white dark:bg-[#141419] border border-black/10 dark:border-white/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs text-[#5A5852] dark:text-[#A6A39B]">
              <Shield className="w-4 h-4 text-[#B47409] dark:text-[#E5A93C] shrink-0" />
              <span>
                Área reservada ao administrador da igreja · Pedidos anónimos de seguidores
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {userChurches.length > 1 && (
                <select
                  value={adminChurchFilter}
                  onChange={(e) => setAdminChurchFilter(e.target.value)}
                  className="h-9 px-3 rounded-xl bg-[#F7F6F2] dark:bg-[#1B1B21] border border-black/10 dark:border-white/10 text-xs text-[#141418] dark:text-[#F4F3EF]"
                >
                  <option value="all">Todas as minhas igrejas</option>
                  {userChurches.map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      {ch.name}
                    </option>
                  ))}
                </select>
              )}

              <div className="flex items-center gap-1 p-1 rounded-xl bg-[#F7F6F2] dark:bg-[#1B1B21] border border-black/8 dark:border-white/8">
                {(
                  [
                    ['all', `Todos (${adminCounts.total})`],
                    ['pending', `Novos (${adminCounts.pending})`],
                    ['praying', `Em oração (${adminCounts.praying})`],
                    ['answered', `Respondidos (${adminCounts.answered})`],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setAdminStatusFilter(key)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                      adminStatusFilter === key
                        ? 'bg-[#D98218] dark:bg-[#E5A93C] text-white dark:text-[#0B0B0E] font-semibold'
                        : 'text-[#5A5852] dark:text-[#A6A39B]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {filteredAdminRequests.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-[#141419] border border-black/10 dark:border-white/10 p-10 text-center space-y-2">
              <HeartHandshake className="w-8 h-8 text-[#B47409] dark:text-[#E5A93C] mx-auto" />
              <p className="text-sm font-semibold text-[#141418] dark:text-[#F4F3EF]">
                Sem pedidos de oração nesta vista
              </p>
              <p className="text-xs text-[#5A5852] dark:text-[#A6A39B]">
                Quando os seguidores da tua igreja submeterem pedidos anónimos no Canto de Oração, aparecerão aqui.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredAdminRequests.map((req) => (
                <div
                  key={req.id}
                  className="rounded-2xl bg-white dark:bg-[#141419] border border-black/10 dark:border-white/10 p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B6962] dark:text-[#78756E]">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[#141418] dark:text-[#F4F3EF]">
                        Membro Anónimo
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#B47409] dark:text-[#E5A93C] font-medium">
                        {req.category}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{req.churchName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-nums">{formatCreatedAt(req.createdAt)}</span>
                    </div>

                    <span
                      className={`text-xs font-semibold ${
                        req.status === 'answered'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : req.status === 'praying'
                            ? 'text-[#B47409] dark:text-[#E5A93C]'
                            : 'text-[#5A5852] dark:text-[#A6A39B]'
                      }`}
                    >
                      {STATUS_LABELS[req.status]}
                    </span>
                  </div>

                  <p className="text-sm text-[#141418] dark:text-[#F4F3EF] leading-relaxed whitespace-pre-wrap">
                    {req.text}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-black/8 dark:border-white/8">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={busyId === req.id || req.status === 'praying'}
                        onClick={() => handleUpdateStatus(req, 'praying')}
                        className="min-h-[36px] px-3 rounded-xl bg-[#D98218]/12 dark:bg-[#E5A93C]/15 text-[#B47409] dark:text-[#E5A93C] text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Marcar Em Oração</span>
                      </button>

                      <button
                        type="button"
                        disabled={busyId === req.id || req.status === 'answered'}
                        onClick={() => handleUpdateStatus(req, 'answered')}
                        className="min-h-[36px] px-3 rounded-xl bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Respondido</span>
                      </button>
                    </div>

                    {confirmDeleteId === req.id ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busyId === req.id}
                          onClick={() => handleDeleteRequest(req)}
                          className="min-h-[36px] px-3 rounded-xl bg-red-600 text-white text-xs font-semibold cursor-pointer"
                        >
                          Confirmar
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[36px] px-3 rounded-xl bg-black/5 dark:bg-white/10 text-xs font-medium text-[#5A5852] dark:text-[#A6A39B] cursor-pointer"
                        >
                          Cancelar
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(req.id)}
                        className="min-h-[36px] px-3 rounded-xl text-xs font-medium text-[#5A5852] dark:text-[#A6A39B] hover:text-red-600 dark:hover:text-red-400 hover:bg-red-500/10 flex items-center gap-1.5 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Arquivar</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

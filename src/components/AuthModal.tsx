import React, { useState } from 'react';
import { Church as ChurchIcon, LogIn, User as UserIcon, X } from 'lucide-react';
import { signInWithGoogle } from '../firebase';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  reason?: string;
  onAfterSignIn?: (intent: 'church' | 'member') => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  onClose,
  reason,
  onAfterSignIn,
}) => {
  const [loading, setLoading] = useState(false);
  const [selectedIntent, setSelectedIntent] = useState<'church' | 'member'>('church');
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleGoogleSignIn = async () => {
    setLoading(true);
    setError(null);
    try {
      await signInWithGoogle();
      onAfterSignIn?.(selectedIntent);
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Falha ao iniciar sessão';
      if (msg.includes('popup-closed-by-user')) {
        setError('A janela de início de sessão foi fechada antes de concluir.');
      } else {
        setError('Não foi possível iniciar sessão com o Google. Tenta novamente.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="w-full max-w-md bg-white dark:bg-[#141419] border border-black/10 dark:border-white/10 rounded-2xl p-6 space-y-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h2
              id="auth-modal-title"
              className="text-xl font-semibold tracking-tight text-[#141418] dark:text-[#F4F3EF]"
            >
              Entrar ou Trocar de Conta
            </h2>
            <p className="text-sm text-[#5A5852] dark:text-[#A6A39B]">
              {reason ||
                'Inicia sessão com a conta Google da tua igreja ou conta pessoal para publicar vídeos completos, abrir lives e interagir.'}
            </p>
          </div>
          <button
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#5A5852] dark:text-[#A6A39B] hover:text-[#141418] dark:hover:text-[#F4F3EF] hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
            aria-label="Fechar janela"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setSelectedIntent('church')}
            className={`p-3.5 rounded-xl text-left border transition-colors cursor-pointer space-y-1.5 ${
              selectedIntent === 'church'
                ? 'bg-[#D98218]/10 dark:bg-[#E5A93C]/12 border-[#D98218] dark:border-[#E5A93C]'
                : 'bg-[#F7F6F2] dark:bg-[#1B1B21] border-black/8 dark:border-white/8'
            }`}
          >
            <ChurchIcon className="w-5 h-5 text-[#B47409] dark:text-[#E5A93C]" />
            <p className="text-sm font-medium text-[#141418] dark:text-[#F4F3EF]">
              Conta de Igreja
            </p>
            <p className="text-xs text-[#5A5852] dark:text-[#A6A39B] leading-relaxed">
              Publica cultos completos, cria capítulos e transmite lives oficiais.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setSelectedIntent('member')}
            className={`p-3.5 rounded-xl text-left border transition-colors cursor-pointer space-y-1.5 ${
              selectedIntent === 'member'
                ? 'bg-[#D98218]/10 dark:bg-[#E5A93C]/12 border-[#D98218] dark:border-[#E5A93C]'
                : 'bg-[#F7F6F2] dark:bg-[#1B1B21] border-black/8 dark:border-white/8'
            }`}
          >
            <UserIcon className="w-5 h-5 text-[#B47409] dark:text-[#E5A93C]" />
            <p className="text-sm font-medium text-[#141418] dark:text-[#F4F3EF]">
              Membro & Live
            </p>
            <p className="text-xs text-[#5A5852] dark:text-[#A6A39B] leading-relaxed">
              Guarda sermões, envia pedidos de oração ou inicia lives e duetos.
            </p>
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        <button
          onClick={handleGoogleSignIn}
          disabled={loading}
          className="w-full h-12 rounded-xl bg-[#D98218] dark:bg-[#E5A93C] text-white dark:text-[#0B0B0E] font-semibold text-sm flex items-center justify-center gap-2.5 hover:opacity-95 disabled:opacity-60 transition-opacity cursor-pointer"
        >
          <LogIn className="w-4 h-4" />
          <span>
            {loading
              ? 'A ligar à conta Google...'
              : selectedIntent === 'church'
                ? 'Entrar como Igreja (Google)'
                : 'Continuar com Google'}
          </span>
        </button>
      </div>
    </div>
  );
};

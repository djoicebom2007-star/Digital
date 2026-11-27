import React from 'react';

interface Props {
  children: React.ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'Ocorreu um erro inesperado.',
    };
  }

  public componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('Erro capturado pelo ErrorBoundary:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F7F6F2] dark:bg-[#0B0B0E] text-[#141418] dark:text-[#F4F3EF] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white dark:bg-[#141419] border border-black/10 dark:border-white/10 rounded-2xl p-6 text-center space-y-4">
            <h2 className="text-xl font-semibold">Algo correu mal</h2>
            <p className="text-sm text-[#5A5852] dark:text-[#A6A39B] leading-relaxed">
              Não foi possível concluir a operação neste momento. Tenta recarregar a página.
            </p>
            <button
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 rounded-xl bg-[#D98218] dark:bg-[#E5A93C] text-white dark:text-[#0B0B0E] text-sm font-semibold hover:opacity-95 transition-opacity cursor-pointer"
            >
              Recarregar página
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

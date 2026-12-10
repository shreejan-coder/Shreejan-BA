import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let display = error?.message || 'An unexpected application error occurred.';
    try {
      const parsed = JSON.parse(display) as { error?: string; path?: string };
      if (parsed && parsed.error) {
        display = parsed.path
          ? `Cloud save permission error on ${parsed.path}: ${parsed.error}`
          : parsed.error;
      }
    } catch {
      // Plain error message
    }
    return { hasError: true, message: display };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[ErrorBoundary]', error, info);
  }

  public render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950 p-4 text-zinc-100">
        <div className="w-full max-w-md rounded-lg border border-red-500/60 bg-zinc-900 p-6 shadow-2xl">
          <div className="flex items-center gap-2.5 text-red-400">
            <AlertTriangle className="w-6 h-6 shrink-0" />
            <h1 className="font-display text-2xl font-extrabold italic tracking-wide uppercase">
              Something Went Wrong
            </h1>
          </div>
          <p className="mt-3 text-sm text-zinc-300 leading-relaxed break-words">
            {this.state.message}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-5 inline-flex items-center gap-2 rounded-md bg-amber-400 hover:bg-amber-300 text-zinc-950 font-bold text-sm px-4 py-2.5 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Reload Drift Race Nepal</span>
          </button>
        </div>
      </div>
    );
  }
}

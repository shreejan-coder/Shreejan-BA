import { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  Loader2,
  LogIn,
  Mail,
  User as UserIcon,
  UserPlus,
} from 'lucide-react';
import {
  isEmbeddedInIframe,
  isIframeBlockedAuthMessage,
} from '../firebase/authFlow';
import {
  createEmailAccount,
  normalizeAuthError,
  sendAccountPasswordReset,
  signInAsGuestAccount,
  signInWithEmailAccount,
  validateUsernameInput,
} from '../firebase/client';

export type AuthModalMode = 'login' | 'signup' | 'forgot';

interface AuthGateModalProps {
  firebaseConfigured: boolean;
  authError: string | null;
  authLoading: boolean;
  isLinkingGuest?: boolean;
  onGoogleSignIn: () => void;
  onGuestReady: (displayName?: string) => void;
  onCancelLink?: () => void;
  onClearError: () => void;
}

export function AuthGateModal({
  firebaseConfigured,
  authError,
  authLoading,
  isLinkingGuest = false,
  onGoogleSignIn,
  onGuestReady,
  onCancelLink,
  onClearError,
}: AuthGateModalProps) {
  const [mode, setMode] = useState<AuthModalMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [resetSentMsg, setResetSentMsg] = useState<string | null>(null);

  const displayedError = localError || authError;
  const embedded = isEmbeddedInIframe();
  const showOpenInBrowser =
    embedded && isIframeBlockedAuthMessage(displayedError);

  const clearMessages = () => {
    setLocalError(null);
    setResetSentMsg(null);
    onClearError();
  };

  const switchMode = (next: AuthModalMode) => {
    setMode(next);
    clearMessages();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || authLoading) return;
    clearMessages();

    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setLocalError('Enter a valid email address.');
      return;
    }

    if (mode === 'forgot') {
      setBusy(true);
      try {
        await sendAccountPasswordReset(cleanEmail);
        setResetSentMsg(
          `Password reset email sent to ${cleanEmail}. Check your inbox.`
        );
      } catch (err) {
        setLocalError(normalizeAuthError(err));
      } finally {
        setBusy(false);
      }
      return;
    }

    if (password.length < 6) {
      setLocalError('Password must be at least 6 characters.');
      return;
    }

    if (mode === 'signup') {
      if (username.trim().length > 0) {
        const check = validateUsernameInput(username);
        if (!check.valid) {
          setLocalError(check.error ?? 'Invalid username.');
          return;
        }
      }
      setBusy(true);
      try {
        await createEmailAccount({
          email: cleanEmail,
          password,
          username: username.trim() || undefined,
          linkExistingGuest: isLinkingGuest,
        });
      } catch (err) {
        setLocalError(normalizeAuthError(err));
      } finally {
        setBusy(false);
      }
      return;
    }

    setBusy(true);
    try {
      await signInWithEmailAccount(cleanEmail, password);
    } catch (err) {
      setLocalError(normalizeAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleGuestClick = async () => {
    if (busy || authLoading) return;
    clearMessages();
    if (!firebaseConfigured) {
      onGuestReady('Guest Driver');
      return;
    }
    setBusy(true);
    try {
      await signInAsGuestAccount();
      onGuestReady('Guest Driver');
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code ?? '')
          : '';
      // If Anonymous auth isn't enabled yet in Firebase Console, still allow entering as local guest cleanly
      if (
        code === 'auth/operation-not-allowed' ||
        code === 'auth/admin-restricted-operation'
      ) {
        onGuestReady('Guest Driver');
        return;
      }
      setLocalError(normalizeAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const isDisabled = busy || authLoading;
  const currentAppUrl =
    typeof window !== 'undefined' ? window.location.href : '';

  return (
    <div
      data-testid="auth-gate-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Sign in to Drift Race Nepal"
      className="fixed inset-0 z-[80] flex items-center justify-center p-4 overflow-y-auto safe-pt safe-pb safe-px"
      style={{
        background:
          'radial-gradient(circle at 30% 20%, rgba(28, 39, 60, 0.88), rgba(8, 10, 14, 0.96) 72%)',
      }}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-white/12 p-5 sm:p-7 text-zinc-100 shadow-2xl select-text"
        style={{ backgroundColor: 'rgba(12, 15, 22, 0.96)' }}
      >
        {/* Header */}
        <div className="text-center mb-5">
          <div className="font-display text-2xl sm:text-3xl font-extrabold italic tracking-wide text-white">
            DRIFT RACE <span className="text-amber-400">NEPAL</span>
          </div>
          <p className="mt-1 text-xs sm:text-sm text-zinc-400">
            {isLinkingGuest
              ? 'Sign in to an existing account or create a new one to save your guest progress across devices.'
              : mode === 'login'
                ? 'Sign in to sync your garage, coins, and championship progress.'
                : mode === 'signup'
                  ? 'Create your driver account and save progress across devices.'
                  : 'Reset your password using your account email.'}
          </p>
        </div>

        {/* Google Sign-In (Single smart button: auto-picks popup on desktop, redirect on mobile) */}
        {mode !== 'forgot' && firebaseConfigured && (
          <>
            <button
              type="button"
              data-allow-longpress="true"
              data-testid="auth-btn-google"
              disabled={isDisabled}
              onClick={() => {
                if (isDisabled) return;
                clearMessages();
                onGoogleSignIn();
              }}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2.5 rounded-lg bg-white hover:bg-zinc-100 disabled:opacity-60 text-stone-950 font-semibold text-sm px-4 transition-colors cursor-pointer"
            >
              {authLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <LogIn className="w-4 h-4" />
              )}
              <span>
                {authLoading ? 'Signing in...' : 'Continue with Google'}
              </span>
            </button>

            <div className="my-4 flex items-center gap-3 text-[11px] uppercase tracking-wider text-zinc-500">
              <div className="flex-1 h-px bg-white/10" />
              <span>or</span>
              <div className="flex-1 h-px bg-white/10" />
            </div>
          </>
        )}

        {/* Error / Success feedback */}
        {displayedError && (
          <div
            role="alert"
            data-testid="auth-error-banner"
            className="mb-3 rounded-lg border border-red-500/60 bg-red-950/50 px-3 py-2.5 text-xs text-red-200 space-y-2"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
              <span className="leading-snug">{displayedError}</span>
            </div>
            {showOpenInBrowser && currentAppUrl && (
              <a
                href={currentAppUrl}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="auth-open-browser-link"
                className="inline-flex items-center gap-1.5 rounded-md border border-amber-400/60 bg-amber-400/15 hover:bg-amber-400/25 px-2.5 py-1.5 text-[11px] font-semibold text-amber-200 transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                <span>Open Game in Browser Tab</span>
              </a>
            )}
          </div>
        )}
        {resetSentMsg && (
          <div
            role="status"
            className="mb-3 flex items-start gap-2 rounded-lg border border-emerald-500/60 bg-emerald-950/45 px-3 py-2 text-xs text-emerald-200"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
            <span>{resetSentMsg}</span>
          </div>
        )}

        {/* Email / Password Form */}
        {firebaseConfigured && (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
            {mode === 'signup' && (
              <div>
                <label
                  htmlFor="auth-username"
                  className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1"
                >
                  Username (optional)
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-username"
                    type="text"
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="himalayan_drifter"
                    maxLength={20}
                    className="w-full min-h-[42px] rounded-lg border border-white/15 bg-stone-900/90 pl-9 pr-3 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-amber-400"
                  />
                </div>
              </div>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1"
              >
                Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="driver@example.com"
                  className="w-full min-h-[42px] rounded-lg border border-white/15 bg-stone-900/90 pl-9 pr-3 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-amber-400"
                />
              </div>
            </div>

            {mode !== 'forgot' && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    htmlFor="auth-password"
                    className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400"
                  >
                    Password
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => switchMode('forgot')}
                      className="text-[11px] font-medium text-amber-300 hover:text-amber-200 cursor-pointer"
                    >
                      Forgot Password?
                    </button>
                  )}
                </div>
                <input
                  id="auth-password"
                  type="password"
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full min-h-[42px] rounded-lg border border-white/15 bg-stone-900/90 px-3 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-amber-400"
                />
              </div>
            )}

            <button
              type="submit"
              data-allow-longpress="true"
              data-testid="auth-btn-submit"
              disabled={isDisabled}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-stone-950 font-display text-base font-extrabold tracking-wide px-4 cursor-pointer"
            >
              {busy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : mode === 'signup' ? (
                <UserPlus className="w-4 h-4" />
              ) : null}
              <span>
                {busy
                  ? 'Please wait...'
                  : mode === 'login'
                    ? 'Sign In'
                    : mode === 'signup'
                      ? 'Create Account'
                      : 'Send Reset Link'}
              </span>
            </button>

            <div className="flex items-center justify-center gap-1.5 text-xs text-zinc-400 pt-1">
              {mode === 'login' ? (
                <>
                  <span>New driver?</span>
                  <button
                    type="button"
                    onClick={() => switchMode('signup')}
                    className="font-semibold text-amber-300 hover:text-amber-200 cursor-pointer"
                  >
                    Create Account
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="inline-flex items-center gap-1 font-semibold text-amber-300 hover:text-amber-200 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Sign In</span>
                </button>
              )}
            </div>
          </form>
        )}

        {/* Continue as Guest / Cancel Linking */}
        <div className="mt-4 pt-3 border-t border-white/10 space-y-2">
          {isLinkingGuest && onCancelLink ? (
            <button
              type="button"
              data-allow-longpress="true"
              data-testid="auth-btn-cancel-link"
              disabled={isDisabled}
              onClick={onCancelLink}
              className="w-full min-h-[42px] rounded-lg border border-stone-600 bg-stone-800/80 hover:bg-stone-700 disabled:opacity-60 text-stone-100 font-semibold text-sm px-4 cursor-pointer"
            >
              Keep Playing as Guest
            </button>
          ) : (
            <>
              <button
                type="button"
                data-allow-longpress="true"
                data-testid="auth-btn-guest"
                disabled={isDisabled}
                onClick={() => void handleGuestClick()}
                className="w-full min-h-[42px] rounded-lg border border-stone-600 bg-stone-800/80 hover:bg-stone-700 disabled:opacity-60 text-stone-100 font-semibold text-sm px-4 cursor-pointer"
              >
                {busy ? 'Opening Garage...' : 'Continue as Guest'}
              </button>
              <p className="text-[11px] text-center text-zinc-500 leading-snug">
                Guest progress is stored only in this browser and may be lost if storage is cleared before linking an account.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

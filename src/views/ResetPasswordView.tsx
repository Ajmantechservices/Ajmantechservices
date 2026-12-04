import React, { useState, useEffect } from 'react';
import { useStore } from '../context/StoreContext';
import { supabase, isSupabaseConfigured, updatePasswordAfterRecovery } from '../lib/supabase';
import { Lock, Eye, EyeOff, ArrowRight, CheckCircle2, AlertCircle } from 'lucide-react';

export const ResetPasswordView: React.FC = () => {
  const { navigateTo, showToast } = useStore();

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isCheckingLink, setIsCheckingLink] = useState(true);
  const [hasValidSession, setHasValidSession] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isResetComplete, setIsResetComplete] = useState(false);

  useEffect(() => {
    let isMounted = true;

    const verifyRecoveryLink = async () => {
      if (typeof window !== 'undefined') {
        const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
        const queryParams = new URLSearchParams(window.location.search);
        const urlError =
          hashParams.get('error_description') ||
          queryParams.get('error_description') ||
          hashParams.get('error') ||
          queryParams.get('error');

        if (urlError) {
          if (isMounted) {
            setErrorMessage(
              urlError.replace(/\+/g, ' ') ||
                'Your password recovery link is invalid or has expired. Please request a new one.'
            );
            setHasValidSession(false);
            setIsCheckingLink(false);
          }
          return;
        }
      }

      if (!supabase || !isSupabaseConfigured()) {
        if (isMounted) {
          setErrorMessage('Authentication service is currently unavailable.');
          setIsCheckingLink(false);
        }
        return;
      }

      try {
        const { data } = await supabase.auth.getSession();
        if (!isMounted) return;
        if (data?.session) {
          setHasValidSession(true);
        } else {
          setHasValidSession(false);
          setErrorMessage(
            'Your password recovery link is missing, invalid, or has expired. Please request a new reset link from the Sign In page.'
          );
        }
      } catch {
        if (isMounted) {
          setHasValidSession(false);
          setErrorMessage('Unable to verify your password recovery session.');
        }
      } finally {
        if (isMounted) {
          setIsCheckingLink(false);
        }
      }
    };

    verifyRecoveryLink();

    const sub =
      supabase && isSupabaseConfigured()
        ? supabase.auth.onAuthStateChange((event, session) => {
            if (!isMounted) return;
            if (event === 'PASSWORD_RECOVERY' || (session && event === 'SIGNED_IN')) {
              setHasValidSession(true);
              setErrorMessage(null);
              setIsCheckingLink(false);
            }
          })
        : null;

    return () => {
      isMounted = false;
      sub?.data?.subscription?.unsubscribe();
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (newPassword.length < 8) {
      const msg = 'New password must be at least 8 characters long.';
      setErrorMessage(msg);
      showToast(msg, 'error');
      return;
    }

    if (!/[A-Za-z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
      const msg = 'Password must include at least one letter and one number.';
      setErrorMessage(msg);
      showToast(msg, 'error');
      return;
    }

    if (newPassword !== confirmPassword) {
      const msg = 'Passwords do not match. Please enter the same password in both fields.';
      setErrorMessage(msg);
      showToast(msg, 'error');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await updatePasswordAfterRecovery(newPassword);
      if (!res.success) {
        setErrorMessage(res.message);
        showToast(res.message, 'error');
      } else {
        setIsResetComplete(true);
        setNewPassword('');
        setConfirmPassword('');
        if (typeof window !== 'undefined' && window.history && window.location.hash) {
          try {
            window.history.replaceState({ view: 'reset-password' }, '', '/reset-password');
          } catch {}
        }
        showToast('Password updated successfully! Please sign in with your new password.', 'success');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isCheckingLink) {
    return (
      <div className="max-w-md mx-auto px-4 py-16 text-center space-y-3">
        <div className="w-8 h-8 border-2 border-[#0047AB] border-t-transparent rounded-full animate-spin mx-auto" />
        <p className="text-xs text-slate-500 font-medium">Verifying password recovery link...</p>
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto px-4 py-12 sm:py-16 space-y-8">
      <div className="text-center space-y-2">
        <div className="w-12 h-12 rounded-full bg-[#0047AB]/10 text-[#0047AB] flex items-center justify-center mx-auto">
          <Lock className="w-6 h-6" />
        </div>
        <h1 className="text-2xl font-extrabold text-[#002D72]">
          {isResetComplete ? 'Password Reset Complete' : 'Set a New Password'}
        </h1>
        <p className="text-xs text-slate-500 font-light">
          {isResetComplete
            ? 'Your AjmanTech account password has been updated securely.'
            : 'Enter and confirm your new password below to regain access to your account.'}
        </p>
      </div>

      <div className="bg-white rounded-3xl border border-slate-200/80 p-6 sm:p-8 shadow-xs space-y-4">
        {isResetComplete ? (
          <div className="space-y-4 text-center">
            <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-start gap-2.5 text-left">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span className="leading-relaxed">
                Your password has been updated successfully. Return to the Sign In page and sign in using your new password.
              </span>
            </div>

            <button
              type="button"
              onClick={() => navigateTo('account')}
              className="w-full py-3 rounded-full bg-[#0047AB] hover:bg-[#002D72] text-white font-bold text-xs shadow-md transition-colors cursor-pointer flex items-center justify-center gap-2"
            >
              <span>Return to Sign In</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : !hasValidSession ? (
          <div className="space-y-4">
            <div
              role="alert"
              className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span className="leading-relaxed">
                {errorMessage ||
                  'This password reset link is invalid or has expired. Please request a new recovery link.'}
              </span>
            </div>

            <button
              type="button"
              onClick={() => navigateTo('account')}
              className="w-full py-3 rounded-full bg-[#0047AB] hover:bg-[#002D72] text-white font-bold text-xs shadow-md transition-colors cursor-pointer flex items-center justify-center gap-2"
            >
              <span>Back to Customer Sign In</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {errorMessage && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-[#002D72] uppercase tracking-wider mb-1.5">
                New Password
              </label>
              <div className="relative">
                <input
                  type={showNewPassword ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="At least 8 chars (letters & numbers)"
                  autoComplete="new-password"
                  className="w-full pl-9 pr-10 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-[#0047AB]"
                  required
                />
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <button
                  type="button"
                  onClick={() => setShowNewPassword(!showNewPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                >
                  {showNewPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#002D72] uppercase tracking-wider mb-1.5">
                Confirm New Password
              </label>
              <div className="relative">
                <input
                  type={showConfirmPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your new password"
                  autoComplete="new-password"
                  className="w-full pl-9 pr-10 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-[#0047AB]"
                  required
                />
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                >
                  {showConfirmPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-3 rounded-full bg-[#0047AB] hover:bg-[#002D72] text-white font-bold text-xs shadow-md transition-colors cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <span>{isSubmitting ? 'Updating Password...' : 'Update Password'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>

            <div className="text-center pt-1">
              <button
                type="button"
                onClick={() => navigateTo('account')}
                className="text-xs font-semibold text-slate-500 hover:text-[#0047AB] cursor-pointer"
              >
                Back to Sign In
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

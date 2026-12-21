'use client';

import React, { useEffect, useState } from 'react';
import { Home, Loader2 } from 'lucide-react';
import { getSupabase } from '@/lib/supabase';
import { DICT, LANG_OPTIONS, applyLangToDocument, getStoredLang, type Lang } from '@/lib/i18n';

interface AuthScreenProps {
  onAuthed: () => void;
}

export default function AuthScreen({ onAuthed }: AuthScreenProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [verificationMode, setVerificationMode] = useState(false);
  const [verificationCode, setVerificationCode] = useState('');
  const [lang, setLang] = useState<Lang>('en');
  const t = DICT[lang];
  useEffect(() => { const s = getStoredLang(); setLang(s); applyLangToDocument(s); }, []);
  const changeLang = (l: Lang) => { setLang(l); applyLangToDocument(l); };

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);
    try {
      const supabase = getSupabase();
      const normalizedEmail = email.trim().toLowerCase();
      if (mode === 'signup') {
        const name = displayName.trim() || normalizedEmail.split('@')[0];
        const { data, error: signUpErr } = await supabase.auth.signUp({
          email: normalizedEmail,
          password,
          options: { data: { display_name: name } },
        });
        if (signUpErr) throw signUpErr;
        if (data.session && data.user) {
          const { error: profileErr } = await supabase.from('profiles').upsert({
            id: data.user.id, display_name: name, email: normalizedEmail,
          }, { onConflict: 'id' });
          if (profileErr) throw new Error(`Account created, but profile setup failed: ${profileErr.message}`);
          onAuthed();
        } else {
          setVerificationMode(true);
          setVerificationCode('');
          setInfo('We sent a 6-digit verification code to your email. Enter it below to finish creating your account.');
        }
      } else {
        const { data, error: signInErr } = await supabase.auth.signInWithPassword({
          email: normalizedEmail,
          password,
        });
        if (signInErr) throw signInErr;
        if (data.user) {
          const { error: profileErr } = await supabase.from('profiles').upsert({
            id: data.user.id,
            display_name: String(data.user.user_metadata?.display_name || normalizedEmail.split('@')[0]),
            email: data.user.email ?? normalizedEmail,
          }, { onConflict: 'id', ignoreDuplicates: true });
          if (profileErr) throw new Error(`Signed in, but profile setup failed: ${profileErr.message}`);
          onAuthed();
        }
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyCode(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setInfo(''); setLoading(true);
    try {
      const supabase = getSupabase();
      const normalizedEmail = email.trim().toLowerCase();
      const { data, error: verifyErr } = await supabase.auth.verifyOtp({
        email: normalizedEmail,
        token: verificationCode.trim(),
        type: 'signup',
      });
      if (verifyErr) throw verifyErr;
      if (!data.user) throw new Error('The code was accepted but no user session was returned. Please sign in.');
      const name = displayName.trim() || String(data.user.user_metadata?.display_name || normalizedEmail.split('@')[0]);
      const { error: profileErr } = await supabase.from('profiles').upsert({
        id: data.user.id, display_name: name, email: data.user.email ?? normalizedEmail,
      }, { onConflict: 'id' });
      if (profileErr) throw new Error(`Email verified, but profile setup failed: ${profileErr.message}`);
      onAuthed();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }

  async function handleResendCode() {
    setError(''); setInfo(''); setLoading(true);
    try {
      const { error: resendErr } = await getSupabase().auth.resend({
        type: 'signup', email: email.trim().toLowerCase(),
        options: { data: { display_name: displayName.trim() || email.split('@')[0] } },
      });
      if (resendErr) throw resendErr;
      setInfo('A new verification code has been sent. Check your inbox and spam folder.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally { setLoading(false); }
  }

  return (
    <div className="min-h-screen max-w-md mx-auto bg-[#F7F6F2] dark:bg-[#121513] flex flex-col justify-center px-6 py-10">
      <div className="flex justify-end gap-1 mb-4">
        {LANG_OPTIONS.map((o) => (
          <button
            type="button"
            key={o.code}
            onClick={() => changeLang(o.code)}
            className={`px-2 py-1 rounded-lg text-[11px] font-medium ${lang === o.code ? 'bg-[#30483D] text-white' : 'text-[#858A84] hover:bg-[#EAE9E3]'}`}
          >
            {o.label}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-3 mb-8">
        <div className="w-11 h-11 rounded-2xl bg-[#30483D] dark:bg-[#8FA995] flex items-center justify-center shadow-sm">
          <Home className="w-5 h-5 text-white dark:text-[#0F1715]" />
        </div>
        <div>
          <h1 className="text-[22px] font-bold tracking-tight">Dwell</h1>
          <p className="text-[13px] text-[#858A84] dark:text-[#9BA19A]">{t.tagline}</p>
        </div>
      </div>

      <div className="bg-white dark:bg-[#1A1E1B] border border-[#EAE9E3] dark:border-[#2A302C] rounded-3xl p-6 shadow-sm space-y-5">
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#EFECE6] dark:bg-[#222723]">
          <button
            type="button"
            onClick={() => { setMode('signin'); setError(''); setInfo(''); setVerificationMode(false); }}
            className={`py-2 rounded-lg text-[13px] font-semibold transition-colors ${
              mode === 'signin'
                ? 'bg-white dark:bg-[#1A1E1B] text-[#28312D] dark:text-[#EFECE6] shadow-sm'
                : 'text-[#858A84] dark:text-[#9BA19A]'
            }`}
          >
            {t.signIn}
          </button>
          <button
            type="button"
            onClick={() => { setMode('signup'); setError(''); setInfo(''); setVerificationMode(false); }}
            className={`py-2 rounded-lg text-[13px] font-semibold transition-colors ${
              mode === 'signup'
                ? 'bg-white dark:bg-[#1A1E1B] text-[#28312D] dark:text-[#EFECE6] shadow-sm'
                : 'text-[#858A84] dark:text-[#9BA19A]'
            }`}
          >
            {t.createAccount}
          </button>
        </div>

        {verificationMode ? (
          <form onSubmit={handleVerifyCode} className="space-y-3.5">
            <div>
              <label className="text-[12px] font-medium text-[#858A84]">6-digit email verification code</label>
              <input
                type="text" inputMode="numeric" autoComplete="one-time-code" required
                minLength={6} maxLength={8} value={verificationCode}
                onChange={(e) => setVerificationCode(e.target.value.replace(/\D/g, '').slice(0, 8))}
                placeholder="123456"
                className="w-full mt-1 px-3.5 py-3 rounded-xl bg-[#F7F6F2] dark:bg-[#222723] border border-[#EAE9E3] dark:border-[#2F3631] text-[22px] text-center font-bold tracking-[0.35em] outline-none"
              />
              <p className="mt-2 text-[12px] text-[#858A84]">Sent to {email.trim()}</p>
            </div>
            {error && <p className="text-[12.5px] text-rose-600 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 rounded-xl">{error}</p>}
            {info && <p className="text-[12.5px] text-[#30483D] bg-[#EDF1EC] dark:bg-[#212A24] px-3 py-2 rounded-xl">{info}</p>}
            <button type="submit" disabled={loading || verificationCode.trim().length < 6} className="w-full py-3 rounded-xl bg-[#30483D] dark:bg-[#8FA995] text-white dark:text-[#0F1715] font-semibold text-[14px] flex items-center justify-center gap-2 disabled:opacity-60">
              {loading && <Loader2 className="w-4 h-4 animate-spin" />} Verify email
            </button>
            <button type="button" disabled={loading} onClick={handleResendCode} className="w-full py-2 text-[13px] font-semibold text-[#30483D] dark:text-[#8FA995] disabled:opacity-60">Resend code</button>
            <button type="button" onClick={() => { setVerificationMode(false); setError(''); setInfo(''); }} className="w-full py-2 text-[12px] text-[#858A84]">Back to sign in</button>
          </form>
        ) : (
        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === 'signup' && (
            <div>
              <label className="text-[12px] font-medium text-[#858A84]">{t.yourName}</label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g., Maya"
                className="w-full mt-1 px-3.5 py-2.5 rounded-xl bg-[#F7F6F2] dark:bg-[#222723] border border-[#EAE9E3] dark:border-[#2F3631] text-[14px] outline-none focus:border-[#30483D]"
              />
            </div>
          )}

          <div>
            <label className="text-[12px] font-medium text-[#858A84]">{t.email}</label>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full mt-1 px-3.5 py-2.5 rounded-xl bg-[#F7F6F2] dark:bg-[#222723] border border-[#EAE9E3] dark:border-[#2F3631] text-[14px] outline-none focus:border-[#30483D]"
            />
          </div>

          <div>
            <label className="text-[12px] font-medium text-[#858A84]">{t.password}</label>
            <input
              type="password"
              required
              minLength={6}
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 6 characters"
              className="w-full mt-1 px-3.5 py-2.5 rounded-xl bg-[#F7F6F2] dark:bg-[#222723] border border-[#EAE9E3] dark:border-[#2F3631] text-[14px] outline-none focus:border-[#30483D]"
            />
          </div>

          {error && (
            <p className="text-[12.5px] text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 rounded-xl">
              {error}
            </p>
          )}
          {info && (
            <p className="text-[12.5px] text-[#30483D] dark:text-[#8FA995] bg-[#EDF1EC] dark:bg-[#212A24] px-3 py-2 rounded-xl">
              {info}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-xl bg-[#30483D] dark:bg-[#8FA995] text-white dark:text-[#0F1715] font-semibold text-[14px] flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{mode === 'signup' ? t.createAccount : t.signIn}</span>
          </button>
        </form>
        )}
      </div>
    </div>
  );
}

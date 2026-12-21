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
      if (mode === 'signup') {
        const name = displayName.trim() || email.split('@')[0];
        const { data, error: signUpErr } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { display_name: name },
          },
        });
        if (signUpErr) throw signUpErr;
        if (data.session) {
          await supabase.from('profiles').upsert({
            id: data.user!.id,
            display_name: name,
            email: email.trim(),
          });
          onAuthed();
        } else {
          setInfo('Check your email to confirm your account, then come back and sign in.');
          setMode('signin');
        }
      } else {
        const { data, error: signInErr } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInErr) throw signInErr;
        if (data.user) {
          await supabase.from('profiles').upsert(
            {
              id: data.user.id,
              display_name:
                (data.user.user_metadata?.display_name as string | undefined) ||
                email.split('@')[0],
              email: data.user.email ?? email.trim(),
            },
            { onConflict: 'id', ignoreDuplicates: true }
          );
          onAuthed();
        }
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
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
            onClick={() => { setMode('signin'); setError(''); }}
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
            onClick={() => { setMode('signup'); setError(''); }}
            className={`py-2 rounded-lg text-[13px] font-semibold transition-colors ${
              mode === 'signup'
                ? 'bg-white dark:bg-[#1A1E1B] text-[#28312D] dark:text-[#EFECE6] shadow-sm'
                : 'text-[#858A84] dark:text-[#9BA19A]'
            }`}
          >
            {t.createAccount}
          </button>
        </div>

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
      </div>
    </div>
  );
}

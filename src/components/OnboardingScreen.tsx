'use client';

import React, { useEffect, useState } from 'react';
import { Home, Loader2, LogOut, Send, Clock, RefreshCw } from 'lucide-react';
import { getSupabase } from '@/lib/supabase';
import { CURRENCIES } from '@/lib/utils';
import { DICT, applyLangToDocument, getStoredLang, type Lang } from '@/lib/i18n';
import type { HouseRequest } from '@/types/database';

interface OnboardingScreenProps {
  userEmail: string;
  userId: string;
  initialInviteCode?: string;
  onReady: () => void;
  onSignOut: () => void;
}

export default function OnboardingScreen({
  userEmail,
  userId,
  initialInviteCode = '',
  onReady,
  onSignOut,
}: OnboardingScreenProps) {
  const [tab, setTab] = useState<'create' | 'join'>(initialInviteCode ? 'join' : 'create');
  const [houseName, setHouseName] = useState('');
  const [currency, setCurrency] = useState('$');
  const [inviteCode, setInviteCode] = useState(initialInviteCode.toUpperCase());
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [myRequests, setMyRequests] = useState<HouseRequest[]>([]);
  const [lang, setLang] = useState<Lang>('en');
  const t = DICT[lang];
  useEffect(() => { const s = getStoredLang(); setLang(s); applyLangToDocument(s); }, []);

  async function loadMyRequests() {
    const supabase = getSupabase();
    const { data } = await supabase
      .from('house_requests')
      .select('*')
      .eq('requester_id', userId)
      .order('created_at', { ascending: false });
    if (data) setMyRequests(data as HouseRequest[]);
  }

  useEffect(() => {
    loadMyRequests();
  }, [userId]);

  async function handleCreateHouse(e: React.FormEvent) {
    e.preventDefault();
    if (!houseName.trim()) return;
    setError('');
    setSuccess('');
    setLoading(true);
    try {
      const supabase = getSupabase();
      // Repair the caller's profile first. The SQL RPC also performs this repair
      // under its SECURITY DEFINER context as a second line of defense.
      const { data: authData, error: authErr } = await supabase.auth.getUser();
      if (authErr) throw new Error(`Authentication check failed: ${authErr.message}`);
      if (!authData.user) throw new Error('Your session has expired. Sign out and sign in again.');
      const displayName = String(authData.user.user_metadata?.display_name || authData.user.email?.split('@')[0] || 'Roommate');
      const { error: profileErr } = await supabase.from('profiles').upsert({
        id: authData.user.id,
        display_name: displayName,
        email: authData.user.email ?? userEmail,
      }, { onConflict: 'id' });
      if (profileErr) throw new Error(`Could not prepare your profile: ${profileErr.message} (code ${profileErr.code || 'unknown'}). Check the Profiles table permissions and run the v5.3 SQL script.`);

      const { data, error: rpcErr } = await supabase.rpc('create_house_with_member', {
        p_name: houseName.trim(),
        p_currency: currency,
      });
      if (rpcErr) {
        const detail = [rpcErr.message, rpcErr.details, rpcErr.hint, rpcErr.code ? `Code: ${rpcErr.code}` : ''].filter(Boolean).join(' — ');
        throw new Error(detail || 'Supabase could not create the house. Check that the v5.3 SQL script has been run.');
      }
      if (!data) throw new Error('Supabase returned no house record. Run the v5.3 SQL script and try again.');
      onReady();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err) || 'Could not create house.');
    } finally {
      setLoading(false);
    }
  }

  async function handleSendRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!inviteCode.trim()) return;
    setError('');
    setSuccess('');
    setLoading(true);
    try {
      const supabase = getSupabase();
      const { data, error: rpcErr } = await supabase.rpc('request_to_join_house', {
        p_invite_code: inviteCode.trim().toUpperCase(),
        p_message: message.trim() || null,
      });
      if (rpcErr) throw rpcErr;
      const res = data as { ok: boolean; error?: string; already_member?: boolean; house_name?: string };
      if (!res?.ok) {
        setError(res?.error || 'Could not find a house with that code.');
      } else if (res.already_member) {
        onReady();
      } else {
        setSuccess(`Roommate request sent to ${res.house_name}! Ask your roommate to tap Accept.`);
        setMessage('');
        await loadMyRequests();
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not send roommate request.');
    } finally {
      setLoading(false);
    }
  }

  async function checkAccepted() {
    setLoading(true);
    const supabase = getSupabase();
    const { data } = await supabase
      .from('house_members')
      .select('house_id')
      .eq('user_id', userId)
      .limit(1);
    setLoading(false);
    if (data && data.length > 0) {
      onReady();
    } else {
      await loadMyRequests();
    }
  }

  return (
    <div className="min-h-screen max-w-md mx-auto bg-[#F7F6F2] dark:bg-[#121513] px-5 py-8 flex flex-col">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#30483D] dark:bg-[#8FA995] flex items-center justify-center">
            <Home className="w-4 h-4 text-white dark:text-[#0F1715]" />
          </div>
          <div>
            <h1 className="text-[17px] font-bold">Welcome to Dwell</h1>
            <p className="text-[11.5px] text-[#858A84] truncate max-w-[200px]">{userEmail}</p>
          </div>
        </div>
        <button
          onClick={onSignOut}
          title="Sign out"
          className="p-2 rounded-xl text-[#858A84] hover:bg-[#EAE9E3] dark:hover:bg-[#222723]"
        >
          <LogOut className="w-4 h-4" />
        </button>
      </div>

      <div className="bg-white dark:bg-[#1A1E1B] border border-[#EAE9E3] dark:border-[#2A302C] rounded-3xl p-5 shadow-sm space-y-4">
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#EFECE6] dark:bg-[#222723]">
          <button
            type="button"
            onClick={() => { setTab('create'); setError(''); setSuccess(''); }}
            className={`py-2 rounded-lg text-[13px] font-semibold ${
              tab === 'create'
                ? 'bg-white dark:bg-[#1A1E1B] shadow-sm text-[#28312D] dark:text-[#EFECE6]'
                : 'text-[#858A84]'
            }`}
          >
            {t.createHouse}
          </button>
          <button
            type="button"
            onClick={() => { setTab('join'); setError(''); setSuccess(''); }}
            className={`py-2 rounded-lg text-[13px] font-semibold ${
              tab === 'join'
                ? 'bg-white dark:bg-[#1A1E1B] shadow-sm text-[#28312D] dark:text-[#EFECE6]'
                : 'text-[#858A84]'
            }`}
          >
            {t.joinHouse}
          </button>
        </div>

        {tab === 'create' ? (
          <form onSubmit={handleCreateHouse} className="space-y-3.5">
            <div>
              <label className="text-[12px] font-medium text-[#858A84]">Apartment / House name</label>
              <input
                type="text"
                required
                value={houseName}
                onChange={(e) => setHouseName(e.target.value)}
                placeholder="e.g., Apt 4B"
                className="w-full mt-1 px-3.5 py-2.5 rounded-xl bg-[#F7F6F2] dark:bg-[#222723] border border-[#EAE9E3] dark:border-[#2F3631] text-[14px] outline-none"
              />
            </div>
            <div>
              <label className="text-[12px] font-medium text-[#858A84]">Default currency</label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="w-full mt-1 px-3.5 py-2.5 rounded-xl bg-[#F7F6F2] dark:bg-[#222723] border border-[#EAE9E3] dark:border-[#2F3631] text-[14px] outline-none"
              >
                {CURRENCIES.map((c) => (
                  <option key={c.symbol} value={c.symbol}>{c.label}</option>
                ))}
              </select>
            </div>
            {error && <p className="text-[12.5px] text-rose-600 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 rounded-xl">{error}</p>}
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-[#30483D] dark:bg-[#8FA995] text-white dark:text-[#0F1715] font-semibold text-[14px] flex items-center justify-center gap-2"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{t.createHouse}</span>
            </button>
          </form>
        ) : (
          <form onSubmit={handleSendRequest} className="space-y-3.5">
            <div>
              <label className="text-[12px] font-medium text-[#858A84]">6-character invite code</label>
              <input
                type="text"
                required
                maxLength={6}
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                placeholder="e.g., A1B2C3"
                className="w-full mt-1 px-3.5 py-2.5 rounded-xl bg-[#F7F6F2] dark:bg-[#222723] border border-[#EAE9E3] dark:border-[#2F3631] text-[16px] font-bold tracking-widest uppercase outline-none"
              />
            </div>
            <div>
              <label className="text-[12px] font-medium text-[#858A84]">Optional note to roommate</label>
              <input
                type="text"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Hey, it's me! Let me in"
                className="w-full mt-1 px-3.5 py-2.5 rounded-xl bg-[#F7F6F2] dark:bg-[#222723] border border-[#EAE9E3] dark:border-[#2F3631] text-[13.5px] outline-none"
              />
            </div>
            {error && <p className="text-[12.5px] text-rose-600 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 rounded-xl">{error}</p>}
            {success && <p className="text-[12.5px] text-[#30483D] bg-[#EDF1EC] dark:bg-[#212A24] px-3 py-2 rounded-xl">{success}</p>}
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-[#30483D] dark:bg-[#8FA995] text-white dark:text-[#0F1715] font-semibold text-[14px] flex items-center justify-center gap-2"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              <span>{t.sendRequest}</span>
            </button>
          </form>
        )}
      </div>

      {myRequests.length > 0 && (
        <div className="mt-5 bg-white dark:bg-[#1A1E1B] border border-[#EAE9E3] dark:border-[#2A302C] rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-semibold uppercase tracking-wider text-[#858A84]">Your Requests</span>
            <button
              onClick={checkAccepted}
              className="text-[12px] font-medium text-[#30483D] dark:text-[#8FA995] inline-flex items-center gap-1"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Check status</span>
            </button>
          </div>
          {myRequests.map((r) => (
            <div key={r.id} className="flex items-center justify-between text-[13px] py-1">
              <div className="flex items-center gap-2">
                <Clock className="w-3.5 h-3.5 text-[#868E96]" />
                <span>{r.message || 'Roommate join request'}</span>
              </div>
              <span
                className={`text-[11px] font-semibold px-2 py-0.5 rounded-full capitalize ${
                  r.status === 'pending'
                    ? 'bg-amber-50 text-amber-700'
                    : r.status === 'accepted'
                    ? 'bg-[#EDF1EC] text-[#30483D]'
                    : 'bg-rose-50 text-rose-600'
                }`}
              >
                {r.status}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

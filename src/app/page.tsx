'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { getSupabase, isSupabaseConfigured } from '@/lib/supabase';
import AuthScreen from '@/components/AuthScreen';
import OnboardingScreen from '@/components/OnboardingScreen';
import DwellApp from '@/components/DwellApp';

export default function HomePage() {
  const [ready, setReady] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState('');
  const [houseId, setHouseId] = useState<string | null>(null);
  const [inviteParam, setInviteParam] = useState('');

  const checkMembership = useCallback(async (uid: string) => {
    const supabase = getSupabase();
    const { data } = await supabase
      .from('house_members')
      .select('house_id')
      .eq('user_id', uid)
      .limit(1);
    if (data && data.length > 0) {
      setHouseId(data[0].house_id as string);
    } else {
      setHouseId(null);
    }
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const join = params.get('join');
      if (join) setInviteParam(join.toUpperCase());
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('/sw.js').catch(() => {});
      }
    }

    if (!isSupabaseConfigured) {
      setReady(true);
      return;
    }

    const supabase = getSupabase();
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (session?.user) {
        setUserId(session.user.id);
        setUserEmail(session.user.email ?? '');
        await checkMembership(session.user.id);
      }
      setReady(true);
    });

    const { data: listener } = supabase.auth.onAuthStateChange(async (_event, session) => {
      if (session?.user) {
        setUserId(session.user.id);
        setUserEmail(session.user.email ?? '');
        await checkMembership(session.user.id);
      } else {
        setUserId(null);
        setUserEmail('');
        setHouseId(null);
      }
    });

    return () => {
      listener.subscription.unsubscribe();
    };
  }, [checkMembership]);

  async function handleSignOut() {
    if (!isSupabaseConfigured) return;
    await getSupabase().auth.signOut();
    setUserId(null);
    setHouseId(null);
  }

  if (!isSupabaseConfigured) {
    return (
      <div className="min-h-screen max-w-md mx-auto flex flex-col justify-center px-6 text-center space-y-3 bg-[#F8F9FA]">
        <h1 className="text-[20px] font-bold">Connect Supabase to Launch</h1>
        <p className="text-[13.5px] text-[#6C757D]">
          Add <code className="bg-[#E9ECEF] px-1.5 py-0.5 rounded">NEXT_PUBLIC_SUPABASE_URL</code> and{' '}
          <code className="bg-[#E9ECEF] px-1.5 py-0.5 rounded">NEXT_PUBLIC_SUPABASE_ANON_KEY</code> in Vercel → Settings → Environment Variables, then click Redeploy.
        </p>
      </div>
    );
  }

  if (!ready) {
    return (
      <div className="min-h-screen max-w-md mx-auto flex items-center justify-center bg-[#F8F9FA] dark:bg-[#111214]">
        <p className="text-[13.5px] text-[#6C757D]">Loading Dwell…</p>
      </div>
    );
  }

  if (!userId) {
    return (
      <AuthScreen
        onAuthed={async () => {
          const { data } = await getSupabase().auth.getSession();
          if (data.session?.user) {
            setUserId(data.session.user.id);
            setUserEmail(data.session.user.email ?? '');
            await checkMembership(data.session.user.id);
          }
        }}
      />
    );
  }

  if (!houseId) {
    return (
      <OnboardingScreen
        userId={userId}
        userEmail={userEmail}
        initialInviteCode={inviteParam}
        onReady={() => checkMembership(userId)}
        onSignOut={handleSignOut}
      />
    );
  }

  return <DwellApp userId={userId} houseId={houseId} onSignOut={handleSignOut} />;
}

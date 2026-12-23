'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Bell,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Download,
  Home,
  Layers,
  List,
  LogOut,
  Moon,
  Paperclip,
  Plus,
  RotateCcw,
  Share2,
  ShoppingBag,
  SlidersHorizontal,
  Sun,
  Trash2,
  UserPlus,
  Wallet,
  ThumbsUp,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { getSupabase } from '@/lib/supabase';
import { computeNetBalances, simplifyDebts } from '@/lib/debt';
import { AVATAR_COLORS, CURRENCIES, FREQ_DAYS, copyToClipboard, fmtMoney, haptic, initials, todayISO } from '@/lib/utils';
import { DICT, LANG_OPTIONS, applyLangToDocument, getStoredLang, type Lang } from '@/lib/i18n';
import { tr } from '@/lib/i18n';
import type {
  Chore,
  ChoreFrequency,
  AppNotification,
  ChoreLog,
  Expense,
  House,
  HouseAgreement,
  HouseMember,
  InventoryItem,
  OneOffTask,
  HouseRequest,
  Notice,
  NoticeReaction,
  NoticeType,
  Profile,
  RecurringBill,
  Settlement,
  ShopCategory,
  ShoppingItem,
  SplitType,
} from '@/types/database';

interface DwellAppProps {
  userId: string;
  houseId: string;
  onSignOut: () => void;
}

const NOTICE_TYPES: NoticeType[] = ['Heads Up', 'Guest', 'Maintenance', 'Decision'];
const SHOP_CATEGORIES: ShopCategory[] = ['Produce', 'Pantry', 'Household', 'Other'];
const NOTICE_BADGE: Record<NoticeType, string> = {
  'Heads Up': 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-800/50',
  Guest: 'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/40 dark:text-sky-200 dark:border-sky-800/50',
  Maintenance: 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/40 dark:text-rose-200 dark:border-rose-800/50',
  Decision: 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200 dark:border-emerald-800/50',
};
const STAPLES: { name: string; category: ShopCategory; note: string }[] = [
  { name: 'Milk', category: 'Produce', note: '2L' },
  { name: 'Toilet paper', category: 'Household', note: '12-pack' },
  { name: 'Dish soap', category: 'Household', note: 'Refill' },
  { name: 'Olive oil', category: 'Pantry', note: '750ml' },
  { name: 'Eggs', category: 'Produce', note: 'Dozen' },
];

type Tab = 'home' | 'shop' | 'money' | 'chores';
type ModalKind =
  | null
  | 'newNotice'
  | 'houseCard'
  | 'settings'
  | 'splitCart'
  | 'addExpense'
  | 'settleUp'
  | 'addChore'
  | 'addBill'
  | 'swapChore'
  | 'notifications'
  | 'timeline'
  | 'moveChecklist'
  | 'disputeExpense'
  | 'addTask'
  | 'feedback';

function Avatar({ member, size = 'w-7 h-7 text-[10px]' }: { member?: { display_name: string; avatar_color: string; is_away?: boolean }; size?: string }) {
  if (!member) return null;
  return (
    <span
      title={`${member.display_name}${member.is_away ? ' (Away)' : ''}`}
      className={`${size} rounded-full inline-flex items-center justify-center font-semibold text-white shrink-0 select-none ${
        member.is_away ? 'opacity-45 ring-1 ring-dashed ring-gray-400' : ''
      }`}
      style={{ background: member.avatar_color || '#30483D' }}
    >
      {initials(member.display_name)}
    </span>
  );
}

export default function DwellApp({ userId, houseId, onSignOut }: DwellAppProps) {
  const supabase = useMemo(() => getSupabase(), []);
  const [activeTab, setActiveTab] = useState<Tab>('home');
  const [darkMode, setDarkMode] = useState(false);
  const [lang, setLang] = useState<Lang>('en');
  const t = DICT[lang];
  const isRtl = lang === 'he';
  const [isOffline, setIsOffline] = useState(typeof navigator !== 'undefined' ? !navigator.onLine : false);
  const [lastSynced, setLastSynced] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState('');
  const [undoAction, setUndoAction] = useState<(() => Promise<void>) | null>(null);

  // Server data
  const [house, setHouse] = useState<House | null>(null);
  const [members, setMembers] = useState<HouseMember[]>([]);
  const [requests, setRequests] = useState<HouseRequest[]>([]);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [shopItems, setShopItems] = useState<ShoppingItem[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [bills, setBills] = useState<RecurringBill[]>([]);
  const [settlements, setSettlements] = useState<Settlement[]>([]);
  const [chores, setChores] = useState<Chore[]>([]);
  const [choreLogs, setChoreLogs] = useState<ChoreLog[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [oneOffTasks, setOneOffTasks] = useState<OneOffTask[]>([]);
  const [agreements, setAgreements] = useState<HouseAgreement[]>([]);
  const [newAgreementText, setNewAgreementText] = useState('');
  const [showInventory, setShowInventory] = useState(false);
  const [newInvName, setNewInvName] = useState('');
  const [disputeExpId, setDisputeExpId] = useState<string | null>(null);
  const [disputeText, setDisputeText] = useState('');
  const [timelineQuery, setTimelineQuery] = useState('');
  const [notifPerm, setNotifPerm] = useState<string>(typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'default');

  // UI toggles
  const [noticeFilter, setNoticeFilter] = useState<'All' | NoticeType>('All');
  const [showArchived, setShowArchived] = useState(false);
  const [shopGrouped, setShopGrouped] = useState(true);
  const [showBought, setShowBought] = useState(false);
  const [showStaples, setShowStaples] = useState(false);
  const [showOtherChores, setShowOtherChores] = useState(false);
  const [showChoreHistory, setShowChoreHistory] = useState(false);
  const [modal, setModal] = useState<ModalKind>(null);
  const [swapChoreId, setSwapChoreId] = useState<string | null>(null);

  // Shop form
  const [newItemName, setNewItemName] = useState('');
  const [newItemNote, setNewItemNote] = useState('');
  const [newItemCat, setNewItemCat] = useState<ShopCategory>('Other');
  const [newItemShared, setNewItemShared] = useState(true);

  const showToast = useCallback((msg: string, undo?: () => Promise<void>) => {
    setToast(msg);
    setUndoAction(() => undo ?? null);
    setTimeout(() => {
      setToast((t) => (t === msg ? '' : t));
      if (undo) setUndoAction((fn) => (fn === undo ? null : fn));
    }, undo ? 4500 : 2400);
  }, []);

  const notifyBrowser = useCallback((title: string, body?: string) => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    const qh = house?.quiet_hours ?? '';
    const match = qh.match(/(\d{1,2}):(\d{2})\s*[–-]\s*(\d{1,2}):(\d{2})/);
    if (match) {
      const now = new Date();
      const mins = now.getHours() * 60 + now.getMinutes();
      const start = parseInt(match[1], 10) * 60 + parseInt(match[2], 10);
      const end = parseInt(match[3], 10) * 60 + parseInt(match[4], 10);
      const inQuiet = start > end ? (mins >= start || mins < end) : (mins >= start && mins < end);
      if (inQuiet) return; // Respect quiet hours for non-urgent popups
    }
    if (Notification.permission === 'granted') {
      try {
        new Notification(title, { body: body || undefined, icon: '/icon.svg' });
      } catch {
        // ignore on restricted mobile contexts
      }
    }
  }, [house?.quiet_hours]);

  const notifyHouse = useCallback(async (targetUserIds: string[], type: string, title: string, body?: string) => {
    const rows = targetUserIds
      .filter((id) => id && id !== userId)
      .map((id) => ({ house_id: houseId, user_id: id, type, title, body: body ?? null }));
    if (rows.length > 0) {
      await supabase.from('notifications').insert(rows);
    }
  }, [houseId, supabase, userId]);

  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    const saved = getStoredLang();
    setLang(saved);
    applyLangToDocument(saved);
  }, []);

  useEffect(() => {
    applyLangToDocument(lang);
  }, [lang]);

  useEffect(() => {
    if (darkMode) document.documentElement.classList.add('dark');
    else document.documentElement.classList.remove('dark');
  }, [darkMode]);

  const loadAll = useCallback(async () => {
    try {
      const [hRes, mRes, reqRes, nRes, rRes, sRes, eRes, spRes, bRes, stRes, cRes, clRes, notifRes, invRes, taskRes, agRes, agAckRes] =
        await Promise.all([
          supabase.from('houses').select('*').eq('id', houseId).single(),
          supabase.from('house_members').select('user_id, role, is_away, away_until, profiles(id, display_name, email, avatar_color, payment_handle)').eq('house_id', houseId),
          supabase.from('house_requests').select('*, profiles:requester_id(id, display_name, email, avatar_color, payment_handle)').eq('house_id', houseId).eq('status', 'pending').order('created_at', { ascending: false }),
          supabase.from('notices').select('*').eq('house_id', houseId).order('created_at', { ascending: false }),
          supabase.from('notice_reactions').select('*'),
          supabase.from('shopping_items').select('*').eq('house_id', houseId).order('updated_at', { ascending: false }),
          supabase.from('expenses').select('*').eq('house_id', houseId).order('expense_date', { ascending: false }),
          supabase.from('expense_splits').select('*'),
          supabase.from('recurring_bills').select('*').eq('house_id', houseId).eq('is_active', true).order('due_day'),
          supabase.from('settlements').select('*').eq('house_id', houseId).order('settled_at', { ascending: false }),
          supabase.from('chores').select('*').eq('house_id', houseId).order('next_due_date'),
          supabase.from('chore_logs').select('*').order('completed_at', { ascending: false }).limit(20),
          supabase.from('notifications').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(30),
          supabase.from('inventory_items').select('*').eq('house_id', houseId).order('name'),
          supabase.from('one_off_tasks').select('*').eq('house_id', houseId).order('is_done').order('created_at', { ascending: false }),
          supabase.from('house_agreements').select('*').eq('house_id', houseId).order('created_at', { ascending: false }),
          supabase.from('agreement_acks').select('*'),
        ]);

      if (hRes.data) setHouse(hRes.data as House);
      if (mRes.data) {
        const mapped: HouseMember[] = (mRes.data as unknown as { role: 'admin' | 'member'; is_away: boolean; away_until?: string | null; profiles: Profile }[])
          .filter((r) => r.profiles)
          .map((r) => ({ ...r.profiles, role: r.role, is_away: r.is_away, away_until: r.away_until ?? null }));
        setMembers(mapped);
      }
      if (reqRes.data) {
        const mappedReq: HouseRequest[] = (reqRes.data as unknown as (HouseRequest & { profiles?: Profile })[]).map((r) => ({
          ...r,
          requester: r.profiles,
        }));
        setRequests(mappedReq);
      }
      const allReactions = (rRes.data ?? []) as NoticeReaction[];
      if (nRes.data) {
        setNotices(
          (nRes.data as Notice[]).map((n) => ({
            ...n,
            reactions: allReactions.filter((rx) => rx.notice_id === n.id),
          }))
        );
      }
      if (sRes.data) setShopItems(sRes.data as ShoppingItem[]);
      const allSplits = (spRes.data ?? []) as { expense_id: string; user_id: string; owed_amount: number }[];
      if (eRes.data) {
        setExpenses(
          (eRes.data as Omit<Expense, 'splits'>[]).map((e) => ({
            ...e,
            amount: Number(e.amount),
            splits: allSplits
              .filter((sp) => sp.expense_id === e.id)
              .map((sp) => ({ ...sp, owed_amount: Number(sp.owed_amount) })),
          }))
        );
      }
      if (bRes.data) setBills((bRes.data as RecurringBill[]).map((b) => ({ ...b, amount: Number(b.amount) })));
      if (stRes.data) setSettlements((stRes.data as Settlement[]).map((s) => ({ ...s, amount: Number(s.amount) })));
      if (cRes.data) setChores(cRes.data as Chore[]);
      if (clRes.data) setChoreLogs(clRes.data as ChoreLog[]);
      if (notifRes.data) setNotifications(notifRes.data as AppNotification[]);
      if (invRes.data) setInventory(invRes.data as InventoryItem[]);
      if (taskRes.data) setOneOffTasks(taskRes.data as OneOffTask[]);
      if (agRes.data) {
        const allAcks = (agAckRes.data ?? []) as { agreement_id: string; user_id: string; acknowledged_at: string }[];
        setAgreements(
          (agRes.data as HouseAgreement[]).map((ag) => ({
            ...ag,
            acks: allAcks.filter((k) => k.agreement_id === ag.id),
          }))
        );
      }
      setLastSynced(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
      try {
        localStorage.setItem(`dwell_snap_${houseId}`, JSON.stringify({
          house: hRes.data,
          shopping: sRes.data,
          chores: cRes.data,
        }));
      } catch { /* ignore quota */ }
    } catch {
      showToast('Could not sync data');
    } finally {
      setLoading(false);
    }
  }, [houseId, supabase, showToast]);

  useEffect(() => {
    loadAll();
    const channel = supabase
      .channel(`dwell-house-${houseId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` }, (payload) => {
        const n = payload.new as AppNotification;
        setNotifications((prev) => [n, ...prev]);
        showToast(n.title);
        notifyBrowser(n.title, n.body ?? undefined);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'house_requests', filter: `house_id=eq.${houseId}` }, () => loadAll())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'settlements', filter: `house_id=eq.${houseId}` }, () => loadAll())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notices', filter: `house_id=eq.${houseId}` }, () => loadAll())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chores', filter: `house_id=eq.${houseId}` }, () => loadAll())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'shopping_items', filter: `house_id=eq.${houseId}` }, () => loadAll())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'expenses', filter: `house_id=eq.${houseId}` }, () => loadAll())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'recurring_bills', filter: `house_id=eq.${houseId}` }, () => loadAll())
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [houseId, userId, loadAll, supabase, showToast, notifyBrowser]);

  const memberMap = useMemo(() => {
    const m = new Map<string, HouseMember>();
    members.forEach((x) => m.set(x.id, x));
    return m;
  }, [members]);

  const me = memberMap.get(userId);
  const currency = house?.currency ?? '$';
  const today = todayISO(0);
  const thisMonth = today.slice(0, 7);

  const balances = useMemo(
    () => computeNetBalances(members.map((m) => m.id), expenses, settlements),
    [members, expenses, settlements]
  );
  const simplified = useMemo(
    () => simplifyDebts(members.map((m) => m.id), expenses, settlements),
    [members, expenses, settlements]
  );
  const myBal = Math.round((balances[userId] ?? 0) * 100) / 100;
  const incomingPendingPayments = settlements.filter((s) => s.to_user === userId && s.status === 'pending');
  const unreadNotifCount = notifications.filter((n) => !n.is_read).length;

  const unboughtItems = shopItems.filter((i) => !i.is_bought);
  const boughtItems = shopItems.filter((i) => i.is_bought);

  const myChores = chores.filter((c) => {
    if (!c.rotation_order?.length) return false;
    return c.rotation_order[c.current_turn_index % c.rotation_order.length] === userId;
  });
  const otherChores = chores.filter((c) => !myChores.includes(c));
  const myChoresDue = myChores.filter((c) => c.next_due_date <= today).length;

  const isNoticeExpired = (n: Notice) => n.is_archived || (Boolean(n.expires_at) && (n.expires_at as string) < today);
  const activeNotices = notices.filter((n) => !isNoticeExpired(n));
  const archivedNotices = notices.filter((n) => isNoticeExpired(n));
  const filteredNotices =
    noticeFilter === 'All' ? activeNotices : activeNotices.filter((n) => n.type === noticeFilter);

  // Actions
  async function handleRespondSettlement(settlementId: string, confirm: boolean) {
    const { error } = await supabase.rpc('respond_to_settlement', {
      p_settlement_id: settlementId,
      p_confirm: confirm,
    });
    if (error) {
      showToast(error.message);
      return;
    }
    const st = settlements.find((x) => x.id === settlementId);
    if (st) {
      await notifyHouse(
        [st.from_user],
        'payment_status',
        confirm
          ? `${me?.display_name ?? 'Roommate'} confirmed your ${fmtMoney(st.amount, currency)} payment`
          : `${me?.display_name ?? 'Roommate'} couldn't confirm ${fmtMoney(st.amount, currency)}`,
        confirm ? 'Your balance has been updated.' : 'Please double-check the transfer.'
      );
    }
    showToast(confirm ? 'Payment confirmed! Balance updated.' : 'Payment marked as not received.');
    await loadAll();
  }

  async function handleRespondRequest(requestId: string, accept: boolean) {
    const { error } = await supabase.rpc('respond_to_house_request', {
      p_request_id: requestId,
      p_accept: accept,
    });
    if (error) {
      showToast(error.message);
      return;
    }
    const req = requests.find((x) => x.id === requestId);
    if (req && accept) {
      await notifyHouse(
        [req.requester_id],
        'request_accepted',
        `Welcome to ${house?.name ?? 'your house'}!`,
        `${me?.display_name ?? 'A roommate'} accepted your request.`
      );
    }
    showToast(accept ? 'Roommate added to house!' : 'Request declined');
    await loadAll();
  }

  async function shareInvite() {
    if (!house) return;
    const url = `${window.location.origin}/?join=${house.invite_code}`;
    const text = `Join ${house.name} on Dwell using code ${house.invite_code}: ${url}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: `Join ${house.name} on Dwell`, text, url });
        return;
      } catch {
        // user cancelled or unsupported; fallback to copy
      }
    }
    const ok = await copyToClipboard(url);
    showToast(ok ? 'Invite link copied!' : `Code: ${house.invite_code}`);
  }

  async function toggleAck(notice: Notice) {
    const existing = notice.reactions?.find((r) => r.user_id === userId && r.reaction_type === 'ack');
    if (existing) {
      await supabase
        .from('notice_reactions')
        .delete()
        .eq('notice_id', notice.id)
        .eq('user_id', userId)
        .eq('reaction_type', 'ack');
    } else {
      await supabase.from('notice_reactions').insert({
        notice_id: notice.id,
        user_id: userId,
        reaction_type: 'ack',
      });
    }
    await loadAll();
  }

  async function votePoll(notice: Notice, optionIdx: number) {
    if (!notice.poll_options || notice.poll_options.is_closed) return;
    await supabase.from('notice_reactions').upsert(
      {
        notice_id: notice.id,
        user_id: userId,
        reaction_type: 'poll_vote',
        poll_choice_index: optionIdx,
      },
      { onConflict: 'notice_id,user_id,reaction_type' }
    );
    await loadAll();
  }

  async function toggleClosePoll(notice: Notice) {
    if (!notice.poll_options) return;
    await supabase
      .from('notices')
      .update({
        poll_options: { ...notice.poll_options, is_closed: !notice.poll_options.is_closed },
      })
      .eq('id', notice.id);
    await loadAll();
  }

  async function toggleArchiveNotice(notice: Notice) {
    await supabase.from('notices').update({ is_archived: !notice.is_archived }).eq('id', notice.id);
    showToast(notice.is_archived ? 'Restored to board' : 'Archived');
    await loadAll();
  }

  async function addShopItem(e: React.FormEvent) {
    e.preventDefault();
    const name = newItemName.trim();
    if (!name) return;
    await supabase.from('shopping_items').insert({
      house_id: houseId,
      name,
      note: newItemNote.trim() || null,
      category: newItemCat,
      is_shared: newItemShared,
      is_bought: false,
      added_by: userId,
    });
    setNewItemName('');
    setNewItemNote('');
    await loadAll();
  }

  async function toggleBought(item: ShoppingItem) {
    haptic(8);
    await supabase.from('shopping_items').update({ is_bought: !item.is_bought, updated_at: new Date().toISOString() }).eq('id', item.id);
    await loadAll();
  }

  async function deleteShopItem(id: string) {
    const item = shopItems.find((i) => i.id === id);
    await supabase.from('shopping_items').delete().eq('id', id);
    await loadAll();
    if (item) {
      showToast(`Removed ${item.name}`, async () => {
        await supabase.from('shopping_items').insert({
          house_id: item.house_id,
          name: item.name,
          note: item.note,
          category: item.category,
          is_shared: item.is_shared,
          is_bought: item.is_bought,
          added_by: item.added_by,
          is_staple: item.is_staple,
        });
        await loadAll();
      });
    }
  }

  async function logRecurringBill(bill: RecurringBill) {
    if (members.length === 0) return;
    const payerId = bill.default_payer_id ?? userId;
    const share = Math.round((bill.amount / members.length) * 100) / 100;
    const { data: exp } = await supabase
      .from('expenses')
      .insert({
        house_id: houseId,
        title: `${bill.title} (${new Date().toLocaleString('en-US', { month: 'short' })})`,
        amount: bill.amount,
        paid_by: payerId,
        split_type: 'equal',
        category: 'Bill',
        expense_date: today,
      })
      .select()
      .single();
    if (exp) {
      await supabase.from('expense_splits').insert(
        members.map((m, i) => ({
          expense_id: exp.id,
          user_id: m.id,
          owed_amount: i === members.length - 1 ? Math.round((bill.amount - share * (members.length - 1)) * 100) / 100 : share,
        }))
      );
      await supabase.from('recurring_bills').update({ last_logged_month: thisMonth }).eq('id', bill.id);
    }
    showToast(`Logged ${bill.title}`);
    await loadAll();
  }

  async function completeChore(c: Chore) {
    haptic(14);
    if (!c.rotation_order.length) return;
    const doneBy = c.rotation_order[c.current_turn_index % c.rotation_order.length];
    await supabase.from('chore_logs').insert({ chore_id: c.id, completed_by: doneBy });

    const len = c.rotation_order.length;
    let nextIdx = (c.current_turn_index + 1) % len;
    for (let step = 0; step < len; step++) {
      const m = memberMap.get(c.rotation_order[nextIdx]);
      if (m && !m.is_away) break;
      nextIdx = (nextIdx + 1) % len;
    }
    const days = FREQ_DAYS[c.frequency] ?? 7;
    await supabase
      .from('chores')
      .update({
        current_turn_index: nextIdx,
        last_completed_at: new Date().toISOString(),
        last_completed_by: doneBy,
        last_nudged_date: null,
        next_due_date: days > 0 ? todayISO(days) : today,
      })
      .eq('id', c.id);

    const nextId = c.rotation_order[nextIdx];
    const nextName = memberMap.get(nextId)?.display_name ?? 'next roommate';
    await notifyHouse([nextId], 'chore_turn', `Your turn: ${c.title}`, `${me?.display_name ?? 'A roommate'} finished the last cycle.`);
    showToast(`Done! Next up: ${nextName}`);
    await loadAll();
  }

  async function nudgeChore(c: Chore) {
    if (c.last_nudged_date === today) {
      showToast('Already nudged today');
      return;
    }
    await supabase.from('chores').update({ last_nudged_date: today }).eq('id', c.id);
    const who = memberMap.get(c.rotation_order[c.current_turn_index % c.rotation_order.length])?.display_name ?? 'roommate';
    const assigneeId = c.rotation_order[c.current_turn_index % c.rotation_order.length];
    await notifyHouse([assigneeId], 'chore_nudge', `Friendly reminder: ${c.title}`, `${me?.display_name ?? 'A roommate'} nudged you.`);
    showToast(`Gentle nudge sent to ${who}`);
    await loadAll();
  }

  function exportCSV() {
    const rows = [['Type', 'Date', 'Title', 'Paid By / From', 'To', 'Amount', 'Split Type']];
    expenses.forEach((e) => {
      rows.push(['Expense', e.expense_date, e.title, memberMap.get(e.paid_by)?.display_name ?? '', 'Split', e.amount.toFixed(2), e.split_type]);
    });
    settlements.forEach((s) => {
      rows.push(['Settlement', s.settled_at.slice(0, 10), 'Settlement', memberMap.get(s.from_user)?.display_name ?? '', memberMap.get(s.to_user)?.display_name ?? '', s.amount.toFixed(2), 'direct']);
    });
    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(house?.name ?? 'dwell').replace(/\s+/g, '_').toLowerCase()}_expenses.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported CSV');
  }

  if (loading || !house) {
    return (
      <div className="min-h-screen max-w-md mx-auto bg-[#F7F6F2] dark:bg-[#121513] px-4 py-6 space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#EAE9E3] dark:bg-[#222723] animate-pulse" />
          <div className="space-y-1.5 flex-1">
            <div className="h-4 w-28 rounded bg-[#EAE9E3] dark:bg-[#222723] animate-pulse" />
            <div className="h-3 w-40 rounded bg-[#EAE9E3] dark:bg-[#222723] animate-pulse" />
          </div>
        </div>
        <div className="flex gap-2">
          <div className="h-9 w-28 rounded-2xl bg-[#FFFFFF] dark:bg-[#1A1E1B] animate-pulse" />
          <div className="h-9 w-24 rounded-2xl bg-[#FFFFFF] dark:bg-[#1A1E1B] animate-pulse" />
          <div className="h-9 w-24 rounded-2xl bg-[#FFFFFF] dark:bg-[#1A1E1B] animate-pulse" />
        </div>
        <div className="h-36 rounded-2xl bg-[#FFFFFF] dark:bg-[#1A1E1B] animate-pulse" />
        <div className="h-28 rounded-2xl bg-[#FFFFFF] dark:bg-[#1A1E1B] animate-pulse" />
      </div>
    );
  }

  return (
    <div className="mx-auto min-h-screen max-w-md bg-[#F7F6F2] dark:bg-[#121513] sm:shadow-xl sm:border-x sm:border-[#E3E1DA] dark:sm:border-[#2A302C] flex flex-col relative">
      {/* Header */}
      <header className="sticky top-0 z-20 bg-[#F7F6F2]/90 dark:bg-[#121513]/90 backdrop-blur-md border-b border-[#EAE9E3] dark:border-[#2A302C] px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-[#30483D] dark:bg-[#8FA995] flex items-center justify-center shrink-0">
            <Home className="w-4 h-4 text-white dark:text-[#121513]" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h1 className="text-[15px] font-semibold truncate">{house.name}</h1>
              <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded-md bg-[#EAE9E3] dark:bg-[#222723] text-[#5C646D] dark:text-[#9BA19A]">
                {house.plan}
              </span>
            </div>
            <p className="text-[11px] text-[#858A84] dark:text-[#9BA19A] truncate">
              {t.tagline} · {house.invite_code}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={async () => {
              setModal('notifications');
              if (unreadNotifCount > 0) {
                await supabase.from('notifications').update({ is_read: true }).eq('user_id', userId).eq('is_read', false);
                setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
              }
            }}
            title={tr("notificationsTitle")}
            className="relative p-2 rounded-xl text-[#495057] dark:text-[#C4C9D0] hover:bg-[#EAE9E3] dark:hover:bg-[#222723]"
          >
            <Bell className="w-[18px] h-[18px]" />
            {unreadNotifCount > 0 && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-500" />
            )}
          </button>
          <button onClick={shareInvite} title={tr("inviteRoommateTitle")} className="p-2 rounded-xl text-[#30483D] dark:text-[#8FA995] hover:bg-[#EDF1EC] dark:hover:bg-[#212A24]">
            <UserPlus className="w-[18px] h-[18px]" />
          </button>
          <button onClick={() => setModal('houseCard')} title={tr("houseCardTitle")} className="p-2 rounded-xl text-[#495057] dark:text-[#C4C9D0] hover:bg-[#EAE9E3] dark:hover:bg-[#222723]">
            <Wifi className="w-[18px] h-[18px]" />
          </button>
          <button onClick={() => setModal('settings')} title={tr("settingsTitle")} className="p-2 rounded-xl text-[#495057] dark:text-[#C4C9D0] hover:bg-[#EAE9E3] dark:hover:bg-[#222723]">
            <SlidersHorizontal className="w-[18px] h-[18px]" />
          </button>
        </div>
      </header>

      {isOffline && (
        <div className="bg-[#FBF4EC] dark:bg-[#29221A] border-b border-[#EAD9C4] dark:border-[#3D3124] px-4 py-1.5 text-[11.5px] font-medium text-[#8C6239] dark:text-[#D5A77C] flex items-center justify-center gap-1.5">
          <WifiOff className="w-3.5 h-3.5" />
          <span>{t.offline}</span>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 px-4 pt-4 pb-28 space-y-5 overflow-y-auto">
        {activeTab === 'home' && (
          <div className="space-y-4">
            {/* Incoming Roommate Requests Banner */}
            {requests.length > 0 && (
              <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 rounded-2xl p-3.5 space-y-2.5">
                <p className="text-[12px] font-semibold text-amber-900 dark:text-amber-200">
                  {requests.length} pending roommate {requests.length === 1 ? 'request' : 'requests'}
                </p>
                {requests.map((req) => (
                  <div key={req.id} className="flex items-center justify-between gap-2 bg-white dark:bg-[#1A1E1B] rounded-xl p-2.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <Avatar member={req.requester} size="w-7 h-7 text-[10px]" />
                      <div className="min-w-0">
                        <p className="text-[13px] font-semibold truncate">{req.requester?.display_name ?? 'New roommate'}</p>
                        <p className="text-[11px] text-[#858A84] truncate">{req.message || req.requester?.email}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => handleRespondRequest(req.id, true)}
                        className="px-2.5 py-1 rounded-lg bg-[#30483D] text-white text-[11.5px] font-semibold"
                      >
                        Accept
                      </button>
                      <button
                        onClick={() => handleRespondRequest(req.id, false)}
                        className="px-2 py-1 rounded-lg border border-[#EAE9E3] text-[11.5px] text-[#858A84]"
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* 3 Tappable Pills */}
            <div className="flex gap-2 overflow-x-auto no-scrollbar pb-0.5">
              <button
                onClick={() => setActiveTab('money')}
                className={`shrink-0 px-3 py-2 rounded-2xl border text-[12px] font-medium flex items-center gap-1.5 ${
                  myBal > 0.01
                    ? 'text-[#30483D] bg-[#EDF1EC] border-[#D3DDD2] dark:bg-[#212A24] dark:text-[#8FA995] dark:border-[#314036]'
                    : myBal < -0.01
                    ? 'text-[#8C6239] bg-[#FBF4EC] border-[#EAD9C4] dark:bg-[#29221A] dark:text-[#D5A77C] dark:border-[#3D3124]'
                    : 'bg-white dark:bg-[#1A1E1B] border-[#EAE9E3] dark:border-[#2A302C]'
                }`}
              >
                <Wallet className="w-3.5 h-3.5" />
                <span>{myBal > 0.01 ? `${fmtMoney(myBal, currency)} ${t.comingBack}` : myBal < -0.01 ? `${fmtMoney(-myBal, currency)} ${t.leftToSettle}` : t.allSettled}</span>
              </button>
              <button
                onClick={() => setActiveTab('chores')}
                className="shrink-0 px-3 py-2 rounded-2xl border border-[#EAE9E3] dark:border-[#2A302C] bg-white dark:bg-[#1A1E1B] text-[12px] font-medium flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-[#30483D] dark:text-[#8FA995]" />
                <span>{myChoresDue} {myChoresDue === 1 ? t.choreOpen : t.choresOpen}</span>
              </button>
              <button
                onClick={() => setActiveTab('shop')}
                className="shrink-0 px-3 py-2 rounded-2xl border border-[#EAE9E3] dark:border-[#2A302C] bg-white dark:bg-[#1A1E1B] text-[12px] font-medium flex items-center gap-1.5"
              >
                <ShoppingBag className="w-3.5 h-3.5 text-[#D5A77C]" />
                <span>{unboughtItems.length} {t.toBuy}</span>
              </button>
            </div>

            {/* Hold Up Board */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-[13px] font-semibold tracking-normal text-[#858A84]">{t.holdUpBoard}</h2>
                <div className="flex items-center gap-3">
                  <button onClick={() => setModal('timeline')} className="text-[12px] font-medium text-[#858A84] hover:text-[#30483D]">{t.history}</button>
                  <button onClick={() => setModal('newNotice')} className="text-[12px] font-medium text-[#30483D] dark:text-[#8FA995]">{t.post}</button>
                </div>
              </div>
              <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
                {(['All', ...NOTICE_TYPES] as const).map((cat) => (
                  <button
                    key={cat}
                    onClick={() => setNoticeFilter(cat)}
                    className={`shrink-0 px-2.5 py-1 rounded-full text-[11.5px] font-medium border ${
                      noticeFilter === cat
                        ? 'bg-[#28312D] dark:bg-[#EFECE6] text-white dark:text-[#121513] border-transparent'
                        : 'bg-white dark:bg-[#1A1E1B] text-[#5C646D] border-[#EAE9E3] dark:border-[#2A302C]'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              {filteredNotices.length === 0 ? (
                <div className="bg-white dark:bg-[#1A1E1B] border border-[#EAE9E3] dark:border-[#2A302C] rounded-2xl p-6 text-center text-[13px] text-[#858A84]">
                  {t.peacefulHome}
                </div>
              ) : (
                filteredNotices.map((n) => {
                  const author = memberMap.get(n.author_id);
                  const acks = n.reactions?.filter((r) => r.reaction_type === 'ack') ?? [];
                  const ackedByMe = acks.some((r) => r.user_id === userId);
                  const votes = n.reactions?.filter((r) => r.reaction_type === 'poll_vote') ?? [];
                  const myVote = votes.find((v) => v.user_id === userId)?.poll_choice_index;

                  return (
                    <article key={n.id} className="bg-white dark:bg-[#1A1E1B] border border-[#EAE9E3] dark:border-[#2A302C] rounded-2xl p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <Avatar member={author} />
                          <div>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-[12.5px] font-semibold">{author?.display_name ?? 'Roommate'}</span>
                              <span className={`text-[10.5px] font-medium px-2 py-0.5 rounded-full border ${NOTICE_BADGE[n.type]}`}>{n.type}</span>
                            </div>
                            <p className="text-[11px] text-[#858A84]">
                              {n.created_at.slice(0, 10)}{n.expires_at ? ` · Exp ${n.expires_at.slice(5)}` : ''}
                            </p>
                          </div>
                        </div>
                        <button onClick={() => toggleArchiveNotice(n)} className="p-1.5 rounded-lg text-[#ADB5BD] hover:text-[#495057]">
                          {n.is_archived ? <RotateCcw className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                      <h3 className="text-[14.5px] font-semibold">{n.title}</h3>
                      {n.guest_start && (
                        <p className="text-[11.5px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-50 dark:bg-sky-950/35 text-sky-800 dark:text-sky-200 font-medium">
                          Guest stay{n.guest_name ? ` (${n.guest_name})` : ''}: {n.guest_start.slice(5)}{n.guest_end ? ` ${isRtl ? '←' : '→'} ${n.guest_end.slice(5)}` : ''}
                        </p>
                      )}
                      {n.body && <p className="text-[13px] text-[#495057] dark:text-[#B8BEC6]">{n.body}</p>}

                      {n.poll_options && (
                        <div className="pt-2 border-t border-[#EFECE6] dark:border-[#262C27] space-y-2">
                          <div className="flex items-center justify-between text-[11.5px]">
                            <span className="font-medium text-[#858A84]">
                              {votes.length} {votes.length === 1 ? 'vote' : 'votes'}{n.poll_options.is_closed ? ' · Closed' : ''}
                            </span>
                            <button onClick={() => toggleClosePoll(n)} className="text-[#30483D] dark:text-[#8FA995] font-medium">
                              {n.poll_options.is_closed ? 'Reopen' : 'Close poll'}
                            </button>
                          </div>
                          {n.poll_options.options.map((opt, idx) => {
                            const count = votes.filter((v) => v.poll_choice_index === idx).length;
                            const pct = votes.length > 0 ? Math.round((count / votes.length) * 100) : 0;
                            const picked = myVote === idx;
                            return (
                              <button
                                key={idx}
                                disabled={n.poll_options?.is_closed}
                                onClick={() => votePoll(n, idx)}
                                className={`w-full relative overflow-hidden rounded-xl border px-3 py-2 text-left bg-[#F7F6F2] dark:bg-[#212622] ${
                                  picked ? 'border-[#30483D] dark:border-[#8FA995]' : 'border-[#EAE9E3] dark:border-[#2F3631]'
                                }`}
                              >
                                <div
                                  className={`absolute inset-y-0 left-0 ${picked ? 'bg-[#30483D]/15 dark:bg-[#8FA995]/20' : 'bg-[#DEE2E6]/50 dark:bg-[#343942]/50'}`}
                                  style={{ width: `${pct}%` }}
                                />
                                <div className="relative flex justify-between text-[12.5px]">
                                  <span className="font-medium">{picked ? '✓ ' : ''}{opt}</span>
                                  <span className="text-[11px] font-semibold text-[#858A84]">{pct}%</span>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      <div className="pt-2 border-t border-[#EFECE6] dark:border-[#262C27] flex items-center justify-between">
                        <button
                          onClick={() => toggleAck(n)}
                          className={`px-2.5 py-1 rounded-full text-[12px] font-medium border ${
                            ackedByMe
                              ? 'bg-[#EDF1EC] border-[#D3DDD2] text-[#30483D] dark:bg-[#212A24] dark:text-[#8FA995]'
                              : 'bg-[#F7F6F2] dark:bg-[#222723] border-[#EAE9E3] dark:border-[#2F3631]'
                          }`}
                        >
                          <span className="inline-flex items-center gap-1.5"><ThumbsUp className="w-3.5 h-3.5" />{t.gotIt}</span>
                        </button>
                        <div className="flex items-center gap-1">
                          {acks.map((a) => (
                            <Avatar key={a.user_id} member={memberMap.get(a.user_id)} size="w-5 h-5 text-[8.5px]" />
                          ))}
                        </div>
                      </div>
                    </article>
                  );
                })
              )}

              {notices.filter((n) => n.poll_options?.is_closed).length > 0 && (
                <div className="bg-white dark:bg-[#1A1E1B] border border-[#EAE9E3] dark:border-[#2A302C] rounded-2xl p-3.5 space-y-2">
                  <p className="text-[11px] font-semibold tracking-normal text-[#30483D] dark:text-[#8FA995]">{t.savedDecisions}</p>
                  {notices.filter((n) => n.poll_options?.is_closed).map((n) => {
                    const votes = n.reactions?.filter((r) => r.reaction_type === 'poll_vote') ?? [];
                    const opts = n.poll_options?.options ?? [];
                    const winnerIdx = opts.reduce((best, _, i) => {
                      const c = votes.filter((v) => v.poll_choice_index === i).length;
                      const bc = votes.filter((v) => v.poll_choice_index === best).length;
                      return c > bc ? i : best;
                    }, 0);
                    return (
                      <div key={n.id} className="flex items-center justify-between text-[12.5px] gap-2">
                        <span className="font-medium truncate">{n.title}</span>
                        <span className="shrink-0 text-[11px] px-2 py-0.5 rounded-full bg-[#EDF1EC] dark:bg-[#212A24] text-[#30483D] dark:text-[#8FA995] font-medium">
                          {opts[winnerIdx] ?? 'Closed'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
              {archivedNotices.length > 0 && (
                <div>
                  <button
                    onClick={() => setShowArchived((s) => !s)}
                    className="w-full flex items-center justify-between px-3 py-2 text-[12px] font-medium text-[#858A84]"
                  >
                    <span>{t.archivedExpired} ({archivedNotices.length})</span>
                    {showArchived ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </button>
                  {showArchived && (
                    <div className="space-y-2 opacity-70">
                      {archivedNotices.map((n) => (
                        <div key={n.id} className="bg-white dark:bg-[#1A1E1B] border border-[#EAE9E3] dark:border-[#2A302C] rounded-2xl p-3 flex items-center justify-between">
                          <span className="text-[13px] truncate">{n.title}</span>
                          <button onClick={() => toggleArchiveNotice(n)} className="text-[11.5px] text-[#30483D]">{t.restore}</button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </section>
          </div>
        )}

        {activeTab === 'shop' && (
          <div className="space-y-4">
            <form onSubmit={addShopItem} className="bg-white dark:bg-[#1A1E1B] border border-[#EAE9E3] dark:border-[#2A302C] rounded-2xl p-3 space-y-2.5">
              <div className="flex items-center gap-2">
                <input
                  value={newItemName}
                  onChange={(e) => setNewItemName(e.target.value)}
                  placeholder={t.addItemPlaceholder}
                  className="flex-1 bg-transparent text-[14px] outline-none"
                />
                <button type="submit" className="px-3 py-1.5 rounded-xl bg-[#30483D] dark:bg-[#8FA995] text-white dark:text-[#121513] text-[12.5px] font-semibold">
                  Add
                </button>
              </div>
              {newItemName.trim().length >= 2 && (() => {
                const q = newItemName.trim().toLowerCase();
                const match = shopItems.find((i) => i.name.toLowerCase().includes(q) || q.includes(i.name.toLowerCase()));
                if (!match) return null;
                return (
                  <p className="text-[11.5px] px-2.5 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200">
                    Already {match.is_bought ? 'in cart / recently bought' : 'on the list'}: <strong>{match.name}</strong>
                  </p>
                );
              })()}
              <div className="flex items-center gap-2 flex-wrap">
                <select
                  value={newItemCat}
                  onChange={(e) => setNewItemCat(e.target.value as ShopCategory)}
                  className="text-[11.5px] bg-[#EFECE6] dark:bg-[#222723] rounded-lg px-2 py-1 outline-none"
                >
                  {SHOP_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
                </select>
                <button
                  type="button"
                  onClick={() => setNewItemShared((s) => !s)}
                  className={`text-[11.5px] font-medium px-2 py-1 rounded-lg ${
                    newItemShared ? 'bg-[#EDF1EC] text-[#30483D] dark:bg-[#212A24] dark:text-[#8FA995]' : 'bg-amber-50 text-amber-800 dark:bg-amber-950/40'
                  }`}
                >
                  {newItemShared ? t.shared : t.personal}
                </button>
                <input
                  value={newItemNote}
                  onChange={(e) => setNewItemNote(e.target.value)}
                  placeholder={tr('optionalNoteShop')}
                  className="flex-1 min-w-[100px] text-[11.5px] bg-[#F7F6F2] dark:bg-[#222723] rounded-lg px-2 py-1 outline-none"
                />
              </div>
            </form>

            <div className="flex items-center justify-between px-1">
              <span className="text-[12px] text-[#858A84]">{unboughtItems.length} to buy</span>
              <button
                onClick={() => setShopGrouped((g) => !g)}
                className="text-[12px] font-medium text-[#30483D] dark:text-[#8FA995] inline-flex items-center gap-1"
              >
                {shopGrouped ? <Layers className="w-3.5 h-3.5" /> : <List className="w-3.5 h-3.5" />}
                <span>{shopGrouped ? t.grouped : t.flatList}</span>
              </button>
            </div>

            {unboughtItems.length === 0 ? (
              <div className="bg-white dark:bg-[#1A1E1B] border border-[#EAE9E3] dark:border-[#2A302C] rounded-2xl p-6 text-center text-[13px] text-[#858A84]">
                {t.emptyShop}
              </div>
            ) : shopGrouped ? (
              SHOP_CATEGORIES.map((cat) => {
                const items = unboughtItems.filter((i) => i.category === cat);
                if (items.length === 0) return null;
                return (
                  <div key={cat} className="space-y-1.5">
                    <h3 className="text-[11px] font-semibold tracking-normal text-[#858A84] px-1">{cat}</h3>
                    <div className="bg-white dark:bg-[#1A1E1B] border border-[#EAE9E3] dark:border-[#2A302C] rounded-2xl divide-y divide-[#EFECE6] dark:divide-[#262C27]">
                      {items.map((item) => (
                        <div key={item.id} className="flex items-center gap-3 px-3.5 py-2.5">
                          <button onClick={() => toggleBought(item)} className="w-5 h-5 rounded-full border-2 border-[#CED4DA] shrink-0" />
                          <div className="flex-1 min-w-0">
                            <p className="text-[13.5px] font-medium truncate">
                              {item.name} {!item.is_shared && <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 ml-1">{tr('personalTag')}</span>}
                            </p>
                            {item.note && <p className="text-[11.5px] text-[#858A84] truncate">{item.note}</p>}
                          </div>
                          {item.added_by && <Avatar member={memberMap.get(item.added_by)} size="w-5 h-5 text-[8.5px]" />}
                          <button onClick={() => deleteShopItem(item.id)} className="p-1 text-[#ADB5BD] hover:text-rose-500"><X className="w-3.5 h-3.5" /></button>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="bg-white dark:bg-[#1A1E1B] border border-[#EAE9E3] dark:border-[#2A302C] rounded-2xl divide-y divide-[#EFECE6] dark:divide-[#262C27]">
                {unboughtItems.map((item) => (
                  <div key={item.id} className="flex items-center gap-3 px-3.5 py-2.5">
                    <button onClick={() => toggleBought(item)} className="w-5 h-5 rounded-full border-2 border-[#CED4DA] shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-[13.5px] font-medium truncate">{item.name}</p>
                      {item.note && <p className="text-[11.5px] text-[#858A84] truncate">{item.note}</p>}
                    </div>
                    <button onClick={() => deleteShopItem(item.id)} className="p-1 text-[#ADB5BD] hover:text-rose-500"><X className="w-3.5 h-3.5" /></button>
                  </div>
                ))}
              </div>
            )}

            {boughtItems.length > 0 && (
              <>
                <div className="bg-[#EDF1EC] dark:bg-[#212A24] border border-[#D3DDD2] dark:border-[#314036] rounded-2xl p-3.5 flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[13px] font-semibold text-[#28312D] dark:text-[#A8B7A6]">{boughtItems.length} in cart</p>
                    <p className="text-[11.5px] text-[#5C6B61] dark:text-[#8FA995]">{tr('logToMoney')}</p>
                  </div>
                  <button
                    onClick={() => setModal('splitCart')}
                    className="px-3 py-2 rounded-xl bg-[#30483D] dark:bg-[#8FA995] text-white dark:text-[#121513] text-[12px] font-semibold"
                  >
                    Done shopping? Split it
                  </button>
                </div>
                <button
                  onClick={() => setShowBought((s) => !s)}
                  className="w-full flex items-center justify-between px-3 py-2 text-[12px] font-medium text-[#858A84]"
                >
                  <span>{t.inCart} ({boughtItems.length})</span>
                  {showBought ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>
                {showBought && (
                  <div className="bg-white dark:bg-[#1A1E1B] border border-[#EAE9E3] dark:border-[#2A302C] rounded-2xl divide-y divide-[#EFECE6] dark:divide-[#262C27] opacity-75">
                    {boughtItems.map((item) => (
                      <div key={item.id} className="flex items-center gap-3 px-3.5 py-2.5">
                        <button onClick={() => toggleBought(item)} className="w-5 h-5 rounded-full bg-[#30483D] text-white flex items-center justify-center shrink-0">
                          <Check className="w-3 h-3" />
                        </button>
                        <span className="flex-1 text-[13.5px] line-through text-[#858A84]">{item.name}</span>
                        <button onClick={() => deleteShopItem(item.id)} className="p-1 text-[#ADB5BD]"><X className="w-3.5 h-3.5" /></button>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            <button
              onClick={() => setShowStaples((s) => !s)}
              className="w-full flex items-center justify-between px-3 py-2 text-[12px] font-medium text-[#858A84]"
            >
              <span>{t.buyAgain}</span>
              {showStaples ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
            {showStaples && (
              <div className="flex flex-wrap gap-2 px-1">
                {STAPLES.map((st) => (
                  <button
                    key={st.name}
                    onClick={async () => {
                      await supabase.from('shopping_items').insert({
                        house_id: houseId,
                        name: st.name,
                        note: st.note,
                        category: st.category,
                        is_shared: true,
                        is_bought: false,
                        added_by: userId,
                        is_staple: true,
                      });
                      showToast(`Added ${st.name}`);
                      await loadAll();
                    }}
                    className="px-3 py-1.5 rounded-full bg-white dark:bg-[#1A1E1B] border border-[#EAE9E3] dark:border-[#2A302C] text-[12px] font-medium"
                  >
                    + {st.name}
                  </button>
                ))}
              </div>
            )}
            <button
              onClick={() => setShowInventory((s) => !s)}
              className="w-full flex items-center justify-between px-3 py-2 text-[12px] font-medium text-[#858A84]"
            >
              <span>{t.sharedInventory} ({inventory.length})</span>
              {showInventory ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
            {showInventory && (
              <div className="bg-white dark:bg-[#1A1E1B] border border-[#EAE9E3] dark:border-[#2A302C] rounded-2xl p-3 space-y-2.5">
                <form
                  className="flex gap-2"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!newInvName.trim()) return;
                    await supabase.from('inventory_items').insert({ house_id: houseId, name: newInvName.trim(), status: 'good' });
                    setNewInvName('');
                    await loadAll();
                  }}
                >
                  <input value={newInvName} onChange={(e) => setNewInvName(e.target.value)} placeholder={tr('trackEssential')} className="flex-1 text-[12.5px] bg-[#F7F6F2] dark:bg-[#222723] px-2.5 py-1.5 rounded-lg outline-none" />
                  <button type="submit" className="text-[12px] font-semibold px-2.5 py-1.5 rounded-lg bg-[#30483D] text-white">{tr("addButton")}</button>
                </form>
                {inventory.length === 0 ? (
                  <p className="text-[12px] text-[#858A84] text-center py-2">{t.emptyInventory}</p>
                ) : (
                  <div className="divide-y divide-[#EFECE6] dark:divide-[#262C27]">
                    {inventory.map((inv) => {
                      const next = inv.status === 'good' ? 'low' : inv.status === 'low' ? 'out' : 'good';
                      const pillCls = inv.status === 'good' ? 'bg-[#EDF1EC] text-[#30483D]' : inv.status === 'low' ? 'bg-amber-50 text-amber-800' : 'bg-rose-50 text-rose-600';
                      return (
                        <div key={inv.id} className="flex items-center justify-between py-2 gap-2">
                          <span className="text-[13px] font-medium truncate">{inv.name}</span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              onClick={async () => {
                                await supabase.from('inventory_items').update({ status: next, updated_at: new Date().toISOString() }).eq('id', inv.id);
                                await loadAll();
                              }}
                              className={`text-[11px] font-semibold px-2 py-0.5 rounded-full capitalize ${pillCls}`}
                            >
                              {inv.status === 'good' ? t.good : inv.status === 'low' ? t.low : t.out}
                            </button>
                            {inv.status !== 'good' && (
                              <button
                                onClick={async () => {
                                  await supabase.from('shopping_items').insert({ house_id: houseId, name: inv.name, category: 'Household', is_shared: true, is_bought: false, added_by: userId });
                                  showToast(`Added ${inv.name} to list`);
                                  await loadAll();
                                }}
                                className="text-[11px] font-semibold text-[#30483D]"
                              >
                                + List
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {activeTab === 'money' && (
          <div className="space-y-5">
            {incomingPendingPayments.length > 0 && (
              <section className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 rounded-2xl p-3.5 space-y-2.5">
                <p className="text-[12px] font-semibold text-amber-900 dark:text-amber-200">
                  {incomingPendingPayments.length} {incomingPendingPayments.length === 1 ? 'payment' : 'payments'} waiting for your approval
                </p>
                {incomingPendingPayments.map((st) => (
                  <div key={st.id} className="bg-white dark:bg-[#1A1E1B] rounded-xl p-3 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold truncate">
                        {memberMap.get(st.from_user)?.display_name ?? 'Roommate'} says they paid {fmtMoney(st.amount, currency)}
                      </p>
                      <p className="text-[11px] text-[#858A84]">{tr('confirmBank')}</p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => handleRespondSettlement(st.id, true)}
                        className="px-2.5 py-1.5 rounded-lg bg-[#30483D] text-white text-[11.5px] font-semibold"
                      >
                        Received
                      </button>
                      <button
                        onClick={() => handleRespondSettlement(st.id, false)}
                        className="px-2 py-1.5 rounded-lg border border-[#EAE9E3] text-[11.5px] text-[#858A84]"
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                ))}
              </section>
            )}
            <section className="bg-white dark:bg-[#1A1E1B] border border-[#EAE9E3] dark:border-[#2A302C] rounded-3xl p-5 space-y-3">
              <div className="flex items-end justify-between">
                <div>
                  <p className="text-[12px] text-[#858A84]">{t.yourBalance}</p>
                  <p className={`text-[28px] font-bold tracking-tight ${myBal > 0.01 ? 'text-[#30483D] dark:text-[#8FA995]' : myBal < -0.01 ? 'text-[#8C6239] dark:text-[#D5A77C]' : ''}`}>
                    {fmtMoney(Math.abs(myBal), currency)}
                  </p>
                  <p className="text-[12px] text-[#858A84]">
                    {myBal > 0.01 ? 'Waiting to come back to you' : myBal < -0.01 ? 'Left to settle with roommates' : 'All settled up'}
                  </p>
                </div>
                <button onClick={() => setModal('settleUp')} className="px-4 py-2 rounded-xl bg-[#30483D] dark:bg-[#8FA995] text-white dark:text-[#121513] text-[13px] font-semibold">
                  Settle Up
                </button>
              </div>
              {house.monthly_budget && Number(house.monthly_budget) > 0 && (() => {
                const spent = expenses.filter((e) => e.expense_date.startsWith(thisMonth)).reduce((acc, e) => acc + e.amount, 0);
                const cap = Number(house.monthly_budget);
                const pct = Math.round((spent / cap) * 100);
                return (
                  <p className={`text-[11.5px] px-3 py-1.5 rounded-xl ${pct >= 100 ? 'bg-rose-50 text-rose-700' : pct >= 80 ? 'bg-amber-50 text-amber-800' : 'bg-[#F7F6F2] dark:bg-[#222723] text-[#858A84]'}`}>
                    This month: {fmtMoney(spent, currency)} of {fmtMoney(cap, currency)} budget ({pct}%)
                  </p>
                );
              })()}
              {simplified.length > 0 && (
                <div className="pt-3 border-t border-[#EFECE6] dark:border-[#262C27] space-y-2">
                  <p className="text-[11px] font-semibold tracking-normal text-[#858A84]">{t.simplifiedTransfers} ({simplified.length})</p>
                  {simplified.map((tx, idx) => (
                    <div key={idx} className="flex items-center justify-between text-[13px]">
                      <div className="flex items-center gap-1.5">
                        <Avatar member={memberMap.get(tx.fromUser)} size="w-5 h-5 text-[8.5px]" />
                        <span>{memberMap.get(tx.fromUser)?.display_name} {isRtl ? '←' : '→'} {memberMap.get(tx.toUser)?.display_name}</span>
                      </div>
                      <span className="font-semibold">{fmtMoney(tx.amount, currency)}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="space-y-2">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-[13px] font-semibold tracking-normal text-[#858A84]">{t.recurringBills}</h2>
                <button onClick={() => setModal('addBill')} className="text-[12px] font-medium text-[#30483D] dark:text-[#8FA995]">{t.addBill}</button>
              </div>
              {bills.length === 0 ? (
                <div className="bg-white dark:bg-[#1A1E1B] border border-[#EAE9E3] dark:border-[#2A302C] rounded-2xl p-4 text-[12.5px] text-[#858A84] text-center">
                  No recurring bills yet. Add Rent, Electricity, Internet, or Vaad Bayit.
                </div>
              ) : (
                <div className="bg-white dark:bg-[#1A1E1B] border border-[#EAE9E3] dark:border-[#2A302C] rounded-2xl divide-y divide-[#EFECE6] dark:divide-[#262C27]">
                  {bills.map((b) => (
                    <div key={b.id} className="flex items-center justify-between px-3.5 py-2.5">
                      <div>
                        <p className="text-[13.5px] font-medium">{b.title}</p>
                        <p className="text-[11.5px] text-[#858A84]">Due day {b.due_day} · {fmtMoney(b.amount, currency)}</p>
                      </div>
                      {b.last_logged_month === thisMonth ? (
                        <span className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-[#EDF1EC] text-[#30483D]">{t.logged}</span>
                      ) : (
                        <button onClick={() => logRecurringBill(b)} className="text-[11.5px] font-semibold px-2.5 py-1 rounded-full border border-[#EAE9E3] dark:border-[#2F3631]">
                          Log bill
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="space-y-2">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-[13px] font-semibold tracking-normal text-[#858A84]">{t.activity}</h2>
                <button onClick={exportCSV} className="text-[12px] font-medium text-[#30483D] inline-flex items-center gap-1">
                  <Download className="w-3.5 h-3.5" />
                  <span>{t.exportCsv}</span>
                </button>
              </div>
              <div className="bg-white dark:bg-[#1A1E1B] border border-[#EAE9E3] dark:border-[#2A302C] rounded-2xl divide-y divide-[#EFECE6] dark:divide-[#262C27]">
                {expenses.length === 0 && settlements.length === 0 ? (
                  <p className="p-4 text-[12.5px] text-[#858A84] text-center">{t.emptyMoney}</p>
                ) : (
                  <>
                    {settlements.map((s) => (
                      <div key={s.id} className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-[13px]">
                        <div className="min-w-0">
                          <span className={`font-medium ${s.status === 'confirmed' ? 'text-[#30483D]' : s.status === 'declined' ? 'text-rose-600 line-through' : 'text-amber-700 dark:text-amber-300'}`}>
                            {memberMap.get(s.from_user)?.display_name} {isRtl ? '←' : '→'} {memberMap.get(s.to_user)?.display_name}
                          </span>
                          <p className="text-[11px] text-[#858A84]">
                            {s.status === 'confirmed'
                              ? 'Confirmed'
                              : s.status === 'declined'
                              ? 'Not received (declined)'
                              : `Waiting for ${memberMap.get(s.to_user)?.display_name ?? 'recipient'} to confirm`}
                          </p>
                        </div>
                        <span className={`font-semibold shrink-0 ${s.status === 'confirmed' ? 'text-[#30483D]' : s.status === 'declined' ? 'text-rose-500' : 'text-amber-700 dark:text-amber-300'}`}>
                          {fmtMoney(s.amount, currency)}
                        </span>
                      </div>
                    ))}
                    {expenses.map((e) => (
                      <div key={e.id} className="flex items-center gap-3 px-3.5 py-2.5">
                        <Avatar member={memberMap.get(e.paid_by)} />
                        <div className="flex-1 min-w-0">
                          <p className="text-[13.5px] font-medium truncate">
                            {e.title}
                            {e.is_disputed && <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">{tr('flagged')}</span>}
                          </p>
                          <p className="text-[11px] text-[#858A84]">Paid by {memberMap.get(e.paid_by)?.display_name} · {e.expense_date}</p>
                          {e.is_disputed && e.dispute_note && <p className="text-[11px] text-amber-700 mt-0.5">&ldquo;{e.dispute_note}&rdquo;</p>}
                          {e.receipt_url && (
                            <button
                              onClick={async () => {
                                const { data } = await supabase.storage.from('receipts').createSignedUrl(e.receipt_url as string, 60);
                                if (data?.signedUrl) window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
                                else showToast('Could not open receipt');
                              }}
                              className="inline-flex items-center gap-1 text-[11px] text-[#30483D] dark:text-[#8FA995] mt-0.5 hover:underline"
                            >
                              <Paperclip className="w-3 h-3" />Receipt
                            </button>
                          )}
                        </div>
                        <span className="text-[13.5px] font-semibold">{fmtMoney(e.amount, currency)}</span>
                        <button
                          onClick={async () => {
                            if (e.is_disputed) {
                              await supabase.from('expenses').update({ is_disputed: false, dispute_note: null }).eq('id', e.id);
                              showToast('Flag resolved');
                              await loadAll();
                            } else {
                              setDisputeExpId(e.id);
                              setDisputeText('');
                              setModal('disputeExpense');
                            }
                          }}
                          className="text-[11px] text-[#858A84] hover:text-amber-700 px-1"
                          title={e.is_disputed ? 'Resolve question' : 'Question this expense'}
                        >
                          {e.is_disputed ? 'Resolve' : '?'}
                        </button>
                        <button
                          onClick={async () => {
                            const backup = e;
                            await supabase.from('expenses').delete().eq('id', e.id);
                            await loadAll();
                            showToast(`Removed ${backup.title}`, async () => {
                              await supabase.rpc('create_expense_with_splits', {
                                p_house_id: houseId,
                                p_title: backup.title,
                                p_amount: backup.amount,
                                p_paid_by: backup.paid_by,
                                p_split_type: backup.split_type,
                                p_category: backup.category,
                                p_expense_date: backup.expense_date,
                                p_splits: backup.splits.map((s) => ({ user_id: s.user_id, owed_amount: s.owed_amount })),
                                p_receipt_url: backup.receipt_url ?? null,
                              });
                              await loadAll();
                            });
                          }}
                          className="p-1 text-[#ADB5BD] hover:text-rose-500"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </>
                )}
              </div>
            </section>
          </div>
        )}

        {activeTab === 'chores' && (
          <div className="space-y-4">
            <section className="space-y-2.5">
              <h2 className="text-[13px] font-semibold tracking-normal text-[#858A84] px-1">{t.myTasks} ({myChores.length})</h2>
              {myChores.length === 0 ? (
                <div className="bg-white dark:bg-[#1A1E1B] border border-[#EAE9E3] dark:border-[#2A302C] rounded-2xl p-6 text-center text-[13px] text-[#858A84]">
                  {t.emptyChores}
                </div>
              ) : (
                myChores.map((c) => (
                  <ChoreCard
                    key={c.id}
                    chore={c}
                    isMine
                    today={today}
                    memberMap={memberMap}
                    onComplete={() => completeChore(c)}
                    onSwap={() => { setSwapChoreId(c.id); setModal('swapChore'); }}
                    onNudge={() => nudgeChore(c)}
                    onSnooze={async () => {
                      const until = todayISO(1);
                      await supabase.from('chores').update({ snoozed_until: until }).eq('id', c.id);
                      showToast(`Snoozed ${c.title} until tomorrow`);
                      await loadAll();
                    }}
                  />
                ))
              )}
            </section>

            <button
              onClick={() => setShowOtherChores((s) => !s)}
              className="w-full flex items-center justify-between px-2 py-2 text-[12.5px] font-semibold text-[#858A84]"
            >
              <span>{t.everyoneElse} ({otherChores.length})</span>
              {showOtherChores ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
            {showOtherChores && (
              <div className="space-y-2.5">
                {otherChores.map((c) => (
                  <ChoreCard
                    key={c.id}
                    chore={c}
                    isMine={false}
                    today={today}
                    memberMap={memberMap}
                    onComplete={() => completeChore(c)}
                    onSwap={() => { setSwapChoreId(c.id); setModal('swapChore'); }}
                    onNudge={() => nudgeChore(c)}
                    onSnooze={async () => {
                      const until = todayISO(1);
                      await supabase.from('chores').update({ snoozed_until: until }).eq('id', c.id);
                      showToast(`Snoozed ${c.title} until tomorrow`);
                      await loadAll();
                    }}
                  />
                ))}
              </div>
            )}

            <button
              onClick={() => setShowChoreHistory((s) => !s)}
              className="w-full flex items-center justify-between px-2 py-2 text-[12px] font-medium text-[#858A84]"
            >
              <span>{t.completedHistory} ({choreLogs.length})</span>
              {showChoreHistory ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
            {showChoreHistory && (
              <div className="bg-white dark:bg-[#1A1E1B] border border-[#EAE9E3] dark:border-[#2A302C] rounded-2xl divide-y divide-[#EFECE6] dark:divide-[#262C27]">
                {choreLogs.map((l) => (
                  <div key={l.id} className="flex justify-between px-3.5 py-2 text-[12.5px]">
                    <span>{memberMap.get(l.completed_by)?.display_name ?? 'Roommate'} · {chores.find((c) => c.id === l.chore_id)?.title ?? 'Chore'}</span>
                    <span className="text-[11px] text-[#858A84]">{l.completed_at.slice(5, 10)}</span>
                  </div>
                ))}
              </div>
            )}

            <section className="space-y-2">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-[13px] font-semibold tracking-normal text-[#858A84]">{t.oneOffTasks} ({oneOffTasks.filter((tk) => !tk.is_done).length})</h2>
                <button onClick={() => setModal('addTask')} className="text-[12px] font-medium text-[#30483D] dark:text-[#8FA995]">+ Add</button>
              </div>
              {oneOffTasks.length === 0 ? (
                <p className="text-[12px] text-[#858A84] px-2">{tr('smallJobs')}</p>
              ) : (
                <div className="bg-white dark:bg-[#1A1E1B] border border-[#EAE9E3] dark:border-[#2A302C] rounded-2xl divide-y divide-[#EFECE6] dark:divide-[#262C27]">
                  {oneOffTasks.map((t) => (
                    <div key={t.id} className="flex items-center gap-3 px-3.5 py-2.5">
                      <button
                        onClick={async () => {
                          await supabase.from('one_off_tasks').update({ is_done: !t.is_done }).eq('id', t.id);
                          await loadAll();
                        }}
                        className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${t.is_done ? 'bg-[#30483D] border-[#30483D] text-white' : 'border-[#CED4DA]'}`}
                      >
                        {t.is_done && <Check className="w-3 h-3" />}
                      </button>
                      <div className="flex-1 min-w-0">
                        <p className={`text-[13.5px] font-medium truncate ${t.is_done ? 'line-through text-[#858A84]' : ''}`}>{t.title}</p>
                        <p className="text-[11px] text-[#858A84]">
                          {t.owner_id ? memberMap.get(t.owner_id)?.display_name : 'Unassigned'}{t.due_date ? ` · ${t.due_date.slice(5)}` : ''}
                        </p>
                      </div>
                      <button onClick={async () => { await supabase.from('one_off_tasks').delete().eq('id', t.id); await loadAll(); }} className="p-1 text-[#ADB5BD] hover:text-rose-500"><X className="w-3.5 h-3.5" /></button>
                    </div>
                  ))}
                </div>
              )}
            </section>
            <button
              onClick={() => setModal('houseCard')}
              className="w-full flex items-center justify-between px-3.5 py-3 rounded-2xl bg-white dark:bg-[#1A1E1B] border border-[#EAE9E3] dark:border-[#2A302C] text-[13px] font-medium"
            >
              <span className="flex items-center gap-2"><BookOpen className="w-4 h-4 text-[#30483D]" />{t.houseRulesInfo}</span>
              <ChevronRight className="w-4 h-4 text-[#858A84]" />
            </button>
          </div>
        )}
      </main>

      {/* FAB */}
      <button
        onClick={() => {
          if (activeTab === 'home') setModal('newNotice');
          else if (activeTab === 'money') setModal('addExpense');
          else if (activeTab === 'chores') setModal('addChore');
          else setShowStaples(true);
        }}
        className={`fixed bottom-20 left-1/2 ${isRtl ? "-translate-x-[calc(50vw-24px)] sm:-translate-x-[202px]" : "translate-x-[calc(50vw-72px)] sm:translate-x-[154px]"} z-30 w-12 h-12 rounded-full bg-[#30483D] dark:bg-[#8FA995] text-white dark:text-[#121513] shadow-lg flex items-center justify-center`}
      >
        <Plus className="w-5 h-5" />
      </button>

      {/* Bottom Nav (Strictly 4 tabs) */}
      <nav className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-md z-20 bg-white/95 dark:bg-[#1A1E1B]/95 backdrop-blur-md border-t border-[#EAE9E3] dark:border-[#2A302C] px-2 pt-2 pb-2 pb-safe">
        <div className="grid grid-cols-4 gap-1">
          {([
            { id: 'home', label: t.home, Icon: Home, badge: requests.length },
            { id: 'shop', label: t.shop, Icon: ShoppingBag, badge: unboughtItems.length },
            { id: 'money', label: t.money, Icon: Wallet, badge: incomingPendingPayments.length },
            { id: 'chores', label: t.chores, Icon: CheckCircle2, badge: myChoresDue },
          ] as const).map(({ id, label, Icon, badge }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                onClick={() => setActiveTab(id)}
                className={`flex flex-col items-center py-1.5 rounded-2xl ${
                  active ? 'text-[#30483D] dark:text-[#8FA995] bg-[#EDF1EC]/70 dark:bg-[#212A24]/70' : 'text-[#858A84]'
                }`}
              >
                <div className="relative">
                  <Icon className="w-5 h-5" />
                  {badge > 0 && (
                    <span className="absolute -top-1 -right-2 min-w-[15px] h-[15px] px-1 rounded-full bg-[#30483D] text-white text-[9px] font-bold flex items-center justify-center">
                      {badge}
                    </span>
                  )}
                </div>
                <span className="text-[10.5px] font-medium mt-0.5">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modals */}
      {modal && (
        <ModalShell title={modal === 'feedback' ? t.feedback : modalTitle(modal)} onClose={() => setModal(null)}>
          {modal === 'feedback' && (
            <FeedbackPanel
              supabase={supabase}
              houseId={houseId}
              userId={userId}
              lang={lang}
              isAdmin={members.some((m) => m.id === userId && m.role === 'admin')}
              members={members}
              t={t}
              showToast={showToast}
            />
          )}
          {modal === 'newNotice' && (
            <NewNoticeForm
              onSubmit={async (payload) => {
                await supabase.from('notices').insert({
                  house_id: houseId,
                  author_id: userId,
                  ...payload,
                });
                setModal(null);
                await notifyHouse(members.map((m) => m.id), 'notice', `${me?.display_name ?? 'Roommate'}: ${payload.title}`, payload.type);
                showToast('Posted to board');
                await loadAll();
              }}
            />
          )}
          {modal === 'splitCart' && (
            <SplitCartForm
              items={boughtItems}
              members={members}
              currency={currency}
              onSubmit={async (title, amount, memberIds) => {
                const share = Math.round((amount / memberIds.length) * 100) / 100;
                const { data: exp } = await supabase
                  .from('expenses')
                  .insert({
                    house_id: houseId,
                    title,
                    amount,
                    paid_by: userId,
                    split_type: 'equal',
                    category: 'Groceries',
                    expense_date: today,
                  })
                  .select()
                  .single();
                if (exp) {
                  await supabase.from('expense_splits').insert(
                    memberIds.map((uid, i) => ({
                      expense_id: exp.id,
                      user_id: uid,
                      owed_amount: i === memberIds.length - 1 ? Math.round((amount - share * (memberIds.length - 1)) * 100) / 100 : share,
                    }))
                  );
                  await supabase.from('shopping_items').delete().in('id', boughtItems.map((i) => i.id));
                }
                setModal(null);
                setActiveTab('money');
                showToast(`Logged ${fmtMoney(amount, currency)}`);
                await loadAll();
              }}
            />
          )}
          {modal === 'addExpense' && (
            <AddExpenseForm
              members={members}
              currentUserId={userId}
              currency={currency}
              onSubmit={async (title, amount, paidBy, splitType, date, splits, receiptFile) => {
                let receiptPath: string | null = null;
                if (receiptFile) {
                  const safeName = receiptFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
                  const path = `${houseId}/${Date.now()}-${safeName}`;
                  const { error: upErr } = await supabase.storage.from('receipts').upload(path, receiptFile);
                  if (!upErr) receiptPath = path;
                  else showToast('Receipt upload skipped: ' + upErr.message);
                }
                const { error } = await supabase.rpc('create_expense_with_splits', {
                  p_house_id: houseId,
                  p_title: title,
                  p_amount: amount,
                  p_paid_by: paidBy,
                  p_split_type: splitType,
                  p_category: 'Shared',
                  p_expense_date: date,
                  p_splits: splits,
                  p_receipt_url: receiptPath,
                });
                if (error) { showToast(error.message); return; }
                setModal(null);
                showToast('Expense saved');
                await loadAll();
              }}
            />
          )}
          {modal === 'addBill' && (
            <AddBillForm
              members={members}
              currentUserId={userId}
              currency={currency}
              onSubmit={async (title, amount, dueDay, defaultPayerId) => {
                await supabase.from('recurring_bills').insert({
                  house_id: houseId,
                  title,
                  amount,
                  due_day: dueDay,
                  default_payer_id: defaultPayerId,
                  is_active: true,
                });
                setModal(null);
                showToast('Recurring bill added');
                await loadAll();
              }}
            />
          )}
          {modal === 'settleUp' && (
            <div className="space-y-2.5">
              {simplified.length === 0 ? (
                <p className="text-center py-4 text-[13.5px] text-[#858A84]">{tr("allSettledBang")}</p>
              ) : (
                simplified.map((tx, idx) => {
                  const from = memberMap.get(tx.fromUser);
                  const to = memberMap.get(tx.toUser);
                  return (
                    <div key={idx} className="p-3.5 rounded-2xl bg-[#F7F6F2] dark:bg-[#222723] space-y-2">
                      <div className="flex justify-between text-[13.5px]">
                        <span className="font-medium">{from?.display_name} {isRtl ? '←' : '→'} {to?.display_name}</span>
                        <span className="font-bold">{fmtMoney(tx.amount, currency)}</span>
                      </div>
                      <div className="flex justify-between items-center gap-2">
                        <button
                          onClick={async () => {
                            if (to?.payment_handle) {
                              await copyToClipboard(to.payment_handle);
                              showToast('Payment handle copied');
                            }
                          }}
                          className="text-[11.5px] px-2.5 py-1 rounded-lg bg-white dark:bg-[#1A1E1B] border border-[#EAE9E3] truncate"
                        >
                          {to?.payment_handle || 'No handle saved'}
                        </button>
                        <button
                          onClick={async () => {
                            await supabase.from('settlements').insert({
                              house_id: houseId,
                              from_user: tx.fromUser,
                              to_user: tx.toUser,
                              amount: tx.amount,
                              status: 'pending',
                            });
                            setModal(null);
                            await notifyHouse([tx.toUser], 'payment', `${me?.display_name ?? 'Roommate'} paid ${fmtMoney(tx.amount, currency)}`, 'Open Money to confirm you received it.');
                            showToast(`Sent for ${to?.display_name ?? 'recipient'} to confirm receipt`);
                            await loadAll();
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[#30483D] text-white text-[12px] font-semibold"
                        >
                          {t.iPaid}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
          {modal === 'addChore' && (
            <AddChoreForm
              members={members}
              onSubmit={async (title, frequency, rotationOrder) => {
                await supabase.from('chores').insert({
                  house_id: houseId,
                  title,
                  frequency,
                  rotation_order: rotationOrder,
                  current_turn_index: 0,
                  next_due_date: today,
                });
                setModal(null);
                showToast('Chore added');
                await loadAll();
              }}
            />
          )}
          {modal === 'swapChore' && swapChoreId && (() => {
            const c = chores.find((x) => x.id === swapChoreId);
            if (!c) return null;
            return (
              <div className="space-y-2">
                {c.rotation_order.map((id, idx) => {
                  const m = memberMap.get(id);
                  const current = idx === c.current_turn_index % c.rotation_order.length;
                  return (
                    <button
                      key={id}
                      disabled={current}
                      onClick={async () => {
                        await supabase.from('chores').update({ current_turn_index: idx }).eq('id', c.id);
                        setModal(null);
                        showToast(`Swapped to ${m?.display_name}`);
                        await loadAll();
                      }}
                      className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#F7F6F2] dark:bg-[#222723] border border-[#EAE9E3] dark:border-[#2F3631] disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2"><Avatar member={m} />{m?.display_name}</span>
                      <span className="text-[12px] text-[#858A84]">{current ? 'Current' : `${t.swap} ${isRtl ? '←' : '→'}`}</span>
                    </button>
                  );
                })}
              </div>
            );
          })()}
          {modal === 'timeline' && (
            <div className="space-y-3">
              <input value={timelineQuery} onChange={(e) => setTimelineQuery(e.target.value)} placeholder={tr('searchMemory')} className="w-full px-3 py-2 rounded-xl bg-[#F7F6F2] dark:bg-[#222723] border border-[#EAE9E3] text-[13px] outline-none" />
              <div className="divide-y divide-[#EFECE6] dark:divide-[#262C27]">
                {[
                  ...notices.map((n) => ({ d: n.created_at.slice(0, 10), text: `Notice: ${n.title}`, who: memberMap.get(n.author_id)?.display_name ?? '' })),
                  ...expenses.map((e) => ({ d: e.expense_date, text: `Expense: ${e.title} (${fmtMoney(e.amount, currency)})`, who: memberMap.get(e.paid_by)?.display_name ?? '' })),
                  ...settlements.map((s) => ({ d: s.settled_at.slice(0, 10), text: `Payment: ${fmtMoney(s.amount, currency)} (${s.status})`, who: `${memberMap.get(s.from_user)?.display_name ?? ''} ${isRtl ? '←' : '→'} ${memberMap.get(s.to_user)?.display_name ?? ''}` })),
                  ...choreLogs.map((l) => ({ d: l.completed_at.slice(0, 10), text: `Completed: ${chores.find((c) => c.id === l.chore_id)?.title ?? 'Chore'}`, who: memberMap.get(l.completed_by)?.display_name ?? '' })),
                ]
                  .filter((row) => !timelineQuery.trim() || `${row.text} ${row.who}`.toLowerCase().includes(timelineQuery.toLowerCase()))
                  .sort((x, y) => y.d.localeCompare(x.d))
                  .slice(0, 30)
                  .map((row, idx) => (
                    <div key={idx} className="py-2 flex justify-between gap-2 text-[12.5px]">
                      <div>
                        <p className="font-medium">{row.text}</p>
                        <p className="text-[11px] text-[#858A84]">{row.who}</p>
                      </div>
                      <span className="text-[11px] text-[#858A84] shrink-0">{row.d}</span>
                    </div>
                  ))}
              </div>
            </div>
          )}
          {modal === 'disputeExpense' && disputeExpId && (
            <form
              className="space-y-3"
              onSubmit={async (e) => {
                e.preventDefault();
                await supabase.from('expenses').update({ is_disputed: true, dispute_note: disputeText.trim() || 'Double-check this split please', disputed_by: userId }).eq('id', disputeExpId);
                const exp = expenses.find((x) => x.id === disputeExpId);
                if (exp) await notifyHouse([exp.paid_by], 'dispute', `Question about: ${exp.title}`, disputeText.trim() || 'A roommate flagged this expense.');
                setModal(null);
                showToast('Expense flagged for review');
                await loadAll();
              }}
            >
              <p className="text-[12.5px] text-[#858A84]">{tr('politeNote')}</p>
              <textarea required rows={3} value={disputeText} onChange={(e) => setDisputeText(e.target.value)} placeholder={tr('disputeExample')} className="w-full px-3 py-2 rounded-xl bg-[#F7F6F2] dark:bg-[#222723] border border-[#EAE9E3] text-[13.5px]" />
              <button type="submit" className="w-full py-2.5 rounded-xl bg-[#30483D] text-white font-semibold">{tr('sendQuestion')}</button>
            </form>
          )}
          {modal === 'addTask' && (
            <AddOneOffTaskForm
              members={members}
              onSubmit={async (title, ownerId, dueDate) => {
                await supabase.from('one_off_tasks').insert({ house_id: houseId, title, owner_id: ownerId || null, due_date: dueDate || null });
                setModal(null);
                showToast('Task added');
                await loadAll();
              }}
            />
          )}
          {modal === 'moveChecklist' && (
            <div className="space-y-3 text-[13px]">
              <p className="text-[#858A84]">{tr('moveOutIntro')}</p>
              <div className="space-y-2">
                <div className="p-3 rounded-xl bg-[#F7F6F2] dark:bg-[#222723] flex justify-between">
                  <span>{tr('openTransfers')}</span>
                  <span className="font-semibold">{simplified.length}</span>
                </div>
                <div className="p-3 rounded-xl bg-[#F7F6F2] dark:bg-[#222723] flex justify-between">
                  <span>{tr('pendingApprovals')}</span>
                  <span className="font-semibold">{settlements.filter((s) => s.status === 'pending').length}</span>
                </div>
                <div className="p-3 rounded-xl bg-[#F7F6F2] dark:bg-[#222723] flex justify-between">
                  <span>{tr('activeChores')}</span>
                  <span className="font-semibold">{chores.length}</span>
                </div>
              </div>
              {me?.role === 'admin' && members.filter((m) => m.id !== userId).length > 0 && (
                <div className="p-3 rounded-xl bg-[#F7F6F2] dark:bg-[#222723] space-y-2">
                  <p className="text-[12px] font-semibold">{tr('transferAdmin')}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {members.filter((m) => m.id !== userId).map((m) => (
                      <button
                        key={m.id}
                        onClick={async () => {
                          const { error } = await supabase.rpc('transfer_house_admin', { p_house_id: houseId, p_new_admin: m.id });
                          if (error) { showToast(error.message); return; }
                          showToast(`${m.display_name} is now house admin`);
                          await loadAll();
                        }}
                        className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#1A1E1B] border border-[#EAE9E3] text-[12px] font-medium"
                      >
                        Make {m.display_name} Admin
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <button onClick={exportCSV} className="w-full py-2.5 rounded-xl bg-[#30483D] text-white font-semibold">{tr('exportMoveOut')}</button>
              <button
                onClick={async () => {
                  const { error } = await supabase.from('house_members').delete().eq('house_id', houseId).eq('user_id', userId);
                  if (error) { showToast(error.message); return; }
                  showToast('You left the house. History stays intact.');
                  window.location.reload();
                }}
                className="w-full py-2.5 rounded-xl border border-rose-200 text-rose-600 text-[13px] font-semibold"
              >
                Leave House (Keep History)
              </button>
            </div>
          )}
          {modal === 'notifications' && (
            <div className="space-y-3">
              {typeof window !== 'undefined' && 'Notification' in window && notifPerm !== 'granted' && (
                <div className="p-3.5 rounded-2xl bg-[#EDF1EC] dark:bg-[#212A24] border border-[#D3DDD2] dark:border-[#314036] flex items-center justify-between gap-2">
                  <div className="text-[12.5px]">
                    <p className="font-semibold text-[#28312D] dark:text-[#A8B7A6]">{tr('phoneAlerts')}</p>
                    <p className="text-[11px] text-[#5C6B61] dark:text-[#8FA995]">{tr('alertDetails')}</p>
                  </div>
                  <button
                    onClick={async () => {
                      const res = await Notification.requestPermission();
                      setNotifPerm(res);
                      showToast(res === 'granted' ? 'Alerts enabled!' : 'Notifications blocked in browser settings');
                    }}
                    className="shrink-0 px-3 py-1.5 rounded-xl bg-[#30483D] text-white text-[12px] font-semibold"
                  >
                    Enable
                  </button>
                </div>
              )}
              {notifications.length === 0 ? (
                <p className="text-center py-6 text-[13px] text-[#858A84]">{tr('caughtUpDetails')}</p>
              ) : (
                <>
                  {lastSynced && (
                    <p className="text-[11px] text-[#858A84] text-end">Last updated {lastSynced}</p>
                  )}
                  <div className="divide-y divide-[#EFECE6] dark:divide-[#262C27]">
                    {notifications.map((n) => (
                      <div key={n.id} className="py-2.5">
                        <p className="text-[13.5px] font-semibold">{n.title}</p>
                        {n.body && <p className="text-[12px] text-[#858A84] mt-0.5">{n.body}</p>}
                        <p className="text-[10.5px] text-[#ADB5BD] mt-1">{n.created_at.slice(0, 16).replace('T', ' ')}</p>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
          {modal === 'houseCard' && (
            <div className="space-y-5">
            <HouseCardForm
              house={house}
              onSave={async (patch) => {
                await supabase.from('houses').update(patch).eq('id', houseId);
                setModal(null);
                showToast('House card saved');
                await loadAll();
              }}
              onCopy={async (val) => {
                await copyToClipboard(val);
                showToast('Copied');
              }}
            />
            <div className="pt-4 border-t border-[#EAE9E3] dark:border-[#2A302C] space-y-2.5">
              <p className="text-[12.5px] font-semibold text-[#28312D] dark:text-[#ECEDE9]">{tr('houseAgreements')}</p>
              <form
                className="flex gap-2"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!newAgreementText.trim()) return;
                  await supabase.from('house_agreements').insert({ house_id: houseId, title: newAgreementText.trim(), created_by: userId });
                  setNewAgreementText('');
                  await loadAll();
                }}
              >
                <input
                  value={newAgreementText}
                  onChange={(e) => setNewAgreementText(e.target.value)}
                  placeholder={tr('addAgreedRule')}
                  className="flex-1 px-3 py-1.5 rounded-lg bg-[#F7F6F2] dark:bg-[#222723] border border-[#EAE9E3] text-[12.5px] outline-none"
                />
                <button type="submit" className="px-3 py-1.5 rounded-lg bg-[#30483D] text-white text-[12px] font-semibold">{tr("addButton")}</button>
              </form>
              {agreements.length === 0 ? (
                <p className="text-[12px] text-[#858A84]">{tr('recordExpectations')}</p>
              ) : (
                <div className="space-y-2">
                  {agreements.map((ag) => {
                    const acked = ag.acks?.some((k) => k.user_id === userId);
                    return (
                      <div key={ag.id} className="p-2.5 rounded-xl bg-[#F7F6F2] dark:bg-[#222723] flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[12.5px] font-medium">{ag.title}</p>
                          <p className="text-[10.5px] text-[#858A84]">{ag.acks?.length ?? 0}/{members.length} agreed</p>
                        </div>
                        <button
                          disabled={acked}
                          onClick={async () => {
                            await supabase.from('agreement_acks').insert({ agreement_id: ag.id, user_id: userId });
                            showToast('Agreement acknowledged');
                            await loadAll();
                          }}
                          className={`shrink-0 text-[11px] font-semibold px-2.5 py-1 rounded-full ${acked ? 'bg-[#EDF1EC] text-[#30483D]' : 'bg-[#30483D] text-white'}`}
                        >
                          {acked ? 'Agreed' : 'Agree'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
            </div>
          )}
          {modal === 'settings' && (
            <div className="space-y-4">
              {me && (
                <ProfileEditor
                  profile={me}
                  onSave={async (patch) => {
                    await supabase.from('profiles').update(patch).eq('id', userId);
                    showToast('Profile updated');
                    await loadAll();
                  }}
                />
              )}

              <button
                type="button"
                onClick={() => setModal('feedback')}
                className="w-full rounded-2xl border border-[#DDE4DC] dark:border-[#354239] bg-[#F7F6F2] dark:bg-[#222723] px-4 py-3 text-left"
              >
                <span className="block text-[13px] font-semibold">{t.feedback}</span>
                <span className="block mt-1 text-[11.5px] text-[#858A84]">{t.feedbackDesc}</span>
              </button>

              <div className="p-3.5 rounded-2xl bg-[#F7F6F2] dark:bg-[#222723] space-y-2.5">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-[11px] text-[#858A84]">{t.inviteCode}</p>
                    <p className="text-[18px] font-bold tracking-widest">{house.invite_code}</p>
                  </div>
                  <button
                    onClick={shareInvite}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#30483D] text-white text-[12px] font-semibold"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>{t.inviteRoommate}</span>
                  </button>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11.5px] text-[#858A84]">
                    Share this link to let a roommate send a join request.
                  </p>
                  <button
                    onClick={async () => {
                      const { data, error } = await supabase.rpc('regenerate_invite_code', { p_house_id: houseId });
                      if (error) { showToast(error.message); return; }
                      showToast(`New code: ${data}`);
                      await loadAll();
                    }}
                    className="shrink-0 text-[11px] font-medium text-[#30483D] dark:text-[#8FA995] hover:underline"
                  >
                    New code
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-[11.5px] font-semibold tracking-normal text-[#858A84]">{t.roommates}</p>
                <div className="border border-[#EAE9E3] dark:border-[#2A302C] rounded-2xl divide-y divide-[#EFECE6] dark:divide-[#262C27]">
                  {members.map((m) => (
                    <div key={m.id} className="flex items-center justify-between px-3 py-2">
                      <span className="flex items-center gap-2 text-[13px] font-medium">
                        <Avatar member={m} />
                        {m.display_name}{m.id === userId ? ' (You)' : ''}
                      </span>
                      <button
                        onClick={async () => {
                          await supabase
                            .from('house_members')
                            .update({ is_away: !m.is_away })
                            .eq('house_id', houseId)
                            .eq('user_id', m.id);
                          await loadAll();
                        }}
                        className={`text-[11.5px] px-2.5 py-1 rounded-full border ${
                          m.is_away ? 'bg-amber-50 text-amber-800 border-amber-200' : 'border-[#EAE9E3] text-[#858A84]'
                        }`}
                      >
                        {m.is_away ? t.away : t.atHome}
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[11.5px] font-medium text-[#858A84]">{t.language}</label>
                <div className="grid grid-cols-4 gap-1.5">
                  {LANG_OPTIONS.map((opt) => (
                    <button
                      type="button"
                      key={opt.code}
                      onClick={() => setLang(opt.code)}
                      className={`py-2 rounded-xl text-[12px] font-medium border ${
                        lang === opt.code
                          ? 'bg-[#30483D] text-white border-[#30483D] dark:bg-[#8FA995] dark:text-[#121513] dark:border-[#8FA995]'
                          : 'bg-[#F7F6F2] dark:bg-[#222723] border-[#EAE9E3] dark:border-[#2F3631]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <select
                  value={currency}
                  onChange={async (e) => {
                    await supabase.from('houses').update({ currency: e.target.value }).eq('id', houseId);
                    await loadAll();
                  }}
                  className="px-3 py-2 rounded-xl bg-[#F7F6F2] dark:bg-[#222723] border border-[#EAE9E3] text-[13px]"
                >
                  {CURRENCIES.map((c) => <option key={c.symbol} value={c.symbol}>{c.label}</option>)}
                </select>
                <button
                  onClick={() => setDarkMode((d) => !d)}
                  className="px-3 py-2 rounded-xl bg-[#F7F6F2] dark:bg-[#222723] border border-[#EAE9E3] text-[13px] font-medium flex items-center justify-center gap-1.5"
                >
                  {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                  <span>{darkMode ? t.light : t.dark}</span>
                </button>
              </div>

              <div className="space-y-1.5">
                <label className="text-[11.5px] font-medium text-[#858A84]">Optional Monthly Budget Guardrail ({currency})</label>
                <input
                  type="number"
                  min="0"
                  step="10"
                  defaultValue={house.monthly_budget ?? ''}
                  onBlur={async (e) => {
                    const v = e.target.value ? parseFloat(e.target.value) : null;
                    await supabase.from('houses').update({ monthly_budget: v }).eq('id', houseId);
                    await loadAll();
                  }}
                  placeholder={tr("budgetExample")}
                  className="w-full px-3 py-2 rounded-xl bg-[#F7F6F2] dark:bg-[#222723] border border-[#EAE9E3] text-[13px]"
                />
              </div>
              <button
                onClick={() => setModal('moveChecklist')}
                className="w-full py-2.5 rounded-xl border border-[#EAE9E3] dark:border-[#2F3631] text-[13px] font-medium"
              >
                {t.moveChecklist}
              </button>
              <button
                onClick={onSignOut}
                className="w-full py-2.5 rounded-xl border border-rose-200 text-rose-600 text-[13px] font-semibold flex items-center justify-center gap-1.5"
              >
                <LogOut className="w-4 h-4" />
                <span>{t.signOut}</span>
              </button>
            </div>
          )}
        </ModalShell>
      )}

      {toast && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-[60] px-4 py-2 rounded-full bg-[#28312D] dark:bg-[#EFECE6] text-white dark:text-[#121513] text-[12.5px] font-medium shadow-lg flex items-center gap-3">
          <span>{toast}</span>
          {undoAction && (
            <button
              onClick={async () => {
                const fn = undoAction;
                setUndoAction(null);
                setToast('');
                await fn();
              }}
              className="text-[#A8B7A6] dark:text-[#30483D] font-bold underline"
            >
              Undo
            </button>
          )}
        </div>
      )}
    </div>
  );
}


function FeedbackPanel({
  supabase, houseId, userId, lang, isAdmin, members, t, showToast,
}: {
  supabase: ReturnType<typeof getSupabase>;
  houseId: string;
  userId: string;
  lang: Lang;
  isAdmin: boolean;
  members: HouseMember[];
  t: (typeof DICT)[Lang];
  showToast: (msg: string) => void;
}) {
  const [category, setCategory] = useState<'problem' | 'idea' | 'other'>('idea');
  const [rating, setRating] = useState<number>(5);
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [items, setItems] = useState<any[]>([]);
  const [loadError, setLoadError] = useState('');
  const memberNames = new Map(members.map((m) => [m.id, m.display_name]));

  useEffect(() => {
    let alive = true;
    (async () => {
      const { data, error } = await supabase
        .from('user_feedback')
        .select('id, user_id, language, category, rating, message, created_at')
        .eq('house_id', houseId)
        .order('created_at', { ascending: false })
        .limit(100);
      if (!alive) return;
      if (error) setLoadError(error.message);
      else setItems(data ?? []);
    })();
    return () => { alive = false; };
  }, [supabase, houseId]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (message.trim().length < 3) { showToast(t.feedbackRequired); return; }
    setSending(true);
    const { error } = await supabase.from('user_feedback').insert({
      house_id: houseId, user_id: userId, language: lang, category, rating, message: message.trim(),
    });
    setSending(false);
    if (error) { showToast(t.feedbackError); return; }
    setMessage('');
    showToast(t.feedbackSent);
    const { data } = await supabase.from('user_feedback')
      .select('id, user_id, language, category, rating, message, created_at')
      .eq('house_id', houseId).order('created_at', { ascending: false }).limit(100);
    setItems(data ?? []);
  };

  const categoryLabel = (v: string) => v === 'problem' ? t.feedbackBug : v === 'idea' ? t.feedbackIdea : t.feedbackOther;
  return (
    <div className="space-y-4">
      <p className="text-[12px] text-[#858A84]">{t.feedbackDesc}</p>
      <form onSubmit={submit} className="space-y-3">
        <div className="space-y-1.5">
          <label className="text-[12px] font-medium">{t.feedbackCategory}</label>
          <select value={category} onChange={(e) => setCategory(e.target.value as typeof category)} className="w-full rounded-xl border border-[#EAE9E3] dark:border-[#354239] bg-[#F7F6F2] dark:bg-[#222723] px-3 py-2.5 text-[13px]">
            <option value="idea">{t.feedbackIdea}</option>
            <option value="problem">{t.feedbackBug}</option>
            <option value="other">{t.feedbackOther}</option>
          </select>
        </div>
        <div className="space-y-1.5">
          <label className="text-[12px] font-medium">{t.feedbackRating}</label>
          <div className="flex gap-2" role="radiogroup" aria-label={t.feedbackRating}>
            {[1,2,3,4,5].map((n) => (
              <button key={n} type="button" onClick={() => setRating(n)} aria-pressed={rating === n}
                className={`w-9 h-9 rounded-full border text-[13px] ${rating === n ? 'bg-[#30483D] text-white border-[#30483D]' : 'border-[#DDE4DC] dark:border-[#354239]'}`}>{n}</button>
            ))}
          </div>
        </div>
        <div className="space-y-1.5">
          <label className="text-[12px] font-medium">{t.feedbackMessage}</label>
          <textarea required minLength={3} maxLength={5000} value={message} onChange={(e) => setMessage(e.target.value)}
            placeholder={t.feedbackPlaceholder} rows={5}
            className="w-full rounded-xl border border-[#EAE9E3] dark:border-[#354239] bg-[#F7F6F2] dark:bg-[#222723] px-3 py-2.5 text-[13px]" />
        </div>
        <button disabled={sending} type="submit" className="w-full rounded-xl bg-[#30483D] disabled:opacity-50 text-white py-3 text-[13px] font-semibold">
          {sending ? '…' : t.feedbackSend}
        </button>
      </form>
      {isAdmin && (
        <div className="border-t border-[#EAE9E3] dark:border-[#354239] pt-4 space-y-3">
          <div>
            <h3 className="text-[14px] font-semibold">{t.feedbackInbox}</h3>
            <p className="text-[11px] text-[#858A84] mt-1">{t.feedbackAdminOnly}</p>
          </div>
          {loadError && <p className="text-[11px] text-rose-600">{loadError}</p>}
          {items.length === 0 ? <p className="text-[12px] text-[#858A84]">{t.feedbackEmpty}</p> : items.map((item) => (
            <article key={item.id} className="rounded-xl border border-[#EAE9E3] dark:border-[#354239] p-3 space-y-1.5">
              <div className="flex justify-between gap-2 text-[11px] text-[#858A84]">
                <span>{t.feedbackFrom}: {memberNames.get(item.user_id) ?? item.user_id.slice(0,8)}</span>
                <span>{new Date(item.created_at).toLocaleDateString(lang === 'he' ? 'he-IL' : lang === 'fr' ? 'fr-FR' : lang === 'es' ? 'es-ES' : 'en-US')}</span>
              </div>
              <div className="text-[11px] font-medium">{categoryLabel(item.category)} · {item.rating ?? '—'}/5 · {item.language.toUpperCase()}</div>
              <p className="text-[13px] whitespace-pre-wrap break-words">{item.message}</p>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

function modalTitle(m: ModalKind): string {
  switch (m) {
    case 'newNotice': return 'Post to Hold Up Board';
    case 'houseCard': return 'House Card';
    case 'settings': return 'Settings & Roommates';
    case 'splitCart': return 'Split Bought Items';
    case 'addExpense': return 'Add Shared Expense';
    case 'settleUp': return 'Settle Up';
    case 'addChore': return 'New Rotating Chore';
    case 'addBill': return 'Add Recurring Bill';
    case 'swapChore': return 'Swap This Turn';
    case 'notifications': return 'Notifications';
    case 'timeline': return 'Household Memory';
    case 'moveChecklist': return '{t.moveChecklist}';
    case 'disputeExpense': return 'Question This Expense';
    case 'addTask': return 'One-Off Task';
    default: return '';
  }
}

function ModalShell({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px]" onClick={onClose} />
      <div className="relative w-full max-w-md max-h-[88vh] overflow-y-auto bg-white dark:bg-[#1A1E1B] rounded-t-3xl border-t border-[#EAE9E3] dark:border-[#2A302C] shadow-2xl">
        <div className="sticky top-0 z-10 bg-white/95 dark:bg-[#1A1E1B]/95 px-5 py-3.5 border-b border-[#EFECE6] dark:border-[#262C27] flex items-center justify-between">
          <h2 className="text-[16px] font-semibold">{title}</h2>
          <button onClick={onClose} className="p-1.5 rounded-full text-[#858A84]"><X className="w-[18px] h-[18px]" /></button>
        </div>
        <div className="p-5 space-y-4">{children}</div>
      </div>
    </div>
  );
}

function ChoreCard({
  chore, isMine, today, memberMap, onComplete, onSwap, onNudge, onSnooze,
}: {
  chore: Chore; isMine: boolean; today: string; memberMap: Map<string, HouseMember>;
  onComplete: () => void; onSwap: () => void; onNudge: () => void; onSnooze: () => void;
}) {
  const assignee = memberMap.get(chore.rotation_order[chore.current_turn_index % Math.max(1, chore.rotation_order.length)]);
  const isOverdue = chore.next_due_date < today;
  return (
    <div className={`bg-white dark:bg-[#1A1E1B] border ${isOverdue ? 'border-rose-200' : 'border-[#EAE9E3] dark:border-[#2A302C]'} rounded-2xl p-3.5 space-y-2.5`}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-3">
          <button onClick={onComplete} className="mt-0.5 w-6 h-6 rounded-full border-2 border-[#CED4DA] hover:border-[#30483D] shrink-0" />
          <div>
            <p className="text-[14px] font-semibold">{chore.title}</p>
            <p className={`text-[11px] ${isOverdue ? 'text-rose-600' : 'text-[#858A84]'}`}>
              {isOverdue ? `Still waiting (${chore.next_due_date.slice(5)})` : chore.next_due_date === today ? 'Open today' : `Coming up ${chore.next_due_date.slice(5)}`} · {chore.frequency}
            </p>
          </div>
        </div>
        <Avatar member={assignee} />
      </div>
      <div className="flex items-center justify-between pt-2 border-t border-[#EFECE6] dark:border-[#262C27]">
        <div className="flex gap-1">
          {chore.rotation_order.map((id, idx) => (
            <Avatar key={id} member={memberMap.get(id)} size={`w-5 h-5 text-[8px] ${idx === chore.current_turn_index % chore.rotation_order.length ? 'ring-2 ring-[#30483D]' : 'opacity-45'}`} />
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          <button onClick={onSnooze} className="text-[11px] px-2 py-1 rounded-lg bg-[#F7F6F2] dark:bg-[#222723] text-[#858A84]">
            {chore.snoozed_until && chore.snoozed_until >= today ? `Snoozed` : 'Later'}
          </button>
          <button onClick={onSwap} className="text-[11px] px-2 py-1 rounded-lg bg-[#F7F6F2] dark:bg-[#222723]">{tr('swapLabel')}</button>
          {!isMine && chore.next_due_date <= today && (
            <button onClick={onNudge} className="p-1.5 rounded-lg border border-[#EAE9E3] text-[#858A84]"><Bell className="w-3.5 h-3.5" /></button>
          )}
        </div>
      </div>
    </div>
  );
}

function NewNoticeForm({ onSubmit }: { onSubmit: (p: { type: NoticeType; title: string; body: string | null; expires_at: string | null; poll_options: { options: string[]; is_closed: boolean } | null; guest_name?: string | null; guest_start?: string | null; guest_end?: string | null }) => void }) {
  const [type, setType] = useState<NoticeType>('Heads Up');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [exp, setExp] = useState(todayISO(3));
  const [hasPoll, setHasPoll] = useState(false);
  const [opts, setOpts] = useState(['', '', '']);
  const [guestName, setGuestName] = useState('');
  const [guestStart, setGuestStart] = useState('');
  const [guestEnd, setGuestEnd] = useState('');
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        const cleanOpts = opts.map((o) => o.trim()).filter(Boolean);
        onSubmit({
          type,
          title: title.trim(),
          body: body.trim() || null,
          expires_at: exp || null,
          poll_options: hasPoll && cleanOpts.length >= 2 ? { options: cleanOpts, is_closed: false } : null,
          guest_name: type === 'Guest' && guestName.trim() ? guestName.trim() : null,
          guest_start: type === 'Guest' && guestStart ? guestStart : null,
          guest_end: type === 'Guest' && guestEnd ? guestEnd : null,
        });
      }}
    >
      <div className="flex gap-1.5 flex-wrap">
        {NOTICE_TYPES.map((t) => (
          <button type="button" key={t} onClick={() => setType(t)} className={`px-3 py-1 rounded-full text-[12px] border ${type === t ? 'bg-[#28312D] text-white' : 'border-[#EAE9E3]'}`}>{t}</button>
        ))}
      </div>
      <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder={tr('shortHeadline')} className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F6F2] dark:bg-[#222723] border border-[#EAE9E3] text-[14px]" />
      <textarea rows={2} value={body} onChange={(e) => setBody(e.target.value)} placeholder={tr('optionalDetails')} className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F6F2] dark:bg-[#222723] border border-[#EAE9E3] text-[13.5px]" />
      {type === 'Guest' && (
        <div className="space-y-2 p-3 rounded-xl bg-sky-50/70 dark:bg-sky-950/25">
          <input value={guestName} onChange={(e) => setGuestName(e.target.value)} placeholder={tr('guestNameOptional')} className="w-full px-3 py-1.5 rounded-lg bg-white dark:bg-[#1A1E1B] border border-[#EAE9E3] text-[12.5px]" />
          <div className="grid grid-cols-2 gap-2">
            <input type="date" value={guestStart} onChange={(e) => setGuestStart(e.target.value)} className="px-2 py-1.5 rounded-lg bg-white dark:bg-[#1A1E1B] border border-[#EAE9E3] text-[12px]" />
            <input type="date" value={guestEnd} onChange={(e) => setGuestEnd(e.target.value)} className="px-2 py-1.5 rounded-lg bg-white dark:bg-[#1A1E1B] border border-[#EAE9E3] text-[12px]" />
          </div>
        </div>
      )}
      <input type="date" value={exp} onChange={(e) => setExp(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-[#F7F6F2] dark:bg-[#222723] border border-[#EAE9E3] text-[13px]" />
      <label className="flex items-center gap-2 text-[13px]">
        <input type="checkbox" checked={hasPoll} onChange={(e) => setHasPoll(e.target.checked)} />
        <span>{tr('quickPoll')}</span>
      </label>
      {hasPoll && opts.map((o, i) => (
        <input key={i} value={o} onChange={(e) => setOpts((arr) => arr.map((x, j) => (j === i ? e.target.value : x)))} placeholder={`Option ${i + 1}`} className="w-full px-3 py-2 rounded-xl bg-[#F7F6F2] dark:bg-[#222723] border border-[#EAE9E3] text-[13px]" />
      ))}
      <button type="submit" className="w-full py-3 rounded-xl bg-[#30483D] text-white font-semibold">{tr('postCard')}</button>
    </form>
  );
}

function SplitCartForm({ items, members, currency, onSubmit }: { items: ShoppingItem[]; members: HouseMember[]; currency: string; onSubmit: (title: string, amount: number, memberIds: string[]) => void }) {
  const [title, setTitle] = useState(items.length <= 2 ? items.map((i) => i.name).join(', ') : `Groceries (${items.length} items)`);
  const [amount, setAmount] = useState('');
  const [selected, setSelected] = useState<string[]>(members.map((m) => m.id));
  return (
    <form className="space-y-3.5" onSubmit={(e) => { e.preventDefault(); onSubmit(title, parseFloat(amount), selected); }}>
      <p className="text-[12.5px] bg-[#F7F6F2] dark:bg-[#222723] p-3 rounded-xl">{items.map((i) => i.name).join(', ')}</p>
      <input required value={title} onChange={(e) => setTitle(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F6F2] dark:bg-[#222723] border border-[#EAE9E3] text-[14px]" />
      <input required type="number" step="0.01" min="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={`Total (${currency})`} className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F6F2] dark:bg-[#222723] border border-[#EAE9E3] text-[15px] font-semibold" />
      <div className="flex flex-wrap gap-2">
        {members.map((m) => {
          const on = selected.includes(m.id);
          return (
            <button type="button" key={m.id} onClick={() => setSelected((arr) => (on && arr.length > 1 ? arr.filter((x) => x !== m.id) : on ? arr : [...arr, m.id]))} className={`px-2.5 py-1 rounded-full text-[12px] border ${on ? 'bg-[#EDF1EC] border-[#30483D] text-[#30483D]' : 'border-[#EAE9E3] opacity-50'}`}>
              {m.display_name}
            </button>
          );
        })}
      </div>
      <button type="submit" className="w-full py-3 rounded-xl bg-[#30483D] text-white font-semibold">{tr('logClearCart')}</button>
    </form>
  );
}

function AddExpenseForm({ members, currentUserId, currency, onSubmit }: { members: HouseMember[]; currentUserId: string; currency: string; onSubmit: (t: string, a: number, p: string, st: SplitType, d: string, sp: { user_id: string; owed_amount: number }[], receiptFile: File | null) => void }) {
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [paidBy, setPaidBy] = useState(currentUserId);
  const [date, setDate] = useState(todayISO(0));
  const [splitType, setSplitType] = useState<SplitType>('equal');
  const [included, setIncluded] = useState<string[]>(members.map((m) => m.id));
  const [custom, setCustom] = useState<Record<string, string>>({});
  const [formErr, setFormErr] = useState('');
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  return (
    <form className="space-y-3" onSubmit={(e) => {
      e.preventDefault();
      setFormErr('');
      const total = parseFloat(amount);
      if (!Number.isFinite(total) || total <= 0) { setFormErr('Enter a valid amount greater than 0.'); return; }
      let splits: { user_id: string; owed_amount: number }[] = [];
      if (splitType === 'equal') {
        const share = Math.round((total / included.length) * 100) / 100;
        splits = included.map((id, i) => ({ user_id: id, owed_amount: i === included.length - 1 ? Math.round((total - share * (included.length - 1)) * 100) / 100 : share }));
      } else if (splitType === 'exact') {
        const sum = included.reduce((acc, id) => acc + (parseFloat(custom[id] || '0') || 0), 0);
        if (Math.abs(sum - total) > 0.05) { setFormErr(`Exact amounts must add up to ${fmtMoney(total, currency)} (currently ${fmtMoney(sum, currency)}).`); return; }
        splits = included.map((id) => ({ user_id: id, owed_amount: Math.round((parseFloat(custom[id] || '0') || 0) * 100) / 100 }));
      } else {
        const sum = included.reduce((acc, id) => acc + (parseFloat(custom[id] || '0') || 0), 0);
        if (Math.abs(sum - 100) > 0.5) { setFormErr(`Percentages must add up to 100% (currently ${sum.toFixed(1)}%).`); return; }
        splits = included.map((id) => ({ user_id: id, owed_amount: Math.round((total * ((parseFloat(custom[id] || '0') || 0) / 100)) * 100) / 100 }));
      }
      onSubmit(title, total, paidBy, splitType, date, splits, receiptFile);
    }}>
      <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder={tr('description')} className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F6F2] dark:bg-[#222723] border border-[#EAE9E3] text-[14px]" />
      <div className="grid grid-cols-2 gap-2">
        <input required type="number" step="0.01" min="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={`Amount (${currency})`} className="px-3 py-2 rounded-xl bg-[#F7F6F2] dark:bg-[#222723] border border-[#EAE9E3] text-[14px]" />
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="px-3 py-2 rounded-xl bg-[#F7F6F2] dark:bg-[#222723] border border-[#EAE9E3] text-[13px]" />
      </div>
      <select value={paidBy} onChange={(e) => setPaidBy(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-[#F7F6F2] dark:bg-[#222723] border border-[#EAE9E3] text-[13.5px]">
        {members.map((m) => <option key={m.id} value={m.id}>{m.display_name}</option>)}
      </select>
      <div className="grid grid-cols-3 gap-1.5">
        {(['equal', 'exact', 'percent'] as SplitType[]).map((st) => (
          <button type="button" key={st} onClick={() => setSplitType(st)} className={`py-1.5 rounded-lg text-[12px] font-medium capitalize ${splitType === st ? 'bg-[#28312D] text-white' : 'bg-[#EFECE6] dark:bg-[#222723]'}`}>{st}</button>
        ))}
      </div>
      <div className="space-y-1.5">
        {members.map((m) => {
          const on = included.includes(m.id);
          return (
            <div key={m.id} className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-[#F7F6F2] dark:bg-[#222723]">
              <button type="button" onClick={() => setIncluded((arr) => (on && arr.length > 1 ? arr.filter((x) => x !== m.id) : on ? arr : [...arr, m.id]))} className={`text-[13px] ${on ? 'font-medium' : 'opacity-40'}`}>{m.display_name}</button>
              {splitType === 'equal' ? <span className="text-[11px] text-[#30483D]">{on ? 'Split' : 'Skip'}</span> : <input type="number" step="0.01" value={custom[m.id] ?? ''} onChange={(e) => setCustom((c) => ({ ...c, [m.id]: e.target.value }))} placeholder={splitType === 'percent' ? '%' : currency} className="w-20 px-2 py-1 rounded bg-white dark:bg-[#1A1E1B] border text-[12px] text-right" />}
            </div>
          );
        })}
      </div>
      {parseFloat(amount) > 0 && included.length > 0 && splitType === 'equal' && (
        <p className="text-[11.5px] text-[#30483D] dark:text-[#8FA995] bg-[#EDF1EC] dark:bg-[#212A24] px-3 py-2 rounded-xl">
          Preview: {fmtMoney(parseFloat(amount) / included.length, currency)} each across {included.length} {included.length === 1 ? 'person' : 'people'}
        </p>
      )}
      <label className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#F7F6F2] dark:bg-[#222723] border border-[#EAE9E3] dark:border-[#2F3631] text-[12px] text-[#858A84] cursor-pointer">
        <span className="inline-flex items-center gap-1.5 truncate"><Paperclip className="w-3.5 h-3.5" />{receiptFile ? receiptFile.name : 'Optional receipt photo'}</span>
        <input type="file" accept="image/*" className="hidden" onChange={(e) => setReceiptFile(e.target.files?.[0] ?? null)} />
      </label>
      {formErr && <p className="text-[12px] text-rose-600 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 rounded-xl">{formErr}</p>}
      <button type="submit" className="w-full py-3 rounded-xl bg-[#30483D] text-white font-semibold">{tr('saveExpense')}</button>
    </form>
  );
}

function AddBillForm({ members, currentUserId, currency, onSubmit }: { members: HouseMember[]; currentUserId: string; currency: string; onSubmit: (t: string, a: number, d: number, p: string) => void }) {
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [dueDay, setDueDay] = useState('1');
  const [payer, setPayer] = useState(currentUserId);
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); onSubmit(title, parseFloat(amount), parseInt(dueDay, 10), payer); }}>
      <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder={tr('billExample')} className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F6F2] dark:bg-[#222723] border border-[#EAE9E3] text-[14px]" />
      <div className="grid grid-cols-2 gap-2">
        <input required type="number" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={`Amount (${currency})`} className="px-3 py-2 rounded-xl bg-[#F7F6F2] dark:bg-[#222723] border border-[#EAE9E3] text-[14px]" />
        <input required type="number" min={1} max={31} value={dueDay} onChange={(e) => setDueDay(e.target.value)} placeholder={tr('dueDayRange')} className="px-3 py-2 rounded-xl bg-[#F7F6F2] dark:bg-[#222723] border border-[#EAE9E3] text-[14px]" />
      </div>
      <select value={payer} onChange={(e) => setPayer(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-[#F7F6F2] dark:bg-[#222723] border border-[#EAE9E3] text-[13.5px]">
        {members.map((m) => <option key={m.id} value={m.id}>Default payer: {m.display_name}</option>)}
      </select>
      <button type="submit" className="w-full py-3 rounded-xl bg-[#30483D] text-white font-semibold">{tr('saveRecurringBill')}</button>
    </form>
  );
}

function AddChoreForm({ members, onSubmit }: { members: HouseMember[]; onSubmit: (t: string, f: ChoreFrequency, r: string[]) => void }) {
  const [title, setTitle] = useState('');
  const [freq, setFreq] = useState<ChoreFrequency>('Weekly');
  const [order, setOrder] = useState<string[]>(members.map((m) => m.id));
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); onSubmit(title, freq, order); }}>
      <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder={tr('choreExample')} className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F6F2] dark:bg-[#222723] border border-[#EAE9E3] text-[14px]" />
      <select value={freq} onChange={(e) => setFreq(e.target.value as ChoreFrequency)} className="w-full px-3 py-2 rounded-xl bg-[#F7F6F2] dark:bg-[#222723] border border-[#EAE9E3] text-[13.5px]">
        {Object.keys(FREQ_DAYS).map((f) => <option key={f}>{f}</option>)}
      </select>
      <div className="flex flex-wrap gap-2">
        {members.map((m) => {
          const on = order.includes(m.id);
          return (
            <button type="button" key={m.id} onClick={() => setOrder((arr) => (on && arr.length > 1 ? arr.filter((x) => x !== m.id) : on ? arr : [...arr, m.id]))} className={`px-2.5 py-1 rounded-full text-[12px] border ${on ? 'bg-[#EDF1EC] border-[#30483D] text-[#30483D]' : 'border-[#EAE9E3] opacity-50'}`}>
              {m.display_name}
            </button>
          );
        })}
      </div>
      <button type="submit" className="w-full py-3 rounded-xl bg-[#30483D] text-white font-semibold">{tr('createChore')}</button>
    </form>
  );
}

function HouseCardForm({ house, onSave, onCopy }: { house: House; onSave: (p: Partial<House>) => void; onCopy: (v: string) => void }) {
  const [wifiName, setWifiName] = useState(house.wifi_name ?? '');
  const [wifiPass, setWifiPass] = useState(house.wifi_pass ?? '');
  const [address, setAddress] = useState(house.address ?? '');
  const [landlord, setLandlord] = useState(house.landlord_info ?? '');
  const [trash, setTrash] = useState(house.trash_days ?? '');
  const [quiet, setQuiet] = useState(house.quiet_hours ?? '');
  const [rules, setRules] = useState((house.house_rules ?? []).join('\n'));
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); onSave({ wifi_name: wifiName, wifi_pass: wifiPass, address, landlord_info: landlord, trash_days: trash, quiet_hours: quiet, house_rules: rules.split('\n').map((s) => s.trim()).filter(Boolean) }); }}>
      <div className="flex gap-2">
        <input value={wifiName} onChange={(e) => setWifiName(e.target.value)} placeholder={tr('wifiName')} className="flex-1 px-3 py-2 rounded-xl bg-[#F7F6F2] dark:bg-[#222723] border border-[#EAE9E3] text-[13px]" />
        {wifiName && <button type="button" onClick={() => onCopy(wifiName)} className="px-3 rounded-xl border border-[#EAE9E3] text-[12px]">{tr('copy')}</button>}
      </div>
      <div className="flex gap-2">
        <input value={wifiPass} onChange={(e) => setWifiPass(e.target.value)} placeholder={tr('wifiPassword')} className="flex-1 px-3 py-2 rounded-xl bg-[#F7F6F2] dark:bg-[#222723] border border-[#EAE9E3] text-[13px]" />
        {wifiPass && <button type="button" onClick={() => onCopy(wifiPass)} className="px-3 rounded-xl bg-[#30483D] text-white text-[12px]">{tr('copy')}</button>}
      </div>
      <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder={tr('apartmentAddress')} className="w-full px-3 py-2 rounded-xl bg-[#F7F6F2] dark:bg-[#222723] border border-[#EAE9E3] text-[13px]" />
      <input value={landlord} onChange={(e) => setLandlord(e.target.value)} placeholder={tr('landlordContact')} className="w-full px-3 py-2 rounded-xl bg-[#F7F6F2] dark:bg-[#222723] border border-[#EAE9E3] text-[13px]" />
      <input value={trash} onChange={(e) => setTrash(e.target.value)} placeholder={tr('trashDays')} className="w-full px-3 py-2 rounded-xl bg-[#F7F6F2] dark:bg-[#222723] border border-[#EAE9E3] text-[13px]" />
      <input value={quiet} onChange={(e) => setQuiet(e.target.value)} placeholder={tr('quietHours')} className="w-full px-3 py-2 rounded-xl bg-[#F7F6F2] dark:bg-[#222723] border border-[#EAE9E3] text-[13px]" />
      <textarea rows={3} value={rules} onChange={(e) => setRules(e.target.value)} placeholder={tr('houseRules')} className="w-full px-3 py-2 rounded-xl bg-[#F7F6F2] dark:bg-[#222723] border border-[#EAE9E3] text-[13px]" />
      <button type="submit" className="w-full py-2.5 rounded-xl bg-[#30483D] text-white font-semibold">{tr('saveHouseCard')}</button>
    </form>
  );
}

function ProfileEditor({ profile, onSave }: { profile: HouseMember; onSave: (p: Partial<Profile>) => void }) {
  const [name, setName] = useState(profile.display_name);
  const [handle, setHandle] = useState(profile.payment_handle ?? '');
  const [color, setColor] = useState(profile.avatar_color);
  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-3">
        <Avatar member={{ display_name: name, avatar_color: color }} size="w-10 h-10 text-[13px]" />
        <div className="flex-1 space-y-1.5">
          <input value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3 py-1.5 rounded-lg bg-[#F7F6F2] dark:bg-[#222723] border border-[#EAE9E3] text-[13.5px]" />
          <input value={handle} onChange={(e) => setHandle(e.target.value)} placeholder={tr('paymentHandle')} className="w-full px-3 py-1.5 rounded-lg bg-[#F7F6F2] dark:bg-[#222723] border border-[#EAE9E3] text-[12px]" />
        </div>
      </div>
      <div className="flex items-center justify-between">
        <div className="flex gap-1.5">
          {AVATAR_COLORS.map((c) => (
            <button type="button" key={c} onClick={() => setColor(c)} className={`w-6 h-6 rounded-full ${color === c ? 'ring-2 ring-offset-2 ring-[#28312D]' : ''}`} style={{ background: c }} />
          ))}
        </div>
        <button onClick={() => onSave({ display_name: name.trim() || profile.display_name, payment_handle: handle.trim() || null, avatar_color: color })} className="text-[12px] font-semibold text-[#30483D]">{tr('saveProfile')}</button>
      </div>
    </div>
  );
}

function AddOneOffTaskForm({ members, onSubmit }: { members: HouseMember[]; onSubmit: (t: string, ownerId: string, dueDate: string) => void }) {
  const [title, setTitle] = useState('');
  const [ownerId, setOwnerId] = useState('');
  const [dueDate, setDueDate] = useState('');
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); onSubmit(title.trim(), ownerId, dueDate); }}>
      <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder={tr('taskExample')} className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F6F2] dark:bg-[#222723] border border-[#EAE9E3] text-[14px]" />
      <select value={ownerId} onChange={(e) => setOwnerId(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-[#F7F6F2] dark:bg-[#222723] border border-[#EAE9E3] text-[13.5px]">
        <option value="">{tr('unassigned')}</option>
        {members.map((m) => <option key={m.id} value={m.id}>{m.display_name}</option>)}
      </select>
      <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-[#F7F6F2] dark:bg-[#222723] border border-[#EAE9E3] text-[13px]" />
      <button type="submit" className="w-full py-3 rounded-xl bg-[#30483D] text-white font-semibold">{tr('addTaskButton')}</button>
    </form>
  );
}

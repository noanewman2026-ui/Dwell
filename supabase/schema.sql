-- Dwell — Full Production Schema (Idempotent: safe to re-run in Supabase SQL Editor)
-- Supports real Auth, Houses, Invite Codes, Roommate Join Requests, and all 4 tabs.

create extension if not exists "pgcrypto";

-- 1. Profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null,
  email text,
  avatar_color text not null default '#2F6F5E',
  payment_handle text,
  created_at timestamptz not null default now()
);

-- Add email column if table already existed from v1
alter table public.profiles add column if not exists email text;

-- 2. Houses
create table if not exists public.houses (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  invite_code text unique not null,
  currency text not null default '$',
  plan text not null default 'free' check (plan in ('free', 'pro')),
  wifi_name text,
  wifi_pass text,
  address text,
  landlord_info text,
  maintenance_info text,
  trash_days text,
  quiet_hours text,
  house_rules text[] not null default '{}',
  created_at timestamptz not null default now()
);

alter table public.houses add column if not exists address text;
alter table public.houses add column if not exists maintenance_info text;
alter table public.houses add column if not exists trash_days text;
alter table public.houses add column if not exists quiet_hours text;

-- 3. House Members
create table if not exists public.house_members (
  house_id uuid not null references public.houses(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('admin', 'member')),
  is_away boolean not null default false,
  joined_at timestamptz not null default now(),
  primary key (house_id, user_id)
);

-- 4. Roommate Join Requests (NEW)
create table if not exists public.house_requests (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references public.houses(id) on delete cascade,
  requester_id uuid not null references public.profiles(id) on delete cascade,
  message text,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  unique (house_id, requester_id)
);

-- 5. Notices ("Hold Up" Board)
create table if not exists public.notices (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references public.houses(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  type text not null check (type in ('Heads Up', 'Guest', 'Maintenance', 'Decision')),
  title text not null,
  body text,
  poll_options jsonb,
  expires_at date,
  is_archived boolean not null default false,
  created_at timestamptz not null default now()
);

-- 6. Notice Reactions (Acks + Poll Votes)
create table if not exists public.notice_reactions (
  notice_id uuid not null references public.notices(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  reaction_type text not null check (reaction_type in ('ack', 'poll_vote')),
  poll_choice_index int,
  primary key (notice_id, user_id, reaction_type)
);

-- 7. Shopping Items
create table if not exists public.shopping_items (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references public.houses(id) on delete cascade,
  name text not null,
  note text,
  category text not null default 'Other' check (category in ('Produce', 'Pantry', 'Household', 'Other')),
  is_shared boolean not null default true,
  is_bought boolean not null default false,
  added_by uuid references public.profiles(id) on delete set null,
  is_staple boolean not null default false,
  updated_at timestamptz not null default now()
);

-- 8. Expenses
create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references public.houses(id) on delete cascade,
  title text not null,
  amount numeric(12,2) not null check (amount > 0),
  paid_by uuid not null references public.profiles(id),
  split_type text not null check (split_type in ('equal', 'exact', 'percent')),
  category text not null default 'Shared',
  expense_date date not null default current_date,
  created_at timestamptz not null default now()
);

-- 9. Expense Splits
create table if not exists public.expense_splits (
  expense_id uuid not null references public.expenses(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  owed_amount numeric(12,2) not null check (owed_amount >= 0),
  primary key (expense_id, user_id)
);

-- 10. Recurring Bills
create table if not exists public.recurring_bills (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references public.houses(id) on delete cascade,
  title text not null,
  amount numeric(12,2) not null check (amount > 0),
  due_day int not null check (due_day between 1 and 31),
  default_payer_id uuid references public.profiles(id) on delete set null,
  last_logged_month text,
  is_active boolean not null default true
);

alter table public.recurring_bills add column if not exists last_logged_month text;

-- 11. Settlements
create table if not exists public.settlements (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references public.houses(id) on delete cascade,
  from_user uuid not null references public.profiles(id),
  to_user uuid not null references public.profiles(id),
  amount numeric(12,2) not null check (amount > 0),
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'declined')),
  settled_at timestamptz not null default now()
);

alter table public.settlements add column if not exists status text not null default 'confirmed' check (status in ('pending', 'confirmed', 'declined'));

-- 12. Chores
create table if not exists public.chores (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references public.houses(id) on delete cascade,
  title text not null,
  frequency text not null check (frequency in ('Daily', 'Weekly', 'Bi-weekly', 'Monthly', 'As Needed')),
  rotation_order uuid[] not null default '{}',
  current_turn_index int not null default 0,
  next_due_date date not null default current_date,
  last_completed_at timestamptz,
  last_completed_by uuid references public.profiles(id) on delete set null,
  last_nudged_date date
);

alter table public.chores add column if not exists last_nudged_date date;

-- 13. Chore Logs
create table if not exists public.chore_logs (
  id uuid primary key default gen_random_uuid(),
  chore_id uuid not null references public.chores(id) on delete cascade,
  completed_by uuid not null references public.profiles(id),
  completed_at timestamptz not null default now()
);

-- === HELPER FUNCTIONS (SECURITY DEFINER) ===

create or replace function public.is_house_member(target_house_id uuid)
returns boolean language sql security definer stable as $$
  select exists (
    select 1 from public.house_members
    where house_id = target_house_id and user_id = auth.uid()
  );
$$;

-- Create a new house and add the caller as admin in one atomic step
create or replace function public.create_house_with_member(p_name text, p_currency text default '$')
returns public.houses language plpgsql security definer as $$
declare
  v_code text;
  v_house public.houses;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  v_code := upper(substr(encode(gen_random_bytes(4), 'hex'), 1, 6));
  insert into public.houses (name, invite_code, currency)
  values (trim(p_name), v_code, coalesce(p_currency, '$'))
  returning * into v_house;

  insert into public.house_members (house_id, user_id, role)
  values (v_house.id, auth.uid(), 'admin')
  on conflict do nothing;

  return v_house;
end;
$$;

-- Safe lookup of a house by 6-char invite code (returns minimal info for join request)
create or replace function public.request_to_join_house(p_invite_code text, p_message text default null)
returns jsonb language plpgsql security definer as $$
declare
  v_house public.houses;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  select * into v_house
  from public.houses
  where upper(invite_code) = upper(trim(p_invite_code))
  limit 1;

  if v_house.id is null then
    return jsonb_build_object('ok', false, 'error', 'No house found with that invite code.');
  end if;

  if exists (select 1 from public.house_members where house_id = v_house.id and user_id = auth.uid()) then
    return jsonb_build_object('ok', true, 'already_member', true, 'house_name', v_house.name);
  end if;

  insert into public.house_requests (house_id, requester_id, message, status)
  values (v_house.id, auth.uid(), p_message, 'pending')
  on conflict (house_id, requester_id)
  do update set status = 'pending', message = coalesce(excluded.message, public.house_requests.message), created_at = now();

  return jsonb_build_object('ok', true, 'house_id', v_house.id, 'house_name', v_house.name);
end;
$$;

-- Accept or decline a roommate request (only members of that house can respond)
create or replace function public.respond_to_house_request(p_request_id uuid, p_accept boolean)
returns jsonb language plpgsql security definer as $$
declare
  v_req public.house_requests;
begin
  select * into v_req from public.house_requests where id = p_request_id;
  if v_req.id is null then
    return jsonb_build_object('ok', false, 'error', 'Request not found.');
  end if;

  if not public.is_house_member(v_req.house_id) then
    raise exception 'Not authorized';
  end if;

  if p_accept then
    update public.house_requests set status = 'accepted' where id = p_request_id;
    insert into public.house_members (house_id, user_id, role)
    values (v_req.house_id, v_req.requester_id, 'member')
    on conflict do nothing;
  else
    update public.house_requests set status = 'declined' where id = p_request_id;
  end if;

  return jsonb_build_object('ok', true, 'status', case when p_accept then 'accepted' else 'declined' end);
end;
$$;


-- Only the recipient (to_user) can confirm or decline a settlement payment
create or replace function public.respond_to_settlement(p_settlement_id uuid, p_confirm boolean)
returns jsonb language plpgsql security definer as $$
declare
  v_st public.settlements;
begin
  select * into v_st from public.settlements where id = p_settlement_id;
  if v_st.id is null then
    return jsonb_build_object('ok', false, 'error', 'Payment record not found.');
  end if;

  if v_st.to_user <> auth.uid() then
    raise exception 'Only the person receiving the money can confirm this payment.';
  end if;

  if v_st.status <> 'pending' then
    return jsonb_build_object('ok', false, 'error', 'This payment has already been handled.');
  end if;

  update public.settlements
  set status = case when p_confirm then 'confirmed' else 'declined' end
  where id = p_settlement_id;

  return jsonb_build_object('ok', true, 'status', case when p_confirm then 'confirmed' else 'declined' end);
end;
$$;

-- === AUTO-CREATE PROFILE ON SIGN UP ===
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer as $$
begin
  insert into public.profiles (id, display_name, email)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data->>'display_name'), ''), split_part(new.email, '@', 1)),
    new.email
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- === ENABLE RLS ON ALL TABLES ===
alter table public.profiles enable row level security;
alter table public.houses enable row level security;
alter table public.house_members enable row level security;
alter table public.house_requests enable row level security;
alter table public.notices enable row level security;
alter table public.notice_reactions enable row level security;
alter table public.shopping_items enable row level security;
alter table public.expenses enable row level security;
alter table public.expense_splits enable row level security;
alter table public.recurring_bills enable row level security;
alter table public.settlements enable row level security;
alter table public.chores enable row level security;
alter table public.chore_logs enable row level security;

-- === POLICIES (Drop & recreate so re-running is safe) ===
drop policy if exists "Profiles: read own or housemates" on public.profiles;
drop policy if exists "Profiles: insert own" on public.profiles;
drop policy if exists "Profiles: update own" on public.profiles;
create policy "Profiles: read own or housemates" on public.profiles
  for select using (
    id = auth.uid()
    or exists (
      select 1 from public.house_members hm1
      join public.house_members hm2 on hm1.house_id = hm2.house_id
      where hm1.user_id = auth.uid() and hm2.user_id = profiles.id
    )
    or exists (
      select 1 from public.house_requests hr
      where hr.requester_id = profiles.id and public.is_house_member(hr.house_id)
    )
  );
create policy "Profiles: insert own" on public.profiles for insert with check (id = auth.uid());
create policy "Profiles: update own" on public.profiles for update using (id = auth.uid());

drop policy if exists "Houses: member access" on public.houses;
create policy "Houses: member access" on public.houses for all using (public.is_house_member(id));

drop policy if exists "House Members: member access" on public.house_members;
create policy "House Members: member access" on public.house_members for all using (public.is_house_member(house_id));

drop policy if exists "House Requests: requester or member" on public.house_requests;
create policy "House Requests: requester or member" on public.house_requests
  for select using (requester_id = auth.uid() or public.is_house_member(house_id));
drop policy if exists "House Requests: insert own" on public.house_requests;
create policy "House Requests: insert own" on public.house_requests
  for insert with check (requester_id = auth.uid());
drop policy if exists "House Requests: member update" on public.house_requests;
create policy "House Requests: member update" on public.house_requests
  for update using (public.is_house_member(house_id));

drop policy if exists "Notices: member access" on public.notices;
create policy "Notices: member access" on public.notices for all using (public.is_house_member(house_id));

drop policy if exists "Notice Reactions: member access" on public.notice_reactions;
create policy "Notice Reactions: member access" on public.notice_reactions
  for all using (exists (select 1 from public.notices n where n.id = notice_id and public.is_house_member(n.house_id)));

drop policy if exists "Shopping: member access" on public.shopping_items;
create policy "Shopping: member access" on public.shopping_items for all using (public.is_house_member(house_id));

drop policy if exists "Expenses: member access" on public.expenses;
create policy "Expenses: member access" on public.expenses for all using (public.is_house_member(house_id));

drop policy if exists "Expense Splits: member access" on public.expense_splits;
create policy "Expense Splits: member access" on public.expense_splits
  for all using (exists (select 1 from public.expenses e where e.id = expense_id and public.is_house_member(e.house_id)));

drop policy if exists "Recurring Bills: member access" on public.recurring_bills;
create policy "Recurring Bills: member access" on public.recurring_bills for all using (public.is_house_member(house_id));

drop policy if exists "Settlements: member access" on public.settlements;
create policy "Settlements: member access" on public.settlements for all using (public.is_house_member(house_id));

drop policy if exists "Chores: member access" on public.chores;
create policy "Chores: member access" on public.chores for all using (public.is_house_member(house_id));

drop policy if exists "Chore Logs: member access" on public.chore_logs;
create policy "Chore Logs: member access" on public.chore_logs
  for all using (exists (select 1 from public.chores c where c.id = chore_id and public.is_house_member(c.house_id)));


-- 14. Notifications (In-app feed + live alerts)
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references public.houses(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null default 'info',
  title text not null,
  body text,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.notifications enable row level security;
drop policy if exists "Notifications: read own" on public.notifications;
drop policy if exists "Notifications: insert housemate" on public.notifications;
drop policy if exists "Notifications: update own" on public.notifications;
create policy "Notifications: read own" on public.notifications for select using (user_id = auth.uid());
create policy "Notifications: insert housemate" on public.notifications for insert with check (public.is_house_member(house_id));
create policy "Notifications: update own" on public.notifications for update using (user_id = auth.uid());

-- Enable Supabase Realtime for live updates
do $$
begin
  alter publication supabase_realtime add table public.notices;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.house_requests;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.settlements;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.chores;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.notifications;
exception when duplicate_object then null;
end $$;


-- === WAVE 1 UPGRADES (Idempotent) ===
alter table public.chores add column if not exists snoozed_until date;
alter table public.expenses add column if not exists is_disputed boolean not null default false;
alter table public.expenses add column if not exists dispute_note text;
alter table public.expenses add column if not exists disputed_by uuid references public.profiles(id) on delete set null;
alter table public.house_members add column if not exists away_until date;

create table if not exists public.inventory_items (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references public.houses(id) on delete cascade,
  name text not null,
  status text not null default 'good' check (status in ('good', 'low', 'out')),
  updated_at timestamptz not null default now()
);

alter table public.inventory_items enable row level security;
drop policy if exists "Inventory: member access" on public.inventory_items;
create policy "Inventory: member access" on public.inventory_items for all using (public.is_house_member(house_id));


-- === WAVE 2 & 3 UPGRADES (Idempotent) ===
alter table public.houses add column if not exists monthly_budget numeric(12,2);
alter table public.notices add column if not exists guest_name text;
alter table public.notices add column if not exists guest_start date;
alter table public.notices add column if not exists guest_end date;

create table if not exists public.one_off_tasks (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references public.houses(id) on delete cascade,
  title text not null,
  owner_id uuid references public.profiles(id) on delete set null,
  due_date date,
  is_done boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.one_off_tasks enable row level security;
drop policy if exists "One-off tasks: member access" on public.one_off_tasks;
create policy "One-off tasks: member access" on public.one_off_tasks for all using (public.is_house_member(house_id));

do $$
begin
  alter publication supabase_realtime add table public.inventory_items;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.one_off_tasks;
exception when duplicate_object then null;
end $$;


-- === PERFORMANCE INDEXES & RECEIPT COLUMN (Idempotent) ===
alter table public.expenses add column if not exists receipt_url text;

create index if not exists idx_house_members_user on public.house_members(user_id);
create index if not exists idx_house_requests_house_status on public.house_requests(house_id, status);
create index if not exists idx_notices_house_created on public.notices(house_id, created_at desc);
create index if not exists idx_shopping_house_bought on public.shopping_items(house_id, is_bought);
create index if not exists idx_expenses_house_date on public.expenses(house_id, expense_date desc);
create index if not exists idx_settlements_house_status on public.settlements(house_id, status);
create index if not exists idx_chores_house_due on public.chores(house_id, next_due_date);
create index if not exists idx_notifications_user_read on public.notifications(user_id, is_read, created_at desc);


-- === FINAL SECURITY & REALTIME HARDENING (Idempotent) ===
create or replace function public.regenerate_invite_code(p_house_id uuid)
returns text language plpgsql security definer as $$
declare
  v_code text;
begin
  if not public.is_house_member(p_house_id) then
    raise exception 'Not authorized';
  end if;
  v_code := upper(substr(encode(gen_random_bytes(4), 'hex'), 1, 6));
  update public.houses set invite_code = v_code where id = p_house_id;
  return v_code;
end;
$$;

do $$
begin
  alter publication supabase_realtime add table public.shopping_items;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.expenses;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.recurring_bills;
exception when duplicate_object then null;
end $$;

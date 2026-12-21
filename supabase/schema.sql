-- Dwell — Roommate Shared Living Schema (Supabase / PostgreSQL)
-- Run this in your Supabase SQL Editor.

create extension if not exists "pgcrypto";

-- 1. Profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null,
  avatar_color text not null default '#2F6F5E',
  payment_handle text,
  created_at timestamptz not null default now()
);

-- 2. Houses (includes house_plan flag for future Pro gating)
create table if not exists public.houses (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  invite_code char(6) unique not null,
  currency text not null default '$',
  plan text not null default 'free' check (plan in ('free', 'pro')),
  wifi_name text,
  wifi_pass text,
  landlord_info jsonb not null default '{}'::jsonb,
  house_rules text[] not null default '{}',
  created_at timestamptz not null default now()
);

-- 3. House Members
create table if not exists public.house_members (
  house_id uuid not null references public.houses(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('admin', 'member')),
  is_away boolean not null default false,
  joined_at timestamptz not null default now(),
  primary key (house_id, user_id)
);

-- 4. Notices ("Hold Up" Board)
create table if not exists public.notices (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references public.houses(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  type text not null check (type in ('Heads Up', 'Guest', 'Maintenance', 'Decision')),
  title text not null,
  body text,
  poll_options jsonb, -- e.g. {"options": ["Yes","No"], "is_closed": false}
  expires_at timestamptz,
  is_archived boolean not null default false,
  created_at timestamptz not null default now()
);

-- 5. Notice Reactions (Acknowledgements + Poll Votes)
create table if not exists public.notice_reactions (
  notice_id uuid not null references public.notices(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  reaction_type text not null check (reaction_type in ('ack', 'poll_vote')),
  poll_choice_index int,
  primary key (notice_id, user_id, reaction_type)
);

-- 6. Shopping Items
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

-- 7. Expenses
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

-- 8. Expense Splits
create table if not exists public.expense_splits (
  expense_id uuid not null references public.expenses(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  owed_amount numeric(12,2) not null check (owed_amount >= 0),
  primary key (expense_id, user_id)
);

-- 9. Recurring Bills
create table if not exists public.recurring_bills (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references public.houses(id) on delete cascade,
  title text not null,
  amount numeric(12,2) not null check (amount > 0),
  due_day int not null check (due_day between 1 and 31),
  default_payer_id uuid references public.profiles(id) on delete set null,
  is_active boolean not null default true
);

-- 10. Settlements
create table if not exists public.settlements (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references public.houses(id) on delete cascade,
  from_user uuid not null references public.profiles(id),
  to_user uuid not null references public.profiles(id),
  amount numeric(12,2) not null check (amount > 0),
  settled_at timestamptz not null default now()
);

-- 11. Chores
create table if not exists public.chores (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references public.houses(id) on delete cascade,
  title text not null,
  frequency text not null check (frequency in ('Daily', 'Weekly', 'Bi-weekly', 'Monthly', 'As Needed')),
  rotation_order uuid[] not null default '{}',
  current_turn_index int not null default 0,
  next_due_date date not null default current_date,
  last_completed_at timestamptz,
  last_completed_by uuid references public.profiles(id) on delete set null
);

-- 12. Chore Logs
create table if not exists public.chore_logs (
  id uuid primary key default gen_random_uuid(),
  chore_id uuid not null references public.chores(id) on delete cascade,
  completed_by uuid not null references public.profiles(id),
  completed_at timestamptz not null default now()
);

-- Helper: Is the authenticated user a member of a given house?
create or replace function public.is_house_member(target_house_id uuid)
returns boolean language sql security definer stable as $$
  select exists (
    select 1 from public.house_members
    where house_id = target_house_id and user_id = auth.uid()
  );
$$;

-- Enable Row Level Security (RLS) on all tables
alter table public.profiles enable row level security;
alter table public.houses enable row level security;
alter table public.house_members enable row level security;
alter table public.notices enable row level security;
alter table public.notice_reactions enable row level security;
alter table public.shopping_items enable row level security;
alter table public.expenses enable row level security;
alter table public.expense_splits enable row level security;
alter table public.recurring_bills enable row level security;
alter table public.settlements enable row level security;
alter table public.chores enable row level security;
alter table public.chore_logs enable row level security;

-- Core RLS Policies
create policy "Profiles: read own or housemates" on public.profiles
  for select using (
    id = auth.uid() or exists (
      select 1 from public.house_members hm1
      join public.house_members hm2 on hm1.house_id = hm2.house_id
      where hm1.user_id = auth.uid() and hm2.user_id = profiles.id
    )
  );
create policy "Profiles: update own" on public.profiles for update using (id = auth.uid());

create policy "Houses: member access" on public.houses
  for all using (public.is_house_member(id));

create policy "House Members: member access" on public.house_members
  for all using (public.is_house_member(house_id));

create policy "Notices: member access" on public.notices
  for all using (public.is_house_member(house_id));

create policy "Notice Reactions: member access" on public.notice_reactions
  for all using (
    exists (select 1 from public.notices n where n.id = notice_id and public.is_house_member(n.house_id))
  );

create policy "Shopping: member access" on public.shopping_items
  for all using (public.is_house_member(house_id));

create policy "Expenses: member access" on public.expenses
  for all using (public.is_house_member(house_id));

create policy "Expense Splits: member access" on public.expense_splits
  for all using (
    exists (select 1 from public.expenses e where e.id = expense_id and public.is_house_member(e.house_id))
  );

create policy "Recurring Bills: member access" on public.recurring_bills
  for all using (public.is_house_member(house_id));

create policy "Settlements: member access" on public.settlements
  for all using (public.is_house_member(house_id));

create policy "Chores: member access" on public.chores
  for all using (public.is_house_member(house_id));

create policy "Chore Logs: member access" on public.chore_logs
  for all using (
    exists (select 1 from public.chores c where c.id = chore_id and public.is_house_member(c.house_id))
  );

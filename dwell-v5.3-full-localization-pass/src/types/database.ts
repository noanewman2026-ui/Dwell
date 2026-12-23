export type HousePlan = 'free' | 'pro';
export type NoticeType = 'Heads Up' | 'Guest' | 'Maintenance' | 'Decision';
export type ShopCategory = 'Produce' | 'Pantry' | 'Household' | 'Other';
export type SplitType = 'equal' | 'exact' | 'percent';
export type ChoreFrequency = 'Daily' | 'Weekly' | 'Bi-weekly' | 'Monthly' | 'As Needed';

export interface Profile {
  id: string;
  display_name: string;
  email: string | null;
  avatar_color: string;
  payment_handle: string | null;
  created_at?: string;
}

export interface House {
  id: string;
  name: string;
  invite_code: string;
  currency: string;
  plan: HousePlan;
  wifi_name: string | null;
  wifi_pass: string | null;
  address: string | null;
  landlord_info: string | null;
  maintenance_info: string | null;
  trash_days: string | null;
  quiet_hours: string | null;
  house_rules: string[];
  monthly_budget?: number | null;
}

export interface HouseMember extends Profile {
  role: 'admin' | 'member';
  is_away: boolean;
  away_until?: string | null;
}

export interface HouseRequest {
  id: string;
  house_id: string;
  requester_id: string;
  message: string | null;
  status: 'pending' | 'accepted' | 'declined';
  created_at: string;
  requester?: Profile;
  house_name?: string;
}

export interface NoticePoll {
  options: string[];
  is_closed: boolean;
}

export interface NoticeReaction {
  notice_id: string;
  user_id: string;
  reaction_type: 'ack' | 'poll_vote';
  poll_choice_index: number | null;
}

export interface Notice {
  id: string;
  house_id: string;
  author_id: string;
  type: NoticeType;
  title: string;
  body: string | null;
  poll_options: NoticePoll | null;
  expires_at: string | null;
  is_archived: boolean;
  guest_name?: string | null;
  guest_start?: string | null;
  guest_end?: string | null;
  created_at: string;
  reactions?: NoticeReaction[];
}

export interface ShoppingItem {
  id: string;
  house_id: string;
  name: string;
  note: string | null;
  category: ShopCategory;
  is_shared: boolean;
  is_bought: boolean;
  added_by: string | null;
  is_staple: boolean;
  updated_at?: string;
}

export interface ExpenseSplit {
  expense_id: string;
  user_id: string;
  owed_amount: number;
}

export interface Expense {
  id: string;
  house_id: string;
  title: string;
  amount: number;
  paid_by: string;
  split_type: SplitType;
  category: string;
  expense_date: string;
  created_at?: string;
  is_disputed?: boolean;
  dispute_note?: string | null;
  disputed_by?: string | null;
  receipt_url?: string | null;
  splits: ExpenseSplit[];
}

export interface RecurringBill {
  id: string;
  house_id: string;
  title: string;
  amount: number;
  due_day: number;
  default_payer_id: string | null;
  last_logged_month: string | null;
  is_active: boolean;
}

export interface Settlement {
  id: string;
  house_id: string;
  from_user: string;
  to_user: string;
  amount: number;
  status: 'pending' | 'confirmed' | 'declined';
  settled_at: string;
}

export interface Chore {
  id: string;
  house_id: string;
  title: string;
  frequency: ChoreFrequency;
  rotation_order: string[];
  current_turn_index: number;
  next_due_date: string;
  last_completed_at: string | null;
  last_completed_by: string | null;
  last_nudged_date: string | null;
  snoozed_until: string | null;
}

export interface ChoreLog {
  id: string;
  chore_id: string;
  completed_by: string;
  completed_at: string;
}

export interface SimplifiedTransfer {
  fromUser: string;
  toUser: string;
  amount: number;
}

export interface AppNotification {
  id: string;
  house_id: string;
  user_id: string;
  type: string;
  title: string;
  body: string | null;
  is_read: boolean;
  created_at: string;
}

export interface InventoryItem {
  id: string;
  house_id: string;
  name: string;
  status: 'good' | 'low' | 'out';
  updated_at?: string;
}

export interface OneOffTask {
  id: string;
  house_id: string;
  title: string;
  owner_id: string | null;
  due_date: string | null;
  is_done: boolean;
  created_at?: string;
}

export interface HouseAgreement {
  id: string;
  house_id: string;
  title: string;
  created_by: string | null;
  created_at: string;
  acks?: { user_id: string; acknowledged_at: string }[];
}

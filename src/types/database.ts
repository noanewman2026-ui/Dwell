export type HousePlan = 'free' | 'pro';
export type NoticeType = 'Heads Up' | 'Guest' | 'Maintenance' | 'Decision';
export type ShopCategory = 'Produce' | 'Pantry' | 'Household' | 'Other';
export type SplitType = 'equal' | 'exact' | 'percent';
export type ChoreFrequency = 'Daily' | 'Weekly' | 'Bi-weekly' | 'Monthly' | 'As Needed';

export interface Profile {
  id: string;
  display_name: string;
  avatar_color: string;
  payment_handle: string | null;
  created_at: string;
}

export interface House {
  id: string;
  name: string;
  invite_code: string;
  currency: string;
  plan: HousePlan;
  wifi_name: string | null;
  wifi_pass: string | null;
  landlord_info: Record<string, string>;
  house_rules: string[];
  created_at: string;
}

export interface ExpenseSplit {
  expense_id: string;
  user_id: string;
  owed_amount: number;
}

export interface SimplifiedTransfer {
  fromUser: string;
  toUser: string;
  amount: number;
}

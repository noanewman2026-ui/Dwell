export function todayISO(offsetDays = 0): string {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

export function fmtMoney(num: number, currency: string): string {
  const val = Number.isFinite(num) ? num : 0;
  return `${val < -0.005 ? '-' : ''}${currency}${Math.abs(val).toFixed(2)}`;
}

export function initials(name: string): string {
  return (name || '?').trim().slice(0, 2).toUpperCase();
}

export function copyToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    return navigator.clipboard
      .writeText(text)
      .then(() => true)
      .catch(() => fallbackCopy(text));
  }
  return Promise.resolve(fallbackCopy(text));
}

function fallbackCopy(text: string): boolean {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export const AVATAR_COLORS = [
  '#30483D',
  '#567060',
  '#B8845B',
  '#6B7B8C',
  '#8D7A68',
  '#766785',
];

export const CURRENCIES = [
  { symbol: '$', label: 'USD ($)' },
  { symbol: '₪', label: 'ILS (₪)' },
  { symbol: '€', label: 'EUR (€)' },
  { symbol: '£', label: 'GBP (£)' },
];

export const FREQ_DAYS: Record<string, number> = {
  Daily: 1,
  Weekly: 7,
  'Bi-weekly': 14,
  Monthly: 30,
  'As Needed': 0,
};

export function haptic(ms = 10): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms);
    }
  } catch {
    // unsupported
  }
}

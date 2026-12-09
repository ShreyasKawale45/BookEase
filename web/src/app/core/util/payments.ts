import type { ChipTone } from '../../shared/ui/card';
import type {
  PaymentMethod,
  PaymentOption,
  PaymentProviderType,
  PaymentStatus,
  PaymentStatusSummary,
  PublicPaymentOptionsDto,
} from '../api/models';

/** Customer-facing label + icon per method. "cash" is shown as "Pay at venue". */
export const METHOD_META: Record<PaymentMethod, { label: string; short: string; icon: string; hint: string }> = {
  cash: { label: 'Pay at venue', short: 'Cash', icon: 'banknote', hint: 'Cash or UPI when you arrive' },
  upi: { label: 'UPI', short: 'UPI', icon: 'smartphone', hint: 'GPay, PhonePe, Paytm and more' },
  card: { label: 'Card', short: 'Card', icon: 'credit-card', hint: 'Debit or credit card' },
  netbanking: { label: 'Netbanking', short: 'Netbanking', icon: 'landmark', hint: 'All major banks' },
  wallet: { label: 'Wallets', short: 'Wallet', icon: 'wallet', hint: 'Paytm, Mobikwik and more' },
  other: { label: 'Other', short: 'Other', icon: 'receipt', hint: '' },
};

export const PROVIDER_LABEL: Record<PaymentProviderType, string> = {
  cash: 'At venue',
  upiManual: 'UPI (direct)',
  razorpay: 'Razorpay',
  stripe: 'Stripe',
};

export const PAYMENT_STATUS: Record<PaymentStatus, { label: string; tone: ChipTone }> = {
  created: { label: 'Started', tone: 'neutral' },
  pending: { label: 'Pending', tone: 'warning' },
  succeeded: { label: 'Paid', tone: 'success' },
  failed: { label: 'Failed', tone: 'danger' },
  refunded: { label: 'Refunded', tone: 'neutral' },
};

export const PAYMENT_SUMMARY: Record<PaymentStatusSummary, { label: string; tone: ChipTone }> = {
  unpaid: { label: 'Unpaid', tone: 'warning' },
  partial: { label: 'Part paid', tone: 'primary' },
  paid: { label: 'Paid', tone: 'success' },
  refunded: { label: 'Refunded', tone: 'neutral' },
};

/** Online methods in display order. */
export const ONLINE_METHODS: readonly PaymentMethod[] = ['upi', 'card', 'netbanking', 'wallet'];

export interface PaymentChoices {
  /** Pay at venue is offered. */
  payAtVenue: boolean;
  /** Online methods the business can take right now. */
  online: PaymentMethod[];
  /** "Pay deposit now, rest at venue" vs "Pay in full" applies (service has a deposit below the price). */
  depositChoice: boolean;
  /** Nothing to choose: free service, or pay at venue is the only way. */
  noChoice: boolean;
}

/**
 * What a customer may pick for a service (mirrors the server's rules): pay at venue unless the business
 * requires a deposit for a service that has one; online methods as the business enabled them.
 */
export function paymentChoices(options: PublicPaymentOptionsDto, price: number, depositAmount: number): PaymentChoices {
  if (price <= 0) return { payAtVenue: true, online: [], depositChoice: false, noChoice: true };
  const online = ONLINE_METHODS.filter((m) => options.onlineMethods.includes(m));
  const payAtVenue = options.acceptCod && !(options.requireDeposit && depositAmount > 0);
  const depositChoice = online.length > 0 && depositAmount > 0 && depositAmount < price;
  return { payAtVenue, online, depositChoice, noChoice: online.length === 0 };
}

/** Default selection: pay at venue when allowed, else the first online method. */
export function defaultMethod(choices: PaymentChoices): PaymentMethod | null {
  if (choices.payAtVenue) return 'cash';
  return choices.online[0] ?? null;
}

/** Amount charged now for a choice (0 = pay at venue). */
export function amountNow(method: PaymentMethod | null, option: PaymentOption, price: number, depositAmount: number, paid = 0): number {
  const due = Math.max(0, price - paid);
  if (!method || method === 'cash' || due <= 0) return 0;
  if (option === 'deposit' && depositAmount > paid) return Math.min(depositAmount - paid, due);
  return due;
}

/** Milliseconds left until an ISO instant (never negative). */
export function msUntil(iso: string | null | undefined, now: number = Date.now()): number {
  if (!iso) return 0;
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? 0 : Math.max(0, t - now);
}

/** "9:05" style countdown (m:ss); hours as "1:02:03". */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** Friendly copy for the API's payment-related problem codes (409s and 502 gateway_error). */
export const PAYMENT_ERRORS: Record<string, string> = {
  payment_required: 'This business takes payment online when you book. Please choose a payment method.',
  deposit_required: 'A deposit is needed to book this. Please choose an online payment method.',
  slot_taken: 'Sorry, that time was just taken. Please pick another.',
  hold_expired: "The time held for your booking ran out. Please book again.",
  nothing_due: 'Nothing is left to pay.',
  not_pending: 'This payment is no longer waiting for confirmation.',
  not_refundable: 'Only successful payments can be refunded.',
  provider_unavailable: "That payment option isn't available right now.",
  payment_pending: 'Finish paying for this booking before changing its time.',
  not_changeable: 'This booking can no longer be changed.',
  gateway_error: "The payment provider didn't respond. Please try again in a moment.",
};

/** Message for a parsed problem: the server's detail wins (it is specific), then our copy for the code. */
export function paymentErrorMessage(code: string | null, detail: string | null, fallback: string): string {
  return detail || (code ? PAYMENT_ERRORS[code] : undefined) || fallback;
}

/** How much of a payment can still be refunded. */
export function refundable(p: { status: PaymentStatus; amount: number; refundedAmount: number }): number {
  return p.status === 'succeeded' || p.status === 'refunded' ? Math.max(0, round2(p.amount - p.refundedAmount)) : 0;
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Bar widths (0–100) for a method breakdown, relative to the largest amount. */
export function shareOf<T extends { amount: number }>(rows: T[]): (T & { pct: number; share: number })[] {
  const max = Math.max(0, ...rows.map((r) => r.amount));
  const sum = rows.reduce((a, r) => a + Math.max(0, r.amount), 0);
  return rows.map((r) => ({
    ...r,
    pct: max > 0 ? Math.max(0, (r.amount / max) * 100) : 0,
    share: sum > 0 ? Math.round((Math.max(0, r.amount) / sum) * 100) : 0,
  }));
}

export type PaymentRangePreset = 'today' | 'last7' | 'last30' | 'thisMonth';

export const PAYMENT_RANGES: { key: PaymentRangePreset; label: string }[] = [
  { key: 'today', label: 'Today' },
  { key: 'last7', label: 'Last 7 days' },
  { key: 'last30', label: 'Last 30 days' },
  { key: 'thisMonth', label: 'This month' },
];

/** Inclusive business-local date range (yyyy-MM-dd) for the payments summary. */
export function paymentRange(preset: PaymentRangePreset, today: string): { from: string; to: string } {
  switch (preset) {
    case 'today':
      return { from: today, to: today };
    case 'last7':
      return { from: shiftDate(today, -6), to: today };
    case 'last30':
      return { from: shiftDate(today, -29), to: today };
    case 'thisMonth':
      return { from: `${today.slice(0, 7)}-01`, to: today };
  }
}

/** yyyy-MM-dd ± days (calendar arithmetic, no time zone involved). */
export function shiftDate(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

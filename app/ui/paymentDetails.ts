// The payment pop-up of the legacy order page (click the payment method in Order information):
// the payment gateway's own record of the payment, plus where the visitor came from.

export interface RawTransaction {
  id: string;
  kind: string; // SALE, AUTHORIZATION, CAPTURE, REFUND, VOID, CHANGE, SUGGESTED_REFUND, EMV_AUTHORIZATION
  status: string; // SUCCESS, FAILURE, PENDING, ERROR, AWAITING_RESPONSE, UNKNOWN
  gateway: string | null;
  formattedGateway: string | null;
  paymentId: string | null;
  amount: string; // decimal text
  currency: string;
  processedAt: string | null;
  createdAt: string;
  errorCode: string | null;
  test: boolean;
  receipt: Record<string, unknown> | null;
  card?: { brand: string; number: string; wallet: string | null } | null; // card brand and masked number (Shopify Payments and card gateways)
}

export interface PaymentInfo {
  transactions: RawTransaction[];
  referrerUrl: string | null;
  landingPage: string | null;
  ip: string | null;
}

export interface PayRow { label: string; value: string; tone?: 'good' | 'bad' | 'warn'; link?: string }

const PAYMENT_KINDS = new Set(['SALE', 'AUTHORIZATION', 'CAPTURE', 'EMV_AUTHORIZATION']);
const MONEY_IN = new Set(['SALE', 'CAPTURE']);
const SYMBOL: Record<string, string> = { GBP: '£', EUR: '€', USD: '$' };

export const money = (amount: number, currency: string): string => `${SYMBOL[currency] ?? `${currency} `}${amount.toFixed(2)}`;

/** Only web links are shown as links. */
export const safeUrl = (u: string | null | undefined): string | null => {
  if (!u) return null;
  try {
    const url = new URL(u);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch {
    return null;
  }
};

const ACRONYM = new Set(['id', 'ip', 'psp', 'url', 'avs', 'cvv', 'bin']);
const readable = (key: string) =>
  key.replace(/[_-]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').split(' ').map((w, i) => (ACRONYM.has(w.toLowerCase()) ? w.toUpperCase() : i === 0 ? w.charAt(0).toUpperCase() + w.slice(1) : w)).join(' ');

/** The first value found under any of these receipt keys, as text. */
function pick(receipt: Record<string, unknown> | null, keys: string[]): string | null {
  if (!receipt) return null;
  for (const k of keys) {
    const v = receipt[k];
    if (typeof v === 'string' && v.trim()) return v;
    if (typeof v === 'number') return String(v);
  }
  return null;
}

/** The transaction the pop-up is about: the last successful payment, else the last payment attempt, else the last transaction. */
export function mainTransaction(list: RawTransaction[]): RawTransaction | null {
  const pay = list.filter((t) => PAYMENT_KINDS.has(t.kind));
  const ok = pay.filter((t) => t.status === 'SUCCESS');
  return ok[ok.length - 1] ?? pay[pay.length - 1] ?? list[list.length - 1] ?? null;
}

const STATUS_TONE: Record<string, PayRow['tone']> = { SUCCESS: 'good', FAILURE: 'bad', ERROR: 'bad', PENDING: 'warn', AWAITING_RESPONSE: 'warn' };

export function paymentRows(info: PaymentInfo): PayRow[] {
  const main = mainTransaction(info.transactions);
  const rows: PayRow[] = [];
  if (main) {
    const name = main.formattedGateway || main.gateway || 'Payment';
    const receipt = main.receipt;
    rows.push({ label: `${name} Payment ID`, value: main.paymentId || main.id.split('/').pop() || '' });
    rows.push({ label: 'Payment Status', value: main.status, tone: STATUS_TONE[main.status] });
    const reference = pick(receipt, ['reference', 'payment_reference', 'merchant_reference', 'order_id', 'id']);
    if (reference) rows.push({ label: 'Payment Reference', value: reference });
    const psp = pick(receipt, ['psp_reference', 'pspReference', 'charge_id', 'transaction_id', 'authorization_id']);
    if (psp) rows.push({ label: 'PSP Reference', value: psp });
    const captured = info.transactions.filter((t) => MONEY_IN.has(t.kind) && t.status === 'SUCCESS').reduce((s, t) => s + Number(t.amount), 0);
    rows.push({ label: 'Amount Captured', value: money(captured, main.currency), tone: captured > 0 ? 'good' : undefined });
    rows.push({ label: 'Currency', value: main.currency });
    rows.push({ label: 'Transaction type', value: readable(main.kind.toLowerCase()) });
    if (main.errorCode) rows.push({ label: 'Error', value: readable(main.errorCode.toLowerCase()), tone: 'bad' });
    if (main.card) rows.push({ label: 'Card', value: [main.card.brand, main.card.number, main.card.wallet ? `(${readable(main.card.wallet.toLowerCase())})` : ''].filter(Boolean).join(' ') });
    rows.push({ label: 'Attempts', value: String(info.transactions.filter((t) => PAYMENT_KINDS.has(t.kind)).length) });
    if (main.test) rows.push({ label: 'Test payment', value: 'Yes', tone: 'warn' });
    rows.push({ label: 'Timestamp', value: main.processedAt ?? main.createdAt });
    // What else the gateway told Shopify (card brand, last digits and so on): plain values only.
    if (receipt) {
      const used = new Set(['reference', 'payment_reference', 'merchant_reference', 'order_id', 'id', 'psp_reference', 'pspReference', 'charge_id', 'transaction_id', 'authorization_id']);
      let extra = 0;
      for (const [k, v] of Object.entries(receipt)) {
        if (used.has(k) || extra >= 12) continue;
        if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
          const text = String(v);
          if (text && text.length <= 120) { rows.push({ label: readable(k), value: text }); extra += 1; }
        }
      }
    }
  } else {
    rows.push({ label: 'Payment', value: 'Shopify holds no payment record for this order.' });
  }
  if (info.ip) rows.push({ label: 'Customer IP', value: info.ip });
  return rows;
}

/** Refunds, voids and the like, to list under the main record. */
export const otherTransactions = (list: RawTransaction[]): RawTransaction[] => list.filter((t) => !PAYMENT_KINDS.has(t.kind) || t.status !== 'SUCCESS' ? t !== mainTransaction(list) : false);

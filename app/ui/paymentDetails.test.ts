import { describe, expect, it } from 'vitest';
import { mainTransaction, otherTransactions, paymentRows, safeUrl, type RawTransaction } from './paymentDetails';

const tx = (over: Partial<RawTransaction>): RawTransaction => ({ id: 'gid://shopify/OrderTransaction/1', kind: 'SALE', status: 'SUCCESS', gateway: 'kody', formattedGateway: 'Kody', paymentId: 'P_pay.3BGJLZy', amount: '215.98', currency: 'GBP', processedAt: '2026-11-29T22:54:04Z', createdAt: '2026-11-29T22:54:04Z', errorCode: null, test: false, receipt: null, ...over });

describe('payment pop-up', () => {
  it('shows the gateway record like the legacy pop-up', () => {
    const rows = paymentRows({ transactions: [tx({ receipt: { reference: 'CFS-335338-1795992739', psp_reference: 'VW62R5SK6VP25ZQ9', card_brand: 'visa' } })], referrerUrl: null, landingPage: null, ip: '104.22.202.12' });
    const by = Object.fromEntries(rows.map((r) => [r.label, r]));
    expect(by['Kody Payment ID'].value).toBe('P_pay.3BGJLZy');
    expect(by['Payment Status']).toMatchObject({ value: 'SUCCESS', tone: 'good' });
    expect(by['Payment Reference'].value).toBe('CFS-335338-1795992739');
    expect(by['PSP Reference'].value).toBe('VW62R5SK6VP25ZQ9');
    expect(by['Amount Captured']).toMatchObject({ value: '£215.98', tone: 'good' });
    expect(by['Customer IP'].value).toBe('104.22.202.12');
    expect(by['Card brand'].value).toBe('visa');
  });
  it('writes gateway keys the way the legacy pop-up does and shows the card', () => {
    const rows = paymentRows({ transactions: [tx({ receipt: { payer_id: 'GKBXCK6URQ8FN', payer_status: 'verified' }, card: { brand: 'Visa', number: '•••• •••• •••• 4242', wallet: null } })], referrerUrl: null, landingPage: null, ip: null });
    const by = Object.fromEntries(rows.map((r) => [r.label, r.value]));
    expect(by['Payer ID']).toBe('GKBXCK6URQ8FN');
    expect(by['Payer status']).toBe('verified');
    expect(by.Card).toBe('Visa •••• •••• •••• 4242');
  });
  it('counts attempts and picks the last success as the main record', () => {
    const list = [tx({ id: 'a', status: 'FAILURE', errorCode: 'CARD_DECLINED', paymentId: 'bad' }), tx({ id: 'b', paymentId: 'good' }), tx({ id: 'c', kind: 'REFUND', amount: '10.00', paymentId: null })];
    expect(mainTransaction(list)?.paymentId).toBe('good');
    const rows = paymentRows({ transactions: list, referrerUrl: null, landingPage: null, ip: null });
    expect(rows.find((r) => r.label === 'Attempts')?.value).toBe('2');
    expect(otherTransactions(list).map((t) => t.id)).toEqual(['a', 'c']);
  });
  it('says so when there is no payment record, and only links web addresses', () => {
    expect(paymentRows({ transactions: [], referrerUrl: null, landingPage: null, ip: null })[0].value).toMatch(/no payment record/);
    expect(safeUrl('https://www.google.com/')).toBe('https://www.google.com/');
    expect(safeUrl('javascript:alert(1)')).toBeNull();
    expect(safeUrl(null)).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import { bookingStrip, deliveryDateText } from './bookingStrip';

const own = { lineId: 'L', partner: 'CFS', date: '2026-12-08', vanId: 'v', vanName: 'Van 1', driverId: null, driverName: '', drop: 1, amPm: null, bookedByName: 'S' };

describe('bookingStrip', () => {
  it('shows nothing for a line that is not booked or confirmed', () => {
    expect(bookingStrip(undefined, undefined)).toBeNull();
    expect(bookingStrip(undefined, { outcome: 'confirmed', at: '2026-11-25T10:00:00Z', by: {} })).toBeNull();
  });
  it('shows date, van and drop for a CFS booking, and a confirmed mark with its date', () => {
    expect(bookingStrip(own, undefined)).toEqual({ kind: 'own', requested: '08/12/2026', date: '08/12/2026', van: 'VAN 1', drop: 'DROP1', driver: '', confirmed: null });
    expect(bookingStrip(own, { outcome: 'confirmed', at: '2026-11-25T10:00:00Z', by: {} })?.confirmed).toEqual({ date: '25/11/2026' });
    expect(bookingStrip({ ...own, driverName: 'Barry' }, undefined)?.driver).toBe('BARRY');
  });
  it('shows only the partner name for a carrier', () => {
    expect(bookingStrip({ ...own, partner: 'Fur Deco', vanName: '', drop: null }, undefined)).toEqual({ kind: 'carrier', name: 'FUR DECO', requested: '08/12/2026', confirmed: null });
  });
  it('does not mark a declined delivery as confirmed', () => {
    expect(bookingStrip(own, { outcome: 'declined', at: '2026-11-25T10:00:00Z', by: {} })?.confirmed).toBeNull();
  });
});

describe('deliveryDateText', () => {
  it('shows the booked date, flags a decline, and says Not set when nothing is booked', () => {
    expect(deliveryDateText(own, null)).toBe('08/12/2026');
    expect(deliveryDateText(own, 'confirmed')).toBe('08/12/2026');
    expect(deliveryDateText(own, 'declined')).toBe('08/12/2026 (Declined)');
    expect(deliveryDateText(undefined, null)).toBe('Not set');
  });
});

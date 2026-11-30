import { describe, expect, it } from 'vitest';
import { STORE, clearanceSearch } from './clearanceItems';

describe('Clearance Ordered Items page', () => {
  it('builds the query', () => {
    expect(clearanceSearch({ brand: '', status: '', q: '', page: 1, all: false })).toBe('');
    expect(clearanceSearch({ brand: STORE, status: '6', q: ' 1003 ', page: 2, all: false })).toBe('brand=__store&status=6&q=1003&page=2');
    expect(clearanceSearch({ brand: 'Acme', status: 'all', q: '', page: 3, all: true })).toBe('brand=Acme&status=all&all=1');
  });
});

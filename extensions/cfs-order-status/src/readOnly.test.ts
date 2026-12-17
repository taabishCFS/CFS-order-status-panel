import { afterEach, describe, expect, it } from 'vitest';
import { isReadOnly, setReadOnly, setViaServer } from './readOnly';

afterEach(() => { setReadOnly(false); setViaServer(false); });

describe('read-only flag', () => {
  it('blocks browser writes on a read-only store', () => {
    setReadOnly(true);
    expect(isReadOnly()).toBe(true);
  });
  it('is lifted for a page whose Shopify calls go through the server, and back afterwards', () => {
    setReadOnly(true);
    setViaServer(true);
    expect(isReadOnly()).toBe(false);
    setViaServer(false);
    expect(isReadOnly()).toBe(true);
  });
});

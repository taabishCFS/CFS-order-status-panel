import { describe, expect, it } from 'vitest';
import { DEFAULT_LOGO, logoFor, logoMap } from './siteLogos';

describe('site logos in the lists', () => {
  const logos = logoMap([{ code: 'CFS', logoUrl: DEFAULT_LOGO }, { code: 'UD', logoUrl: DEFAULT_LOGO }, { code: 'TFS', logoUrl: 'https://cdn.shopify.com/tfs.png' }, { code: 'MM', logoUrl: '' }]);
  it('keeps the starting logo only for the Choice site', () => {
    expect(logoFor(logos, 'CFS')).toBe(DEFAULT_LOGO);
    expect(logoFor(logos, null)).toBe(DEFAULT_LOGO);
    expect(logoFor(logos, 'UD')).toBeNull();
  });
  it('shows an uploaded logo, any capitalisation, and nothing for a site with none', () => {
    expect(logoFor(logos, 'tfs')).toBe('https://cdn.shopify.com/tfs.png');
    expect(logoFor(logos, 'MM')).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import { siteBadge } from './brandRow';
import { DEFAULT_LOGO, logoFor, logoMap, markFor } from './siteLogos';

describe('site logos in the lists', () => {
  const logos = logoMap([
    { code: 'CFS', name: 'Choice Furniture Superstore', logoUrl: DEFAULT_LOGO, isDefault: true },
    { code: 'UD', name: 'Urban Deco', logoUrl: DEFAULT_LOGO },
    { code: 'TFS', name: 'The Furnshop', logoUrl: 'https://cdn.shopify.com/tfs.png' },
    { code: 'MM', name: 'Mega Mart', logoUrl: '' },
  ]);
  it('keeps the starting logo only for the default site', () => {
    expect(logoFor(logos, 'CFS')).toBe(DEFAULT_LOGO);
    expect(logoFor(logos, null)).toBe(DEFAULT_LOGO);
    expect(logoFor(logos, 'UD')).toBeNull();
  });
  it('shows an uploaded logo, any capitalisation, and nothing for a site with none', () => {
    expect(logoFor(logos, 'tfs')).toBe('https://cdn.shopify.com/tfs.png');
    expect(logoFor(logos, 'MM')).toBeNull();
  });
  it('the text mark is the site name, and a new site needs no code change', () => {
    expect(markFor(logos, 'UD')).toEqual({ code: 'UD', name: 'Urban Deco', isDefault: false });
    expect(markFor(logos, null)).toEqual({ code: 'cfs', name: 'Choice Furniture Superstore', isDefault: true });
    expect(siteBadge('MM', 'Mega Mart').text).toBe('MEGA MART');
    expect(siteBadge('XYZ', null).text).toBe('XYZ');
    expect(siteBadge('cfs', 'Choice Furniture Superstore', true).style.background).toBe('#fff');
    expect(markFor(logoMap([]), null)).toEqual({ code: null, name: null, isDefault: true });
  });
});

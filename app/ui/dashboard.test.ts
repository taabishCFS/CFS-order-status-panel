import { describe, expect, it } from 'vitest';
import { DASHBOARD_GROUPS, dashboardLinks } from './dashboard';

describe('dashboard', () => {
  it('links to every screen of the app once', () => {
    expect(dashboardLinks().sort()).toEqual(['/', '/allocated-booked', '/areas', '/balance-pending', '/book-delivery', '/brand-terms', '/clearance-items', '/container-stock-report', '/containers', '/credit-notes', '/credit-payment-report', '/damage-items', '/date-lapsed', '/delivery-booked', '/delivery-completed', '/delivery-failed', '/dhd-orders', '/driver-management', '/email-templates', '/feedback-calling', '/furdeco-orders', '/instock-balance', '/instock-not-booked', '/login-activity', '/marketing-sales', '/maxpro', '/on-hold-delivery', '/order-reports', '/orders-by-brand', '/pallet-orders', '/pay-to-supplier', '/payment-history', '/paypal-orders', '/permissions', '/power-bi', '/proforma-payment-report', '/refund-transactions', '/refunds', '/reports?report=xero', '/reschedule-orders', '/returned-items', '/revolut-orders', '/sbts', '/service-issue-orders', '/service-issues', '/service-issues-by-vendor', '/service-issues-images', '/stock', '/stock-mail', '/stock-update', '/stores', '/supplier-chaseup', '/supplier-collection', '/supplier-master', '/supplier-outstanding', '/supplier-paid', '/supplier-payments', '/supplier-sales', '/suppliers', '/support', '/support-reports', '/support-settings', '/tnt-orders', '/van-management', '/white-glove-orders', 'https://www.choicefurnituresuperstore.co.uk/PLA/sales_report.php']);
    expect(new Set(dashboardLinks()).size).toBe(dashboardLinks().length);
  });
  it('gives every card a title, a plain description and an icon, and every group a heading', () => {
    for (const g of DASHBOARD_GROUPS) {
      expect(g.heading).not.toBe('');
      for (const i of g.items) {
        expect(i.title).not.toBe('');
        expect(i.description.length).toBeGreaterThan(10);
        expect(i.icon).not.toBe('');
        expect(i.external ? i.href.startsWith('https://') : i.href.startsWith('/')).toBe(true);
      }
    }
  });
});

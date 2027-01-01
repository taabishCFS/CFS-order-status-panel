// The Dashboard page: every screen of the app as a card, grouped by what staff are doing.
export interface DashboardItem {
  href: string;
  title: string;
  description: string;
  icon: string; // a Polaris icon name
  external?: boolean; // a page outside this app (opens in a new tab)
}

export interface DashboardGroup {
  heading: string;
  items: DashboardItem[];
}

export const DASHBOARD_GROUPS: DashboardGroup[] = [
  {
    heading: 'Support',
    items: [
      { href: '/support', title: 'Support tickets', description: 'Customer enquiries as tickets: department, owner and status, linked to their orders.', icon: 'email' },
      { href: '/support-reports', title: 'Support reports', description: 'Tickets by department and by person, and how fast the team picks them up and resolves them.', icon: 'chart-vertical' },
      { href: '/support-settings', title: 'Support settings', description: 'Which staff work each support department, the words that sort tickets, and the mailboxes.', icon: 'setting' },
    ],
  },
  {
    heading: 'Orders',
    items: [
      { href: '/', title: 'Orders', description: 'Every order in one list. Open one to change its status, dates and notes.', icon: 'order' },
      { href: '/orders-by-brand', title: 'Orders by Brand', description: 'One row per product, by supplier brand. Chase suppliers and download the ordering sheets.', icon: 'product' },
      { href: '/supplier-chaseup', title: 'Supplier Chaseup', description: 'Lines due soon: email the supplier a chase-up and update expected dates.', icon: 'clock' },
      { href: '/date-lapsed', title: 'Date Lapsed', description: 'Lines whose expected date has passed and are still waiting on the supplier.', icon: 'alert-circle' },
      { href: '/balance-pending', title: 'Balance Pending', description: 'Every order that still owes money: what was paid and what is owed. Download the ticked orders or every item.', icon: 'cash-dollar' },
      { href: '/paypal-orders', title: 'Paypal Orders', description: 'PayPal orders in a date range, grouped by status: orders, items and value for each group, then each order and its items.', icon: 'cash-dollar' },
      { href: '/revolut-orders', title: 'Revolut Orders', description: 'Revolut orders in a date range, grouped by status: orders, items and value for each group, then each order and its items.', icon: 'cash-dollar' },
      { href: '/payment-history', title: 'Payment History', description: 'Every payment and refund taken, newest first, read live from Shopify. Filter by date.', icon: 'receipt' },
      { href: '/instock-balance', title: 'Instock Balance Due', description: 'Orders that still owe money while every item is in stock or on its way. Download the ticked ones.', icon: 'cash-dollar' },
      { href: '/returned-items', title: 'Returned Items', description: 'Every cancelled item with its reason. Mark what was done with the goods: back to supplier, damaged, clearance, dispose or free stock.', icon: 'return' },
      { href: '/service-issue-orders', title: 'Service Issue (Sameer)', description: 'Every item of replacement and Service Issue orders: status, supplier expected date, when it finished and how many days it took.', icon: 'clock' },
      { href: '/service-issues', title: 'Service Issue Report', description: 'The log of service issues: add and edit them, filter by brand, vendor or status, attach photos, download as CSV.', icon: 'alert-circle' },
      { href: '/service-issues-images', title: 'Service Issue Report Images', description: 'The service issue list read-only, with the photos shown as pictures; filter by brand or user, download as CSV.', icon: 'alert-circle' },
      { href: '/service-issues-by-vendor', title: 'Service Issue Report By Vendor', description: 'The service issue list for the vendor view: pick a vendor to see its issues, with photos and CSV.', icon: 'alert-circle' },
      { href: '/feedback-calling', title: 'Feedback Calling', description: 'Orders with every item Completed: phone the customer for a review and note the call, remarks and rating.', icon: 'phone' },
      { href: '/refunds', title: 'Refund Orders List', description: 'Refund requests waiting to be paid, and the ones already refunded.', icon: 'receipt-refund' },
    ],
  },
  {
    heading: 'Stock',
    items: [
      { href: '/stock', title: 'Stock', description: 'Free stock we already own, so it can be given to an order instead of buying again.', icon: 'inventory' },
      { href: '/containers', title: 'Containers', description: 'Stock arriving in containers, the expected dates and the freight paid, ready to give to an order.', icon: 'delivery' },
      { href: '/stock-mail', title: 'Stock mail', description: 'Stock lists that suppliers email: kept here, checked against the supplier\'s columns, then sent into Stock update. Mail not recognised is listed for you to assign.', icon: 'delivery' },
      { href: '/stock-update', title: 'Stock update', description: 'Put a supplier\'s stock list into Shopify: quantity, in or out of stock, restock date and delivery time. Look at every change first.', icon: 'delivery' },
      { href: '/clearance-items', title: 'Clearance Ordered Items', description: 'Ordered items whose name contains Clearance, by brand or store orders and status, with a CSV including cost.', icon: 'discount' },
      { href: '/credit-notes', title: 'Credit Note', description: 'Items a supplier owes a credit note for: amounts, total pending, mark received and used, CSV.', icon: 'receipt' },
      { href: '/damage-items', title: 'Damage Item(s)', description: 'Damage photos added on order pages: item, qty, reason, who added them. Filter by brand, delete.', icon: 'image' },
      { href: '/sbts', title: 'SBTS / Display', description: 'Goods to send back to the supplier, and showroom display pieces. Mark them collected.', icon: 'return' },
    ],
  },
  {
    heading: 'Delivery',
    items: [
      { href: '/book-delivery', title: 'Book Delivery', description: 'Tick the orders that are ready, mark FedEx or Pallet, or book them onto a van with drops and times and email the customers.', icon: 'delivery' },
      { href: '/delivery-booked', title: 'Delivery Booked', description: 'See every booked delivery by day, van and driver in drop order. Change drops, reschedule, and download the day, a Pick List or a Driver Sheet.', icon: 'delivery' },
      { href: '/delivery-completed', title: 'Completed Delivery', description: 'Lines that have been delivered, by day, van or carrier, pay mode and brand, with the final value. Download the list.', icon: 'delivery' },
      { href: '/delivery-failed', title: 'Failed Delivery/Collection', description: 'Lines whose delivery or collection failed, with the driver and the reason. Download the list.', icon: 'delivery' },
      { href: '/on-hold-delivery', title: 'On Hold Delivery', description: 'Lines on hold for delivery, shown in Orders by Brand so you can change their status.', icon: 'delivery' },
      { href: '/tnt-orders', title: 'FedEx Orders', description: 'Lines marked for FedEx, with the delivery date and email status. Email the customers and download the list.', icon: 'delivery' },
      { href: '/pallet-orders', title: 'Pallet Orders', description: 'Lines marked for Pallet delivery. Email the customers and download the list.', icon: 'delivery' },
      { href: '/furdeco-orders', title: 'FurDeco Orders', description: 'Lines marked for Fur Deco. Email the customers and download the list.', icon: 'delivery' },
      { href: '/dhd-orders', title: 'DHD Orders', description: 'Lines with the DHD with Supplier status. Email the customers and download the list.', icon: 'delivery' },
      { href: '/white-glove-orders', title: 'White Glove Delivery Orders', description: 'Lines on orders that bought White Glove delivery. Email the customers and download the list.', icon: 'delivery' },
      { href: '/supplier-collection', title: 'Supplier Collection', description: 'Plan a pick-up from a supplier: choose the brand, the van and the day.', icon: 'delivery' },
      { href: '/instock-not-booked', title: 'Instock Delivery Not Booked', description: 'Items that are in stock or on their way but have no delivery date yet. Filter by payment and download the ticked ones.', icon: 'delivery' },
      { href: '/allocated-booked', title: 'Allocated From Stock + Delivery Booked', description: 'Part-order-in-stock lines that are already booked onto a van, with the date and van.', icon: 'delivery' },
      { href: '/maxpro', title: 'Delivery Report CSV (Max)', description: 'Every paid order still to deliver, with the Maxpro columns. Filter by brand, send a delivery update email, and export the Order Wise or Product Wise file for Maxpro.', icon: 'delivery' },
      { href: '/areas', title: 'Area', description: 'Name groups of postcodes (such as NE, DH, SR) so delivery lists can be narrowed by area.', icon: 'delivery' },
      { href: '/van-management', title: 'Van Management', description: 'The vans, with their driver and co-driver, that you choose from when booking a delivery.', icon: 'delivery' },
      { href: '/driver-management', title: 'Driver Management', description: 'The drivers, with their mobile numbers, who go on the vans.', icon: 'delivery' },
    ],
  },
  {
    heading: 'Accounts',
    items: [
      { href: '/supplier-payments', title: 'Supplier Payments', description: 'Your own list of items to pay suppliers for, added with Add To Accounts on an order. Mark them Paid or Not Paid.', icon: 'cash-dollar' },
      { href: '/proforma-payment-report', title: 'Proforma Payment Report', description: 'Items of pro-forma brands waiting for payment, with the invoice amount with and without VAT. Download the ticked ones.', icon: 'cash-dollar' },
      { href: '/credit-payment-report', title: 'Credit Payment Report', description: 'Items of credit brands that are In Stock, with the invoice amount with and without VAT. Download the ticked ones.', icon: 'cash-dollar' },
      { href: '/reschedule-orders', title: 'Reschedule Delivery Orders', description: 'Items rescheduled after a delivery attempt, with any charge the customer agreed to and how many times. Download the ticked ones.', icon: 'delivery' },
      { href: '/power-bi', title: 'Power BI Analytics', description: 'The Power BI reports: Brand Report, UD Report, UD Spend Report and Hour Report.', icon: 'chart-vertical' },
      { href: '/pay-to-supplier', title: 'Pay To Supplier', description: 'Lines we still owe a supplier for: check the cost, add the invoice number and mark them paid.', icon: 'cash-dollar' },
      { href: '/supplier-paid', title: 'Supplier Paid', description: 'Lines already paid to suppliers, grouped by batch invoice. Mark one unpaid if it was a mistake.', icon: 'receipt-refund' },
    ],
  },
  {
    heading: 'Downloads',
    items: [
      { href: '/order-reports', title: 'Order Reports', description: 'Orders placed between two dates by status: sales, charts, page totals and a line-by-line CSV.', icon: 'chart-vertical' },
      { href: '/marketing-sales', title: 'Marketing Sales Report', description: 'Item sales by brand, range, category, product, month, day, source or order, with filters and a CSV.', icon: 'chart-vertical' },
      { href: '/reports?report=xero', title: 'Xero VAT Invoice Report', description: 'One row per order placed in the dates you choose, ready to import into Xero.', icon: 'chart-vertical' },
      { href: '/container-stock-report', title: 'Container Stock Report', description: 'Container products by factory: landed cost, selling price, in stock, on the water and sold in the dates you choose.', icon: 'inventory' },
      { href: '/refund-transactions', title: 'Refund Transactions', description: 'Refunds in the dates you choose: every refund, by reason, or by brand against its sales, with a CSV.', icon: 'receipt-refund' },
      { href: '/supplier-outstanding', title: 'Supplier Outstanding Summary', description: 'What is still owed to suppliers for orders placed in the dates you choose: the lines, or totals by status and by brand.', icon: 'cash-dollar' },
      { href: '/supplier-sales', title: 'Supplier Sales Summary', description: 'Sales per website and brand between two dates, with and without the delivery charges, and each order behind them.', icon: 'chart-vertical' },
      { href: 'https://www.choicefurnituresuperstore.co.uk/PLA/sales_report.php', title: 'Sales Summary', description: 'The sales summary on the website (opens in a new tab), as in the old menu.', icon: 'chart-vertical', external: true },
    ],
  },
  {
    heading: 'Settings',
    items: [
      { href: '/brand-terms', title: 'Brand terms', description: 'Choose whether each brand is paid on credit or pro-forma.', icon: 'settings' },
      { href: '/email-templates', title: 'Email templates', description: 'Edit the emails customers receive.', icon: 'email' },
      { href: '/suppliers', title: 'Suppliers', description: 'Set each brand\'s supplier email, or mark it as ordered by hand.', icon: 'store' },
      { href: '/supplier-master', title: 'Supplier master', description: 'How each supplier\'s stock comes, and when its price and data were last updated, with reports of who is due.', icon: 'store' },
      { href: '/stores', title: 'Stores', description: 'The Shopify stores the app works with, their site, and which one is the hub.', icon: 'store' },
      { href: '/permissions', title: 'Permissions', description: 'Choose which staff can change delivery charges, work refunds and print delivery notes.', icon: 'lock' },
      { href: '/login-activity', title: 'Admin Login Activity', description: 'Who opened the app, from where and on which store, and when they were last active.', icon: 'clock' },
    ],
  },
];

/** Every dashboard link, flat. */
// Hidden 30 Nov 2026: these pages are no longer in the old system's menu. The pages and their data are kept;
// move an item back into its group above to show its card again.
export const HIDDEN_ITEMS: DashboardItem[] = [
  { href: '/minerva-orders', title: 'Minerva Supplier Orders', description: 'For brands that give a Minerva discount: what we paid them inside and outside the discount dates, and the discount due. Set the Minerva brands here.', icon: 'cash-dollar' },
  { href: '/reports?report=outstanding', title: 'Outstanding Payments Summary', description: 'Products not yet paid to the supplier, for credit or pro-forma brands, in the dates you choose.', icon: 'chart-vertical' },
  { href: '/reports?report=instock', title: 'Outstanding In-Stock Items', description: 'Products in stock whose supplier invoice is not paid yet.', icon: 'chart-vertical' },
  { href: '/reports?report=unpaid', title: 'Unpaid Invoices Report', description: 'Products that have been in stock and whose supplier invoice is not paid yet.', icon: 'chart-vertical' },
  { href: '/reports?report=delivery', title: 'Delivery Report', description: 'Orders that are ready to deliver: every product delivery-ready and nothing owed.', icon: 'chart-vertical' },
];

export const dashboardLinks = (): string[] => DASHBOARD_GROUPS.flatMap((g) => g.items.map((i) => i.href));

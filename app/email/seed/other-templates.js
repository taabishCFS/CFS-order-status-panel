// The other legacy emails (delivery, tracking, ticket reply, invoice, bulk, supplier). Sources are listed in docs/email-template-differences.md.
// `mustContain` lists phrases a test checks, so the legacy wording cannot be lost by accident.
const OPEN = `<table width="100%" cellpadding="8" cellspacing="0" border="0" style="border:1px solid #dde3e8;border-radius:4px;margin:16px 0;">`;
const HEAD = `<tr style="background:#f0f7ff;">`;
const TH = `border-bottom:1px solid #dde3e8;`;
const itemsTable = (lastHeading, lastCell) => `${OPEN}
  ${HEAD}
    <th style="text-align:left;${TH}">Item</th>
    <th style="text-align:center;${TH}width:60px;">Qty</th>
    <th style="text-align:center;${TH}width:200px;">${lastHeading}</th>
  </tr>
  {{#lines}}<tr>
    <td style="padding:8px;">{{line_name}}<br><span style="font-size:12px;color:#666;">{{line_options}}</span></td>
    <td style="text-align:center;padding:8px;">{{line_qty}}</td>
    <td style="text-align:center;padding:8px;">${lastCell}</td>
  </tr>{{/lines}}
</table>`;
const box = (inner) => `<table width="100%" cellpadding="10" cellspacing="0" border="0" style="background:#f0f7ff;border:1px solid #c8dff5;border-radius:6px;margin:16px 0;">
  <tr>
    <td style="font-size:15px;color:#4D403A;font-weight:bold;text-align:center;">
      ${inner}
    </td>
  </tr>
</table>`;

// The confirm button of the old booking email (legacy ordersconfrm.php link): it opens the confirm page on the shop's website.
// Brown, the colour of the old site's buttons (first built red; shops still holding the red text are upgraded).
const confirmBlock = (colour) => `<p>We request you click the link below to confirm that you are OK / Not OK to accept your delivery on the specified date.</p>
<p style="text-align:center;margin:20px 0;">
  <a href="{{confirm_link}}" target="_blank"
     style="display:inline-block;background:${colour};color:#fff;padding:12px 30px;border-radius:5px;text-decoration:none;font-weight:bold;letter-spacing:0.5px;">
    CLICK HERE TO CONFIRM
  </a>
</p>`;
const CONFIRM_BLOCK = confirmBlock("#4D403A");
const RED_CONFIRM_BLOCK = confirmBlock("#c00");
const ADDRESS_CHECK = `<p><strong>Please check your shipping address and contact us on
<a href="mailto:{{deliveries_email}}" style="color:#c00;">{{deliveries_email}}</a>
if any correction is required.</strong></p>`;
const TIMINGS = `<p style="font-size:13px;color:#555;">
  <em>Timings for delivery are subject to traffic &amp; weather conditions. Deliveries will be cancelled if any untoward incidence happens or in case our vans break down.</em>
</p>`;

// The booking confirmation as first imported (no confirm button). A shop still holding exactly this gets the button added (see seed/index.server.js).
export const BOOKING_CONFIRMATION_V1 = `<p>Dear <strong>{{customer_first_name}}</strong>,</p>
<p>Good News! We have a delivery date for your order.</p>
${itemsTable("Delivery Info", "{{line_delivery_date}}<br>{{line_slot}}")}
${ADDRESS_CHECK}
${TIMINGS}
<p style="font-size:13px;color:#555;">
  Upon receipt of your items please check the items for any damages or other issues you may find, kindly email us at
  <a href="mailto:{{customer_service_email}}" style="color:#4D403A;">{{customer_service_email}}</a>.
</p>
<p style="font-size:13px;color:#555;">
  <strong>Other Options:</strong><br />
  If the item(s) you have ordered are small in size and you are unavailable to accept delivery on the above stated date, but do not wish to wait another 2 weeks, you may arrange for our delivery drivers to leave the item in your doorway, porch, garage, with a neighbour etc. Please leave a signed written note on your door stating your authorisation. Without a signed note, drivers will not leave the item and will bring your order back to our warehouse.
</p>
<p style="font-size:13px;color:#555;">
  In the meantime, if you need any further information feel free to contact us.<br /><br />
  We thank you for your co-operation and await your confirmation.
</p>`;
export const BOOKING_CONFIRMATION_BODY = BOOKING_CONFIRMATION_V1.replace(ADDRESS_CHECK, `${ADDRESS_CHECK}
${CONFIRM_BLOCK}`);
export const BOOKING_CONFIRMATION_RED = BOOKING_CONFIRMATION_V1.replace(ADDRESS_CHECK, `${ADDRESS_CHECK}
${RED_CONFIRM_BLOCK}`);
const newDateBody = (block) => `<p>Dear <strong>{{customer_first_name}}</strong>,</p>
<p>Your delivery has been rescheduled. The new delivery date for your order <strong>{{order_number}}</strong> is:</p>
${box("{{delivery_date}}")}
${itemsTable("Delivery Info", "{{line_delivery_date}}<br>{{line_slot}}")}
${block}
${ADDRESS_CHECK}
${TIMINGS}
<p style="font-size:13px;color:#555;">
  In the meantime, if you need any further information feel free to contact us.<br /><br />
  We thank you for your co-operation and await your confirmation.
</p>
<p>Warm regards,<br>Delivery Team<br>{{site_name}}</p>`;
export const NEW_DATE_BODY = newDateBody(CONFIRM_BLOCK);
export const NEW_DATE_RED = newDateBody(RED_CONFIRM_BLOCK);

export const OTHER_TEMPLATES = [
  {
    key: "delivery.prebooked",
    label: "Pre-booked delivery confirmation",
    subject: "Pre Booked Delivery Confirmation : Order No {{order_number}} : {{site_name}}",
    body: `<p>Dear Customer,</p>
<p>Great news! Delivery for your Order No <strong>{{order_number}}</strong> has been pre-booked for:</p>
${box("{{delivery_date}}")}
<p>We will contact you 3&ndash;4 days before the delivery date to confirm your time slot.</p>
<p>If you have any questions in the meantime, please feel free to email us.</p>
<p>Warm regards,<br>Delivery Team<br>{{site_name}}</p>`,
    mustContain: ["has been pre-booked for", "3&ndash;4 days before the delivery date"],
  },
  {
    key: "delivery.booking_confirmation",
    label: "Delivery booking confirmation (customer to confirm)",
    subject: "Order No. {{order_number}} : Delivery Booking Confirmation : {{site_name}}",
    body: BOOKING_CONFIRMATION_BODY,
    mustContain: ["We have a delivery date for your order", "Without a signed note, drivers will not leave the item", "CLICK HERE TO CONFIRM", "{{confirm_link}}"],
  },
  {
    key: "delivery.fedex_booked",
    label: "Delivery booked with FedEx",
    subject: "Order No. {{order_number}} : Delivery Booking Confirmation : {{site_name}}",
    body: `<p>Hi,</p>
<p>I hope you and your loved ones are well. We tried calling you and left a voicemail.</p>
<p>We are glad to inform you that we can get your order delivered any day next week between Monday - Friday via FedEx courier company. The delivery shall take place anytime between 8am and 6pm on the delivery day.</p>
<p>It would be highly appreciated if you would let us know which day is okay for you to accept the delivery.</p>
<p>If there is anything else we can assist with, please do not hesitate to contact us.</p>
<p>Kind regards,<br>{{staff_name}}.</p>`,
    mustContain: ["We tried calling you and left a voicemail", "via FedEx courier company", "{{staff_name}}"],
  },
  {
    key: "tracking",
    label: "Tracking details (FedEx)",
    subject: "Your Order Tracking Details : {{site_name}}",
    body: `<p>Dear {{customer_name}},</p>
<p>Your order has been dispatched via <strong>FedEx</strong>. Please find your tracking details below:</p>
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f0f7ff;border:1px solid #c8dff5;border-radius:6px;margin:16px 0;text-align:center;">
  <tr>
    <td style="padding:16px;">
      <div style="font-size:12px;color:#555;margin-bottom:6px;text-transform:uppercase;letter-spacing:0.5px;">Tracking Number</div>
      <div style="font-size:22px;font-weight:bold;color:#4D403A;letter-spacing:1px;">{{tracking_number}}</div>
    </td>
  </tr>
</table>
<p style="text-align:center;">
  <a href="https://www.fedex.com/en-gb/tracking.html" target="_blank"
     style="display:inline-block;background:#4D403A;color:#fff;padding:11px 28px;border-radius:5px;text-decoration:none;font-weight:bold;">
    Track on FedEx Website
  </a>
</p>
<p>Thank you for shopping with us.</p>
<p>Warm regards,<br>Delivery Department<br>{{site_name}}</p>`,
    mustContain: ["dispatched via <strong>FedEx</strong>", "Track on FedEx Website"],
  },
  {
    key: "delivery.confirmed",
    label: "Delivery confirmed",
    subject: "Order No. {{order_number}} : Delivery Confirmed : {{site_name}}",
    body: `<p>Hi <strong>{{customer_first_name}}</strong>,</p>
<p>Thank you for confirming your delivery.</p>
<p>Your delivery is now scheduled for <strong>{{delivery_date}}</strong>.</p>
<p>If you need any further information, please email us at
   <a href="mailto:{{customer_service_email}}" style="color:#4D403A;">{{customer_service_email}}</a>.</p>
<p>Thank you for your order.<br>Kind regards,<br>Customer Service<br>{{site_name}}</p>`,
    mustContain: ["Thank you for confirming your delivery", "is now scheduled for"],
  },
  {
    key: "delivery.rescheduled",
    label: "Delivery rescheduled",
    subject: "Order No. {{order_number}} : Delivery Rescheduled : {{site_name}}",
    body: `<p>Dear <strong>{{customer_first_name}}</strong>,</p>
<p>We are sorry, but we have had to reschedule the delivery of the items below on your order <strong>{{order_number}}</strong>.</p>
<p><strong>Reason:</strong> {{reason}}</p>
${itemsTable("Delivery", "To be rearranged")}
<p>We will contact you shortly with a new delivery date. If you have any questions in the meantime, please email us at
   <a href="mailto:{{deliveries_email}}" style="color:#4D403A;">{{deliveries_email}}</a>.</p>
<p>We apologise for any inconvenience.<br>Warm regards,<br>Delivery Team<br>{{site_name}}</p>`,
    mustContain: ["we have had to reschedule the delivery", "We will contact you shortly with a new delivery date"],
  },
  {
    key: "delivery.date_chosen",
    label: "Delivery date chosen by customer",
    subject: "Delivery Confirmation : {{site_name}}",
    body: `<p>Dear {{customer_name}},</p>
<p>Thank you for confirming your delivery for {{order_number}}.</p>
<p>Your order is scheduled for delivery on {{delivery_date}}.</p>
<p>Please note this is an all day service and items will be delivered to you anytime between 8AM &amp; 5PM.</p>
<p>Best regards,</p>
<p>Delivery Department.</p>
<p>{{site_name}}</p>`,
    mustContain: ["Thank you for confirming your delivery for", "between 8AM &amp; 5PM"],
  },
  {
    key: "delivery.update",
    label: "Delivery update (customer cannot accept)",
    subject: "Order No. {{order_number}} : Delivery Update : {{site_name}}",
    body: `<p>Hi <strong>{{customer_first_name}}</strong>,</p>
<p>Thank you for letting us know.</p>
<p>We have taken your delivery off the current schedule. We will be in touch again by <strong>Wednesday 6:00pm</strong> to arrange a new delivery date.</p>
<p>In the meantime, if you need any further information please email us at
   <a href="mailto:{{deliveries_email}}" style="color:#4D403A;">{{deliveries_email}}</a>.</p>
<p>Thank you for your patience.<br>Warm regards,<br>Customer Service<br>{{site_name}}</p>`,
    mustContain: ["taken your delivery off the current schedule", "Wednesday 6:00pm"],
  },
  {
    key: "delivery.new_date",
    label: "Delivery rescheduled to a new date (customer to confirm)",
    subject: "Order No. {{order_number}} : Delivery Rescheduled : {{site_name}}",
    body: NEW_DATE_BODY,
    mustContain: ["Your delivery has been rescheduled", "CLICK HERE TO CONFIRM", "{{confirm_link}}"],
  },
  {
    key: "delivery.not_confirmed",
    label: "Delivery not confirmed (new delivery in 24-72 hours)",
    subject: "Order No. {{order_number}} : Delivery Not Confirmed : {{site_name}}",
    body: `<p>Dear <strong>{{customer_first_name}}</strong>,</p>
<p>We did not get any confirmation from you for the delivery of the items below on your order <strong>{{order_number}}</strong>.</p>
${itemsTable("Delivery Date", "{{line_delivery_date}}")}
<p>We will be arranging another delivery within the next <strong>24&ndash;72 hours</strong> and will be in touch with the new date.</p>
<p>If you have any questions in the meantime, please email us at
   <a href="mailto:{{deliveries_email}}" style="color:#4D403A;">{{deliveries_email}}</a>.</p>
<p>Thank you for your patience.<br>Warm regards,<br>Delivery Team<br>{{site_name}}</p>`,
    mustContain: ["We did not get any confirmation from you", "24&ndash;72 hours"],
  },
  {
    key: "enquiry.reply",
    label: "Ticket reply notification",
    subject: "Ticket {{ticket_number}} has been replied : {{site_name}}",
    body: `<p>Hi <strong>{{customer_first_name}}</strong>,</p>
<p>We have replied to your support request.</p>
<p>To view the response, please log in to your account at:<br>
   <a href="{{site_url}}Current-Tickets.html&amp;tokenNumber={{ticket_number}}" style="color:#4D403A;">{{site_url}}Current-Tickets.html</a>
</p>
<p>Thank you for using {{site_name}}. Please feel free to get back in touch if you need further help.</p>
<p>{{site_name}} Support Team<br>Tel: {{site_phone}}</p>
<hr style="border:none;border-top:1px solid #eee;margin:16px 0;">
<p style="font-size:11px;color:#595959;">
TDC OF LEICESTER LTD T/A {{site_name}}<br>
Registered office: Unit 1, 15 Bakewell Road, Loughborough, LE11 5QY, United Kingdom.<br>
Company Registration Number 11530227
</p>`,
    mustContain: ["We have replied to your support request", "Company Registration Number 11530227"],
  },
  {
    key: "invoice",
    label: "Order invoice (text only)",
    subject: "Order Invoice : {{order_number}} : {{site_name}}",
    body: `<p>Dear <strong>{{customer_first_name}}</strong>,</p>
<p>Please find the items on your order <strong>{{order_number}}</strong> below.</p>
${OPEN}
  ${HEAD}
    <th style="text-align:left;${TH}">Item</th>
    <th style="text-align:center;${TH}width:60px;">Qty</th>
  </tr>
  {{#lines}}<tr>
    <td style="padding:8px;">{{line_name}}<br><span style="font-size:12px;color:#666;">{{line_options}}</span></td>
    <td style="text-align:center;padding:8px;">{{line_qty}}</td>
  </tr>{{/lines}}
</table>
<p>${"Warm regards,<br>Customer Service<br>{{site_name}}"}</p>`,
    mustContain: ["items on your order", "Qty"],
  },
  {
    key: "refund.initiated",
    label: "Refund initiated",
    subject: "Refund Initiated - Order {{order_number}} : {{site_name}}",
    body: `<p>Hi,</p>
<p>Just a quick email to let you know we have now issued your refund back to the same mode of payment from which you have paid us with.</p>
<p>Please note that, depending on your bank, it may take <strong>24 to 48 hours</strong> for the refund to reflect in your account.</p>
<p>If there's anything else we can help with, do not hesitate to contact us.</p>
<p>Regards,<br><strong>CFS Team</strong></p>`,
    mustContain: ["we have now issued your refund"],
  },
  {
    key: "bulk.customer",
    label: "Bulk message to customers",
    subject: "Order update: {{order_numbers}} : {{site_name}}",
    body: `<p>{{message}}</p>`,
    mustContain: ["{{message}}"],
  },
  {
    key: "supplier.order_form",
    label: "Supplier order form",
    subject: "Order Form : {{site_name}}",
    body: `<div style="font-size:22px;font-weight:bold;color:#111827;">Order Form</div>
<p><strong>Order To:</strong> {{manufacturer}}<br><strong>Order Ref#:</strong> {{order_number}}</p>
<div style="font-size:16px;font-weight:bold;color:#111827;margin:12px 0;">Order Details</div>
${OPEN}
  ${HEAD}
    <th style="text-align:left;${TH}">Item</th>
    <th style="text-align:left;${TH}">Size/Colour/Finish</th>
    <th style="text-align:center;${TH}width:60px;">Qty</th>
  </tr>
  {{#lines}}<tr>
    <td style="padding:8px;">{{line_name}}</td>
    <td style="padding:8px;">{{line_options}}</td>
    <td style="text-align:center;padding:8px;">{{line_qty}}</td>
  </tr>{{/lines}}
</table>
<div style="font-size:13px;font-weight:bold;color:#111827;margin-bottom:6px;">Notes</div>
<ul style="margin:0;padding-left:18px;font-size:13px;color:#374151;line-height:20px;">
  <li>Please confirm by written email receipt of this order form.</li>
  <li>If the product ordered is discontinued or if you find a discrepancy in our cost price or product code, please email us your updated price list and product details.</li>
  <li>All Order Confirmations and queries must be sent to: <strong>{{customer_service_email}}</strong></li>
</ul>`,
    mustContain: ["Please confirm by written email receipt of this order form", "All Order Confirmations and queries must be sent to"],
  },
  {
    // Legacy accountsPayToSupplier_batchAction.php (Create Payment Batch & Draft Email on Pay To Supplier).
    key: "supplier.payment_advice",
    label: "Supplier payment advice",
    subject: "Payment Advice - Invoice {{invoice_number}} : {{site_name}}",
    body: `<div style="font-size:22px;font-weight:bold;color:#111827;">Payment Advice</div>
<p style="margin:4px 0 16px 0;color:#6b7280;">Invoice #{{invoice_number}}</p>
<p>Dear {{manufacturer}},</p>
<p>Please find below the order-lines included in this payment batch. Payment is being processed against invoice <b>#{{invoice_number}}</b>.</p>
${OPEN}
  ${HEAD}
    <th style="text-align:left;${TH}">Order No</th>
    <th style="text-align:left;${TH}">Item</th>
    <th style="text-align:center;${TH}width:60px;">Qty</th>
    <th style="text-align:right;${TH}width:110px;">Cost</th>
  </tr>
  {{#lines}}<tr>
    <td style="padding:8px;">{{line_order_number}}</td>
    <td style="padding:8px;">{{line_name}}<br><span style="font-size:12px;color:#666;">{{line_options}}</span></td>
    <td style="text-align:center;padding:8px;">{{line_qty}}</td>
    <td style="text-align:right;padding:8px;">{{line_cost}}</td>
  </tr>{{/lines}}
  <tr>
    <td colspan="3" style="text-align:right;padding:8px;font-weight:bold;">Total</td>
    <td style="text-align:right;padding:8px;font-weight:bold;">{{total_amount}}</td>
  </tr>
</table>
<p style="font-size:13px;color:#6b7280;">If you have any questions about this payment advice, please reply to this email.</p>`,
    mustContain: ["Payment Advice", "Please find below the order-lines included in this payment batch", "If you have any questions about this payment advice, please reply to this email."],
  },
  {
    key: "supplier.chaseup",
    label: "Supplier chase-up",
    subject: "Order Chase Up Form : {{site_name}}",
    body: `<div style="font-size:22px;font-weight:bold;color:#111827;">Order Chase Up Form</div>
<p><strong>To:</strong> {{manufacturer}}</p>
${OPEN}
  ${HEAD}
    <th style="text-align:left;${TH}">Item</th>
    <th style="text-align:left;${TH}">Size/Colour/Finish</th>
    <th style="text-align:center;${TH}width:60px;">Qty</th>
  </tr>
  {{#lines}}<tr>
    <td style="padding:8px;">{{line_name}}</td>
    <td style="padding:8px;">{{line_options}}</td>
    <td style="text-align:center;padding:8px;">{{line_qty}}</td>
  </tr>{{/lines}}
</table>`,
    mustContain: ["Order Chase Up Form"],
  },
  {
    key: "expected_date",
    label: "Expected date (needs staff wording)",
    subject: "Expected Delivery Date : Order No. {{order_number}} : {{site_name}}",
    body: `<p>Dear <strong>{{customer_first_name}}</strong>,</p>
<p>The expected date for the items below on your order <strong>{{order_number}}</strong> is <strong>{{expected_date}}</strong>.</p>
${itemsTable("Expected Date", "{{line_expected_date}}")}
<p>Warm regards,<br>Customer Service<br>{{site_name}}</p>`,
    mustContain: ["The expected date for the items below"],
  },
  {
    key: "review.request",
    label: "Review request (needs the review page link)",
    subject: "How was your order {{order_number}}? : {{site_name}}",
    body: `<p>Dear <strong>{{customer_first_name}}</strong>,</p>
<p>Thank you for your order <strong>{{order_number}}</strong> with {{site_name}}. We hope you are enjoying your new furniture.</p>
<p>If you have a moment, we would be very grateful if you could leave us a short review of your experience. It helps other customers and helps us improve.</p>
<p>Please add your review here: <a href="{{site_url}}" style="color:#4D403A;">{{site_url}}</a></p>
<p>Warm regards,<br>Customer Service<br>{{site_name}}</p>`,
    mustContain: ["leave us a short review"],
  },
];

// The Trustpilot invitation the old Review Eligible button sent (updateReviewEligibility.php). It is not a customer email: it goes to the site's
// Trustpilot invitation address, and Trustpilot reads the JSON block in it and sends the customer its own invitation.
const escHtml = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
// JSON inside a script tag must never contain a closing tag or an HTML comment start.
const safeJson = (value) => JSON.stringify(value, null, 2).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");

/**
 * { subject, html } for one order. products: [{ productUrl, imageUrl, name, sku, brand }]; url and image are left out when not known.
 * Subject and first line are the old ones: "<site> Trustpilot Review Request : <order no>".
 */
export function buildTrustpilotInvitation({ siteName, orderNumber, customerName, customerEmail, products }) {
  const reference = String(orderNumber ?? "").replace(/^#/, "");
  const heading = `${siteName} Trustpilot Review Request : ${reference}`;
  const payload = {
    recipientName: String(customerName ?? "").trim(),
    recipientEmail: String(customerEmail ?? "").trim(),
    referenceId: reference,
    products: (products ?? []).map((p) => Object.fromEntries(Object.entries({ productUrl: p.productUrl, imageUrl: p.imageUrl, name: p.name, sku: p.sku, brand: p.brand }).filter(([, v]) => v))),
  };
  const rows = payload.products
    .map((p) => `<tr><td style="padding:8px 10px;border-bottom:1px solid #e5e0dc;">${escHtml(p.name)}${p.brand ? `<br><span style="font-size:12px;color:#777;">${escHtml(p.brand)}</span>` : ""}</td><td style="padding:8px 10px;border-bottom:1px solid #e5e0dc;white-space:nowrap;">${escHtml(p.sku ?? "")}</td></tr>`)
    .join("");
  const visible = `<p style="font-size:18px;margin:0 0 14px;"><strong>${escHtml(heading)}</strong></p>
<p style="margin:0 0 14px;">This is the review invitation for order <strong>${escHtml(reference)}</strong>. Trustpilot reads the details below and sends the customer its own invitation.</p>
<table style="width:100%;border-collapse:collapse;margin:0 0 14px;font-size:14px;">
  <tr><td style="padding:8px 10px;background:#f6f3f1;width:140px;"><strong>Customer</strong></td><td style="padding:8px 10px;border-bottom:1px solid #e5e0dc;">${escHtml(payload.recipientName)}</td></tr>
  <tr><td style="padding:8px 10px;background:#f6f3f1;"><strong>Email</strong></td><td style="padding:8px 10px;border-bottom:1px solid #e5e0dc;">${escHtml(payload.recipientEmail)}</td></tr>
  <tr><td style="padding:8px 10px;background:#f6f3f1;"><strong>Order</strong></td><td style="padding:8px 10px;border-bottom:1px solid #e5e0dc;">${escHtml(reference)}</td></tr>
</table>
${rows ? `<table style="width:100%;border-collapse:collapse;margin:0 0 14px;font-size:14px;"><tr><th align="left" style="padding:8px 10px;background:#4D403A;color:#fff;">Item</th><th align="left" style="padding:8px 10px;background:#4D403A;color:#fff;">Product code</th></tr>${rows}</table>` : ""}`;
  // Content only (no layout): the caller puts it inside the shop's email layout. The script block is invisible to the reader.
  return {
    subject: heading,
    html: `${visible}
<script type="application/json+trustpilot">
${safeJson(payload)}
</script>`,
  };
}

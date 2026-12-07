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
  return {
    subject: heading,
    html: `<p>${escHtml(heading)}</p>\n<script type="application/json+trustpilot">\n${safeJson(payload)}\n</script>`,
  };
}

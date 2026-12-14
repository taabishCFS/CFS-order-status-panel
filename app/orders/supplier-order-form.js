// The supplier ORDER FORM shown before Process Order sends it (the old orderProcess.php page): who it is ordered from, who is ordering,
// where it is delivered, the items with their codes, and the note. One form per brand and order. Nothing here sends anything.

const props = (line) => (Array.isArray(line.properties) ? line.properties : []).filter((p) => p?.key && !String(p.key).startsWith("_"));

/** Size and colour/finish text for a line: configuration properties named like a size go in Size, the rest in Colour/Finish, else the option text. */
export function sizeAndFinish(line) {
  const list = props(line);
  if (list.length) {
    const size = list.filter((p) => /size|width|length|dimension/i.test(p.key)).map((p) => String(p.value));
    const finish = list.filter((p) => !/size|width|length|dimension/i.test(p.key)).map((p) => `${p.key}: ${p.value}`);
    return { size: size.join(", "), finish: finish.join(", ") };
  }
  const variant = line.variantTitle && line.variantTitle !== "Default Title" ? line.variantTitle : "";
  return { size: "", finish: variant };
}

const lineRow = (l) => ({ item: l.title ?? "", code: l.sku ?? "", ...sizeAndFinish(l), qty: l.quantity });

// The supplier delivers to the customer, so Deliver To is the order's shipping address, phone numbers and email.
function deliverTo(order) {
  let a = order?.shippingAddress ?? {};
  if (typeof a === "string") {
    try { a = JSON.parse(a) ?? {}; } catch { a = {}; }
  }
  const lines = [a.address1, a.address2, a.city, a.province, a.country, a.zip, ...new Set([a.phone, order?.phone]), order?.email];
  return { name: a.name || order?.customerName || "", address: lines.filter((x) => x && String(x).trim()).join("\n") };
}

/**
 * @param {{ emails: Map<string, {brand:string, orderId:string, lines:object[]}>, contacts: Map<string, object>, orderById: Map<string, object>,
 *   siteFor: (order: object|undefined) => object, company: {legalName:string, address:string}, now: Date }} input
 */
export function buildOrderForms({ emails, contacts, orderById, siteFor, company, now }) {
  return [...emails.values()].map((e) => {
    const order = orderById.get(e.orderId);
    const site = siteFor(order);
    const contact = contacts.get(e.brand) ?? {};
    return {
      brand: e.brand,
      orderName: order?.name ?? "",
      date: now.toISOString(),
      logoUrl: site.logoUrl ?? "",
      orderTo: { name: e.brand, address: contact.address ?? "", email: contact.email ?? "", cc: contact.cc ?? "" },
      orderFrom: { name: `${company.legalName}, T/A ${site.name}`, address: company.address, phone: site.phone ?? "", email: site.accountsEmail ?? "" },
      deliverTo: deliverTo(order),
      serviceEmail: site.serviceEmail ?? "",
      lines: e.lines.map(lineRow),
    };
  });
}

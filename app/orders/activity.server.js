// Activity log events that live in the app's own tables (the order's history in Shopify is read separately by the page):
// customer emails queued or sent, internal notes, and the review request. Newest first.
const LIMIT = 200;

const emailText = (r) => {
  const who = r.recipient ?? "no email address";
  if (r.status === "skipped") return `Email "${r.subject}" not sent to ${who}: ${r.error ?? "skipped"}`;
  if (r.status === "failed") return `Email "${r.subject}" to ${who} failed${r.error ? `: ${r.error}` : ""}`;
  if (r.status === "sent") return `Email "${r.subject}" sent to ${who}${r.mode === "log" ? " (logged only, not sent)" : r.mode === "test" ? " (test mode)" : ""}`;
  return `Email "${r.subject}" to ${who} is ${r.status}`;
};

export async function listActivity(db, shop, orderId) {
  const [emails, notes, review] = await Promise.all([
    db.emailOutbox.findMany({ where: { shop, orderId, kind: "customer" }, orderBy: { createdAt: "desc" }, take: LIMIT, select: { id: true, subject: true, recipient: true, status: true, error: true, mode: true, actorName: true, createdAt: true } }),
    db.orderNote.findMany({ where: { shop, orderId }, orderBy: { id: "desc" }, take: LIMIT, include: { files: { select: { id: true } } } }),
    db.orderReview.findUnique({ where: { shop_orderId: { shop, orderId } } }),
  ]);
  const events = [
    ...emails.map((r) => ({ id: `email-${r.id}`, at: r.createdAt, by: r.actorName ?? "System", type: "Email", text: emailText(r) })),
    ...notes.map((n) => ({ id: `note-${n.id}`, at: n.createdAt, by: n.authorName, type: "Internal note", text: `${n.text ? n.text.slice(0, 160) + (n.text.length > 160 ? "…" : "") : "(no text)"}${n.files.length ? ` · ${n.files.length} file${n.files.length === 1 ? "" : "s"}` : ""}` })),
  ];
  if (review?.eligible || review?.requestSent) {
    events.push({ id: "review", at: review.sentAt ?? review.updatedAt, by: review.updatedByName ?? "Staff", type: "Review", text: review.requestSent ? "Marked review eligible; Trustpilot invitation sent" : "Marked review eligible" });
  }
  return events.sort((a, b) => new Date(b.at) - new Date(a.at)).map((e) => ({ ...e, at: new Date(e.at).toISOString() }));
}

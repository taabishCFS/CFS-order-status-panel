// The rules of the support tickets panel that need no database: statuses, which words mean which department,
// order numbers in a text, and which staff member a new ticket goes to.

export const STATUSES = ["new", "open", "pending", "resolved", "closed"];
export const STATUS_LABEL = { new: "New", open: "Open", pending: "Pending", resolved: "Resolved", closed: "Closed" };
export const QUEUES = ["support", "sales"];
/** Statuses that still need someone: they count towards a person's workload. */
export const ACTIVE = ["new", "open", "pending"];

/** The mailboxes and departments a shop starts with (the team's own addresses). Staff are added to departments on the settings page. */
export const DEFAULT_MAILBOXES = [
  { address: "customerservice@cfsonline.co.uk", name: "Customer service", queue: "support", defaultDepartment: null },
  { address: "deliveries@cfsonline.co.uk", name: "Deliveries", queue: "support", defaultDepartment: "Delivery" },
  { address: "hello@cfsonline.co.uk", name: "Sales enquiries", queue: "sales", defaultDepartment: "Sales" },
];
export const DEFAULT_DEPARTMENTS = [
  { name: "Delivery", queue: "support", keywords: ["deliver", "delivery", "courier", "driver", "arrive", "arrival", "tracking", "slot", "when will", "where is my", "late"] },
  { name: "Refund", queue: "support", keywords: ["refund", "money back", "reimburse", "return", "chargeback"] },
  { name: "Cancellation", queue: "support", keywords: ["cancel", "cancellation", "change my mind", "no longer want"] },
  { name: "Sales", queue: "sales", keywords: [] },
];

export const isStatus = (s) => STATUSES.includes(s);

/** "Re: Fwd: Where is my order?" becomes "where is my order?" so replies to the same subject can be told apart from new ones. */
export const plainSubject = (subject) => String(subject ?? "").replace(/^(\s*(re|fw|fwd|aw|sv)\s*:\s*)+/i, "").trim().toLowerCase();

/** The department whose keywords appear most in the text (the subject counts double). null when none match. */
export function classifyDepartment(subject, body, departments) {
  const subj = String(subject ?? "").toLowerCase();
  const text = String(body ?? "").toLowerCase();
  let best = null;
  let bestScore = 0;
  for (const d of departments) {
    if (d.active === false) continue;
    let score = 0;
    for (const k of d.keywords ?? []) {
      const w = String(k).trim().toLowerCase();
      if (!w) continue;
      if (subj.includes(w)) score += 2;
      if (text.includes(w)) score += 1;
    }
    if (score > bestScore) { best = d.name; bestScore = score; }
  }
  return best;
}

// A site prefix and digits (UD3304, CFS1052) or a hash and digits (#1052).
const ORDER_TOKEN = /(?:\b(UD|CFS|TFS|FURN|MM)\s?#?(\d{3,7})\b)|(?:#\s?(\d{3,7})\b)/gi;

/** Order numbers written in a text: [{ prefix: "UD" | null, digits: "3304" }], each once, in order of appearance. */
export function orderNumbersIn(text) {
  const seen = new Set();
  const out = [];
  for (const m of String(text ?? "").matchAll(ORDER_TOKEN)) {
    const prefix = m[1] ? m[1].toUpperCase() : null;
    const digits = m[2] ?? m[3];
    const key = `${prefix ?? ""}${digits}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ prefix, digits });
  }
  return out;
}

/** True for mail that is not a customer: our own addresses, no-reply senders and bulk mail. */
export function isAutoSender(address, ownAddresses = []) {
  const a = String(address ?? "").trim().toLowerCase();
  if (!a) return true;
  if (ownAddresses.some((o) => String(o).trim().toLowerCase() === a)) return true;
  return /^(no-?reply|do-?not-?reply|mailer-daemon|postmaster|bounce)/i.test(a.split("@")[0]);
}

/**
 * The staff member with the fewest tickets still to do, among the department's people. `staff` is [{ staffId, name }] and `open` maps a
 * staffId to how many active tickets they hold. A tie goes to whoever is first in the list. null when the department has nobody.
 */
export function pickOwner(staff, open) {
  let best = null;
  for (const s of staff ?? []) {
    const n = open.get(s.staffId) ?? 0;
    if (!best || n < best.n) best = { s, n };
  }
  return best ? best.s : null;
}

/** The status after a new customer message: a closed, resolved or pending ticket is opened again; New and Open stay. */
export const statusAfterCustomerMessage = (status) => (status === "new" || status === "open" ? status : "open");

/** What staff type for a rule, cleaned up: an address or domain in lower case without a leading "*@" or "@", or the subject words. null when empty. */
export function cleanRulePattern(kind, text) {
  let t = String(text ?? "").trim().toLowerCase().slice(0, 120);
  if (kind === "sender") t = t.replace(/^\*?@/, "").replace(/^<|>$/g, "");
  return t || null;
}

/** The first rule that says this mail is not a ticket, or null. rules = [{ kind, pattern }]. A sender rule is a whole address or a domain (also its sub-domains). */
export function blockingRule(rules, { from, subject }) {
  const addr = String(from ?? "").trim().toLowerCase();
  const domain = addr.includes("@") ? addr.split("@").pop() : addr;
  const subj = String(subject ?? "").toLowerCase();
  for (const r of rules ?? []) {
    const p = String(r.pattern ?? "").toLowerCase();
    if (!p) continue;
    if (r.kind === "sender" && (p.includes("@") ? addr === p : domain === p || domain.endsWith(`.${p}`))) return r;
    if (r.kind === "subject" && subj.includes(p)) return r;
  }
  return null;
}

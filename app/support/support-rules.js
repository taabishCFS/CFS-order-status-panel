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
  { address: "deliveries@cfsonline.co.uk", name: "Deliveries", queue: "support", defaultDepartment: null },
  { address: "hello@cfsonline.co.uk", name: "Sales enquiries", queue: "sales", defaultDepartment: null },
  { address: "accounts@cfsonline.co.uk", name: "Accounts", queue: "support", defaultDepartment: null },
];
export const DEFAULT_DEPARTMENTS = [
  { name: "Delivery", queue: "support", keywords: ["deliver", "delivery", "courier", "driver", "arrive", "arrival", "tracking", "slot", "when will", "where is my", "late"] },
  { name: "Refund", queue: "support", keywords: ["refund", "money back", "reimburse", "chargeback"] },
  { name: "Returns", queue: "support", keywords: ["return", "send it back", "collect it", "change of mind", "changed my mind", "wrong item", "wrong product"] },
  { name: "Damages and service issues", queue: "support", keywords: ["damage", "damaged", "broken", "defect", "faulty", "fault", "scratch", "missing part", "missing parts", "fitting", "fittings", "screws", "not as described", "service issue"] },
  { name: "Accounts", queue: "support", keywords: ["invoice", "receipt", "vat", "statement", "payment", "paid", "balance", "card", "bank transfer", "finance"] },
  { name: "Trade", queue: "support", keywords: ["trade", "trade account", "wholesale", "bulk order", "business account", "designer"] },
  { name: "Cancellation", queue: "support", keywords: ["cancel", "cancellation", "no longer want"] },
  { name: "Sales", queue: "sales", keywords: ["price", "in stock", "availability", "quote", "enquiry", "interested", "do you have", "can you supply"] },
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
// UD3304, CFS 1052, #1052, and how customers write it in words: "order 1052", "order no 1052", "order number: 1052".
const ORDER_TOKEN = /(?:\b(UD|CFS|TFS|FURN|MM)\s?#?(\d{3,7})\b)|(?:#\s?(\d{3,7})\b)|(?:\border\s*(?:no\.?|number|num\.?|ref(?:erence)?)?\s*[:#]?\s*(\d{3,7})\b)/gi;

/** Order numbers written in a text: [{ prefix: "UD" | null, digits: "3304" }], each once, in order of appearance. */
export function orderNumbersIn(text) {
  const seen = new Set();
  const out = [];
  for (const m of String(text ?? "").matchAll(ORDER_TOKEN)) {
    const prefix = m[1] ? m[1].toUpperCase() : null;
    const digits = m[2] ?? m[3] ?? m[4];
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

export const OVERDUE_HOURS = 24;

/** True when a customer has waited longer than `hours` for an answer on a ticket that still needs someone. */
export function isOverdue(t, now = Date.now(), hours = OVERDUE_HOURS) {
  if (!ACTIVE.includes(t.status) || !t.lastCustomerAt) return false;
  const customer = new Date(t.lastCustomerAt).getTime();
  if (t.lastStaffAt && new Date(t.lastStaffAt).getTime() >= customer) return false;
  return now - customer > hours * 3600 * 1000;
}

const POSTCODE = /\b([A-Z]{1,2}\d[A-Z\d]?)\s?(\d[A-Z]{2})\b/gi;
/** UK postcodes written in a text, in a plain form with no space (SW1A1AA), each once. */
export function postcodesIn(text) {
  return [...new Set([...String(text ?? "").matchAll(POSTCODE)].map((m) => `${m[1]}${m[2]}`.toUpperCase()))];
}
export const plainPostcode = (p) => String(p ?? "").replace(/\s+/g, "").toUpperCase();

const FREE_MAIL = new Set(["gmail.com", "googlemail.com", "yahoo.com", "yahoo.co.uk", "hotmail.com", "hotmail.co.uk", "outlook.com", "live.com", "live.co.uk", "icloud.com", "aol.com", "msn.com", "btinternet.com", "sky.com", "talktalk.net", "virginmedia.com", "me.com", "protonmail.com"]);
/** True when the sender is one of our suppliers: the exact address of a supplier contact, or a business domain a supplier uses. contacts = [{ email, cc }]. */
export function isSupplierSender(address, contacts) {
  const a = String(address ?? "").trim().toLowerCase();
  const domain = a.split("@")[1];
  if (!domain) return false;
  for (const c of contacts ?? []) {
    for (const e of `${c.email ?? ""},${c.cc ?? ""}`.split(/[,;\s]+/).map((x) => x.trim().toLowerCase()).filter(Boolean)) {
      if (e === a) return true;
      const d = e.split("@")[1];
      if (d && d === domain && !FREE_MAIL.has(d)) return true;
    }
  }
  return false;
}

/** Subjects of mail that is never a customer ticket, whoever sends it: stock lists, price lists, catalogues and the like. */
export const NOT_CUSTOMER_SUBJECT = /\bstock[\s_-]*list|\bstock[\s_-]*(export|sheet|report|update)\b|\bprice[\s_-]*list|\bnew arrivals?\b|\bcatalogu?e\b|\b(clearance|availability)\s+(list|sheet|report)\b/i;
export const isNotCustomerSubject = (subject) => NOT_CUSTOMER_SUBJECT.test(String(subject ?? ""));

const squash = (t) => String(t ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
/**
 * True when the sender's display name or domain is one of our supplier brands ("Maze Rattan" <stocklist@mazerattan.com>, "Furniture To Go - Customer
 * Service Team"). brands = [{ brand }]. Short brand names (under 5 letters) are only matched against the domain's own name.
 */
export function isBrandSender(fromName, address, brands) {
  const domain = String(address ?? "").toLowerCase().split("@")[1] ?? "";
  if (!domain || FREE_MAIL.has(domain)) return false;
  const label = squash(domain.split(".").slice(0, -1).join("."));
  const name = squash(fromName);
  for (const b of brands ?? []) {
    const brand = squash(b.brand);
    if (brand.length < 4 || brand === "unmapped") continue;
    if (label === brand || (brand.length >= 5 && label.includes(brand))) return true;
    if (brand.length >= 5 && name.includes(brand)) return true;
  }
  return false;
}

/** What "never a ticket from this sender" blocks: the whole domain of a business, or just the address of a free-mail sender. */
export function senderRulePattern(address) {
  const a = String(address ?? "").trim().toLowerCase();
  const domain = a.split("@")[1];
  if (!domain) return null;
  return FREE_MAIL.has(domain) ? a : domain;
}

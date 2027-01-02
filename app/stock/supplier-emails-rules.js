// Pure rules for the supplier emails: the draft wording (editable on the Supplier master page), filling it in, and which reminders are due or unanswered.
import { dueInfo } from "../orders/supplier-master-rules.js";

export const KINDS = { price: "price list", data: "product data" };
export const MIN_FLAG_DAYS = 1;
export const MAX_FLAG_DAYS = 365;
const MAX_TEXT = 4000;

/** The draft wording, used until the team saves their own. {supplier}, {what}, {date}, {list}, {company} are filled in when sent. */
export const DEFAULT_TEXTS = {
  reminderSubject: "Please send your latest {what} - {supplier}",
  reminderBody: "Hello,\n\nIt is time for our regular update of your {what}. The last one we have is dated {date}.\n\nPlease reply with your latest {what}, or tell us if nothing has changed.\n\nThank you,\n{company}",
  missingSubject: "Products to check on your stock list - {supplier}",
  missingBody: "Hello,\n\nWe compared your latest stock list with the products we sell from you.\n\n{list}\n\nPlease tell us if any of these have been renamed, recoded or discontinued, and send any new products we should add.\n\nThank you,\n{company}",
};
export const TEXT_KEYS = Object.keys(DEFAULT_TEXTS);

/** The saved wording with the draft filling any gap. */
export const textsOf = (saved) => Object.fromEntries(TEXT_KEYS.map((k) => [k, typeof saved?.[k] === "string" && saved[k].trim() ? saved[k] : DEFAULT_TEXTS[k]]));

/** Checks what staff typed for the wording: { texts } (only keys given) or { error, message }. An empty text goes back to the draft. */
export function readTexts(input) {
  const out = {};
  for (const k of TEXT_KEYS) {
    if (!(k in (input ?? {}))) continue;
    const t = String(input[k] ?? "").replace(/\r\n/g, "\n").trim();
    if (t.length > MAX_TEXT) return { error: "bad_request", message: "That text is too long." };
    out[k] = t;
  }
  return { texts: out };
}

const esc = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Fills {name} slots. Values are plain text; `html` returns the body as safe HTML paragraphs (a {list} value may be given as ready HTML). */
export function fill(template, vars, { html = false, rawKeys = [] } = {}) {
  const put = (t) => String(t).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? (html && !rawKeys.includes(k) ? esc(vars[k]) : String(vars[k])) : m));
  if (!html) return put(template);
  return String(template).split(/\n{2,}/).map((para) => `<p>${put(para).replace(/\n/g, "<br>")}</p>`).join("");
}

/** The reminder a supplier needs now for one kind, or null: it is due (past the due date) and not yet sent for that due date. */
export function reminderDue(supplier, kind, months, today, sent) {
  if (!supplier.active || !String(supplier.supplierEmail ?? "").trim()) return null;
  const date = kind === "price" ? supplier.priceDate : supplier.dataDate;
  const info = dueInfo(date, months, today);
  if (info.state !== "overdue" && !(info.state === "soon" && info.daysToDue <= 0)) return null;
  if (sent.some((s) => s.supplierId === supplier.id && s.kind === kind && s.dueKey === info.due)) return null;
  return { kind, due: info.due, date };
}

/** Reminders sent more than `flagDays` ago that nobody answered: the supplier's date is still the one that made it due, and it was not flagged yet. */
export function unanswered(logs, suppliers, months, flagDays, now) {
  const byId = new Map(suppliers.map((s) => [s.id, s]));
  return logs.filter((l) => {
    if (l.flaggedAt || (l.kind !== "price" && l.kind !== "data")) return false;
    if (now.getTime() - l.sentAt.getTime() < flagDays * 86_400_000) return false;
    const s = byId.get(l.supplierId);
    if (!s) return false;
    const date = l.kind === "price" ? s.priceDate : s.dataDate;
    return dueInfo(date, months, "9999-12-31").due === l.dueKey; // a new date moves the due date, so the reminder was answered
  });
}

/** The missing/extra products table as an HTML list (or "" when there is nothing to say). */
export function listHtml({ notInList = [], notInShopify = [] }, limit = 100) {
  const part = (title, rows, line) => (rows.length ? `<p><b>${esc(title)} (${rows.length})</b></p><ul>${rows.slice(0, limit).map((r) => `<li>${esc(line(r))}</li>`).join("")}${rows.length > limit ? `<li>and ${rows.length - limit} more</li>` : ""}</ul>` : "");
  return part("Products we sell that are not on your list", notInList, (r) => `${r.code || r.sku || ""} ${r.title ?? ""}`.trim())
    + part("Codes on your list that we do not have", notInShopify, (r) => String(r.code ?? ""));
}

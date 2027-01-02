// Pure rules for the supplier master list: the choices, reading a sheet row, and working out when a supplier is next asked for a new price or data.

export const SOURCES = { email: "Email", online: "Online", none: "None" };
export const FREQUENCIES = { daily: "Daily", three_weekly: "3 times a week", weekly: "Weekly", none: "None" };
export const MAX_ROWS = 2000;
export const MAX_MONTHS = 24;

const clip = (v, n) => String(v ?? "").trim().slice(0, n);
// The plain text columns of the master sheet, with the longest each may be. (User Name and Password are handled apart: they are stored encrypted.)
export const TEXT_FIELDS = [["stockFormat", 40], ["account", 40], ["delivery", 40], ["paymentTerms", 60], ["creditLimit", 40], ["supplierEmail", 200], ["address", 500], ["contactNo", 80], ["sdPercent", 60], ["markup", 60], ["loginHost", 200], ["inStockWeeks", 4]];
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const validDate = (s) => {
  const m = DATE.exec(s ?? "");
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
};

/** A date as typed in a sheet (2026-12-22, 2026-12-22 00:00:00, or 22/12/2026) as YYYY-MM-DD, or null. */
export function readDate(text) {
  const t = String(text ?? "").trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T].*)?$/.exec(t);
  const uk = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(t);
  const [y, m, d] = iso ? [iso[1], iso[2], iso[3]] : uk ? [uk[3], uk[2], uk[1]] : [null, null, null];
  if (!y) return null;
  const out = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return validDate(out) ? out : null;
}

/** How stock is fetched: email, online (log in and download), scrape (read the website) or none, from the Stock Sources and Stock Format columns. */
export function sourceKind(source, format) {
  if (String(format ?? "").toLowerCase().includes("scrape")) return "scrape";
  return String(source ?? "none");
}

/** "Email" / "Online" as typed in the Stock Sources column: email, online or none. */
export function readSource(source) {
  const s = String(source ?? "").trim().toLowerCase();
  if (s.startsWith("email") || s.startsWith("mail")) return "email";
  if (s.startsWith("online") || s.startsWith("web")) return "online";
  return "none";
}

export function readFrequency(text) {
  const t = String(text ?? "").trim().toLowerCase();
  if (t.startsWith("daily")) return "daily";
  if (/^(3|three)/.test(t)) return "three_weekly";
  if (t.startsWith("week")) return "weekly";
  return "none";
}

/** Adds whole months to a YYYY-MM-DD date (a 31st that does not exist in the new month becomes the last day of it). */
export function addMonths(date, months) {
  const m = DATE.exec(date ?? "");
  if (!m) return null;
  const total = +m[2] - 1 + months;
  const y = +m[1] + Math.floor(total / 12);
  const mo = ((total % 12) + 12) % 12;
  const last = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate();
  return `${y}-${String(mo + 1).padStart(2, "0")}-${String(Math.min(+m[3], last)).padStart(2, "0")}`;
}

const dayNumber = (date) => { const m = DATE.exec(date); return Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86_400_000; };

/**
 * When a supplier is next asked for a new price or data, from its last date: { due, daysSince, daysToDue, state }.
 * state: none (no date), ok, soon (due within 30 days), overdue (past the due date).
 */
export function dueInfo(lastDate, months, today) {
  if (!validDate(lastDate)) return { due: null, daysSince: null, daysToDue: null, state: "none" };
  const due = addMonths(lastDate, months);
  const daysToDue = dayNumber(due) - dayNumber(today);
  return { due, daysSince: dayNumber(today) - dayNumber(lastDate), daysToDue, state: daysToDue < 0 ? "overdue" : daysToDue <= 30 ? "soon" : "ok" };
}

/** What staff typed for one supplier, checked: { value } or { error, message }. */
export function readMasterInput(body) {
  const name = clip(body?.name, 120);
  if (!name) return { error: "bad_request", message: "The supplier needs a name." };
  const out = { name };
  if ("brandId" in body) {
    const t = String(body.brandId ?? "").trim();
    const n = t === "" ? null : Number(t);
    if (n !== null && !(Number.isInteger(n) && n > 0)) return { error: "bad_request", message: "The Brand ID must be a whole number." };
    out.legacyBrandId = n;
  }
  if ("vendor" in body) out.vendor = clip(body.vendor, 120) || null;
  if ("deliveryTime" in body) out.deliveryTime = clip(body.deliveryTime, 60) || null;
  if ("website" in body) out.website = clip(body.website, 200) || null;
  if ("comments" in body) out.comments = clip(body.comments, 500) || null;
  for (const [key, max] of TEXT_FIELDS) if (key in body) out[key] = clip(body[key], max) || null;
  if ("stockSource" in body) { if (!(body.stockSource in SOURCES)) return { error: "bad_request", message: "Choose a stock source from the list." }; out.stockSource = body.stockSource; }
  if ("stockFrequency" in body) { if (!(body.stockFrequency in FREQUENCIES)) return { error: "bad_request", message: "Choose how often stock comes from the list." }; out.stockFrequency = body.stockFrequency; }
  if ("active" in body) out.active = Boolean(body.active);
  for (const kind of ["price", "data"]) {
    if (`${kind}Date` in body) {
      const d = clip(body[`${kind}Date`], 20);
      if (d && !validDate(d)) return { error: "bad_request", message: `The ${kind} date must be a real date (YYYY-MM-DD).` };
      out[`${kind}Date`] = d || null;
    }
    if (`${kind}Note` in body) out[`${kind}Note`] = clip(body[`${kind}Note`], 60) || null;
  }
  return { value: out };
}

/**
 * Sheet rows (as parsed by the page: { line, name, brandId?, deliveryTime?, priceLast?, dataLast?, frequency?, source?, format?, website?, comments? })
 * as { changes, rejected }. A blank cell leaves what the supplier has now. A last-update cell that is not a date is kept as a note.
 */
export function readSheetRows(rows) {
  const changes = [];
  const rejected = [];
  for (const r of rows) {
    const name = clip(r.name, 120);
    if (!name) { rejected.push({ line: r.line ?? null, reason: "The Brand Name is empty." }); continue; }
    const id = r.brandId === undefined || r.brandId === "" ? null : Number.parseInt(r.brandId, 10);
    if (id !== null && !Number.isInteger(id)) { rejected.push({ line: r.line ?? null, reason: `${name}: the Brand ID must be a number.` }); continue; }
    const c = { line: r.line ?? null, name, brandId: id };
    if (r.deliveryTime?.trim()) c.deliveryTime = clip(r.deliveryTime, 60);
    if (r.website?.trim()) c.website = clip(r.website, 200);
    if (r.comments?.trim()) c.comments = clip(r.comments, 500);
    if (r.source?.trim()) c.stockSource = readSource(r.source);
    for (const [key, max] of TEXT_FIELDS) { const t = String(r[key === "stockFormat" ? "format" : key] ?? "").trim(); if (t) c[key] = clip(t, max); }
    if (r.loginUser?.trim()) c.loginUser = clip(r.loginUser, 200);
    if (r.loginPassword?.trim()) c.loginPassword = clip(r.loginPassword, 200);
    if (r.frequency?.trim()) c.stockFrequency = readFrequency(r.frequency);
    for (const [kind, text] of [["price", r.priceLast], ["data", r.dataLast]]) {
      const t = String(text ?? "").trim();
      if (!t) continue;
      const d = readDate(t);
      if (d) { c[`${kind}Date`] = d; c[`${kind}Note`] = null; } else { c[`${kind}Date`] = null; c[`${kind}Note`] = clip(t, 60); }
    }
    changes.push(c);
  }
  return { changes, rejected };
}

/** Brand names compared loosely: capitals, brackets, punctuation and the word "furniture" do not matter. */
export const looseName = (s) => String(s ?? "").toLowerCase().replace(/\(.*?\)/g, " ").replace(/\b(furniture|ltd|limited|group|company)\b/g, " ").replace(/[^a-z0-9]+/g, " ").trim();

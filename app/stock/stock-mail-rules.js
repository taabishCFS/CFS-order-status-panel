// Stock lists that arrive by email: which supplier an email is from, what kind of file it carries, and how the supplier's own column
// headings map to the four fields the Stock update page uses. Pure: no database, no network. The column hints are the old stock tool's
// (utils/column_mapper.py), so a supplier file maps the same way here as it did there.

/** The four fields of the standard layout, with the heading each has in the old tool's files. */
export const MAP_FIELDS = [
  { key: "code", label: "Product code" },
  { key: "onHand", label: "on hand" },
  { key: "status", label: "inOutStock" },
  { key: "nextDate", label: "Next Available Date" },
];

const HINTS = {
  code: [
    "product code", "sku", "item no", "item number", "itemno", "code", "ref", "part", "part no", "partno", "jb code", "barcode", "model", "model no",
    "productcode", "prod code", "prodcode", "article", "article no", "article number", "articleno", "supplier code", "supplier ref", "catalog",
    "catalogue", "cat no", "catno",
  ],
  onHand: [
    "on hand", "onhand", "qty", "quantity", "stock", "available", "availability", "units", "quantity on hand", "free stock", "in stock", "stock qty",
    "stock quantity", "stockqty", "current stock", "live stock", "total stock", "balance", "stock available", "qty available", "free qty", "free quantity",
  ],
  status: ["status", "inoutstock", "in out", "stock status", "availability status", "in/out", "in / out", "available status"],
  // No bare "delivery": a "Delivery" column is often a shipping method, not a date (the old tool's Maison Reproductions bug).
  nextDate: [
    "eta", "next stock date", "nextstockdate", "next date", "nextdate", "stock date", "next available", "next available date", "due date", "duedate", "delivery date", "restock date", "restock", "arrival", "arrival date",
    "container arrival", "expected", "expected date", "available date", "availability date", "back in stock", "backorder date",
  ],
};

function guess(key, headers) {
  const lower = headers.map((h) => [h, String(h).toLowerCase().trim()]);
  const hints = HINTS[key];
  for (const [h, l] of lower) if (hints.includes(l)) return h; // an exact match is the most trustworthy
  for (const hint of [...hints].sort((a, b) => b.length - a.length)) for (const [h, l] of lower) if (l.includes(hint)) return h;
  return "";
}

/** A guess at the mapping for these headings: { code, onHand, status, nextDate } with "" where nothing fits. */
export const autoDetect = (headers) => Object.fromEntries(MAP_FIELDS.map((f) => [f.key, guess(f.key, headers)]));

/** The guess, but only when it can run without a person: a product code AND an on-hand or status column. Else null. */
export function autoDetectConfident(headers) {
  const m = autoDetect(headers);
  return m.code && (m.onHand || m.status) ? m : null;
}

/** A saved mapping cleaned up: only the four keys, text values. Null when it has no product code column. */
export function cleanMapping(input) {
  if (!input || typeof input !== "object") return null;
  const out = {};
  for (const f of MAP_FIELDS) out[f.key] = String(input[f.key] ?? "").trim();
  return out.code ? out : null;
}

/** The mapping as the old tool stored it ({"Product code": "SKU", ...}) turned into ours. */
export const fromOldMapping = (old) => cleanMapping(Object.fromEntries(MAP_FIELDS.map((f) => [f.key, old?.[f.label] ?? ""])));

/**
 * The rows of a supplier file as the stock list the Stock update page takes ({ code, onHand, nextDate, status }), using the mapping.
 * `problems` says what the mapping points at that the file does not have.
 */
export function rowsFromTable(headers, records, mapping) {
  const map = cleanMapping(mapping);
  if (!map) return { rows: [], skipped: 0, problems: ["There is no Product code column chosen."] };
  const have = new Set(headers);
  const problems = MAP_FIELDS.filter((f) => map[f.key] && !have.has(map[f.key])).map((f) => `The column "${map[f.key]}" chosen for ${f.label} is not in the file.`);
  if (problems.length) return { rows: [], skipped: 0, problems };
  const get = (rec, key) => (map[key] ? String(rec[map[key]] ?? "").trim() : "");
  const rows = [];
  let skipped = 0;
  for (const rec of records) {
    const code = get(rec, "code");
    if (!code) { skipped += 1; continue; }
    rows.push({ code, onHand: get(rec, "onHand"), nextDate: get(rec, "nextDate"), status: get(rec, "status") });
  }
  return { rows, skipped, problems: [] };
}

/** The bare address of a From header: "Jo Smith <Jo@Acme.com>" gives "jo@acme.com". */
export const addressOf = (from) => (/<([^>]+)>/.exec(String(from ?? ""))?.[1] ?? String(from ?? "").split(",")[0]).trim().toLowerCase();

const splitRule = (text) => String(text ?? "").split(/[;,\s]+/).map((s) => s.trim().toLowerCase()).filter(Boolean);

/** True when the address is one the rule names: a full address, or a domain ("@acme.com" or "acme.com"). */
export function senderMatches(rule, address) {
  const a = String(address ?? "").toLowerCase();
  const domain = a.includes("@") ? a.slice(a.lastIndexOf("@") + 1) : "";
  return splitRule(rule).some((r) => (r.includes("@") && !r.startsWith("@") ? r === a : domain === r.replace(/^@/, "")));
}

/** The separate addresses and domains of a senders rule, lower case, without a leading @ (for a Gmail search). */
export const senderTerms = (text) => splitRule(text).map((t) => t.replace(/^@/, ''));

/** The senders a supplier's stock mail may come from: the Stock mail senders typed for it, else its Supplier Email ID. */
export const sendersOf = (sup) => (String(sup.stockSenders ?? "").trim() ? sup.stockSenders : sup.supplierEmail ?? "");

/**
 * Which supplier an email belongs to. `suppliers` are the active Supplier master rows ({ id, stockSenders, supplierEmail, stockSubject }).
 * A supplier's subject words, when it has any, must appear in the subject. Returns { supplier } | { none: true } | { ambiguous: [ids] }.
 */
export function matchSupplier({ from, subject }, suppliers) {
  const address = addressOf(from);
  const subj = String(subject ?? "").toLowerCase();
  const byAddress = suppliers.filter((s) => senderMatches(sendersOf(s), address));
  const fits = byAddress.filter((s) => splitRuleWords(s.stockSubject).every((w) => subj.includes(w)));
  if (fits.length === 1) return { supplier: fits[0] };
  if (fits.length === 0) return { none: true };
  // Several brands share the sender: the ones with subject words that matched win over those with none.
  const specific = fits.filter((s) => splitRuleWords(s.stockSubject).length > 0);
  return specific.length === 1 ? { supplier: specific[0] } : { ambiguous: fits.map((s) => s.id) };
}
const splitRuleWords = (text) => String(text ?? "").split(/[;,]+/).map((s) => s.trim().toLowerCase()).filter(Boolean);

/** "csv" | "xlsx" | "xls" | "pdf" for a stock-list attachment's file name, else null (pictures, signatures, calendar invites...). */
export function fileKind(filename) {
  const ext = /\.([a-z0-9]+)$/i.exec(String(filename ?? ""))?.[1]?.toLowerCase();
  if (ext === "csv" || ext === "txt") return "csv";
  if (ext === "xlsx" || ext === "xlsm") return "xlsx";
  if (ext === "xls") return "xls";
  if (ext === "pdf") return "pdf";
  return null;
}

/** Comma, semicolon or tab: whichever the first line uses most. */
const sniff = (text) => {
  const first = text.split(/\r?\n/, 1)[0] ?? "";
  const n = (c) => first.split(c).length - 1;
  return [",", ";", "\t"].map((c) => [c, n(c)]).sort((a, b) => b[1] - a[1])[0][0];
};

/** CSV text to rows of cells. Handles quotes, doubled quotes, and line breaks inside quotes. */
export function parseCsv(text) {
  const src = String(text ?? "").replace(/^\uFEFF/, "");
  const sep = sniff(src);
  const out = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i += 1) {
    const c = src[i];
    if (quoted) {
      if (c === '"') { if (src[i + 1] === '"') { cell += '"'; i += 1; } else quoted = false; } else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i += 1;
      row.push(cell); cell = "";
      if (row.some((x) => x.trim() !== "")) out.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim() !== "")) out.push(row);
  return out;
}

/** Rows of cells to { headers, records }: the first row with something in it is the headings; a repeated heading gets " 2", " 3"... */
export function tableFromCells(cells) {
  if (!cells.length) return { headers: [], records: [] };
  const seen = new Map();
  const headers = cells[0].map((h, i) => {
    const base = String(h ?? "").trim() || `Column${i + 1}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return n === 1 ? base : `${base} ${n}`;
  });
  const records = cells.slice(1).map((r) => Object.fromEntries(headers.map((h, i) => [h, String(r[i] ?? "").trim()])));
  return { headers, records };
}

/** The text of a CSV file's bytes: UTF-8, or Latin-1 when that is not valid UTF-8 (the old tool did the same). */
export function decodeText(bytes) {
  const buf = Buffer.from(bytes);
  const utf8 = buf.toString("utf8");
  return utf8.includes("\uFFFD") ? buf.toString("latin1") : utf8;
}

/** A header of a Gmail API message (format=full). */
export const headerOf = (msg, name) => msg.payload?.headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? "";

/** The attachments of a Gmail API message: { filename, attachmentId } or, when Gmail inlines a small one, { filename, data } (bytes). */
export function gmailAttachments(msg) {
  const out = [];
  const walk = (part) => {
    if (!part) return;
    if (part.filename && part.body?.attachmentId) out.push({ filename: part.filename, attachmentId: part.body.attachmentId });
    else if (part.filename && part.body?.data) out.push({ filename: part.filename, data: Buffer.from(String(part.body.data).replace(/-/g, "+").replace(/_/g, "/"), "base64") });
    for (const p of part.parts ?? []) walk(p);
  };
  walk(msg.payload);
  return out;
}

// ---- recognising stock mail by its words (when the sender is not a known address) ----

/** The words that mark a mail as a stock list when the team has not typed its own (editable on the Stock mail page). */
export const DEFAULT_STOCK_WORDS = ["stock", "inventory", "availability"];

/** A comma, semicolon or line separated list of words, lower case, no repeats. */
export const parseWords = (text) => [...new Set(String(text ?? "").split(/[,;\n]+/).map((w) => w.trim().toLowerCase()).filter(Boolean))];
export const wordsOrDefault = (text) => { const w = parseWords(text); return w.length ? w : DEFAULT_STOCK_WORDS; };

const norm = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** True when the subject or an attachment's file name has one of the stock words. */
export function hasStockWords({ subject, filenames }, words) {
  const hay = norm([subject, ...(filenames ?? [])].join(" "));
  return words.some((w) => hay.includes(norm(w)));
}

// A supplier's name without what is in brackets, as words of 4 letters or more (no bare numbers).
const tokensOf = (name) => norm(String(name ?? "").replace(/\([^)]*\)/g, " ")).split(" ").filter((t) => t.length >= 4 && !/^\d+$/.test(t));
const startsWord = (hay, t) => new RegExp(`(^| )${t}`).test(hay);

/**
 * Which supplier a mail is about, from its words: the supplier's name (or one of its Shopify brand names) in the From header, the subject or a
 * file name. Words that many suppliers share ("furniture") do not count. The longest match wins; a tie is ambiguous.
 * `suppliers` carry { id, name, vendor }. Returns { supplier, why } | { none: true } | { ambiguous: [ids] }.
 */
export function guessSupplier({ from, subject, filenames }, suppliers) {
  const freq = new Map();
  for (const s of suppliers) for (const t of new Set(tokensOf(s.name))) freq.set(t, (freq.get(t) ?? 0) + 1);
  const hay = norm([from, subject, ...(filenames ?? [])].join(" "));
  const hits = [];
  for (const s of suppliers) {
    let best = null;
    for (const nm of [s.name, ...String(s.vendor ?? "").split(";")]) {
      const all = tokensOf(nm);
      const toks = all.filter((t) => (freq.get(t) ?? 0) < 3);
      if (toks.length) {
        if (toks.every((t) => startsWord(hay, t)) && (!best || toks.join("").length > best.score)) best = { score: toks.join("").length, why: toks.join(" ") };
      } else if (all.length && norm(nm.replace(/\([^)]*\)/g, " ")) && hay.includes(norm(nm.replace(/\([^)]*\)/g, " ")))) {
        const why = norm(nm.replace(/\([^)]*\)/g, " "));
        if (!best || why.length > best.score) best = { score: why.length, why };
      }
    }
    if (best) hits.push({ s, ...best });
  }
  if (!hits.length) return { none: true };
  hits.sort((a, b) => b.score - a.score);
  if (hits.length > 1 && hits[0].score === hits[1].score) return { ambiguous: hits.filter((h) => h.score === hits[0].score).map((h) => h.s.id) };
  return { supplier: hits[0].s, why: hits[0].why };
}

// ---- recognising a supplier by the start of its file names ----

const squash = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "");

/** The start of a file name before its first digit (the date or number that changes): "Kaydian-Stock-14150-20270101.csv" -> "kaydian-stock". Too short or no letters: "". */
export function filePrefixOf(filename) {
  const base = String(filename ?? "").replace(/\.[A-Za-z0-9]{2,4}$/, "");
  const head = (base.match(/^[^0-9]*/) ?? [""])[0].toLowerCase().replace(/[^a-z0-9]+$/g, "").slice(0, 40);
  return squash(head).length >= 5 ? head : "";
}

export const splitPrefixes = (text) => [...new Set(String(text ?? "").split(/[;\n]+/).map((p) => p.trim().toLowerCase()).filter((p) => squash(p).length >= 3))];

/** A file name starts with one of the prefixes (case, spaces and punctuation ignored). */
export const fileStartsWith = (filename, prefixes) => prefixes.some((p) => squash(filename).startsWith(squash(p)));

/** The supplier whose saved file name start fits one of the files; the longest start wins, a tie is ambiguous. */
export function guessByFile(filenames, suppliers) {
  const hits = [];
  for (const s of suppliers) {
    let best = 0;
    for (const f of filenames ?? []) for (const p of splitPrefixes(s.stockFiles)) if (squash(f).startsWith(squash(p))) best = Math.max(best, squash(p).length);
    if (best) hits.push({ s, score: best });
  }
  if (!hits.length) return { none: true };
  hits.sort((a, b) => b.score - a.score);
  if (hits.length > 1 && hits[0].score === hits[1].score) return { ambiguous: hits.filter((h) => h.score === hits[0].score).map((h) => h.s.id) };
  return { supplier: hits[0].s };
}

// ---- choosing the columns from what is in them, not only from their headings ----

const STATUS_WORD = /^(in\s*stock|out\s*of\s*stock|low\s*stock|limited(\s*stock)?|available|unavailable|discontinued|pre[\s-]*order|coming\s*soon|back\s*order(ed)?|on\s*order|sold\s*out|in|out|yes|no|y|n)$/i;
const DATE_LIKE = /^(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}|\d{1,2}(st|nd|rd|th)?\s+[a-z]{3,9}\.?\s+\d{2,4}|[a-z]{3,9}\.?\s+\d{1,2}(st|nd|rd|th)?,?\s+\d{4}|(early|mid|end|late)?\s*[a-z]{3,9}\s+\d{4})$/i;

function shares(records, col) {
  const vals = records.map((r) => String(r[col] ?? "").trim()).filter(Boolean);
  const n = vals.length || 1;
  const count = (f) => vals.filter(f).length / n;
  return {
    filled: vals.length / (records.length || 1),
    numeric: count((v) => Number.isFinite(Number(v.replace(/,/g, "")))),
    status: count((v) => STATUS_WORD.test(v)),
    date: count((v) => DATE_LIKE.test(v)),
  };
}

/**
 * The column guess from the headings, corrected by the values: a column the headings call "Qty" that holds "In Stock" / "Low Stock" is the
 * inOutStock column, and a column of dates is the Next Available Date. Returns a mapping a person need not touch, or null.
 */
export function detectFromData(headers, records) {
  const m = autoDetect(headers);
  const rows = (records ?? []).slice(0, 400);
  if (rows.length) {
    if (m.onHand) {
      const sh = shares(rows, m.onHand);
      if (sh.filled > 0 && sh.numeric < 0.3 && sh.status >= 0.7) { if (!m.status) m.status = m.onHand; m.onHand = ""; }
    }
    if (!m.onHand && !m.status) {
      const col = headers.find((h) => h !== m.code && shares(rows, h).filled >= 0.5 && shares(rows, h).status >= 0.7);
      if (col) m.status = col;
    }
    if (!m.nextDate) {
      const col = headers.find((h) => h !== m.code && h !== m.onHand && h !== m.status && /date|eta|due|arriv|restock|expected/i.test(h) && shares(rows, h).date >= 0.5);
      if (col) m.nextDate = col;
    }
  }
  return m.code && (m.onHand || m.status) ? m : null;
}

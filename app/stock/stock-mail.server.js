// Stock lists that arrive by email (the Stock mail page). Mail is read two ways: the connected Gmail support mailboxes (a mail from a known
// supplier with a stock-list attachment is kept here instead of becoming a ticket) and stock mailboxes read over IMAP with an app password.
// Every attachment is stored once. It then waits on the page: a person checks the column mapping and sends it into Stock update.
import { decrypt, encrypt } from "../support/crypto.server.js";
import oldTool from "./old-tool-mappings.json";
import { readAttachment } from "./stock-mail-files.server.js";
import { addressOf, detectFromData, cleanMapping, DEFAULT_STOCK_WORDS, fileKind, gmailAttachments, filePrefixOf, guessByFile, guessSupplier, hasStockWords, splitPrefixes, headerOf, matchSupplier, parseWords, rowsFromTable, senderMatches, sendersOf, wordsOrDefault } from "./stock-mail-rules.js";

export const MAX_ATTACHMENT = 8 * 1024 * 1024;
const KEEP_DAYS = 90;
const LIST_MAX = 300;

const keyOf = (env = process.env) => (/^[0-9a-f]{64}$/i.test(String(env.MAIL_TOKEN_KEY ?? "")) ? String(env.MAIL_TOKEN_KEY) : null);
const SUPPLIER_FIELDS = { id: true, name: true, vendor: true, legacyBrandId: true, stockSenders: true, supplierEmail: true, stockSubject: true, stockFiles: true, stockMapping: true, stockSpecial: true, stockSource: true };

/** The shop's switch and active suppliers, or null when stock mail is off (nothing is read or kept). */
export async function stockMailContext(db, shop) {
  const row = await db.shopSetting.findFirst({ where: { shop }, select: { stockMailOn: true, stockMailWords: true } });
  if (!row?.stockMailOn) return null;
  return { words: wordsOrDefault(row.stockMailWords), suppliers: await db.supplierMaster.findMany({ where: { shop, active: true }, select: SUPPLIER_FIELDS }) };
}

/**
 * What to do with one email: the supplier (by sender, else guessed from the words), whether the supplier is only a guess, and whether the mail
 * is a stock list that must not become a ticket. A guess needs a stock word in the subject or a file name (or a stock-only mailbox), and is
 * kept for a person to confirm; it does not take the mail away from the tickets.
 */
export function decide({ from, subject, filenames }, ctx, claimUnmatched) {
  const bySender = matchSupplier({ from, subject }, ctx.suppliers);
  if (bySender.supplier) return { supplier: bySender.supplier, guessed: false, keep: true, handled: true, note: null };
  const byFile = guessByFile(filenames, ctx.suppliers);
  if (byFile.supplier) return { supplier: byFile.supplier, guessed: true, keep: true, handled: claimUnmatched, note: "Guessed from the start of the file name, not from a known sender. Check it, then press Confirm." };
  const words = hasStockWords({ subject, filenames }, ctx.words ?? DEFAULT_STOCK_WORDS);
  if (words || claimUnmatched) {
    const g = guessSupplier({ from, subject, filenames }, ctx.suppliers);
    if (g.supplier) return { supplier: g.supplier, guessed: true, keep: true, handled: claimUnmatched, note: `Guessed from "${g.why}" in the mail, not from a known sender. Check it, then press Confirm.` };
    if (claimUnmatched) return { supplier: null, guessed: false, keep: true, handled: true, note: bySender.ambiguous || g.ambiguous ? "More than one brand fits this mail: choose the brand." : null };
  }
  return { supplier: null, guessed: false, keep: false, handled: false, note: null };
}

/**
 * Keeps the stock-list attachments of one email. `claimUnmatched` is for a mailbox that only receives stock lists: an attachment from a sender
 * no supplier owns is kept too, as "unmatched", for a person to assign. Without it such mail is left alone (it is an ordinary email).
 * Returns { handled, stored, duplicate } — `handled` is true when the mail is a supplier's stock list (so it must not become a support ticket).
 */
export async function fileMail(db, shop, msg, ctx, { mailbox, claimUnmatched = false, now = new Date() } = {}) {
  const wanted = (msg.attachments ?? []).map((a) => ({ ...a, kind: fileKind(a.filename) })).filter((a) => a.kind && a.content?.length && a.content.length <= MAX_ATTACHMENT);
  if (!wanted.length) return { handled: false, stored: 0, duplicate: 0 };
  const found = decide({ from: msg.from, subject: msg.subject, filenames: wanted.map((a) => a.filename) }, ctx, claimUnmatched);
  if (!found.keep) return { handled: false, stored: 0, duplicate: 0 };
  let stored = 0;
  let duplicate = 0;
  for (const a of wanted) {
    const exists = await db.stockMailFile.findFirst({ where: { shop, messageId: msg.messageId, filename: a.filename }, select: { id: true } });
    if (exists) { duplicate += 1; continue; }
    await db.stockMailFile.create({
      data: {
        shop, supplierId: found.supplier?.id ?? null, mailbox, messageId: msg.messageId, fromAddr: addressOf(msg.from), subject: String(msg.subject ?? "").slice(0, 300),
        receivedAt: msg.receivedAt ?? now, filename: a.filename.slice(0, 200), kind: a.kind, size: a.content.length, content: a.content,
        status: found.guessed ? "guess" : found.supplier ? "new" : "unmatched", note: found.note,
      },
    });
    stored += 1;
  }
  return { handled: found.handled, stored, duplicate };
}

/** A Gmail API message: kept here when it is a known supplier's stock list. `fetchAttachment(attachmentId)` gives the bytes (only called then). */
export async function claimGmailMessage(db, shop, msg, ctx, fetchAttachment, opts = {}) {
  const parts = gmailAttachments(msg).filter((p) => fileKind(p.filename));
  if (!parts.length) return { handled: false, reason: "no_file" };
  const from = headerOf(msg, "From");
  const subject = headerOf(msg, "Subject");
  if (!decide({ from, subject, filenames: parts.map((p) => p.filename) }, ctx, false).keep) return { handled: false, reason: "no_match" };
  const attachments = [];
  for (const p of parts) attachments.push({ filename: p.filename, content: p.data ?? (await fetchAttachment(p.attachmentId)) });
  return fileMail(db, shop, { messageId: msg.id, from, subject, receivedAt: new Date(Number(msg.internalDate) || Date.now()), attachments }, ctx, { mailbox: opts.mailbox ?? "gmail", now: opts.now });
}

// ---- settings, mailboxes ----

export async function loadMailSettings(db, shop, env = process.env) {
  const [row, boxes] = await Promise.all([
    db.shopSetting.findFirst({ where: { shop }, select: { stockMailOn: true, stockMailWords: true, stockMailAuto: true, stockAutoMax: true } }),
    db.stockMailbox.findMany({ where: { shop }, orderBy: { address: "asc" } }),
  ]);
  return {
    on: Boolean(row?.stockMailOn),
    auto: Boolean(row?.stockMailAuto),
    autoMax: row?.stockAutoMax ?? null,
    words: wordsOrDefault(row?.stockMailWords).join(", "),
    canStoreSecrets: Boolean(keyOf(env)),
    mailboxes: boxes.map((b) => ({ id: b.id, address: b.address, host: b.host, active: b.active, lastPolledAt: b.lastPolledAt?.toISOString() ?? null, lastError: b.lastError ?? null })),
  };
}

/** Turns stock mail on or off. Turning it on starts the clock: only mail that arrives after this moment is read. */
export async function saveMailSwitch(db, shop, on, actor, now = new Date()) {
  const data = { stockMailOn: Boolean(on), updatedById: actor?.id ?? null, updatedByName: actor?.name ?? null };
  await db.shopSetting.upsert({ where: { shop }, create: { shop, ...data }, update: data });
  if (on) await db.stockMailbox.updateMany({ where: { shop }, data: { lastPolledAt: now, lastError: null } });
  return { ok: true };
}

/**
 * Automatic updates: lists from confirmed suppliers are applied without a person. Turning it on starts the clock: only lists that arrive after
 * this moment are ever applied automatically (never the ones already waiting or fetched from earlier mail).
 */
export async function saveMailAuto(db, shop, { on, max }, actor, now = new Date()) {
  const n = Number(max);
  const data = { stockMailAuto: Boolean(on), stockAutoMax: Number.isInteger(n) && n > 0 ? n : null, updatedById: actor?.id ?? null, updatedByName: actor?.name ?? null };
  if (on) {
    const row = await db.shopSetting.findFirst({ where: { shop }, select: { stockMailAuto: true } });
    if (!row?.stockMailAuto) data.stockMailAutoSince = now;
  }
  await db.shopSetting.upsert({ where: { shop }, create: { shop, ...data }, update: data });
  return { ok: true };
}

/** The words that mark a mail as a stock list. Empty: the default words are used. */
export async function saveMailWords(db, shop, text, actor) {
  const words = parseWords(text);
  const data = { stockMailWords: words.length ? words.join(", ") : null, updatedById: actor?.id ?? null, updatedByName: actor?.name ?? null };
  await db.shopSetting.upsert({ where: { shop }, create: { shop, ...data }, update: data });
  return { ok: true, words: wordsOrDefault(data.stockMailWords).join(", ") };
}

export async function addMailbox(db, shop, { address, password, host }, env = process.env, now = new Date()) {
  const key = keyOf(env);
  if (!key) return { ok: false, error: "no_key", message: "MAIL_TOKEN_KEY is not set on the server, so the password cannot be kept safely." };
  const addr = String(address ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(addr)) return { ok: false, error: "bad_request", message: "That is not an email address." };
  const pass = String(password ?? "").replace(/\s+/g, ""); // Google shows an app password in groups of four letters
  if (!pass) return { ok: false, error: "bad_request", message: "Enter the app password." };
  const data = { host: String(host ?? "").trim() || "imap.gmail.com", passwordEnc: encrypt(pass, key), active: true, lastPolledAt: now, lastError: null };
  await db.stockMailbox.upsert({ where: { shop_address: { shop, address: addr } }, create: { shop, address: addr, ...data }, update: data });
  return { ok: true };
}

export async function removeMailbox(db, shop, id) {
  const done = await db.stockMailbox.deleteMany({ where: { shop, id } });
  return done.count ? { ok: true } : { ok: false, error: "not_found", message: "That mailbox was not found." };
}

export const mailboxPassword = (box, env = process.env) => decrypt(box.passwordEnc, keyOf(env));

// ---- the inbox ----

const stateOf = (f, sup) => {
  if (f.status === "used") return "used";
  if (f.status === "ignored") return "ignored";
  if (f.status === "guess" && sup) return "guess";
  if (!f.supplierId || !sup) return "unmatched";
  if (f.mailbox === "converted") return "ready"; // the worker already turned it into the standard layout
  if (sup.stockSpecial) return "converter";
  if (f.kind === "pdf" || f.kind === "xls") return "converter";
  return "ready";
};

/** The files on the page, newest first, and the suppliers to choose from. No file content is sent. */
export async function listInbox(db, shop) {
  const [files, suppliers] = await Promise.all([
    db.stockMailFile.findMany({ where: { shop }, orderBy: { receivedAt: "desc" }, take: LIST_MAX, select: { id: true, supplierId: true, mailbox: true, fromAddr: true, subject: true, receivedAt: true, filename: true, kind: true, size: true, status: true, note: true, usedAt: true, usedByName: true } }),
    db.supplierMaster.findMany({ where: { shop, active: true }, orderBy: { name: "asc" }, select: SUPPLIER_FIELDS }),
  ]);
  const byId = new Map(suppliers.map((s) => [s.id, s]));
  return {
    files: files.map((f) => ({ ...f, receivedAt: f.receivedAt.toISOString(), usedAt: f.usedAt?.toISOString() ?? null, supplier: byId.get(f.supplierId)?.name ?? null, state: stateOf(f, byId.get(f.supplierId)) })),
    suppliers: suppliers.map((s) => ({ id: s.id, name: s.name, brandId: s.legacyBrandId, senders: s.stockSenders ?? "", contactEmail: s.supplierEmail ?? "", subject: s.stockSubject ?? "", files: s.stockFiles ?? "", mapping: cleanMapping(s.stockMapping), special: s.stockSpecial })),
  };
}

/** Gives an unmatched file to a supplier. With `addSender` the sender is added to the supplier's senders, and the other unmatched files from it follow. */
/**
 * A stock list a person has in hand (sent by other means, or made for a test): kept like a mailed one, for a chosen supplier, as arriving now,
 * so it is picked up by the automatic update the same way. `content` is a Buffer.
 */
export async function addUploadedFile(db, shop, { supplierId, filename, content }, actor, now = new Date()) {
  const sup = await db.supplierMaster.findFirst({ where: { id: supplierId, shop } });
  if (!sup) return { ok: false, error: "not_found", message: "Choose the supplier this file is from." };
  const name = String(filename ?? "").replace(/[\\/]/g, "_").slice(0, 200);
  const kind = fileKind(name);
  if (!kind) return { ok: false, error: "bad_request", message: "Use a CSV, Excel (.xlsx), .xls or PDF file." };
  if (!content?.length) return { ok: false, error: "bad_request", message: "The file is empty." };
  if (content.length > MAX_ATTACHMENT) return { ok: false, error: "bad_request", message: `The file is larger than ${MAX_ATTACHMENT / 1024 / 1024} MB.` };
  await db.stockMailFile.create({
    data: {
      shop, supplierId: sup.id, mailbox: "upload", messageId: `upload-${now.getTime()}-${Math.random().toString(36).slice(2, 8)}`, fromAddr: `uploaded by ${actor?.name ?? "staff"}`,
      subject: "Uploaded file", receivedAt: now, filename: name, kind, size: content.length, content, status: "new", note: null,
    },
  });
  return { ok: true };
}

export async function assignFile(db, shop, fileId, supplierId, { addSender = true } = {}) {
  const file = await db.stockMailFile.findFirst({ where: { id: fileId, shop } });
  const sup = await db.supplierMaster.findFirst({ where: { id: supplierId, shop } });
  if (!file || !sup) return { ok: false, error: "not_found", message: "The file or the supplier was not found." };
  let moved = 1;
  await db.stockMailFile.update({ where: { id: file.id }, data: { supplierId: sup.id, status: "new", note: null } });
  if (addSender && !senderMatches(sendersOf(sup), file.fromAddr)) {
    const have = String(sup.stockSenders ?? "").trim() || String(sup.supplierEmail ?? "").trim();
    await db.supplierMaster.update({ where: { id: sup.id }, data: { stockSenders: have ? `${have}; ${file.fromAddr}` : file.fromAddr } });
    const more = await db.stockMailFile.updateMany({ where: { shop, supplierId: null, status: "unmatched", fromAddr: file.fromAddr }, data: { supplierId: sup.id, status: "new", note: null } });
    moved += more.count ?? 0;
  }
  // remember how this supplier's files are named, so a list from a new sender is still recognised
  const prefix = filePrefixOf(file.filename);
  if (prefix && !splitPrefixes(sup.stockFiles).some((p) => p === prefix)) {
    const have = splitPrefixes(sup.stockFiles);
    await db.supplierMaster.update({ where: { id: sup.id }, data: { stockFiles: [...have, prefix].join("; ") } });
  }
  return { ok: true, moved };
}

export async function ignoreFile(db, shop, fileId) {
  const done = await db.stockMailFile.updateMany({ where: { id: fileId, shop }, data: { status: "ignored" } });
  return done.count ? { ok: true } : { ok: false, error: "not_found", message: "That file was not found." };
}

/** A supplier's mail rules: senders, subject words, whether it needs its own converter, and its column mapping. */
export async function saveSupplierMailRules(db, shop, supplierId, input) {
  const sup = await db.supplierMaster.findFirst({ where: { id: supplierId, shop } });
  if (!sup) return { ok: false, error: "not_found", message: "That supplier was not found." };
  const data = {};
  if ("senders" in input) data.stockSenders = String(input.senders ?? "").trim() || null;
  if ("files" in input) data.stockFiles = splitPrefixes(input.files).join("; ") || null;
  if ("subject" in input) data.stockSubject = String(input.subject ?? "").trim() || null;
  if ("special" in input) data.stockSpecial = Boolean(input.special);
  if ("mapping" in input) {
    if (input.mapping === null) data.stockMapping = null;
    else {
      const map = cleanMapping(input.mapping);
      if (!map) return { ok: false, error: "bad_request", message: "Choose the Product code column." };
      if (!map.onHand && !map.status) return { ok: false, error: "bad_request", message: "Choose the on hand column or the inOutStock column (or both)." };
      data.stockMapping = map;
    }
  }
  await db.supplierMaster.update({ where: { id: sup.id }, data });
  return { ok: true };
}

/**
 * Fills the column mapping (and the "needs its own converter" tick) of the suppliers that have none from what the old stock tool had saved.
 * Suppliers that already have a mapping are not touched. Matching is by Brand ID.
 */
export async function loadOldToolMappings(db, shop) {
  const sups = await db.supplierMaster.findMany({ where: { shop, active: true }, select: { id: true, legacyBrandId: true, stockMapping: true, stockSpecial: true } });
  let mapped = 0;
  let special = 0;
  for (const s of sups) {
    const id = String(s.legacyBrandId ?? "");
    if (oldTool.special[id] && !s.stockSpecial) { await db.supplierMaster.update({ where: { id: s.id }, data: { stockSpecial: true } }); special += 1; continue; }
    if (oldTool.special[id] || s.stockMapping) continue;
    const map = cleanMapping(oldTool.mappings[id]);
    if (map) { await db.supplierMaster.update({ where: { id: s.id }, data: { stockMapping: map } }); mapped += 1; }
  }
  return { ok: true, mapped, special };
}

/** The file's headings and first rows, the mapping that applies (saved, else auto-detected), and how many stock-list rows it gives. */
export async function openFile(db, shop, fileId, mappingOverride) {
  const file = await db.stockMailFile.findFirst({ where: { id: fileId, shop } });
  if (!file) return { ok: false, error: "not_found", message: "That file was not found." };
  const sup = file.supplierId ? await db.supplierMaster.findFirst({ where: { id: file.supplierId, shop }, select: SUPPLIER_FIELDS }) : null;
  const table = await readAttachment(file.content, file.kind);
  if (!table.ok) return { ok: false, error: "unreadable", message: table.reason };
  const saved = cleanMapping(sup?.stockMapping);
  const override = mappingOverride ? cleanMapping(mappingOverride) : null;
  const guess = saved || override ? null : detectFromData(table.headers, table.records);
  const mapping = override ?? saved ?? guess ?? null;
  const made = mapping ? rowsFromTable(table.headers, table.records, mapping) : { rows: [], skipped: 0, problems: ["No column mapping yet: choose the columns below."] };
  return {
    ok: true, file: { id: file.id, filename: file.filename, supplierId: file.supplierId, supplier: sup?.name ?? null, status: file.status },
    headers: table.headers, sample: table.records.slice(0, 6), total: table.records.length, mapping, source: override ? "chosen" : saved ? "saved" : guess ? "auto" : "none",
    rows: made.rows.length, skipped: made.skipped, problems: made.problems, stockRows: made.rows,
  };
}

/** The stock-list rows of a stored file, for the Stock update preview and run. */
export async function fileRows(db, shop, fileId) {
  const opened = await openFile(db, shop, fileId);
  if (!opened.ok) return opened;
  if (opened.problems.length) return { ok: false, error: "bad_mapping", message: opened.problems[0] };
  if (!opened.rows) return { ok: false, error: "bad_request", message: "No row of the file has a Product code." };
  return { ok: true, rows: opened.stockRows, supplierId: opened.file.supplierId, filename: opened.file.filename };
}

export async function markUsed(db, shop, fileId, actor, now = new Date()) {
  await db.stockMailFile.updateMany({ where: { id: fileId, shop }, data: { status: "used", usedAt: now, usedByName: actor?.name ?? null } });
}

/** Files older than the keep time are deleted (the file, not the stock run that used it). */
export async function purgeOld(db, shop, now = new Date()) {
  const before = new Date(now.getTime() - KEEP_DAYS * 86400000);
  const done = await db.stockMailFile.deleteMany({ where: { shop, receivedAt: { lt: before } } });
  return done.count ?? 0;
}

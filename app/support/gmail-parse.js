// Turns a Gmail API message (format=full) into what ingestMessage takes. Pure: no network.
const b64 = (data) => Buffer.from(String(data ?? "").replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
const header = (msg, name) => msg.payload?.headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? "";
const addrOf = (text) => (/<([^>]+)>/.exec(String(text ?? ""))?.[1] ?? String(text ?? "").split(",")[0]).trim().toLowerCase();
const nameOf = (text) => String(text ?? "").replace(/<[^>]*>/, "").replace(/^"|"$/g, "").trim();
const stripHtml = (html) => html.replace(/<(style|script)[\s\S]*?<\/\1>/gi, " ").replace(/<br\s*\/?>|<\/(p|div|tr|li)>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/[ \t]+/g, " ").replace(/\n\s*\n\s*\n+/g, "\n\n").trim();

function walk(part, out) {
  if (!part) return;
  if (part.mimeType === "text/plain" && part.body?.data) out.plain.push(b64(part.body.data));
  else if (part.mimeType === "text/html" && part.body?.data) out.html.push(b64(part.body.data));
  for (const p of part.parts ?? []) walk(p, out);
}

/** The readable text of the message: the plain part, else the html part with its tags removed. */
export function bodyOf(msg) {
  const out = { plain: [], html: [] };
  walk(msg.payload, out);
  return (out.plain.join("\n").trim() || stripHtml(out.html.join("\n"))).trim();
}

/** Mail that is not a person writing to us: newsletters, notifications, automatic replies. */
export function isBulkMail(msg) {
  const labels = msg.labelIds ?? [];
  if (labels.some((l) => ["CATEGORY_PROMOTIONS", "CATEGORY_SOCIAL", "CATEGORY_FORUMS"].includes(l))) return true;
  if (header(msg, "List-Unsubscribe") || /bulk|list|junk/i.test(header(msg, "Precedence"))) return true;
  const auto = header(msg, "Auto-Submitted");
  return Boolean(auto && !/^no$/i.test(auto.trim()));
}

/** { skip } for mail that should not be read at all (drafts), else the ingest input for the mailbox. */
export function toIngest(msg, mailbox) {
  const labels = msg.labelIds ?? [];
  if (labels.includes("DRAFT")) return { skip: "draft" };
  const from = addrOf(header(msg, "From"));
  const out = from === String(mailbox.address).toLowerCase() || labels.includes("SENT");
  return {
    mailboxId: mailbox.id, threadKey: msg.threadId, externalId: msg.id, direction: out ? "out" : "in",
    from, fromName: nameOf(header(msg, "From")), to: addrOf(header(msg, "To")), subject: header(msg, "Subject"), bodyText: bodyOf(msg),
    sentAt: new Date(Number(msg.internalDate) || Date.now()).toISOString(), isBulk: !out && isBulkMail(msg), attachOnly: out,
    actorName: out ? "Mailbox" : undefined,
  };
}

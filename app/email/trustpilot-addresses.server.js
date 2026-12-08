// The Trustpilot invitation address of each brand (EmailSite.trustpilotInviteEmail). Review Eligible sends the invitation to it.
import { ensureSeeded } from "./seed/index.server";
import { SITES } from "./seed/sites";

const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
const ORDER = new Map(SITES.map((s, i) => [s.code, i]));

/** [{ code, name, address }] in the usual brand order; address is "" until it is set. */
export async function listTrustpilotAddresses(db, shop) {
  await ensureSeeded(db, shop);
  const rows = await db.emailSite.findMany({ where: { shop }, select: { code: true, name: true, trustpilotInviteEmail: true } });
  return rows
    .sort((a, b) => (ORDER.get(a.code) ?? 99) - (ORDER.get(b.code) ?? 99))
    .map((r) => ({ code: r.code, name: r.name, address: r.trustpilotInviteEmail ?? "" }));
}

/** Reads { code, address }; an empty address clears the setting. */
export function readTrustpilotAddress(body) {
  const code = typeof body?.code === "string" ? body.code.trim() : "";
  const address = typeof body?.address === "string" ? body.address.trim() : null;
  if (!code || code.length > 20 || address === null) return { error: "bad_request", message: "Choose a brand and give an address." };
  if (address !== "" && (address.length > 200 || !EMAIL.test(address))) return { error: "bad_request", message: "That does not look like an email address." };
  return { value: { code, address } };
}

/** Saves one brand's address. @returns {Promise<{ok:true,address:string}|{ok:false,error:string,message:string}>} */
export async function setTrustpilotAddress(db, shop, { code, address }) {
  await ensureSeeded(db, shop);
  const done = await db.emailSite.updateMany({ where: { shop, code }, data: { trustpilotInviteEmail: address === "" ? null : address } });
  return done.count === 1 ? { ok: true, address } : { ok: false, error: "not_found", message: "That brand does not exist." };
}

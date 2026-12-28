import { gmailConfig } from "../support/gmail.server.js";

// Mail settings from the environment, with the safety rules that must hold however the app is started:
// live mail is only ever sent from production, test mail only to an allow-list.

const MODES = ["log", "test", "live"];
const list = (value) => String(value ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);

/**
 * @returns {{ enabled: boolean, reason: string|null, provider: "log"|"resend"|"gmail", mode: "log"|"test"|"live",
 *   appEnv: string, allowlist: string[], fromAddress: string|null, internalCopyTo: string|null, trustpilotInviteTo: string|null,
 *   maxPerHour: number, resendApiKey: string|null }}
 */
export function readMailConfig(env = process.env) {
  const configured = String(env.MAIL_PROVIDER ?? "").trim().toLowerCase();
  const mode = String(env.MAIL_MODE ?? "log").trim().toLowerCase();
  const cap = Number.parseInt(env.EMAIL_MAX_PER_HOUR, 10);
  const base = {
    mode: MODES.includes(mode) ? mode : "log",
    appEnv: String(env.APP_ENV ?? "").trim().toLowerCase(),
    allowlist: list(env.MAIL_TEST_ALLOWLIST),
    fromAddress: env.MAIL_FROM_ADDRESS?.trim() || null,
    internalCopyTo: env.INTERNAL_COPY_TO?.trim() || null,
    trustpilotInviteTo: env.TRUSTPILOT_INVITE_EMAIL?.trim() || null, // the Trustpilot invitation address that Review Eligible sends to
    maxPerHour: Number.isInteger(cap) && cap > 0 ? cap : 50,
    resendApiKey: env.RESEND_API_KEY?.trim() || null,
  };
  const off = (reason) => ({ ...base, enabled: false, reason, provider: "log" });

  if (!configured) return off("not_configured");
  if (configured === "smtp") return off("smtp_not_built");
  if (configured !== "resend" && configured !== "log" && configured !== "gmail") return off("unknown_provider");
  if (!MODES.includes(mode)) return off("unknown_mode");
  if (mode === "live" && base.appEnv !== "production") return off("live_outside_production");
  if (mode === "log") return { ...base, enabled: true, reason: null, provider: "log" };
  if (mode === "test" && base.allowlist.length === 0) return off("no_allowlist");
  if (configured === "gmail") return gmailConfig(env).ok ? { ...base, enabled: true, reason: null, provider: "gmail" } : off("gmail_not_set_up");
  if (!base.resendApiKey) return off("no_api_key");
  return { ...base, enabled: true, reason: null, provider: "resend" };
}

/**
 * The From header of an app email. Through the mailboxes (MAIL_PROVIDER=gmail) the address is the one the email stands for (the site's
 * customer service, deliveries or accounts address) and the mailbox that sends picks itself by that address; with any other provider
 * it is the one MAIL_FROM_ADDRESS the provider is allowed to send from.
 */
export function mailFrom(config, name, address) {
  if (config.provider !== "gmail") return `${name} <${config.fromAddress}>`;
  const where = address || config.fromAddress;
  return where ? `${name} <${where}>` : name;
}
/** True when the emails have an address to come from (the mailboxes bring their own). */
export const hasFromAddress = (config) => Boolean(config?.fromAddress) || config?.provider === "gmail";

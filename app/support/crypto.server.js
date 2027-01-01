// AES-256-GCM with MAIL_TOKEN_KEY (64 hex characters): the mailbox tokens, supplier logins and app passwords are stored with this.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export function encrypt(text, keyHex) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", Buffer.from(keyHex, "hex"), iv);
  const data = Buffer.concat([c.update(String(text), "utf8"), c.final()]);
  return [iv, c.getAuthTag(), data].map((b) => b.toString("base64")).join(".");
}
export function decrypt(text, keyHex) {
  const [iv, tag, data] = String(text).split(".").map((s) => Buffer.from(s, "base64"));
  const d = createDecipheriv("aes-256-gcm", Buffer.from(keyHex, "hex"), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(data), d.final()]).toString("utf8");
}

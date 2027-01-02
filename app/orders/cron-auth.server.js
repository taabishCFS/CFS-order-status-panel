import { timingSafeEqual } from "node:crypto";

const same = (a, b) => {
  const x = Buffer.from(String(a ?? ""));
  const y = Buffer.from(String(b ?? ""));
  return x.length === y.length && timingSafeEqual(x, y);
};

/** A timer's call: `Authorization: Bearer <CRON_SECRET>`. Returns a 401 Response when it is missing or wrong (and always when CRON_SECRET is not set), else null. */
export function refuseUnlessCron(request, secret = process.env.CRON_SECRET) {
  const bearer = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  return secret && same(bearer, secret) ? null : Response.json({ error: "not_allowed" }, { status: 401 });
}

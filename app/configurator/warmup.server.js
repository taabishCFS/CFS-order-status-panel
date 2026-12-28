// The configurator runs on a plan that sleeps when idle, and its first answer after a sleep takes about a minute. Opening the order list or an
// order page sends it a quiet request in the background so it is awake by the time someone asks for a configuration.
// Only when CONFIGURATOR_WARMUP=1 (on in development; off once the configurator runs on a plan that does not sleep), at most once every 5 minutes.
const EVERY_MS = 5 * 60_000;
const WAIT_MS = 70_000;
let last = 0;

/** Fire and forget. Never throws and never waits for the answer. */
export function warmConfigurator({ env = process.env, fetchImpl = fetch, now = Date.now() } = {}) {
  const base = env.CONFIGURATOR_URL;
  if (env.CONFIGURATOR_WARMUP !== "1" || !base || now - last < EVERY_MS) return false;
  last = now;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), WAIT_MS);
  // Its home page: a route that exists, so the configurator logs no error (it has no /healthz route).
  Promise.resolve()
    .then(() => fetchImpl(`${base.replace(/\/$/, "")}/`, { method: "GET", signal: controller.signal }))
    .catch(() => {})
    .finally(() => clearTimeout(timer));
  return true;
}

/** Forgets the last wake-up (for tests). */
export const resetWarmup = () => { last = 0; };

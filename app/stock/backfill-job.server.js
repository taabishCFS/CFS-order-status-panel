// The "Fetch earlier stock mail" search runs in the background (it reads many mails and can take minutes), one at a time per shop.
// The state lives in this server's memory: a restart loses it, and the page then simply stops showing progress.
const jobs = new Map();
const STALE_MS = 20 * 60 * 1000;

export const backfillStatus = (shop, now = Date.now()) => {
  const j = jobs.get(shop);
  if (!j) return null;
  if (j.running && now - j.startedAt > STALE_MS) return { ...j, running: false, error: "It took too long and was stopped." };
  return j;
};

/** Starts `run(onProgress)` for the shop unless one is already going. Returns { started } or { running }. `wait: true` (tests) resolves when it ends. */
export function startBackfillJob(shop, run, { wait = false, now = Date.now() } = {}) {
  const current = backfillStatus(shop, now);
  if (current?.running) return { running: true };
  const job = { running: true, startedAt: now, finishedAt: null, processed: 0, total: 0, result: null, error: null };
  jobs.set(shop, job);
  const done = Promise.resolve()
    .then(() => run((p) => Object.assign(job, p)))
    .then((result) => { job.result = result; })
    .catch((e) => { job.error = String(e?.message ?? e).slice(0, 240); })
    .finally(() => { job.running = false; job.finishedAt = Date.now(); });
  return wait ? done.then(() => ({ started: true, job })) : { started: true };
}

export const clearBackfillJobs = () => jobs.clear();

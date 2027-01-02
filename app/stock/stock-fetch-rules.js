// Which suppliers the fetch worker should collect a stock file for now, and the login a connector is given. Pure.

/** Days between fetches for each frequency of the Supplier master (a little under, so a run that drifts by minutes is not skipped). */
export const FREQUENCY_HOURS = { daily: 22, three_weekly: 46, weekly: 166 };
/** After a failed attempt, wait this long before trying the same supplier again. */
export const RETRY_HOURS = 3;
const HOUR = 3600000;

/**
 * Suppliers due now. `rows` carry { id, active, legacyBrandId, stockSource, stockFrequency, stockFetchedAt, stockFetchTriedAt, stockFetchNow }.
 * A person's "fetch now" request goes first and ignores the schedule (not the retry wait after a failure).
 */
export function dueSuppliers(rows, now = new Date()) {
  const due = [];
  for (const r of rows) {
    if (!r.active || r.stockSource !== "online" || r.legacyBrandId == null) continue;
    const every = FREQUENCY_HOURS[r.stockFrequency];
    if (!every && !r.stockFetchNow) continue;
    const tried = r.stockFetchTriedAt ? now.getTime() - new Date(r.stockFetchTriedAt).getTime() : Infinity;
    if (tried < RETRY_HOURS * HOUR && !(r.stockFetchNow && r.stockFetchTriedAt == null)) continue;
    const since = r.stockFetchedAt ? now.getTime() - new Date(r.stockFetchedAt).getTime() : Infinity;
    if (r.stockFetchNow || since >= every * HOUR) due.push(r);
  }
  return due.sort((a, b) => Number(b.stockFetchNow) - Number(a.stockFetchNow));
}

export const DEFAULT_IN_STOCK_WEEKS = 6;
/** Weeks of lead time that still count as in stock, from the Supplier master text: a whole number 1 to 52, else the old tool's 6. */
export function inStockWeeksOf(text) {
  const n = /^\s*(\d{1,2})\s*$/.exec(String(text ?? ""));
  return n && +n[1] >= 1 && +n[1] <= 52 ? +n[1] : DEFAULT_IN_STOCK_WEEKS;
}

/**
 * The login in the shape the old connectors read from secrets.json: username/password for most, api_key for Beehive (the password field holds the key),
 * account for Core Products (the Account column of the Supplier master, else the user name), and ftp_host/ftp_username/ftp_password for Indian Hub
 * (the FTP Host column, with the same user and password).
 */
export const credentialsFor = (user, password, { account = "", host = "" } = {}) => ({
  username: user || "", password: password || "", api_key: password || "", account: String(account || "").trim() || user || "",
  ftp_host: String(host || "").trim(), ftp_username: user || "", ftp_password: password || "",
});

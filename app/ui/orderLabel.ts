/**
 * The order number as the old system showed it: the site code in front of the store's own number (UD3297, CFS339031, TFS65916).
 * Two stores can both have order #1038, so the site code tells them apart. A name that is not a plain number is left as it is.
 */
export function orderLabel(site: string | null | undefined, name: string | null | undefined): string {
  const text = String(name ?? '');
  const digits = /^#?(\d+)$/.exec(text.trim())?.[1];
  return site && digits ? `${site.toUpperCase()}${digits}` : text;
}

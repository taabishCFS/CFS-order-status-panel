// Reads a stock-list attachment (CSV or Excel) into { headers, records }. Old .xls files and PDFs are not read here: the reason says what to do.
import ExcelJS from "exceljs";
import { decodeText, parseCsv, tableFromCells } from "./stock-mail-rules.js";

const MAX_ROWS = 100000;

/** A cell's value as the text the stock list would show. Dates become YYYY-MM-DD. */
export function cellText(v) {
  if (v == null) return "";
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? "" : v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    if (Array.isArray(v.richText)) return v.richText.map((r) => r.text).join("").trim();
    if ("result" in v) return cellText(v.result);
    if ("text" in v) return cellText(v.text);
    if ("error" in v) return "";
    return "";
  }
  return String(v).trim();
}

/** The sheet with the most rows: supplier workbooks often have a cover sheet first. */
const biggest = (wb) => {
  let best = null;
  wb.eachSheet((ws) => { if (!best || ws.actualRowCount > best.actualRowCount) best = ws; });
  return best;
};

/** { ok: true, headers, records } or { ok: false, reason }. */
export async function readAttachment(bytes, kind) {
  try {
    if (kind === "csv") {
      const table = tableFromCells(parseCsv(decodeText(bytes)));
      return table.headers.length && table.records.length ? { ok: true, ...table } : { ok: false, reason: "The file has no rows." };
    }
    if (kind === "xlsx") {
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(Buffer.from(bytes));
      const ws = biggest(wb);
      if (!ws || ws.actualRowCount === 0) return { ok: false, reason: "The workbook has no rows." };
      const cells = [];
      ws.eachRow({ includeEmpty: false }, (row) => {
        if (cells.length > MAX_ROWS) return;
        const line = [];
        for (let c = 1; c <= row.cellCount; c += 1) line.push(cellText(row.getCell(c).value));
        if (line.some((x) => x !== "")) cells.push(line);
      });
      const table = tableFromCells(cells);
      return table.records.length ? { ok: true, ...table } : { ok: false, reason: "The sheet has no rows." };
    }
    if (kind === "xls") return { ok: false, reason: "This is an old .xls file. Save it as .xlsx or CSV, or ask the supplier to send one of those." };
    if (kind === "pdf") return { ok: false, reason: "This is a PDF. It needs the brand's own converter (coming later)." };
    return { ok: false, reason: "This kind of file is not a stock list." };
  } catch (e) {
    return { ok: false, reason: `The file could not be read: ${String(e?.message ?? e).slice(0, 160)}` };
  }
}

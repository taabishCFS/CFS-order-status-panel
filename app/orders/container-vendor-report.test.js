import { inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { PRESETS, REPORT_VENDORS, parseRange, reportFilename, resolvePreset, vendorRows, vendorSheets } from "./container-vendor-report";
import { buildXlsx, sheetName } from "./xlsx";

// Read the files of a zip back (enough of the format for our own writer).
function unzip(buf) {
  const files = {};
  let end = buf.length - 22;
  const count = buf.readUInt16LE(end + 10);
  let p = buf.readUInt32LE(end + 16);
  for (let i = 0; i < count; i++) {
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20), nameLen = buf.readUInt16LE(p + 28), off = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nameLen);
    const lh = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28);
    const body = buf.subarray(lh, lh + buf.readUInt32LE(p + 20));
    files[name] = method === 8 ? inflateRawSync(body).toString("utf8") : body.toString("utf8");
    p += 46 + nameLen;
  }
  return files;
}

describe("periods (the old rules)", () => {
  it("resolves each preset", () => {
    const t = "2026-12-04"; // a Friday
    expect(resolvePreset("this_week", t)).toEqual(["2026-11-30", t]);
    expect(resolvePreset("this_month", t)).toEqual(["2026-12-01", t]);
    expect(resolvePreset("last_month", t)).toEqual(["2026-11-01", "2026-11-30"]);
    expect(resolvePreset("last_2_months", t)).toEqual(["2026-10-01", t]);
    expect(resolvePreset("last_6_months", t)).toEqual(["2026-06-04", t]);
    expect(resolvePreset("this_year", t)).toEqual(["2026-01-01", t]);
    expect(resolvePreset("last_year", t)).toEqual(["2025-01-01", "2025-12-31"]);
    expect(resolvePreset("custom", t)).toBeNull();
    expect(PRESETS).toHaveLength(8);
  });
  it("checks custom ranges and names the file like the old export", () => {
    expect(parseRange({ preset: "custom", start: "2026-12-05", end: "2026-12-01" }, "2026-12-04")).toBeNull();
    expect(parseRange({ preset: "custom", start: "2026-02-30", end: "2026-03-01" }, "2026-12-04")).toBeNull();
    const r = parseRange({ preset: "last_6_months" }, "2026-12-04");
    expect(reportFilename(r, "130831")).toBe("Container_By_Vendor_Last6Months_2026-06-04_to_2026-12-04_130831.xlsx");
    expect(reportFilename({ preset: "custom", start: "2026-01-01", end: "2026-01-31" })).toBe("Container_By_Vendor_2026-01-01_to_2026-01-31.xlsx");
  });
});

describe("vendor rows", () => {
  const today = "2026-12-04";
  const stock = (o) => ({ itemVendor: "Haoxin New", sku: "CFSUD-1", productCode: "C7035", productName: "Cadiz Chair", warehouseCode: "52-01", qty: 5, addedQty: 5, totalCbm: 10, expectedDate: "2026-12-01", ...o });
  it("splits stock by arrival, counts orders by prefix in the period and skips replacements", () => {
    const rows = vendorRows({
      today, start: "2026-06-04", end: today,
      stocks: [stock({}), stock({ qty: 3, addedQty: 3, totalCbm: 6, expectedDate: "2026-12-20" }), stock({ qty: 2, addedQty: 2, totalCbm: 4, expectedDate: "2027-03-01" }), stock({ itemVendor: "Not Listed" })],
      allocations: [
        { productCode: "C7035", orderName: "HMZ100", qty: 1, day: "2026-11-01" }, { productCode: "C7035", orderName: "#CFS200", qty: 2, day: "2026-11-02" },
        { productCode: "C7035", orderName: "UD3", qty: 1, day: "2026-11-03" }, { productCode: "C7035", orderName: "CSH9", qty: 1, day: "2026-11-04" },
        { productCode: "C7035", orderName: "RCFS5", qty: 9, day: "2026-11-04" }, { productCode: "C7035", orderName: "CFS1", qty: 9, day: "2026-01-01" },
      ],
    });
    const r = rows["Haoxin New"][0];
    expect(rows["Haoxin New"]).toHaveLength(1);
    expect(r).toMatchObject({ inStock: 5, onWater: 3, inProd: 2, humz: 1, normal: 2, ud: 1, shop: 1, totalSales: 5, totalStock: 10, ratio: "2.00", cbm: 2 });
    expect(REPORT_VENDORS).toContain("Haoxin New");
  });
  it("shows -- when nothing sold and skips vendors without rows in the workbook", () => {
    const rows = vendorRows({ today, start: today, end: today, stocks: [stock({})], allocations: [] });
    expect(rows["Haoxin New"][0].ratio).toBe("--");
    expect(vendorSheets(rows).map((s) => s.name)).toEqual(["Haoxin New"]);
    expect(vendorSheets(vendorRows({ today, start: today, end: today, stocks: [], allocations: [] }))).toHaveLength(1);
  });
});

describe("xlsx writer", () => {
  it("writes a workbook that holds the sheets, text, numbers and styles", () => {
    const buf = buildXlsx([{ name: "Haoxin New", widths: [10, 20], freezeRows: 1, rows: [[{ v: "SKU & co", style: { bold: true, fill: "D9D9D9", border: true } }, "Name <x>"], [5, { v: 2.5, style: { numFmt: "0.00", halign: "right" } }]] }, { name: "Y/ME", rows: [["a"]] }]);
    expect(buf.readUInt32LE(0)).toBe(0x04034b50);
    const f = unzip(buf);
    expect(Object.keys(f)).toEqual(expect.arrayContaining(["[Content_Types].xml", "xl/workbook.xml", "xl/styles.xml", "xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml"]));
    expect(f["xl/workbook.xml"]).toContain('name="Haoxin New"');
    expect(f["xl/workbook.xml"]).toContain('name="Y-ME"');
    expect(f["xl/worksheets/sheet1.xml"]).toContain("SKU &amp; co");
    expect(f["xl/worksheets/sheet1.xml"]).toContain("Name &lt;x&gt;");
    expect(f["xl/worksheets/sheet1.xml"]).toContain("<v>2.5</v>");
    expect(f["xl/worksheets/sheet1.xml"]).toContain('state="frozen"');
    expect(f["xl/styles.xml"]).toContain("FFD9D9D9");
  });
  it("makes sheet names safe and unique", () => {
    const used = new Set();
    expect(sheetName("A:B/C", used)).toBe("A-B-C");
    expect(sheetName("a-b-c", used)).toBe("a-b-c (2)");
    expect(sheetName("x".repeat(40))).toHaveLength(31);
  });
});

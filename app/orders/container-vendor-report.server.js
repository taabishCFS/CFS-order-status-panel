import { REPORT_VENDORS, addDays, vendorRows, vendorSheets } from "./container-vendor-report";
import { buildXlsx } from "./xlsx";

const day = (d) => d.toLocaleDateString("en-CA", { timeZone: "Europe/London" });

/** The Container by Vendor workbook for a period (start and end are YYYY-MM-DD, London days). */
export async function buildContainerVendorXlsx(db, { shop, start, end, today }) {
  const stocks = await db.containerStock.findMany({
    where: { shop, itemVendor: { in: REPORT_VENDORS } },
    select: { itemVendor: true, sku: true, productCode: true, productName: true, warehouseCode: true, qty: true, addedQty: true, totalCbm: true, expectedDate: true },
  });
  const allocs = await db.containerAllocation.findMany({
    where: { shop, qty: { gt: 0 }, createdAt: { gte: new Date(`${addDays(start, -1)}T00:00:00Z`), lt: new Date(`${addDays(end, 2)}T00:00:00Z`) }, containerStock: { itemVendor: { in: REPORT_VENDORS } } },
    select: { qty: true, orderName: true, createdAt: true, containerStock: { select: { productCode: true } } },
  });
  const byVendor = vendorRows({
    stocks: stocks.map((s) => ({ ...s, expectedDate: s.expectedDate ? s.expectedDate.toISOString().slice(0, 10) : null })),
    allocations: allocs.map((a) => ({ productCode: a.containerStock.productCode, orderName: a.orderName, qty: a.qty, day: day(a.createdAt) })),
    start, end, today,
  });
  return buildXlsx(vendorSheets(byVendor));
}

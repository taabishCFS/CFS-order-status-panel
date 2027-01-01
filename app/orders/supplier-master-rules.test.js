import { describe, expect, it } from "vitest";
import { addMonths, dueInfo, looseName, readDate, readFrequency, readMasterInput, readSheetRows, readSource, sourceKind } from "./supplier-master-rules.js";

describe("dates", () => {
  it("reads the ways a sheet writes a date", () => {
    expect(readDate("2026-12-22 00:00:00")).toBe("2026-12-22");
    expect(readDate("22/12/2026")).toBe("2026-12-22");
    expect(readDate("5/6/2026")).toBe("2026-06-05");
    expect(readDate("API")).toBeNull();
    expect(readDate("31/02/2026")).toBeNull();
  });
  it("adds months, keeping to the end of a short month", () => {
    expect(addMonths("2026-01-01", 4)).toBe("2026-05-01");
    expect(addMonths("2026-10-31", 4)).toBe("2027-02-28");
    expect(addMonths("2026-12-15", 1)).toBe("2027-01-15");
  });
  it("says when the next request is due and whether it is late", () => {
    expect(dueInfo("2026-01-01", 4, "2026-02-01")).toMatchObject({ due: "2026-05-01", state: "ok", daysSince: 31 });
    expect(dueInfo("2026-01-01", 4, "2026-04-15")).toMatchObject({ state: "soon" });
    expect(dueInfo("2026-01-01", 4, "2026-05-02")).toMatchObject({ state: "overdue", daysToDue: -1 });
    expect(dueInfo("", 4, "2026-05-02")).toMatchObject({ due: null, state: "none" });
  });
  it("moves the next request when the date is edited", () => {
    // 1 Jan -> due 1 May; edited to 1 Feb -> due 1 June
    expect(dueInfo("2026-02-01", 4, "2026-01-01").due).toBe("2026-06-01");
  });
});

describe("sheet words", () => {
  it("reads source and frequency", () => {
    expect(readSource("Email")).toBe("email");
    expect(readSource("Online")).toBe("online");
    expect(readSource("")).toBe("none");
    expect(sourceKind("online", "Scrape")).toBe("scrape");
    expect(sourceKind("online", "Stock List")).toBe("online");
    expect(sourceKind("email", "Stock List")).toBe("email");
    expect(readFrequency("3 Times a Week")).toBe("three_weekly");
    expect(readFrequency("Daily")).toBe("daily");
    expect(readFrequency("Weekly")).toBe("weekly");
    expect(readFrequency("")).toBe("none");
  });
  it("matches brand names loosely", () => {
    expect(looseName("Bluebone (Bombay)")).toBe(looseName("BLUEBONE"));
    expect(looseName("Birlea Furniture")).toBe("birlea");
  });
});

describe("readSheetRows", () => {
  it("keeps a date, turns other last-update text into a note, and leaves blanks alone", () => {
    const { changes, rejected } = readSheetRows([
      { line: 2, name: "Actona", brandId: "236", priceLast: "2026-12-22 00:00:00", dataLast: "In Process", frequency: "3 Times a Week", source: "Email", format: "Stock List", deliveryTime: "4-6 Weeks" },
      { line: 3, name: "", brandId: "1" },
      { line: 4, name: "Odd", brandId: "abc" },
      { line: 5, name: "Bare" },
    ]);
    expect(changes[0]).toMatchObject({ stockFormat: "Stock List", name: "Actona", brandId: 236, priceDate: "2026-12-22", priceNote: null, dataDate: null, dataNote: "In Process", stockFrequency: "three_weekly", stockSource: "email", deliveryTime: "4-6 Weeks" });
    expect(changes[1]).toEqual({ line: 5, name: "Bare", brandId: null });
    expect(rejected).toHaveLength(2);
  });
});

describe("readMasterInput", () => {
  it("checks the choices and the dates", () => {
    expect(readMasterInput({ name: "X", stockSource: "email", priceDate: "2026-12-01" }).value).toMatchObject({ stockSource: "email", priceDate: "2026-12-01" });
    expect(readMasterInput({ name: "X", stockSource: "fax" }).error).toBe("bad_request");
    expect(readMasterInput({ name: "X", dataDate: "2026-13-01" }).error).toBe("bad_request");
    expect(readMasterInput({ name: " " }).error).toBe("bad_request");
    expect(readMasterInput({ name: "X", account: "Credit", creditLimit: "15000", supplierEmail: "a@b.co", sdPercent: "0.05", markup: "0.8" }).value).toMatchObject({ account: "Credit", creditLimit: "15000", supplierEmail: "a@b.co", sdPercent: "0.05", markup: "0.8" });
    expect(readMasterInput({ name: "X", priceDate: "" }).value.priceDate).toBeNull();
  });
});

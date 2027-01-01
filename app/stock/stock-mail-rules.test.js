import { describe, expect, it } from "vitest";
import {
  addressOf, autoDetect, autoDetectConfident, cleanMapping, decodeText, fileKind, fromOldMapping, gmailAttachments, headerOf, matchSupplier, parseCsv, rowsFromTable,
  senderMatches, sendersOf, tableFromCells, DEFAULT_STOCK_WORDS, filePrefixOf, fileStartsWith, guessByFile, splitPrefixes, guessSupplier, hasStockWords, parseWords, wordsOrDefault,
} from "./stock-mail-rules.js";

describe("column auto-detect (the old tool's hints)", () => {
  it("finds the four columns by their usual names", () => {
    expect(autoDetect(["SKU", "Description", "Qty Available", "Stock Status", "ETA"])).toEqual({ code: "SKU", onHand: "Qty Available", status: "Stock Status", nextDate: "ETA" });
  });
  it("prefers an exact name, and never takes a bare Delivery column for the date", () => {
    const m = autoDetect(["Item No", "Delivery", "Stock", "Next Available Date"]);
    expect(m).toMatchObject({ code: "Item No", onHand: "Stock", nextDate: "Next Available Date" });
    expect(autoDetect(["Code", "Free Stock", "Delivery"]).nextDate).toBe("");
  });
  it("is confident only with a product code AND a stock or status column", () => {
    expect(autoDetectConfident(["SKU", "Qty"])).toMatchObject({ code: "SKU", onHand: "Qty" });
    expect(autoDetectConfident(["SKU", "Colour", "Price"])).toBeNull();
    expect(autoDetectConfident(["Qty", "Price"])).toBeNull();
  });
});

describe("mapping", () => {
  it("cleans a mapping and needs a product code", () => {
    expect(cleanMapping({ code: " SKU ", onHand: "Qty", extra: "x" })).toEqual({ code: "SKU", onHand: "Qty", status: "", nextDate: "" });
    expect(cleanMapping({ onHand: "Qty" })).toBeNull();
    expect(cleanMapping(null)).toBeNull();
  });
  it("turns the old tool's saved mapping into ours", () => {
    expect(fromOldMapping({ "Product code": "PartNo", "on hand": "AvalStock", "Next Available Date": "NextDelv1" })).toEqual({ code: "PartNo", onHand: "AvalStock", status: "", nextDate: "NextDelv1" });
    expect(fromOldMapping(undefined)).toBeNull();
  });
  it("gives the stock list rows, skipping rows with no code", () => {
    const headers = ["SKU", "Qty", "ETA"];
    const records = [{ SKU: " A1 ", Qty: "5", ETA: "" }, { SKU: "", Qty: "9", ETA: "" }, { SKU: "B2", Qty: "0", ETA: "01/03/2027" }];
    const out = rowsFromTable(headers, records, { code: "SKU", onHand: "Qty", nextDate: "ETA" });
    expect(out.rows).toEqual([{ code: "A1", onHand: "5", nextDate: "", status: "" }, { code: "B2", onHand: "0", nextDate: "01/03/2027", status: "" }]);
    expect(out.skipped).toBe(1);
    expect(out.problems).toEqual([]);
  });
  it("says which chosen column the file does not have", () => {
    const out = rowsFromTable(["SKU"], [{ SKU: "A" }], { code: "SKU", onHand: "Quantity" });
    expect(out.rows).toEqual([]);
    expect(out.problems[0]).toMatch(/"Quantity".*on hand/);
    expect(rowsFromTable(["SKU"], [], null).problems[0]).toMatch(/Product code/);
  });
});

describe("which supplier an email is from", () => {
  const limelight = { id: "l", supplierEmail: "stock@limelight.co.uk" };
  const julian = { id: "j", stockSenders: "orders@julianbowen.com; @jb-mail.com", supplierEmail: "other@x.com" };
  it("reads the address out of a From header", () => {
    expect(addressOf('"Jo Smith" <Jo@Acme.com>')).toBe("jo@acme.com");
    expect(addressOf("plain@x.com")).toBe("plain@x.com");
  });
  it("matches a full address or a domain, with or without the @", () => {
    expect(senderMatches("a@x.com; @y.com z.org", "A@X.com")).toBe(true);
    expect(senderMatches("a@x.com; @y.com z.org", "anyone@y.com")).toBe(true);
    expect(senderMatches("a@x.com; @y.com z.org", "who@z.org")).toBe(true);
    expect(senderMatches("a@x.com", "b@x.com")).toBe(false);
    expect(senderMatches("", "b@x.com")).toBe(false);
  });
  it("uses the typed senders, else the Supplier Email ID", () => {
    expect(sendersOf(limelight)).toBe("stock@limelight.co.uk");
    expect(sendersOf(julian)).toContain("julianbowen.com");
  });
  it("finds the supplier, or says none", () => {
    expect(matchSupplier({ from: "Stock <stock@limelight.co.uk>", subject: "Stock" }, [limelight, julian]).supplier.id).toBe("l");
    expect(matchSupplier({ from: "x@jb-mail.com", subject: "" }, [limelight, julian]).supplier.id).toBe("j");
    expect(matchSupplier({ from: "other@x.com", subject: "" }, [limelight, julian])).toEqual({ none: true }); // the Supplier Email ID is not used once senders are typed
  });
  it("uses subject words to tell brands that share a sender apart", () => {
    const a = { id: "a", stockSenders: "@group.com", stockSubject: "alpha" };
    const b = { id: "b", stockSenders: "@group.com", stockSubject: "beta" };
    expect(matchSupplier({ from: "s@group.com", subject: "Alpha stock 1 Jan" }, [a, b]).supplier.id).toBe("a");
    expect(matchSupplier({ from: "s@group.com", subject: "Weekly" }, [a, b])).toEqual({ none: true });
    const plain = { id: "p", stockSenders: "@group.com" };
    expect(matchSupplier({ from: "s@group.com", subject: "Alpha" }, [a, plain]).supplier.id).toBe("a");
    expect(matchSupplier({ from: "s@group.com", subject: "Alpha" }, [plain, { id: "q", stockSenders: "@group.com" }]).ambiguous).toEqual(["p", "q"]);
  });
});

describe("files", () => {
  it("knows a stock list by its extension", () => {
    expect(["a.CSV", "a.xlsx", "a.xlsm", "a.xls", "a.pdf", "a.txt", "logo.png", "a"].map(fileKind)).toEqual(["csv", "xlsx", "xlsx", "xls", "pdf", "csv", null, null]);
  });
  it("reads CSV with quotes, a quoted line break, doubled quotes and a BOM", () => {
    expect(parseCsv('\uFEFFa,b\r\n"x, y","he said ""hi"""\n"two\nlines",3\n')).toEqual([["a", "b"], ["x, y", 'he said "hi"'], ["two\nlines", "3"]]);
  });
  it("sniffs a semicolon or tab file", () => {
    expect(parseCsv("a;b\n1;2")).toEqual([["a", "b"], ["1", "2"]]);
    expect(parseCsv("a\tb\n1\t2")).toEqual([["a", "b"], ["1", "2"]]);
  });
  it("makes headings unique and fills empty ones", () => {
    const t = tableFromCells([["SKU", "Qty", "Qty", ""], ["A", "1", "2", "x"]]);
    expect(t.headers).toEqual(["SKU", "Qty", "Qty 2", "Column4"]);
    expect(t.records[0]).toEqual({ SKU: "A", Qty: "1", "Qty 2": "2", Column4: "x" });
  });
  it("reads Latin-1 when the bytes are not UTF-8", () => {
    expect(decodeText(Buffer.from([0x43, 0x61, 0x66, 0xe9]))).toBe("Café");
    expect(decodeText(Buffer.from("Café", "utf8"))).toBe("Café");
  });
  it("lists a Gmail message's attachments", () => {
    const msg = { payload: { headers: [{ name: "Subject", value: "Stock" }], parts: [{ mimeType: "text/plain" }, { filename: "s.csv", body: { attachmentId: "A1" } }, { mimeType: "multipart/mixed", parts: [{ filename: "t.csv", body: { data: Buffer.from("a,b").toString("base64url") } }] }] } };
    const out = gmailAttachments(msg);
    expect(out[0]).toEqual({ filename: "s.csv", attachmentId: "A1" });
    expect(out[1].data.toString()).toBe("a,b");
    expect(headerOf(msg, "subject")).toBe("Stock");
  });
});

describe("recognising stock mail by its words", () => {
  const sup = (id, name, vendor = "") => ({ id, name, vendor });
  const list = [sup("l", "Limelight Beds", "Limelight"), sup("jb", "Julian Bowen Furniture"), sup("b", "Baumhaus Furniture (Broadway)"), sup("a", "Actona Company"), sup("f1", "Other Furniture"), sup("f2", "Third Furniture"), sup("ft", "Furniture To Go")];
  it("reads the word list", () => {
    expect(parseWords("Stock, inventory;  STOCK\nstock list")).toEqual(["stock", "inventory", "stock list"]);
    expect(wordsOrDefault("")).toEqual(DEFAULT_STOCK_WORDS);
    expect(wordsOrDefault(" a , b ")).toEqual(["a", "b"]);
  });
  it("sees a stock word in the subject or a file name", () => {
    const w = ["stock", "inventory"];
    expect(hasStockWords({ subject: "Weekly STOCK update", filenames: [] }, w)).toBe(true);
    expect(hasStockWords({ subject: "Hello", filenames: ["Inventory_2027.xlsx"] }, w)).toBe(true);
    expect(hasStockWords({ subject: "Invoice 12", filenames: ["invoice.pdf"] }, w)).toBe(false);
  });
  it("finds the supplier by its name in the subject, file name or sender, ignoring words many suppliers share", () => {
    expect(guessSupplier({ from: "Jo <jo@x.com>", subject: "Limelight stock", filenames: [] }, list).supplier.id).toBe("l");
    expect(guessSupplier({ from: "a@limelightbeds.co.uk", subject: "stock", filenames: [] }, list).supplier.id).toBe("l"); // from the domain
    expect(guessSupplier({ from: "a@x.com", subject: "Stock", filenames: ["Julian Bowen inventory.csv"] }, list).supplier.id).toBe("jb");
    expect(guessSupplier({ from: "a@x.com", subject: "Baumhaus inventory", filenames: [] }, list).supplier.id).toBe("b"); // the bracket is not needed
    expect(guessSupplier({ from: "a@x.com", subject: "Furniture stock list", filenames: [] }, list)).toEqual({ none: true }); // only a shared word
    expect(guessSupplier({ from: "a@x.com", subject: "Stock from Furniture To Go", filenames: [] }, list).supplier.id).toBe("ft"); // a name of only shared words: the whole name must appear
  });
  it("uses the Shopify brand name too, and calls a tie ambiguous", () => {
    expect(guessSupplier({ from: "a@x.com", subject: "Acme stock", filenames: [] }, [sup("x", "Xyz Ltd", "Acme; Acme Home")]).supplier.id).toBe("x");
    expect(guessSupplier({ from: "a@x.com", subject: "Zenith stock", filenames: [] }, [sup("p", "Zenith One"), sup("q", "Zenith Two")]).ambiguous).toEqual(["p", "q"]);
  });
});

describe("recognising a supplier by the start of its file names", () => {
  it("takes the part before the first digit", () => {
    expect(filePrefixOf("Kaydian-Stock-14150-20270101.csv")).toBe("kaydian-stock");
    expect(filePrefixOf("StockListAllstockIncomingStockETAdateNetPrice_311226_130612.xlsx")).toBe("stocklistallstockincomingstocketadatenetprice".slice(0, 40));
    expect(filePrefixOf("CHO011.CSV")).toBe("");
    expect(filePrefixOf("H2089.csv")).toBe("");
  });
  it("matches ignoring case and punctuation, longest start wins, a tie is ambiguous", () => {
    expect(splitPrefixes("Kaydian-Stock; kaydian-stock ;ab")).toEqual(["kaydian-stock"]);
    expect(fileStartsWith("KAYDIAN STOCK 2027.csv", ["kaydian-stock"])).toBe(true);
    const list = [{ id: "k", stockFiles: "kaydian-stock" }, { id: "k2", stockFiles: "kaydian" }, { id: "x", stockFiles: "other-list" }];
    expect(guessByFile(["Kaydian-Stock-99.csv"], list).supplier.id).toBe("k");
    expect(guessByFile(["nothing.csv"], list)).toEqual({ none: true });
    expect(guessByFile(["Kaydian-Stock-1.csv"], [{ id: "a", stockFiles: "kaydian-stock" }, { id: "b", stockFiles: "kaydian stock" }]).ambiguous).toEqual(["a", "b"]);
  });
});

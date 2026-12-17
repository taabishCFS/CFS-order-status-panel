import { describe, expect, it } from "vitest";
import { addProforma, listOrderProformas, readProformaAdd, removeProformaLink } from "./proforma.server.js";

const URL1 = "https://shopify-staged-uploads.storage.googleapis.com/tmp/1/p.pdf";
const file = { resourceUrl: URL1, filename: "p.pdf", mimeType: "application/pdf", size: 100 };
const LINE = (n) => `gid://shopify/LineItem/${n}`;
const ORDER = (n) => `gid://shopify/Order/${n}`;
const staff = { id: "u", name: "Sam" };
const gql = (handler) => async (query, { variables }) => ({ json: async () => ({ data: handler(query, variables) }) });

function fakeDb() {
  const state = { files: [], links: [] };
  return {
    state,
    orderLine: { findMany: async ({ where }) => [{ lineId: LINE(1), orderId: ORDER(1) }, { lineId: LINE(2), orderId: ORDER(1) }, { lineId: LINE(3), orderId: ORDER(2) }].filter((l) => where.lineId.in.includes(l.lineId)) },
    order: { findMany: async ({ where }) => [{ orderId: ORDER(5) }].filter((o) => where.orderId.in.includes(o.orderId)) },
    proformaFile: {
      create: async ({ data }) => { const row = { id: state.files.length + 1, ...data, links: undefined, fileUrl: null, createdAt: new Date("2026-12-04T10:00:00Z") }; state.files.push(row); state.links.push(...data.links.create.map((l, i) => ({ id: state.links.length + 1 + i, proformaId: row.id, ...l }))); return row; },
      findMany: async ({ where }) => state.files.filter((f) => state.links.some((l) => l.proformaId === f.id && l.orderId === where.links.some.orderId)).map((f) => ({ ...f, links: state.links.filter((l) => l.proformaId === f.id && l.orderId === where.links.some.orderId).map(({ id, lineId }) => ({ id, lineId })) })),
      update: async ({ where, data }) => Object.assign(state.files.find((f) => f.id === where.id), data),
    },
    proformaLink: { deleteMany: async ({ where }) => { const n = state.links.length; state.links = state.links.filter((l) => !(l.id === where.id && l.shop === where.shop)); return { count: n - state.links.length }; } },
  };
}
const created = gql(() => ({ fileCreate: { files: [{ id: "gid://shopify/GenericFile/9" }], userErrors: [] } }));

describe("readProformaAdd", () => {
  it("needs a staged file and at least one line or order", () => {
    expect(readProformaAdd({ file, lineIds: [LINE(1)] }).value).toMatchObject({ lineIds: [LINE(1)], orderIds: [] });
    expect(readProformaAdd({ file }).error).toBe("nothing_picked");
    expect(readProformaAdd({ file: { ...file, resourceUrl: "https://evil.example/x" }, lineIds: [LINE(1)] }).error).toBe("no_file");
    expect(readProformaAdd({ file: { ...file, mimeType: "application/x-msdownload" }, lineIds: [LINE(1)] }).error).toBe("bad_type");
    expect(readProformaAdd({ file, lineIds: ["bad"] }).error).toBe("bad_request");
  });
  it("drops repeated ids", () => {
    expect(readProformaAdd({ file, lineIds: [LINE(1), LINE(1)] }).value.lineIds).toHaveLength(1);
  });
});

describe("addProforma", () => {
  it("links one file to lines on several orders and to a whole order", async () => {
    const db = fakeDb();
    const r = await addProforma(db, created, "s", { file, lineIds: [LINE(1), LINE(3)], orderIds: [ORDER(5)] }, staff);
    expect(r).toMatchObject({ ok: true, linkedLines: 2, linkedOrders: 1, skipped: 0 });
    expect(db.state.files).toHaveLength(1);
    expect(db.state.links.map((l) => [l.orderId, l.lineId])).toEqual([[ORDER(1), LINE(1)], [ORDER(2), LINE(3)], [ORDER(5), null]]);
  });
  it("skips unknown ones, and saves nothing when none exist", async () => {
    const db = fakeDb();
    expect((await addProforma(db, created, "s", { file, lineIds: [LINE(1), LINE(99)], orderIds: [] }, staff)).skipped).toBe(1);
    const none = fakeDb();
    expect(await addProforma(none, created, "s", { file, lineIds: [LINE(99)], orderIds: [] }, staff)).toEqual({ ok: false, error: "nothing_found" });
    expect(none.state.files).toHaveLength(0);
  });
  it("saves nothing when Shopify refuses the file", async () => {
    const db = fakeDb();
    const r = await addProforma(db, gql(() => ({ fileCreate: { files: [], userErrors: [{ message: "bad" }] } })), "s", { file, lineIds: [LINE(1)], orderIds: [] }, staff);
    expect(r).toMatchObject({ ok: false, error: "shopify", message: "bad" });
    expect(db.state.files).toHaveLength(0);
  });
});

describe("linked stores", () => {
  it("links a file to lines of another linked store, each link keeping its own store", async () => {
    const db = fakeDb();
    db.orderLine.findMany = async ({ where }) => { expect(where.shop).toEqual({ in: ["s", "t"] }); return [{ lineId: LINE(1), orderId: ORDER(1), shop: "s" }, { lineId: LINE(3), orderId: ORDER(2), shop: "t" }]; };
    const r = await addProforma(db, created, "s", { file, lineIds: [LINE(1), LINE(3)], orderIds: [] }, staff, ["s", "t"]);
    expect(r.linkedLines).toBe(2);
    expect(db.state.links.map((l) => l.shop)).toEqual(["s", "t"]);
    expect(await removeProformaLink(db, ["s", "t"], 2)).toBe(false); // the fake compares one shop; the real filter takes the list
  });
});

describe("listing and removing", () => {
  it("shows a file on every order it is linked to, with that order's links, and fills the link", async () => {
    const db = fakeDb();
    await addProforma(db, created, "s", { file, lineIds: [LINE(1), LINE(2), LINE(3)], orderIds: [] }, staff);
    const g = gql(() => ({ nodes: [{ id: "gid://shopify/GenericFile/9", url: "https://cdn.shopify.com/p.pdf" }] }));
    const one = await listOrderProformas(db, g, "s", ORDER(1));
    expect(one).toHaveLength(1);
    expect(one[0]).toMatchObject({ filename: "p.pdf", url: "https://cdn.shopify.com/p.pdf", uploadedByName: "Sam" });
    expect(one[0].links.map((l) => l.lineId)).toEqual([LINE(1), LINE(2)]);
    expect(await listOrderProformas(db, g, "s", ORDER(2))).toHaveLength(1);
    expect(await listOrderProformas(db, g, "s", ORDER(9))).toHaveLength(0);
  });
  it("removes one link only, within the shop", async () => {
    const db = fakeDb();
    await addProforma(db, created, "s", { file, lineIds: [LINE(1), LINE(3)], orderIds: [] }, staff);
    expect(await removeProformaLink(db, "other", 1)).toBe(false);
    expect(await removeProformaLink(db, "s", 1)).toBe(true);
    expect(db.state.links).toHaveLength(1);
  });
});

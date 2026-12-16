import { describe, expect, it, vi } from "vitest";
import { ConfiguratorError } from "../configurator/client.server.js";
import { optionsText, quoteNewLine, recordOptions } from "./add-configured.server.js";

const quote = { baseCents: 27719, totalCents: 30219, lines: [{ choiceId: "C1", group: "Colour", label: "Alpine White", quantity: 1, cents: 2500, assignmentId: "a1" }] };
const staff = { id: "u1", name: "Sam" };

function fakeDb() {
  const rows = [];
  return {
    rows,
    lineConfiguration: {
      create: vi.fn(async ({ data }) => { const r = { id: `r${rows.length}`, ...data }; rows.push(r); return r; }),
      update: vi.fn(async ({ where, data }) => Object.assign(rows.find((r) => r.id === where.id), data)),
    },
  };
}

const fakeVersionsDbRows = fakeDb;

describe("quoteNewLine", () => {
  it("returns the configurator's quote", async () => {
    const call = vi.fn(async () => quote);
    expect(await quoteNewLine({ call, shop: "s", productId: "11539", variantId: "9", choiceIds: ["C1"], quantities: {} })).toEqual({ ok: true, quote });
    expect(call).toHaveBeenCalledWith({ shop: "s", path: "/staff/quote", method: "POST", body: { productId: "11539", variantId: "9", choiceIds: ["C1"], quantities: {} } });
  });
  it("hands back the engine's refusal, and throws any other configurator trouble", async () => {
    const refuse = async () => { throw new ConfiguratorError({ status: 422, code: "missing_required", body: { errors: [{ code: "missing_required", group: "Colour" }] } }); };
    expect(await quoteNewLine({ call: refuse, shop: "s", productId: "1", variantId: "2", choiceIds: [], quantities: {} })).toEqual({ ok: false, errors: [{ code: "missing_required", group: "Colour" }] });
    const down = async () => { throw new ConfiguratorError({ status: 0, code: "timeout" }); };
    await expect(quoteNewLine({ call: down, shop: "s", productId: "1", variantId: "2", choiceIds: [], quantities: {} })).rejects.toThrow();
  });
});

describe("recordOptions", () => {
  const edit = (over = {}) => ({ loadOrderState: vi.fn(async () => ({ currency: "GBP" })), editOrder: vi.fn(async () => ({ adjustment: { kind: "custom_item", amountMinor: 5000, currency: "GBP" } })), ...over });
  const run = (db, e, quantity = 2) => recordOptions({ db, graphql: "gql", staff, shop: "s", orderId: "gid://shopify/Order/5", lineItemId: "gid://shopify/LineItem/77", quantity, quote, edit: e });

  it("saves version 1 and posts the options' price for every unit as one extra item", async () => {
    const db = fakeDb();
    const e = edit();
    expect(await run(db, e)).toEqual({ ok: true, deltaMinor: 5000 });
    expect(e.editOrder.mock.calls[0][1]).toMatchObject({ lineItemId: "gid://shopify/LineItem/77", lineQuantity: 2, deltaMinor: 5000, currency: "GBP", marker: "[cfg:77:v1]", title: "Configuration v1: Colour: Alpine White" });
    expect(db.rows[0]).toMatchObject({ version: 1, source: "staff_add", status: "applied", unitMinor: 30219, deltaMinor: 5000, actorName: "Sam" });
    expect(db.rows[0].configuration.options[0]).toMatchObject({ cfsId: "C1", cents: 2500 });
  });
  it("passes the order's discount percent on, and saves what the line is so the Configuration panel can list it", async () => {
    const db = fakeVersionsDbRows();
    const e = edit();
    await recordOptions({ db, graphql: "gql", staff, shop: "s", orderId: "o", lineItemId: "gid://shopify/LineItem/77", quantity: 2, quote, percent: 30, line: { productId: "11539", variantId: "9", title: "Celle", variantTitle: "3100" }, edit: e });
    expect(e.editOrder.mock.calls[0][1].discountPercent).toBe(30);
    expect(db.rows[0].configuration.line).toEqual({ productId: "11539", variantId: "9", title: "Celle", variantTitle: "3100", quantity: 2 });
  });
  it("only records when every choice is free", async () => {
    const db = fakeDb();
    const e = edit();
    const free = { ...quote, totalCents: quote.baseCents, lines: [{ ...quote.lines[0], cents: 0 }] };
    const r = await recordOptions({ db, graphql: "gql", staff, shop: "s", orderId: "o", lineItemId: "gid://shopify/LineItem/77", quantity: 1, quote: free, edit: e });
    expect(r).toEqual({ ok: true, deltaMinor: 0 });
    expect(e.editOrder).not.toHaveBeenCalled();
    expect(db.rows[0].status).toBe("applied");
  });
  it("marks the row failed, and says so, when Shopify refuses the extra item", async () => {
    const db = fakeDb();
    const r = await run(db, edit({ editOrder: vi.fn(async () => { throw new Error("no scope"); }) }));
    expect(r).toEqual({ ok: false, message: "no scope" });
    expect(db.rows[0]).toMatchObject({ status: "failed", adjustment: { error: "no scope" } });
  });
});

describe("optionsText", () => {
  it("lists group, choice and a quantity above one", () => {
    expect(optionsText([{ group: "Colour", label: "White", quantity: 1 }, { group: "Lights", label: "LED", quantity: 2 }])).toBe("Colour: White, Lights: LED x2");
  });
});

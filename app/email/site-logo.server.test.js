import { describe, expect, it } from "vitest";
import { SEEDED_TEMPLATES } from "./seed/index.server";
import { readLogoStage, saveLogo, stageLogo } from "./site-logo.server.js";

const gql = (answers) => async (query) => ({ json: async () => ({ data: answers.shift()(query) }) });
const STAGED = "https://shopify-staged-uploads.storage.googleapis.com/x/logo.png";

describe("readLogoStage", () => {
  it("takes a small image", () => expect(readLogoStage({ filename: "ud.png", mimeType: "image/png", size: 1000 })).toEqual({ value: { filename: "ud.png", mimeType: "image/png", size: 1000 } }));
  it("refuses other types, big files and odd names", () => {
    for (const bad of [{ filename: "a.pdf", mimeType: "application/pdf", size: 5 }, { filename: "a.png", mimeType: "image/png", size: 3 * 1024 * 1024 }, { filename: "../a.png", mimeType: "image/png", size: 5 }, { filename: "a.png", mimeType: "image/png", size: 0 }, {}]) expect(readLogoStage(bad).error).toBe("bad_request");
  });
});

describe("stageLogo", () => {
  it("returns the target", async () => {
    const out = await stageLogo(gql([() => ({ stagedUploadsCreate: { stagedTargets: [{ url: "u", resourceUrl: STAGED, parameters: [] }], userErrors: [] } })]), { filename: "a.png", mimeType: "image/png", size: 5 });
    expect(out.ok).toBe(true);
  });
});

describe("saveLogo", () => {
  const db = () => {
    const rows = [{ shop: "hub", code: "UD", logoUrl: "" }];
    return { rows, emailSite: { updateMany: async ({ where, data }) => { const r = rows.filter((x) => x.code === where.code); r.forEach((x) => Object.assign(x, data)); return { count: r.length }; }, findMany: async () => rows, create: async () => {}, findUnique: async () => null }, emailTemplate: { findMany: async () => SEEDED_TEMPLATES.map((t) => ({ key: t.key })), findUnique: async () => null }, $transaction: async (fn) => fn({}) };
  };
  const create = () => ({ fileCreate: { files: [{ id: "gid://shopify/MediaImage/1", fileStatus: "UPLOADED" }], userErrors: [] } });
  const sleep = async () => {};
  it("waits for the link and saves it", async () => {
    const d = db();
    const out = await saveLogo(d, gql([create, () => ({ node: { fileStatus: "PROCESSING", image: null } }), () => ({ node: { fileStatus: "READY", image: { url: "https://cdn.shopify.com/s/files/ud.png" } } })]), "ud", { code: "UD", resourceUrl: STAGED, filename: "ud.png" }, { sleep });
    expect(out).toEqual({ ok: true, url: "https://cdn.shopify.com/s/files/ud.png" });
    expect(d.rows[0].logoUrl).toBe("https://cdn.shopify.com/s/files/ud.png");
  });
  it("says so when Shopify is still processing, and saves nothing", async () => {
    const d = db();
    const out = await saveLogo(d, gql([create, ...Array(3).fill(() => ({ node: { fileStatus: "PROCESSING", image: null } }))]), "ud", { code: "UD", resourceUrl: STAGED, filename: "ud.png" }, { sleep, tries: 3 });
    expect(out.error).toBe("pending");
    expect(d.rows[0].logoUrl).toBe("");
  });
  it("refuses an upload address that is not Shopify's", async () => {
    expect((await saveLogo(db(), gql([]), "ud", { code: "UD", resourceUrl: "https://evil.example/x.png", filename: "a.png" })).error).toBe("bad_request");
  });
});

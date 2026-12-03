import { describe, expect, it } from "vitest";
import { addOrderNote, kindOf, listOrderNotes, readNoteAdd, readNoteStage, stageNoteFile } from "./order-notes.server.js";

const URL1 = "https://shopify-staged-uploads.storage.googleapis.com/tmp/1/a.pdf";
const file = (over = {}) => ({ resourceUrl: URL1, filename: "a.pdf", mimeType: "application/pdf", size: 1000, ...over });
const staff = { id: "u1", name: "Sam" };

function fakeDb({ notes = [] } = {}) {
  const state = { notes: notes.map((n) => ({ ...n, files: n.files.map((f) => ({ ...f })) })), nextId: 100 };
  return {
    state,
    order: { findFirst: async () => ({ name: "#1038" }) },
    orderNote: {
      findMany: async () => state.notes,
      create: async ({ data }) => {
        const note = { id: state.nextId++, shop: data.shop, orderId: data.orderId, orderName: data.orderName, text: data.text, authorId: data.authorId, authorName: data.authorName, createdAt: new Date("2026-12-03T08:44:00Z"), files: data.files.create.map((f, i) => ({ id: i + 1, fileUrl: null, ...f })) };
        state.notes.push(note);
        return note;
      },
    },
    orderNoteFile: { update: async ({ where, data }) => { for (const n of state.notes) for (const f of n.files) if (f.id === where.id) Object.assign(f, data); } },
  };
}
const gql = (handlers) => async (query, { variables }) => ({ json: async () => ({ data: handlers(query, variables) }) });

describe("checking files and notes", () => {
  it("chooses the Shopify file kind from the type", () => {
    expect(kindOf("image/png")).toBe("IMAGE");
    expect(kindOf("video/mp4")).toBe("VIDEO");
    expect(kindOf("application/pdf")).toBe("FILE");
  });
  it("accepts the listed types and refuses the rest", () => {
    expect(readNoteStage({ filename: "a.pdf", mimeType: "application/pdf", size: 5 }).value).toMatchObject({ filename: "a.pdf" });
    expect(readNoteStage({ filename: "a.exe", mimeType: "application/x-msdownload", size: 5 }).error).toBe("bad_type");
    expect(readNoteStage({ filename: "a.pdf", mimeType: "application/pdf", size: 21 * 1024 * 1024 }).error).toBe("too_big");
    expect(readNoteStage({ filename: "", mimeType: "application/pdf", size: 5 }).error).toBe("bad_request");
  });
  it("needs text or a file, caps the count and the total size", () => {
    expect(readNoteAdd({ text: "  hi  " }).value).toEqual({ text: "hi", files: [] });
    expect(readNoteAdd({ text: " " }).error).toBe("empty");
    expect(readNoteAdd({ text: "x".repeat(5001) }).error).toBe("too_long");
    expect(readNoteAdd({ files: Array.from({ length: 11 }, () => file()) }).error).toBe("too_many_files");
    expect(readNoteAdd({ files: [file({ size: 15 * 1024 * 1024 }), file({ size: 10 * 1024 * 1024 })] }).error).toBe("too_big");
    expect(readNoteAdd({ files: [file({ resourceUrl: "https://evil.example/x" })] }).error).toBe("no_file");
    expect(readNoteAdd({ files: [file()] }).value.files).toHaveLength(1);
  });
});

describe("staging and saving", () => {
  it("asks Shopify where to upload, using the right resource kind", async () => {
    let seen;
    const graphql = gql((q, v) => { seen = v; return { stagedUploadsCreate: { stagedTargets: [{ url: "u", resourceUrl: "r", parameters: [] }], userErrors: [] } }; });
    expect(await stageNoteFile(graphql, { filename: "a.pdf", mimeType: "application/pdf", size: 9 })).toMatchObject({ ok: true, target: { resourceUrl: "r" } });
    expect(seen.input[0]).toMatchObject({ resource: "FILE", httpMethod: "POST", fileSize: "9" });
  });
  it("saves a text-only note without calling Shopify", async () => {
    const db = fakeDb();
    const r = await addOrderNote(db, () => { throw new Error("no call"); }, "s", "gid://shopify/Order/1", { text: "Call back", files: [] }, staff);
    expect(r).toMatchObject({ ok: true, note: { text: "Call back", authorName: "Sam", files: [] } });
  });
  it("makes Shopify files and records them with the note", async () => {
    const db = fakeDb();
    let sent;
    const graphql = gql((q, v) => { sent = v; return { fileCreate: { files: [{ id: "gid://shopify/GenericFile/1", fileStatus: "UPLOADED" }], userErrors: [] } }; });
    const r = await addOrderNote(db, graphql, "s", "gid://shopify/Order/1", { text: "", files: [{ resourceUrl: URL1, filename: "a.pdf", mimeType: "application/pdf", size: 1000 }] }, staff);
    expect(sent.files[0]).toMatchObject({ originalSource: URL1, contentType: "FILE", filename: "a.pdf" });
    expect(r.note.files[0]).toMatchObject({ filename: "a.pdf", url: null });
    expect(db.state.notes).toHaveLength(1);
  });
  it("saves nothing when Shopify refuses a file", async () => {
    const db = fakeDb();
    const graphql = gql(() => ({ fileCreate: { files: [], userErrors: [{ message: "bad file" }] } }));
    const r = await addOrderNote(db, graphql, "s", "o", { text: "x", files: [{ resourceUrl: URL1, filename: "a.pdf", mimeType: "application/pdf", size: 1 }] }, staff);
    expect(r).toMatchObject({ ok: false, error: "shopify", message: "bad file" });
    expect(db.state.notes).toHaveLength(0);
  });
});

describe("listing", () => {
  it("lists oldest first and fills in links Shopify has finished", async () => {
    const db = fakeDb({ notes: [{ id: 1, text: "a", authorName: "Abeer", createdAt: new Date(), files: [{ id: 7, fileId: "gid://shopify/GenericFile/1", fileUrl: null, filename: "a.pdf", mimeType: "application/pdf", size: 5 }] }] });
    const graphql = gql(() => ({ nodes: [{ id: "gid://shopify/GenericFile/1", url: "https://cdn.shopify.com/a.pdf" }] }));
    const r = await listOrderNotes(db, graphql, "s", "o");
    expect(r.notes[0].files[0].url).toBe("https://cdn.shopify.com/a.pdf");
    expect(db.state.notes[0].files[0].fileUrl).toBe("https://cdn.shopify.com/a.pdf");
  });
  it("shows files as processing when the lookup fails", async () => {
    const db = fakeDb({ notes: [{ id: 1, text: "a", authorName: "A", createdAt: new Date(), files: [{ id: 7, fileId: "g", fileUrl: null, filename: "a.pdf", mimeType: "application/pdf", size: 5 }] }] });
    const r = await listOrderNotes(db, async () => { throw new Error("down"); }, "s", "o");
    expect(r.notes[0].files[0].url).toBeNull();
  });
});

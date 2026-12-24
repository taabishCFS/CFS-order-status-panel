import { describe, expect, it } from "vitest";
import { fakeSupportDb } from "./fake-db.js";
import { PHOTO_TOPICS, makeFiles, readPhotos, saveAttachments, ticketPhotos, withPhotoLinks } from "./ticket-photos.server.js";

const OK = { resourceUrl: "https://shopify-staged-uploads.storage.googleapis.com/tmp/1/a.jpg", filename: "a.jpg" };

describe("ticket photos", () => {
  it("needs at least one photo where required, and only Shopify upload addresses", () => {
    expect(readPhotos([], { required: true })).toEqual({ error: "photos_needed" });
    expect(readPhotos(undefined, { required: true })).toEqual({ error: "photos_needed" });
    expect(readPhotos([], {})).toEqual({ value: [] });
    expect(readPhotos([{ resourceUrl: "https://evil.example/a.jpg" }], { required: true })).toEqual({ error: "bad_photo" });
    expect(readPhotos(Array(9).fill(OK), {})).toEqual({ error: "too_many_photos" });
    expect(readPhotos([OK], { required: true })).toEqual({ value: [OK] });
    expect(PHOTO_TOPICS).toEqual(["damage", "replacement", "missing"]);
  });
  it("makes Shopify files, records them on the ticket, fills in links later and lists them in a supplier email", async () => {
    const created = { data: { fileCreate: { files: [{ id: "gid://shopify/MediaImage/1", image: null }], userErrors: [] } } };
    const gql = async (q) => Response.json(/Photos\(/.test(q) ? { data: { nodes: [{ id: "gid://shopify/MediaImage/1", image: { url: "https://cdn.shopify.com/1.jpg" } }] } } : created);
    const files = await makeFiles(gql, [OK], "Test", { wait: false });
    expect(files).toEqual([{ fileId: "gid://shopify/MediaImage/1", fileUrl: null, filename: "a.jpg" }]);
    const db = fakeSupportDb();
    await saveAttachments(db, "hub", "T1", files, { name: "Ann" });
    expect(db.supportAttachment.rows[0]).toMatchObject({ ticketId: "T1", addedBy: "Ann", fileUrl: null });
    const list = await ticketPhotos(db, gql, "hub", "T1");
    expect(list[0].url).toBe("https://cdn.shopify.com/1.jpg");
    expect(withPhotoLinks("Hello", [{ fileUrl: "https://cdn.shopify.com/1.jpg" }, { fileUrl: null }])).toBe("Hello\n\nPhotos:\nhttps://cdn.shopify.com/1.jpg");
    expect(withPhotoLinks("Hello", [{ fileUrl: null }])).toBe("Hello");
  });
});

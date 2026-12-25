import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { admin, createTestUser, deleteTestUser, enabled, type TestUser } from "./helpers";

/** Progress photo records and deleting their stored files (PROJECT_SPEC.md §20). */
describe.skipIf(!enabled)("progress photos", () => {
  let dana: TestUser;
  let eli: TestUser;
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0xff, 0xd9]);
  const bucket = () => admin().storage.from("progress-photos");

  beforeAll(async () => {
    dana = await createTestUser("dana-photos");
    eli = await createTestUser("eli-photos");
  });
  afterAll(async () => {
    for (const u of [dana, eli]) {
      if (!u) continue;
      const { data } = await bucket().list(u.id);
      if (data?.length) await bucket().remove(data.map((f) => `${u.id}/${f.name}`));
    }
    await deleteTestUser(dana);
    await deleteTestUser(eli);
  });

  it("records a photo in the owner's folder and keeps it private", async () => {
    const path = `${dana.id}/11111111-1111-4111-8111-111111111111.jpg`;
    expect(
      (await dana.client.storage.from("progress-photos").upload(path, jpeg, { contentType: "image/jpeg" })).error,
    ).toBeNull();
    const { error } = await dana.client.from("progress_photos").insert({
      storage_path: path,
      category: "front",
      taken_on: "2026-12-25",
      body_weight_kg: 88.4,
      mime_type: "image/jpeg",
    });
    expect(error).toBeNull();
    const { data } = await eli.client.from("progress_photos").select("id");
    expect(data).toEqual([]);
    // A record pointing at someone else's folder is refused.
    const planted = await eli.client.from("progress_photos").insert({
      storage_path: `${dana.id}/planted.jpg`,
      category: "front",
      taken_on: "2026-12-25",
    });
    expect(planted.error).not.toBeNull();
  });

  it("deletes the stored file with the record, and only for the owner", async () => {
    const path = `${dana.id}/11111111-1111-4111-8111-111111111111.jpg`;
    // Someone else can't remove the owner's file.
    await eli.client.storage.from("progress-photos").remove([path]);
    expect((await bucket().list(dana.id)).data?.map((f) => f.name)).toContain(
      "11111111-1111-4111-8111-111111111111.jpg",
    );
    const removed = await dana.client.storage.from("progress-photos").remove([path]);
    expect(removed.error).toBeNull();
    const del = await dana.client.from("progress_photos").delete().eq("storage_path", path);
    expect(del.error).toBeNull();
    expect((await bucket().list(dana.id)).data ?? []).toEqual([]);
    expect((await admin().from("progress_photos").select("id").eq("storage_path", path)).data).toEqual([]);
  });
});

import { expect, test, type Page } from "@playwright/test";
import { unzipSync, strFromU8 } from "fflate";
import { readFile } from "node:fs/promises";
import { admin, createUser, deleteUser, expectNoHorizontalOverflow, signIn } from "./support";

function sydneyDate(offset = 0): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney" }).format(
    new Date(Date.now() + offset * 86_400_000),
  );
}

/** A minimal Exif block holding a GPS latitude, so the test can check it's removed. */
function exifWithGps(): Buffer {
  const tiff = Buffer.alloc(8 + 18 + 18 + 4);
  tiff.write("II", 0, "ascii");
  tiff.writeUInt16LE(42, 2);
  tiff.writeUInt32LE(8, 4);
  // IFD0: one entry, GPSInfo pointer (0x8825) to the GPS IFD at offset 26.
  tiff.writeUInt16LE(1, 8);
  tiff.writeUInt16LE(0x8825, 10);
  tiff.writeUInt16LE(4, 12);
  tiff.writeUInt32LE(1, 14);
  tiff.writeUInt32LE(26, 18);
  tiff.writeUInt32LE(0, 22);
  // GPS IFD: GPSLatitudeRef = "S".
  tiff.writeUInt16LE(1, 26);
  tiff.writeUInt16LE(1, 28);
  tiff.writeUInt16LE(2, 30);
  tiff.writeUInt32LE(2, 32);
  tiff.write("S\0", 36, "ascii");
  tiff.writeUInt32LE(0, 40);
  const body = Buffer.concat([Buffer.from("Exif\0\0", "ascii"), tiff]);
  const header = Buffer.from([0xff, 0xe1, 0, 0]);
  header.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([header, body]);
}

/** A large JPEG drawn in the browser, with a GPS Exif block added after the start marker. */
async function photoWithGps(page: Page, colour: string): Promise<Buffer> {
  const dataUrl = await page.evaluate((fill) => {
    const c = document.createElement("canvas");
    c.width = 3000;
    c.height = 4000;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, 3000, 4000);
    ctx.fillStyle = "#fff";
    ctx.fillRect(1000, 1000, 1000, 2000);
    return c.toDataURL("image/jpeg", 0.9);
  }, colour);
  const jpeg = Buffer.from(dataUrl.split(",")[1], "base64");
  return Buffer.concat([jpeg.subarray(0, 2), exifWithGps(), jpeg.subarray(2)]);
}

test.describe("progress photos", () => {
  let user: Awaited<ReturnType<typeof createUser>>;

  test.beforeEach(async ({ page }) => {
    user = await createUser("photos");
    await admin()
      .from("body_measurements")
      .insert([
        {
          user_id: user.id,
          measured_on: sydneyDate(),
          measurement_type: "body_weight",
          side: "none",
          value: 88.4,
          unit: "kg",
        },
        {
          user_id: user.id,
          measured_on: sydneyDate(-30),
          measurement_type: "body_weight",
          side: "none",
          value: 92,
          unit: "kg",
        },
      ]);
    await signIn(page, user.email, user.password);
    await expect(page).toHaveURL(/\/dashboard$/);
  });
  test.afterEach(async () => {
    const bucket = admin().storage.from("progress-photos");
    const { data } = await bucket.list(user.id);
    if (data?.length) await bucket.remove(data.map((f) => `${user.id}/${f.name}`));
    await deleteUser(user.id);
  });

  test("uploads without metadata, compares, exports and deletes", async ({ page }) => {
    await page.goto("/photos");
    await expect(page.getByTestId("photos-storage")).toContainText("0 photos");
    const original = await photoWithGps(page, "#335577");
    expect(original.includes(Buffer.from("Exif"))).toBe(true);

    // First photo, today: the weigh-in is filled in.
    await page.getByRole("button", { name: "Add photo" }).click();
    await page.getByTestId("photo-file").setInputFiles({ name: "front.jpg", mimeType: "image/jpeg", buffer: original });
    await expect(page.getByRole("img", { name: "Chosen photo" })).toBeVisible();
    await expect(page.getByLabel("Body weight (kg)")).toHaveValue("88.4");
    await page.getByLabel("Notes (optional)").fill("Start of cut");
    await expectNoHorizontalOverflow(page);
    await page.getByRole("button", { name: "Save photo" }).click();
    await expect(page.getByText("Photo saved.")).toBeVisible();
    await expect(page.getByTestId("photo-thumb")).toHaveCount(1);
    await expect(page.getByTestId("photos-storage")).toContainText("1 photo");

    // The stored file is shrunk to 2048 px and carries no Exif or GPS.
    const { data: rows } = await admin()
      .from("progress_photos")
      .select("storage_path, width_px, height_px, body_weight_kg, notes")
      .eq("user_id", user.id);
    expect(rows).toHaveLength(1);
    expect(rows![0]).toMatchObject({ width_px: 1536, height_px: 2048, notes: "Start of cut" });
    expect(Number(rows![0].body_weight_kg)).toBe(88.4);
    const stored = Buffer.from(
      await (await admin().storage.from("progress-photos").download(rows![0].storage_path)).data!.arrayBuffer(),
    );
    expect([stored[0], stored[1]]).toEqual([0xff, 0xd8]);
    expect(stored.includes(Buffer.from("Exif"))).toBe(false);
    expect(stored.length).toBeLessThan(original.length);

    // A second front photo from 30 days ago picks up that day's weigh-in.
    await page.getByRole("button", { name: "Add photo" }).click();
    await page
      .getByTestId("photo-file")
      .setInputFiles({ name: "old.jpg", mimeType: "image/jpeg", buffer: await photoWithGps(page, "#775533") });
    await page.getByLabel("Date taken").fill(sydneyDate(-30));
    await expect(page.getByLabel("Body weight (kg)")).toHaveValue("92");
    await page.getByRole("button", { name: "Save photo" }).click();
    await expect(page.getByTestId("photo-thumb")).toHaveCount(2);
    await expect(page.getByTestId("photo-day")).toHaveCount(2);

    // Compare: oldest and newest front photos by default.
    await page.getByRole("tab", { name: "Compare" }).click();
    await expect(page.getByTestId("compare-summary")).toContainText("30 days apart");
    await expect(page.getByTestId("compare-summary")).toContainText("weight −3.6 kg");
    await expect(page.getByTestId("compare-photo")).toHaveCount(2);
    await page.getByRole("button", { name: "Slider" }).click();
    await expect(page.getByLabel(/Before and after slider/)).toBeVisible();
    await expectNoHorizontalOverflow(page);

    // Export: a ZIP with both photos and a CSV of their details.
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export all (ZIP)" }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^progress-photos-.*\.zip$/);
    const files = unzipSync(new Uint8Array(await readFile((await download.path())!)));
    const names = Object.keys(files).sort();
    expect(names.filter((n) => n.endsWith(".jpg"))).toHaveLength(2);
    expect(strFromU8(files["photos.csv"])).toContain("Start of cut");

    // Delete removes the record, the photo file and its thumbnail.
    await page.getByRole("tab", { name: "Timeline" }).click();
    await page.getByTestId("photo-thumb").first().click();
    await expect(page.getByTestId("photo-full")).toBeVisible();
    await page.getByRole("button", { name: "Delete" }).click();
    await page.getByRole("button", { name: "Delete photo" }).click();
    await expect(page.getByText("Photo deleted.")).toBeVisible();
    await expect(page.getByTestId("photo-thumb")).toHaveCount(1);
    const { data: left } = await admin().storage.from("progress-photos").list(user.id);
    expect(left?.map((f) => f.name).filter((n) => !n.startsWith("."))).toHaveLength(2);
  });
});

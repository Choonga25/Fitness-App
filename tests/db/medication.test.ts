import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestUser, deleteTestUser, enabled, type TestUser } from "./helpers";

/** Private injection diary (PROJECT_SPEC.md §21). */
describe.skipIf(!enabled)("injection diary", () => {
  let dana: TestUser;
  let eli: TestUser;

  beforeAll(async () => {
    dana = await createTestUser("dana-diary");
    eli = await createTestUser("eli-diary");
  });
  afterAll(async () => {
    await deleteTestUser(dana);
    await deleteTestUser(eli);
  });

  it("keeps schedules and records private and enforces the status rules", async () => {
    const { data: schedule, error } = await dana.client
      .from("medication_schedules")
      .insert({
        medication_name: "Medication A",
        concentration_mg_per_ml: 200,
        planned_dose_mg: 100,
        planned_volume_ml: 0.5,
        interval_days: 7,
        time_of_day: "08:00",
        start_date: "2026-12-01",
      })
      .select("id")
      .single();
    expect(error).toBeNull();

    // A schedule needs a repeat rule
    const noRepeat = await dana.client
      .from("medication_schedules")
      .insert({ medication_name: "No repeat", start_date: "2026-12-01" });
    expect(noRepeat.error).not.toBeNull();

    const base = { schedule_id: schedule!.id, medication_name: "Medication A", scheduled_at: "2026-12-14T21:00:00Z" };
    const done = await dana.client
      .from("medication_entries")
      .insert({ ...base, status: "completed", actual_at: "2026-12-14T21:10:00Z", dose_mg: 100, volume_ml: 0.5 })
      .select("id")
      .single();
    expect(done.error).toBeNull();
    // Completed needs the time taken; rescheduled needs the new time
    expect(
      (await dana.client.from("medication_entries").insert({ ...base, status: "completed" })).error,
    ).not.toBeNull();
    expect(
      (await dana.client.from("medication_entries").insert({ ...base, status: "rescheduled" })).error,
    ).not.toBeNull();
    expect((await dana.client.from("medication_entries").insert({ ...base, status: "taken" })).error).not.toBeNull();

    // Eli sees nothing and can't link to Dana's schedule or change her records
    expect((await eli.client.from("medication_schedules").select("id")).data).toEqual([]);
    expect((await eli.client.from("medication_entries").select("id")).data).toEqual([]);
    const linked = await eli.client.from("medication_entries").insert({ ...base, status: "scheduled" });
    expect(linked.error).not.toBeNull();
    const changed = await eli.client
      .from("medication_entries")
      .update({ dose_mg: 999 })
      .eq("id", done.data!.id)
      .select("id");
    expect(changed.data).toEqual([]);

    // Removing a schedule keeps its records
    await dana.client.from("medication_schedules").delete().eq("id", schedule!.id);
    const { data: kept } = await dana.client
      .from("medication_entries")
      .select("schedule_id, dose_mg")
      .eq("id", done.data!.id)
      .single();
    expect(kept).toEqual({ schedule_id: null, dose_mg: 100 });
  });
});

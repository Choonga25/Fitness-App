import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { admin, createTestUser, deleteTestUser, enabled, type TestUser } from "./helpers";

vi.mock("server-only", () => ({}));
const { sendDueReminders } = await import("@/lib/reminders/send");

/** Diary reminders (PROJECT_SPEC.md §21): the reminder log and the sender. */
describe.skipIf(!enabled)("diary reminders", () => {
  let dana: TestUser;
  let eli: TestUser;
  let scheduleId: string;

  beforeAll(async () => {
    dana = await createTestUser("dana-remind");
    eli = await createTestUser("eli-remind");
    const { data } = await dana.client
      .from("medication_schedules")
      .insert({
        medication_name: "Medication A",
        interval_days: 3,
        time_of_day: "08:00",
        start_date: "2026-12-01",
        reminder_enabled: true,
        reminder_minutes_before: 30,
      })
      .select("id")
      .single();
    scheduleId = data!.id as string;
    await dana.client
      .from("notification_preferences")
      .update({ web_push_enabled: true, medication_reminders_enabled: true, reminder_text: null })
      .eq("user_id", dana.id);
    await dana.client.from("push_subscriptions").insert([
      { endpoint: `https://push.example/${dana.id}/a`, p256dh: "p".repeat(40), auth_secret: "a".repeat(16) },
      { endpoint: `https://push.example/${dana.id}/gone`, p256dh: "p".repeat(40), auth_secret: "a".repeat(16) },
    ]);
  });
  afterAll(async () => {
    await deleteTestUser(dana);
    await deleteTestUser(eli);
  });

  it("limits the wording length and keeps the reminder log private", async () => {
    const long = await dana.client
      .from("notification_preferences")
      .update({ reminder_text: "x".repeat(81) })
      .eq("user_id", dana.id);
    expect(long.error).not.toBeNull();

    // Eli can't log a reminder against Dana's schedule.
    const cross = await eli.client
      .from("reminder_log")
      .insert({ schedule_id: scheduleId, occurrence_at: "2026-12-01T21:00:00Z" });
    expect(cross.error).not.toBeNull();
  });

  it("sends each due reminder once, discreetly, and drops dead subscriptions", async () => {
    const calls: { endpoint: string; payload: string }[] = [];
    const send = async (t: { endpoint: string }, payload: string) => {
      if (!t.endpoint.includes(dana.id)) return 201;
      calls.push({ endpoint: t.endpoint, payload });
      return t.endpoint.endsWith("/gone") ? 410 : 201;
    };
    // The 01/12 08:00 Sydney entry (21:00 UTC on 30/11) reminds 30 minutes before.
    const now = new Date("2026-11-30T20:31:00Z");
    await sendDueReminders(admin(), send, now);
    expect(calls).toHaveLength(2);
    const payload = JSON.parse(calls[0].payload);
    expect(payload.title).toBe("GetJacked: you have a reminder");
    expect(calls[0].payload).not.toContain("Medication");

    const { data: log } = await dana.client.from("reminder_log").select("occurrence_at, delivered");
    expect(log).toHaveLength(1);
    expect(log![0].delivered).toBe(1);
    const { data: subs } = await dana.client.from("push_subscriptions").select("endpoint");
    expect(subs!.map((s) => s.endpoint)).toEqual([`https://push.example/${dana.id}/a`]);

    // A second run in the same window sends nothing more.
    calls.length = 0;
    await sendDueReminders(admin(), send, new Date("2026-11-30T20:36:00Z"));
    expect(calls).toHaveLength(0);

    // Recorded entries aren't reminded.
    await dana.client.from("medication_entries").insert({
      schedule_id: scheduleId,
      medication_name: "Medication A",
      status: "skipped",
      scheduled_at: "2026-12-03T21:00:00Z",
    });
    await sendDueReminders(admin(), send, new Date("2026-12-03T20:31:00Z"));
    expect(calls).toHaveLength(0);

    // Eli sees none of Dana's log.
    const { data: eliLog } = await eli.client.from("reminder_log").select("id");
    expect(eliLog).toEqual([]);
  });
});

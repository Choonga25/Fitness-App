import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestUser, deleteTestUser, enabled, type TestUser } from "./helpers";

/** Programmes, workouts and the weekly plan are private and saved whole (§12, §27). */
describe.skipIf(!enabled)("programmes and weekly planner", () => {
  let dana: TestUser;
  let eli: TestUser;
  let bench: string;
  let row: string;

  const set = { set_type: "working", target_reps_min: 6, target_reps_max: 10 };
  const days = () => [
    { name: "Push", exercises: [{ exercise_id: bench, sets: [set, set, set] }] },
    { name: "Pull", exercises: [{ exercise_id: row, rest_seconds: 90, sets: [set] }] },
  ];

  beforeAll(async () => {
    dana = await createTestUser("dana");
    eli = await createTestUser("eli");
    const { data } = await dana.client
      .from("exercises")
      .select("id, name")
      .is("user_id", null)
      .in("name", ["Barbell bench press", "Barbell row"]);
    bench = data!.find((e) => e.name === "Barbell bench press")!.id;
    row = data!.find((e) => e.name === "Barbell row")!.id;
  });
  afterAll(async () => {
    await deleteTestUser(dana);
    await deleteTestUser(eli);
  });

  it("creates a programme with its workouts, sets and weekly pattern in one go", async () => {
    const { data: id, error } = await dana.client.rpc("create_programme", {
      p_name: "PPL",
      p_split_type: "push_pull_legs",
      p_days: days(),
      p_week: [0, 1, null, 0, 1, null, null],
      p_activate: true,
    });
    expect(error).toBeNull();

    const { data: p } = await dana.client
      .from("training_programmes")
      .select(
        "is_active, rest_timer_enabled, default_rest_seconds, warmup_rest_seconds, workout_templates(name, sort_order, workout_template_exercises(rest_seconds, workout_template_sets(set_number))), programme_schedule(weekday, is_rest_day, workout_template_id)",
      )
      .eq("id", id)
      .single();
    expect(p).toMatchObject({
      is_active: true,
      rest_timer_enabled: true,
      default_rest_seconds: 120,
      warmup_rest_seconds: 60,
    });
    const push = p!.workout_templates.find((t) => t.name === "Push")!;
    expect(push.workout_template_exercises[0].workout_template_sets).toHaveLength(3);
    expect(p!.programme_schedule).toHaveLength(7);
    expect(p!.programme_schedule.filter((d) => d.is_rest_day)).toHaveLength(3);

    // Eli can't see it.
    const { data: seen } = await eli.client.from("training_programmes").select("id").eq("id", id);
    expect(seen).toHaveLength(0);
  });

  it("keeps one active programme, and refuses another user's", async () => {
    const { data: second } = await dana.client.rpc("create_programme", {
      p_name: "Upper/Lower",
      p_split_type: "upper_lower",
      p_days: [],
      p_week: [null, null, null, null, null, null, null],
    });
    expect((await dana.client.rpc("activate_programme", { p_id: second })).error).toBeNull();
    const { data: active } = await dana.client.from("training_programmes").select("id").eq("is_active", true);
    expect(active!.map((a) => a.id)).toEqual([second]);

    const { error } = await eli.client.rpc("activate_programme", { p_id: second });
    expect(error?.code).toBe("42501");
  });

  it("replaces a workout's exercises on save, and only for the owner", async () => {
    const { data: prog } = await dana.client.rpc("create_programme", {
      p_name: "Custom",
      p_split_type: "custom",
      p_days: [{ name: "A", exercises: [] }],
      p_week: [0, null, null, null, null, null, null],
    });
    const { data: tpl } = await dana.client.from("workout_templates").select("id").eq("programme_id", prog).single();
    const save = (user: TestUser, exercises: unknown[]) =>
      user.client.rpc("save_workout_template", {
        p_programme_id: prog,
        p_name: "A",
        p_notes: null,
        p_rest_timer_enabled: false,
        p_exercises: exercises,
        p_template_id: tpl!.id,
      });
    expect((await save(dana, days()[0].exercises)).error).toBeNull();
    expect((await save(dana, days()[1].exercises)).error).toBeNull();
    const { data: after } = await dana.client
      .from("workout_templates")
      .select("rest_timer_enabled, workout_template_exercises(exercise_id)")
      .eq("id", tpl!.id)
      .single();
    expect(after!.rest_timer_enabled).toBe(false);
    expect(after!.workout_template_exercises.map((e) => e.exercise_id)).toEqual([row]);

    expect((await save(eli, [])).error?.code).toBe("42501");
    // Eli can't add a workout to Dana's programme either.
    const { error } = await eli.client.rpc("save_workout_template", {
      p_programme_id: prog,
      p_name: "Sneaky",
      p_notes: null,
      p_rest_timer_enabled: null,
      p_exercises: [],
    });
    expect(error).not.toBeNull();
  });

  it("duplicates a programme with its workouts and pattern", async () => {
    const { data: src } = await dana.client.rpc("create_programme", {
      p_name: "Source",
      p_split_type: "push_pull_legs",
      p_days: days(),
      p_week: [0, 1, null, null, null, null, null],
    });
    const { data: copy, error } = await dana.client.rpc("duplicate_programme", { p_id: src, p_name: "Copy" });
    expect(error).toBeNull();
    const { data } = await dana.client
      .from("training_programmes")
      .select("name, is_active, workout_templates(id, name), programme_schedule(weekday, workout_template_id)")
      .eq("id", copy)
      .single();
    expect(data!.is_active).toBe(false);
    expect(data!.workout_templates.map((t) => t.name).sort()).toEqual(["Pull", "Push"]);
    const ids = new Set(data!.workout_templates.map((t) => t.id));
    const monday = data!.programme_schedule.find((d) => d.weekday === 1)!;
    expect(ids.has(monday.workout_template_id!)).toBe(true);

    expect((await eli.client.rpc("duplicate_programme", { p_id: src, p_name: "Mine" })).error?.code).toBe("42501");
  });

  it("stores one plan per date, and won't point a day at someone else's workout", async () => {
    const { data: tpl } = await dana.client.from("workout_templates").select("id").limit(1).single();
    const first = await dana.client.from("scheduled_workouts").upsert(
      { user_id: dana.id, scheduled_date: "2026-12-21", workout_template_id: tpl!.id },
      {
        onConflict: "user_id,scheduled_date",
      },
    );
    expect(first.error).toBeNull();
    const second = await dana.client.from("scheduled_workouts").upsert(
      { user_id: dana.id, scheduled_date: "2026-12-21", is_rest_day: true, workout_template_id: null },
      {
        onConflict: "user_id,scheduled_date",
      },
    );
    expect(second.error).toBeNull();
    const { data } = await dana.client
      .from("scheduled_workouts")
      .select("is_rest_day")
      .eq("scheduled_date", "2026-12-21");
    expect(data).toEqual([{ is_rest_day: true }]);

    const { error } = await eli.client
      .from("scheduled_workouts")
      .insert({ scheduled_date: "2026-12-21", workout_template_id: tpl!.id });
    expect(error).not.toBeNull();
  });
});

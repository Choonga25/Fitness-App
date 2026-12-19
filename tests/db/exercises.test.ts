import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { anonClient, createTestUser, deleteTestUser, enabled, type TestUser } from "./helpers";

/** Built-in exercises stay read-only; your own versions and exercises are private (§13, §27). */
describe.skipIf(!enabled)("exercise library", () => {
  let dana: TestUser;
  let eli: TestUser;
  let bench: { id: string };
  let chest: string;
  let triceps: string;

  const save = (user: TestUser, args: Record<string, unknown>) =>
    user.client.rpc("save_exercise", {
      p_equipment: "barbell",
      p_tracking_type: "weight_reps",
      p_is_unilateral: false,
      p_instructions: null,
      p_primary: [chest],
      p_secondary: [triceps],
      ...args,
    });

  beforeAll(async () => {
    dana = await createTestUser("dana");
    eli = await createTestUser("eli");
    const { data: b } = await dana.client
      .from("exercises")
      .select("id")
      .eq("name", "Barbell bench press")
      .is("user_id", null)
      .single();
    bench = b!;
    const { data: muscles } = await dana.client.from("muscle_groups").select("id, slug");
    chest = muscles!.find((m) => m.slug === "chest")!.id;
    triceps = muscles!.find((m) => m.slug === "triceps")!.id;
  });
  afterAll(async () => {
    await deleteTestUser(dana);
    await deleteTestUser(eli);
  });

  it("has the built-in library, each exercise with a primary muscle, and hides it from signed-out visitors", async () => {
    const { count } = await dana.client
      .from("exercises")
      .select("id", { count: "exact", head: true })
      .is("user_id", null);
    expect(count).toBeGreaterThanOrEqual(150);
    const { data: noPrimary } = await dana.client
      .from("exercises")
      .select("id, exercise_muscles!inner(role)")
      .is("user_id", null)
      .eq("exercise_muscles.role", "primary");
    expect(noPrimary).toHaveLength(count!);

    const { data: anon } = await anonClient().from("exercises").select("id").limit(1);
    expect(anon ?? []).toHaveLength(0);
  });

  it("never lets a user change a built-in exercise or its muscles", async () => {
    await dana.client.from("exercises").update({ name: "Hacked" }).eq("id", bench.id);
    const { data } = await dana.client.from("exercises").select("name").eq("id", bench.id).single();
    expect(data!.name).toBe("Barbell bench press");

    const { error } = await dana.client
      .from("exercise_muscles")
      .insert({ exercise_id: bench.id, muscle_group_id: triceps, role: "primary" });
    expect(error).not.toBeNull();
  });

  it("saves the owner's version of a built-in exercise, once, visible only to them", async () => {
    const first = await save(dana, { p_name: "Paused bench press", p_based_on_id: bench.id });
    expect(first.error).toBeNull();
    // Saving again updates the same version rather than adding another.
    const again = await save(dana, { p_name: "Paused bench (2 s)", p_based_on_id: bench.id });
    expect(again.data).toBe(first.data);

    const { data: mine } = await dana.client
      .from("exercises")
      .select("name, based_on_id, exercise_muscles(role)")
      .eq("id", first.data)
      .single();
    expect(mine).toMatchObject({ name: "Paused bench (2 s)", based_on_id: bench.id });
    expect(mine!.exercise_muscles).toHaveLength(2);

    const { data: seen } = await eli.client.from("exercises").select("id").eq("id", first.data);
    expect(seen).toHaveLength(0);
  });

  it("refuses versions of another user's exercise, and edits to someone else's", async () => {
    const custom = await save(dana, { p_name: "Dana's press" });
    expect(custom.error).toBeNull();

    const copy = await save(eli, { p_name: "Copy of Dana's", p_based_on_id: custom.data });
    expect(copy.error).not.toBeNull();

    const edit = await save(eli, { p_name: "Taken over", p_id: custom.data });
    expect(edit.error?.code).toBe("42501");

    const link = await eli.client
      .from("exercise_muscles")
      .insert({ exercise_id: custom.data, muscle_group_id: chest, role: "secondary" });
    expect(link.error).not.toBeNull();
  });
});

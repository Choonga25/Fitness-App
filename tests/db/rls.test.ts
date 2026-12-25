import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient } from "@supabase/supabase-js";
import {
  admin,
  anonClient,
  createTestUser,
  deleteTestUser,
  enabled,
  publishableKey,
  totp,
  url,
  withDb,
  type TestUser,
} from "./helpers";

/**
 * Database security (PROJECT_SPEC.md §27, §31 "Database security", "Authentication").
 * Two separate users must never see or change each other's data.
 */
describe.skipIf(!enabled)("database security", () => {
  let alice: TestUser;
  let bob: TestUser;

  beforeAll(async () => {
    alice = await createTestUser("alice");
    bob = await createTestUser("bob");
  });

  afterAll(async () => {
    await deleteTestUser(alice);
    await deleteTestUser(bob);
  });

  it("enables and forces row-level security on every public table", async () => {
    const rows = await withDb(
      async (db) =>
        (
          await db.query(`
          select c.relname, c.relrowsecurity, c.relforcerowsecurity
          from pg_class c join pg_namespace n on n.oid = c.relnamespace
          where n.nspname = 'public' and c.relkind = 'r'`)
        ).rows,
    );
    expect(rows.length).toBeGreaterThanOrEqual(45);
    const unprotected = rows.filter((r) => !r.relrowsecurity || !r.relforcerowsecurity).map((r) => r.relname);
    expect(unprotected).toEqual([]);
  });

  it("gives signed-out visitors no access to any table", async () => {
    const rows = await withDb(
      async (db) =>
        (
          await db.query(`
          select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
          where n.nspname = 'public' and c.relkind in ('r', 'v', 'm')
            and (has_table_privilege('anon', c.oid, 'select')
              or has_table_privilege('anon', c.oid, 'insert'))`)
        ).rows,
    );
    expect(rows).toEqual([]);
    const { data, error } = await anonClient().from("user_preferences").select("*");
    expect(data ?? []).toEqual([]);
    expect(error).not.toBeNull();
  });

  it("sets up a new account with Australian defaults and the four meal categories", async () => {
    const { data: prefs } = await alice.client.from("user_preferences").select("*").single();
    expect(prefs).toMatchObject({
      user_id: alice.id,
      locale: "en-AU",
      timezone: "Australia/Sydney",
      currency: "AUD",
      date_format: "DD/MM/YYYY",
      week_starts_on: 1,
      energy_unit: "kcal",
      deduct_exercise_calories: false,
    });
    const { data: cats } = await alice.client.from("meal_categories").select("name").order("sort_order");
    expect(cats?.map((c) => c.name)).toEqual(["Breakfast", "Lunch", "Dinner", "Snacks"]);
  });

  it("only returns the signed-in user's own rows", async () => {
    const { data } = await bob.client.from("user_preferences").select("user_id");
    expect(data).toEqual([{ user_id: bob.id }]);
    const { data: cats } = await bob.client.from("meal_categories").select("user_id");
    expect(new Set(cats?.map((c) => c.user_id))).toEqual(new Set([bob.id]));
  });

  it("stops one user reading, changing or deleting another user's records", async () => {
    const { data: aliceCat } = await alice.client.from("meal_categories").select("id").eq("name", "Lunch").single();
    const { data: entry, error } = await alice.client
      .from("food_diary_entries")
      .insert({
        entry_date: "2026-12-15",
        meal_category_id: aliceCat!.id,
        quantity: 200,
        unit: "g",
        food_name: "Greek yoghurt",
        data_quality: "user_entered",
        source: "custom",
        energy_kcal: 130,
        protein_g: 20,
      })
      .select("id")
      .single();
    expect(error).toBeNull();

    const read = await bob.client.from("food_diary_entries").select("*").eq("id", entry!.id);
    expect(read.data).toEqual([]);

    const update = await bob.client
      .from("food_diary_entries")
      .update({ energy_kcal: 9999 })
      .eq("id", entry!.id)
      .select();
    expect(update.data).toEqual([]);

    const del = await bob.client.from("food_diary_entries").delete().eq("id", entry!.id).select();
    expect(del.data).toEqual([]);

    const { data: still } = await alice.client
      .from("food_diary_entries")
      .select("energy_kcal")
      .eq("id", entry!.id)
      .single();
    expect(Number(still!.energy_kcal)).toBe(130);
  });

  it("refuses rows created in another user's name", async () => {
    const { error } = await bob.client.from("goals").insert({
      user_id: alice.id,
      goal_type: "body_weight",
      title: "Sneaky",
      start_date: "2026-12-15",
    });
    expect(error).not.toBeNull();
  });

  it("refuses links to another user's rows even when the id is known", async () => {
    const { data: aliceCat } = await alice.client.from("meal_categories").select("id").eq("name", "Dinner").single();
    const { error } = await bob.client.from("food_diary_entries").insert({
      entry_date: "2026-12-15",
      meal_category_id: aliceCat!.id,
      quantity: 1,
      unit: "serving",
      food_name: "Toast",
      data_quality: "user_entered",
      source: "custom",
    });
    expect(error?.message).toMatch(/owned by another user/);
  });

  it("shares built-in reference data read-only and keeps custom rows private", async () => {
    const { data: markets } = await bob.client.from("supermarkets").select("slug, user_id").is("user_id", null);
    expect(markets?.map((m) => m.slug).sort()).toEqual(["aldi", "coles", "typical", "woolworths"]);

    const { data: changed } = await bob.client
      .from("supermarkets")
      .update({ name: "Hacked" })
      .eq("slug", "coles")
      .select();
    expect(changed).toEqual([]);

    const { error } = await bob.client.from("supermarkets").insert({ name: "IGA", slug: "iga" });
    expect(error).toBeNull();
    const { data: aliceView } = await alice.client.from("supermarkets").select("slug").eq("slug", "iga");
    expect(aliceView).toEqual([]);

    const { data: muscles } = await alice.client.from("muscle_groups").select("slug");
    expect(muscles?.length).toBeGreaterThanOrEqual(18);
    const { error: muscleInsert } = await alice.client
      .from("muscle_groups")
      .insert({ slug: "x", name: "X", body_region: "core" });
    expect(muscleInsert).not.toBeNull();
  });

  it("keeps the food search cache server-only", async () => {
    const { data, error } = await alice.client.from("food_search_cache").select("*");
    expect(data ?? []).toEqual([]);
    expect(error).not.toBeNull();
  });

  it("rejects invalid values at the database", async () => {
    const bad = await alice.client.from("daily_steps").insert({ step_date: "2026-12-15", steps: -5 });
    expect(bad.error).not.toBeNull();
    const badWeight = await alice.client
      .from("body_measurements")
      .insert({ measured_on: "2026-12-15", measurement_type: "body_weight", value: 80, unit: "cm" });
    expect(badWeight.error).not.toBeNull();
    const completedWithoutTime = await alice.client
      .from("medication_entries")
      .insert({ medication_name: "Test", status: "completed", scheduled_at: "2026-12-15T09:00:00+11:00" });
    expect(completedWithoutTime.error).not.toBeNull();
  });

  it("allows one step total per day per source and device", async () => {
    const first = await alice.client.from("daily_steps").insert({ step_date: "2026-12-14", steps: 8000 });
    expect(first.error).toBeNull();
    const dup = await alice.client.from("daily_steps").insert({ step_date: "2026-12-14", steps: 9000 });
    expect(dup.error?.code).toBe("23505");
  });
});

describe.skipIf(!enabled)("private photo storage", () => {
  let alice: TestUser;
  let bob: TestUser;
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0xff, 0xd9]);

  beforeAll(async () => {
    alice = await createTestUser("alice-photos");
    bob = await createTestUser("bob-photos");
  });

  afterAll(async () => {
    for (const u of [alice, bob]) {
      if (!u) continue;
      const { data } = await admin().storage.from("progress-photos").list(u.id);
      if (data?.length)
        await admin()
          .storage.from("progress-photos")
          .remove(data.map((f) => `${u.id}/${f.name}`));
    }
    await deleteTestUser(alice);
    await deleteTestUser(bob);
  });

  it("lets the owner upload and read their own photo", async () => {
    const path = `${alice.id}/front-2026-12-15.jpg`;
    const up = await alice.client.storage.from("progress-photos").upload(path, jpeg, { contentType: "image/jpeg" });
    expect(up.error).toBeNull();
    const down = await alice.client.storage.from("progress-photos").download(path);
    expect(down.error).toBeNull();
    const signed = await alice.client.storage.from("progress-photos").createSignedUrl(path, 60);
    expect(signed.data?.signedUrl).toContain("token=");
  });

  it("hides photos from other users and from the public", async () => {
    const path = `${alice.id}/front-2026-12-15.jpg`;
    const down = await bob.client.storage.from("progress-photos").download(path);
    expect(down.error).not.toBeNull();
    const list = await bob.client.storage.from("progress-photos").list(alice.id);
    expect(list.data ?? []).toEqual([]);
    const signed = await bob.client.storage.from("progress-photos").createSignedUrl(path, 60);
    expect(signed.data).toBeNull();
    const publicUrl = anonClient().storage.from("progress-photos").getPublicUrl(path).data.publicUrl;
    const res = await fetch(publicUrl);
    expect(res.ok).toBe(false);
  });

  it("stops users uploading into someone else's folder or the wrong file type", async () => {
    const intoAlice = await bob.client.storage
      .from("progress-photos")
      .upload(`${alice.id}/planted.jpg`, jpeg, { contentType: "image/jpeg" });
    expect(intoAlice.error).not.toBeNull();
    const wrongType = await bob.client.storage
      .from("progress-photos")
      .upload(`${bob.id}/script.html`, new TextEncoder().encode("<script>"), { contentType: "text/html" });
    expect(wrongType.error).not.toBeNull();
  });
});

describe.skipIf(!enabled)("account deletion", () => {
  it("removes every row the user owned", async () => {
    const carol = await createTestUser("carol");
    await carol.client.from("daily_steps").insert({ step_date: "2026-12-15", steps: 10000 });
    await carol.client
      .from("goals")
      .insert({ goal_type: "daily_steps", title: "10k", target_value: 10000, start_date: "2026-12-15" });

    const countOwned = () =>
      withDb(async (db) => {
        const tables = (
          await db.query(`select table_name from information_schema.columns
                          where table_schema = 'public' and column_name = 'user_id'`)
        ).rows.map((r) => r.table_name as string);
        let total = 0;
        for (const t of tables) {
          const { rows } = await db.query(`select count(*)::int as n from public."${t}" where user_id = $1`, [
            carol.id,
          ]);
          total += rows[0].n;
        }
        return total;
      });

    expect(await countOwned()).toBeGreaterThan(5);
    await deleteTestUser(carol);
    expect(await countOwned()).toBe(0);
  });
});

describe.skipIf(!enabled)("two-factor enforcement", () => {
  it("blocks a password-only session once two-factor sign-in is on", async () => {
    const dave = await createTestUser("dave");
    try {
      const { data: factor } = await dave.client.auth.mfa.enroll({ factorType: "totp" });
      const { error: verifyError } = await dave.client.auth.mfa.challengeAndVerify({
        factorId: factor!.id,
        code: totp(factor!.totp.secret),
      });
      expect(verifyError).toBeNull();

      // The aal2 session that verified the code still has access.
      const { data: withCode } = await dave.client.from("user_preferences").select("user_id");
      expect(withCode).toHaveLength(1);

      // A fresh password-only sign-in sees nothing and can't write.
      const passwordOnly = createClient(url, publishableKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      await passwordOnly.auth.signInWithPassword({ email: dave.email, password: dave.password });
      const { data: rows } = await passwordOnly.from("user_preferences").select("user_id");
      expect(rows).toEqual([]);
      const { error: writeError } = await passwordOnly
        .from("daily_steps")
        .insert({ step_date: "2026-12-15", steps: 1 });
      expect(writeError).not.toBeNull();
      const { data: required } = await passwordOnly.rpc("second_factor_required");
      expect(required).toBe(true);
    } finally {
      await deleteTestUser(dave);
    }
  });
});

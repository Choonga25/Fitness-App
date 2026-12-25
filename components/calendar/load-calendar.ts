import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays, type IsoDate } from "@/lib/domain/dates";
import {
  cardioEvents,
  customEvents,
  mealEvents,
  measurementEvents,
  medicationEvents,
  photoEvents,
  workoutEvents,
  type CalendarCategory,
  type CustomEventRow,
  type UnifiedEvent,
} from "@/lib/domain/calendar";
import { calendarItems } from "@/lib/domain/medication";
import { ENTRY_COLUMNS, SCHEDULE_COLUMNS, toEntry, toSchedule } from "@/lib/medication-rows";

type Raw = Record<string, unknown>;
const nameOf = (t: unknown) => {
  const row = (Array.isArray(t) ? t[0] : t) as Raw | null | undefined;
  return row && !row.deleted_at ? (row.name as string) : null;
};

/**
 * Loads every event between two dates. The diary is not queried at all when
 * it's hidden, so nothing private reaches the page.
 */
export async function loadCalendar(
  supabase: SupabaseClient,
  from: IsoDate,
  to: IsoDate,
  today: IsoDate,
  timezone: string,
  includePrivate: boolean,
): Promise<{ events: UnifiedEvent[]; failed: boolean }> {
  // Instants a little wider than the dates, so time zones never clip an event.
  const fromAt = `${addDays(from, -1)}T00:00:00Z`;
  const toAt = `${addDays(to, 2)}T00:00:00Z`;
  const live = <T extends { is: (c: string, v: null) => T }>(q: T) => q.is("deleted_at", null);
  const [programme, scheduled, sessions, meals, cardio, measures, photos, custom, schedules, entries] =
    await Promise.all([
      live(
        supabase
          .from("training_programmes")
          .select("id, programme_schedule(weekday, is_rest_day, workout_templates(name, deleted_at))")
          .eq("is_active", true),
      ).limit(1),
      live(
        supabase
          .from("scheduled_workouts")
          .select("id, scheduled_date, is_rest_day, status, workout_templates(name, deleted_at)")
          .gte("scheduled_date", from)
          .lte("scheduled_date", to),
      ),
      live(
        supabase
          .from("workout_sessions")
          .select("id, session_date, name, status, started_at, duration_seconds")
          .in("status", ["in_progress", "completed"])
          .gte("session_date", from)
          .lte("session_date", to),
      ),
      live(
        supabase
          .from("meal_plan_entries")
          .select(
            "id, meal_plan_id, plan_date, slot, slot_label, scheduled_time, recipe_title, energy_kcal, meal_plans!inner(updated_at, deleted_at)",
          )
          .is("meal_plans.deleted_at", null)
          .gte("plan_date", from)
          .lte("plan_date", to),
      ),
      live(
        supabase
          .from("cardio_sessions")
          .select("id, session_date, started_at, activity_type, custom_activity_name, duration_seconds")
          .gte("session_date", from)
          .lte("session_date", to),
      ),
      live(
        supabase
          .from("body_measurements")
          .select("measured_on, measurement_type")
          .gte("measured_on", from)
          .lte("measured_on", to),
      ),
      live(supabase.from("progress_photos").select("taken_on").gte("taken_on", from).lte("taken_on", to)),
      (() => {
        const q = live(
          supabase
            .from("calendar_events")
            .select("id, event_date, starts_at, ends_at, all_day, category, title, notes, is_sensitive")
            .gte("event_date", from)
            .lte("event_date", to),
        );
        return includePrivate ? q : q.eq("is_sensitive", false).neq("category", "medication");
      })(),
      includePrivate ? live(supabase.from("medication_schedules").select(SCHEDULE_COLUMNS)) : null,
      includePrivate
        ? live(
            supabase
              .from("medication_entries")
              .select(ENTRY_COLUMNS)
              .or(
                `and(scheduled_at.gte.${fromAt},scheduled_at.lt.${toAt}),and(actual_at.gte.${fromAt},actual_at.lt.${toAt})`,
              ),
          )
        : null,
    ]);
  const results = [programme, scheduled, sessions, meals, cardio, measures, photos, custom, schedules, entries];
  const failed = results.some((r) => r && r.error);
  const rows = (r: { data: unknown } | null) => ((r?.data ?? []) as Raw[]) ?? [];

  const prog = rows(programme)[0];
  const events: UnifiedEvent[] = [
    ...workoutEvents(
      {
        pattern: prog
          ? (prog.programme_schedule as Raw[]).map((d) => ({
              weekday: d.weekday as number,
              isRest: d.is_rest_day as boolean,
              name: nameOf(d.workout_templates),
            }))
          : null,
        scheduled: rows(scheduled).map((s) => ({
          id: s.id as string,
          date: s.scheduled_date as IsoDate,
          isRest: s.is_rest_day as boolean,
          name: nameOf(s.workout_templates),
          status: s.status as "planned" | "completed" | "skipped" | "moved",
        })),
        sessions: rows(sessions).map((s) => ({
          id: s.id as string,
          date: s.session_date as IsoDate,
          name: s.name as string,
          status: s.status as "in_progress" | "completed",
          startedAt: (s.started_at as string | null) ?? null,
          durationSeconds: (s.duration_seconds as number | null) ?? null,
        })),
      },
      from,
      to,
      today,
      timezone,
    ),
    ...mealEvents(
      rows(meals).map((m) => {
        const plan = (Array.isArray(m.meal_plans) ? m.meal_plans[0] : m.meal_plans) as Raw;
        return {
          id: m.id as string,
          planId: m.meal_plan_id as string,
          planUpdatedAt: plan.updated_at as string,
          date: m.plan_date as IsoDate,
          slot: m.slot as number,
          slotLabel: (m.slot_label as string | null) ?? null,
          time: (m.scheduled_time as string | null) ?? null,
          title: m.recipe_title as string,
          energyKcal: m.energy_kcal === null ? null : Number(m.energy_kcal),
        };
      }),
      from,
      to,
    ),
    ...cardioEvents(rows(cardio) as never, timezone),
    ...measurementEvents(rows(measures) as { measured_on: IsoDate; measurement_type: string }[]),
    ...photoEvents(rows(photos) as { taken_on: IsoDate }[]),
    ...customEvents(rows(custom) as unknown as CustomEventRow[], timezone),
  ];
  if (includePrivate && schedules && entries) {
    const items = calendarItems(rows(schedules).map(toSchedule), rows(entries).map(toEntry), from, to, timezone);
    events.push(...medicationEvents(items, timezone));
  }
  return { events, failed };
}

export type { CalendarCategory };

"use client";

import { useEffect, useState, useTransition } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { removeWorkout } from "@/app/(app)/training/actions";
import { usePreferences } from "@/components/providers/preferences-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { WorkoutSummaryView, type SummaryRecord } from "@/components/workout/workout-summary";
import { formatDate } from "@/lib/domain/dates";
import { formatWeight } from "@/lib/domain/units";
import { formatDuration, summarise } from "@/lib/domain/workout";
import { recordsBeatenBy, useWorkoutHistory, type HistorySession } from "./use-training-analytics";

const PAGE = 20;

const endOf = (s: HistorySession) => new Date(new Date(s.started_at).getTime() + (s.duration_seconds ?? 0) * 1000);

/** Finished workouts, newest first, each opening its summary (§14). */
export function WorkoutHistory({ onChanged }: { onChanged: () => void }) {
  const { preferences: p } = usePreferences();
  const [limit, setLimit] = useState(PAGE);
  const [version, setVersion] = useState(0);
  const history = useWorkoutHistory(limit, version);
  const [open, setOpen] = useState<HistorySession | null>(null);

  if (!history) return <Skeleton className="h-64 rounded-2xl" aria-label="Loading workout history" />;
  if (!history.sessions.length)
    return (
      <Card className="shadow-soft">
        <CardContent className="pt-6 text-sm text-muted-foreground">
          No finished workouts yet. Workouts you finish appear here.
        </CardContent>
      </Card>
    );

  return (
    <div className="space-y-3">
      <ul className="space-y-2" aria-label="Finished workouts">
        {history.sessions.map((s) => {
          const sum = summarise(s, endOf(s));
          return (
            <li key={s.id}>
              <button
                type="button"
                className="w-full rounded-2xl border bg-card p-4 text-left shadow-soft transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                onClick={() => setOpen(s)}
                data-testid="history-session"
              >
                <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="font-medium">{s.name}</span>
                  <span className="text-sm text-muted-foreground">{formatDate(s.session_date, p.date_format)}</span>
                </span>
                <span className="mt-1 block text-sm text-muted-foreground tabular-nums">
                  {formatDuration(sum.durationSeconds)} · {sum.exercises.length}{" "}
                  {sum.exercises.length === 1 ? "exercise" : "exercises"} · {sum.totalSets}{" "}
                  {sum.totalSets === 1 ? "set" : "sets"}
                  {sum.volumeKg > 0 && ` · ${formatWeight(sum.volumeKg, p.weight_unit, p.locale)}`}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {history.more && (
        <Button type="button" variant="outline" className="h-11 rounded-xl" onClick={() => setLimit((l) => l + PAGE)}>
          Show older workouts
        </Button>
      )}
      <SessionDialog
        session={open}
        onOpenChange={(o) => !o && setOpen(null)}
        onRemoved={() => {
          setOpen(null);
          setVersion((v) => v + 1);
          onChanged();
        }}
      />
    </div>
  );
}

function SessionDialog({
  session,
  onOpenChange,
  onRemoved,
}: {
  session: HistorySession | null;
  onOpenChange: (open: boolean) => void;
  onRemoved: () => void;
}) {
  const { preferences: p } = usePreferences();
  const [records, setRecords] = useState<{ id: string; rows: SummaryRecord[] } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!session) return;
    const sets = new Map(
      session.exercises.flatMap((e) =>
        e.sets.map((s) => [s.id, { exercise: e.exercise_name, exercise_id: e.exercise_id, tracking: e.tracking_type }]),
      ),
    );
    let cancelled = false;
    recordsBeatenBy(sets).then((rows) => {
      if (!cancelled) setRecords({ id: session.id, rows: rows as SummaryRecord[] });
    });
    return () => {
      cancelled = true;
    };
  }, [session]);

  const remove = () =>
    startTransition(async () => {
      if (!session) return;
      const r = await removeWorkout(session.id);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      setConfirming(false);
      toast.success("Workout removed.");
      onRemoved();
    });

  return (
    <Dialog
      open={!!session}
      onOpenChange={(o) => {
        if (!o) setConfirming(false);
        onOpenChange(o);
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        {session && (
          <>
            <DialogHeader>
              <DialogTitle>{session.name}</DialogTitle>
              <DialogDescription>
                {formatDate(session.session_date, p.date_format)}
                {session.notes ? `. ${session.notes}` : ""}
              </DialogDescription>
            </DialogHeader>
            <WorkoutSummaryView
              draft={session}
              end={endOf(session)}
              records={records?.id === session.id ? records.rows : []}
              heading={false}
            />
            {confirming ? (
              <div className="space-y-3 rounded-xl border border-destructive/40 p-4" role="alert">
                <p className="text-sm">
                  Remove this workout from your history? Personal records it set are removed too.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="destructive"
                    className="h-11 rounded-xl"
                    disabled={pending}
                    onClick={remove}
                  >
                    Remove workout
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-11 rounded-xl"
                    onClick={() => setConfirming(false)}
                  >
                    Keep it
                  </Button>
                </div>
              </div>
            ) : (
              <Button
                type="button"
                variant="ghost"
                className="h-11 self-start rounded-xl text-destructive"
                onClick={() => setConfirming(true)}
              >
                <Trash2 aria-hidden /> Remove from history
              </Button>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

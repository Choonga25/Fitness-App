import type { Metadata } from "next";
import { WorkoutLogger } from "@/components/workout/workout-logger";

export const metadata: Metadata = { title: "Workout" };

export default function WorkoutPage() {
  return <WorkoutLogger />;
}

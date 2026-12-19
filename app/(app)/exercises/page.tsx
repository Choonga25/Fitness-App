import type { Metadata } from "next";
import { PageHeader } from "@/components/app-shell/page-header";
import { ExerciseLibrary } from "@/components/exercises/exercise-library";
import { findNavItem } from "@/lib/navigation";

const item = findNavItem("/exercises")!;

export const metadata: Metadata = { title: item.title };

export default function ExercisesPage() {
  return (
    <>
      <PageHeader item={item} />
      <ExerciseLibrary />
    </>
  );
}

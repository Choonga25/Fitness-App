/// <reference lib="webworker" />
/**
 * Runs the meal planner off the main thread so the page stays responsive
 * (§9, §28). HiGHS is loaded from /wasm/highs.wasm, served by the app itself.
 */
import highsLoader, { type Highs } from "highs";
import { planDay, solverOptions, type DayPlanResult, type DayRequest, type SolverResult } from "@/lib/domain/planner";

let highs: Promise<Highs> | null = null;
const load = () => (highs ??= highsLoader({ locateFile: (file: string) => `/wasm/${file}` }));

self.onmessage = async (event: MessageEvent<{ id: number; requests: DayRequest[] }>) => {
  const { id, requests } = event.data;
  try {
    const solver = await load();
    const results: DayPlanResult[] = requests.map((req) =>
      planDay(req, (lp) => solver.solve(lp, solverOptions) as unknown as SolverResult),
    );
    self.postMessage({ id, results });
  } catch {
    // A failed solve can leave the WebAssembly module unusable; load it afresh next time.
    highs = null;
    self.postMessage({
      id,
      results: requests.map(() => ({ ok: false, error: "The planner couldn't finish. Try again." })),
    });
  }
};

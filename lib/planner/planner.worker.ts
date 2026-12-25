/// <reference lib="webworker" />
/**
 * Runs the meal planner off the main thread so the page stays responsive
 * (§9, §28). HiGHS is loaded from /wasm/highs.wasm, served by the app itself.
 */
import highsLoader, { type Highs } from "highs";
import {
  planWeek,
  solverOptions,
  type SolverResult,
  type WeekPlanResult,
  type WeekRequest,
} from "@/lib/domain/planner";

let highs: Promise<Highs> | null = null;
const load = () => (highs ??= highsLoader({ locateFile: (file: string) => `/wasm/${file}` }));

self.onmessage = async (event: MessageEvent<{ id: number; request: WeekRequest }>) => {
  const { id, request } = event.data;
  let result: WeekPlanResult;
  try {
    const solver = await load();
    result = planWeek(request, (lp) => solver.solve(lp, solverOptions) as unknown as SolverResult);
  } catch {
    // A failed solve can leave the WebAssembly module unusable; load it afresh next time.
    highs = null;
    result = { ok: false, error: "The planner couldn't finish. Try again." };
  }
  self.postMessage({ id, result });
};

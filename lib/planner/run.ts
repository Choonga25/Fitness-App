"use client";

import type { DayPlanResult, DayRequest } from "@/lib/domain/planner";

let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<number, (r: DayPlanResult[]) => void>();

function getWorker() {
  if (!worker) {
    worker = new Worker(new URL("./planner.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<{ id: number; results: DayPlanResult[] }>) => {
      pending.get(e.data.id)?.(e.data.results);
      pending.delete(e.data.id);
    };
    worker.onerror = () => {
      for (const [id, resolve] of pending) {
        resolve([{ ok: false, error: "The planner couldn't start. Refresh the page and try again." }]);
        pending.delete(id);
      }
      worker?.terminate();
      worker = null;
    };
  }
  return worker;
}

/** Plans one or more days in the background worker. */
export function runPlanner(requests: DayRequest[]): Promise<DayPlanResult[]> {
  return new Promise((resolve) => {
    const id = nextId++;
    pending.set(id, resolve);
    getWorker().postMessage({ id, requests });
  });
}

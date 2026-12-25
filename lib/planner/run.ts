"use client";

import type { WeekPlanResult, WeekRequest } from "@/lib/domain/planner";

let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<number, (r: WeekPlanResult) => void>();

function getWorker() {
  if (!worker) {
    worker = new Worker(new URL("./planner.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<{ id: number; result: WeekPlanResult }>) => {
      pending.get(e.data.id)?.(e.data.result);
      pending.delete(e.data.id);
    };
    worker.onerror = () => {
      for (const [id, resolve] of pending) {
        resolve({ ok: false, error: "The planner couldn't start. Refresh the page and try again." });
        pending.delete(id);
      }
      worker?.terminate();
      worker = null;
    };
  }
  return worker;
}

/** Plans one or more days in the background worker. */
export function runPlanner(request: WeekRequest): Promise<WeekPlanResult> {
  return new Promise((resolve) => {
    const id = nextId++;
    pending.set(id, resolve);
    getWorker().postMessage({ id, request });
  });
}

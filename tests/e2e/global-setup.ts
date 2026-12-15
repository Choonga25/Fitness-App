import { loadEnvConfig } from "@next/env";

/** Loads .env.local so tests can create throwaway users with the local service key. */
export default function globalSetup() {
  loadEnvConfig(process.cwd());
  if (!process.env.SUPABASE_SECRET_KEY) {
    throw new Error("SUPABASE_SECRET_KEY is missing. Start local Supabase and fill in .env.local (see README).");
  }
}

"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { defaultPreferences, preferenceColumns, preferencesSchema, type Preferences } from "@/lib/preferences/types";

interface PreferencesContextValue {
  preferences: Preferences;
  loaded: boolean;
  email: string | null;
  update: (patch: Partial<Preferences>) => Promise<boolean>;
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

/**
 * Loads the owner's preferences once and keeps them in sync with the
 * database. Until they load, Australian defaults apply (§4).
 */
export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [preferences, setPreferences] = useState<Preferences>(defaultPreferences);
  const [loaded, setLoaded] = useState(false);
  const [email, setEmail] = useState<string | null>(null);
  const { setTheme } = useTheme();

  useEffect(() => {
    let cancelled = false;
    const supabase = getSupabaseBrowserClient();
    (async () => {
      const [{ data: userData }, { data, error }] = await Promise.all([
        supabase.auth.getUser(),
        supabase.from("user_preferences").select(preferenceColumns).maybeSingle(),
      ]);
      if (cancelled) return;
      setEmail(userData.user?.email ?? null);
      if (error) {
        toast.error("Couldn't load your settings. Using defaults for now.");
      } else if (data) {
        const parsed = preferencesSchema.safeParse(data);
        if (parsed.success) {
          setPreferences(parsed.data);
          setTheme(parsed.data.theme);
        }
      }
      setLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [setTheme]);

  const update = useCallback(
    async (patch: Partial<Preferences>) => {
      const previous = preferences;
      const next = { ...preferences, ...patch };
      setPreferences(next);
      if (patch.theme) setTheme(patch.theme);
      const supabase = getSupabaseBrowserClient();
      const { data: userData } = await supabase.auth.getUser();
      const userId = userData.user?.id;
      const { error } = userId
        ? await supabase.from("user_preferences").update(patch).eq("user_id", userId)
        : { error: new Error("Not signed in") };
      if (error) {
        setPreferences(previous);
        if (patch.theme) setTheme(previous.theme);
        toast.error("Couldn't save that setting. Check your connection and try again.");
        return false;
      }
      return true;
    },
    [preferences, setTheme],
  );

  const value = useMemo(() => ({ preferences, loaded, email, update }), [preferences, loaded, email, update]);
  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences() {
  const ctx = useContext(PreferencesContext);
  if (!ctx) throw new Error("usePreferences must be used inside PreferencesProvider");
  return ctx;
}

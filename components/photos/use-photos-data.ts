"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { IsoDate } from "@/lib/domain/dates";
import { thumbPath, type Photo, type PhotoCategory } from "@/lib/domain/photos";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export const PHOTO_BUCKET = "progress-photos";
/** Signed links last an hour and are only ever made for the signed-in owner (§20). */
const LINK_SECONDS = 3600;

export interface PhotosData {
  userId: string;
  photos: Photo[];
  weights: { date: IsoDate; value: number }[];
  bodyFat: { date: IsoDate; value: number }[];
  thumbs: Record<string, string>;
}

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

/** The owner's photos with short-lived thumbnail links, and their weigh-ins and body fat readings. */
export function usePhotosData() {
  const [data, setData] = useState<PhotosData | null>(null);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const links = useRef(new Map<string, string>());

  useEffect(() => {
    let cancelled = false;
    const supabase = getSupabaseBrowserClient();
    (async () => {
      const [claims, ph, m] = await Promise.all([
        supabase.auth.getClaims(),
        supabase
          .from("progress_photos")
          .select(
            "id, storage_path, category, custom_category, taken_on, notes, body_weight_kg, body_fat_percent, width_px, height_px, size_bytes",
          )
          .is("deleted_at", null)
          .order("taken_on", { ascending: false })
          .limit(2000),
        supabase
          .from("body_measurements")
          .select("measured_on, measurement_type, value")
          .is("deleted_at", null)
          .in("measurement_type", ["body_weight", "body_fat"])
          .order("measured_on", { ascending: true })
          .limit(5000),
      ]);
      if (cancelled) return;
      if (ph.error) toast.error("Couldn't load your photos. Check your connection and refresh.");
      const photos: Photo[] = ((ph.data ?? []) as Record<string, unknown>[]).map((r) => ({
        id: r.id as string,
        storage_path: r.storage_path as string,
        category: r.category as PhotoCategory,
        custom_category: (r.custom_category as string | null) ?? null,
        taken_on: r.taken_on as IsoDate,
        notes: (r.notes as string | null) ?? null,
        body_weight_kg: num(r.body_weight_kg),
        body_fat_percent: num(r.body_fat_percent),
        width_px: num(r.width_px),
        height_px: num(r.height_px),
        size_bytes: num(r.size_bytes),
      }));
      const thumbs: Record<string, string> = {};
      if (photos.length) {
        const { data: signed } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrls(
          photos.map((p) => thumbPath(p.storage_path)),
          LINK_SECONDS,
        );
        photos.forEach((p, i) => {
          const url = signed?.[i]?.signedUrl;
          if (url) thumbs[p.id] = url;
        });
      }
      if (cancelled) return;
      const rows = (m.data ?? []) as { measured_on: IsoDate; measurement_type: string; value: unknown }[];
      setData({
        userId: (claims.data?.claims?.sub as string | undefined) ?? "",
        photos,
        weights: rows
          .filter((r) => r.measurement_type === "body_weight")
          .map((r) => ({ date: r.measured_on, value: Number(r.value) })),
        bodyFat: rows
          .filter((r) => r.measurement_type === "body_fat")
          .map((r) => ({ date: r.measured_on, value: Number(r.value) })),
        thumbs,
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [version]);

  /** A short-lived link to the full-size photo. */
  const fullUrl = useCallback(async (path: string) => {
    const cached = links.current.get(path);
    if (cached) return cached;
    const { data: signed } = await getSupabaseBrowserClient()
      .storage.from(PHOTO_BUCKET)
      .createSignedUrl(path, LINK_SECONDS);
    if (signed?.signedUrl) links.current.set(path, signed.signedUrl);
    return signed?.signedUrl ?? null;
  }, []);

  return { data, reload, fullUrl };
}

/** Loads the full-size link for a photo, or null while it loads. */
export function useFullUrl(photo: Photo | null, fullUrl: (path: string) => Promise<string | null>) {
  const [state, setState] = useState<{ path: string; url: string | null } | null>(null);
  useEffect(() => {
    if (!photo) return;
    let cancelled = false;
    fullUrl(photo.storage_path).then((url) => {
      if (!cancelled) setState({ path: photo.storage_path, url });
    });
    return () => {
      cancelled = true;
    };
  }, [photo, fullUrl]);
  return photo && state?.path === photo.storage_path ? state.url : null;
}

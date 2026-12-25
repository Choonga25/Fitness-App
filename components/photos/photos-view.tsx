"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { Camera, Download, Eye, ImagePlus, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { addPhoto, deletePhotos, updatePhoto } from "@/app/(app)/photos/actions";
import { usePreferences } from "@/components/providers/preferences-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { daysBetween, formatDate, todayIn, type IsoDate } from "@/lib/domain/dates";
import {
  categoryName,
  defaultComparison,
  exportCsv,
  exportName,
  photoCategories,
  photoCategoryLabels,
  readingNear,
  STORAGE_LIMIT_BYTES,
  thumbPath,
  timeline,
  viewKey,
  type Photo,
  type PhotoCategory,
} from "@/lib/domain/photos";
import { formatWeight, kgToLb, lbToKg, round } from "@/lib/domain/units";
import { compressPhoto } from "@/lib/photos/compress";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { PHOTO_BUCKET, useFullUrl, usePhotosData, type PhotosData } from "./use-photos-data";

const selectClass =
  "h-11 w-full rounded-xl border bg-card px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";

const megabytes = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`;

export function PhotosView() {
  const { data, reload, fullUrl } = usePhotosData();
  const { preferences: p } = usePreferences();
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<Photo | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [tab, setTab] = useState("timeline");
  const [pair, setPair] = useState<{ before: string; after: string } | null>(null);
  const hidden = p.privacy_mode && !revealed;

  if (!data) return <Skeleton className="h-96 w-full rounded-2xl" />;

  const used = data.photos.reduce((s, x) => s + (x.size_bytes ?? 0), 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <Button className="h-11" onClick={() => setAdding(true)}>
          <ImagePlus aria-hidden /> Add photo
        </Button>
        {data.photos.length > 0 && <ExportButton photos={data.photos} />}
        {hidden && data.photos.length > 0 && (
          <Button variant="outline" className="h-11" onClick={() => setRevealed(true)}>
            <Eye aria-hidden /> Show photos
          </Button>
        )}
      </div>
      <p className="text-sm text-muted-foreground" data-testid="photos-storage">
        {data.photos.length === 1 ? "1 photo" : `${data.photos.length} photos`}, about {megabytes(used)} stored
        privately. Your free Supabase plan includes {STORAGE_LIMIT_BYTES / 1024 ** 3} GB of file storage for the whole
        app.
      </p>

      {data.photos.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            No progress photos yet. Photos are shrunk on your device and their location and camera details are removed
            before upload. Only you can see them.
          </CardContent>
        </Card>
      ) : (
        <Tabs value={tab} onValueChange={setTab} className="gap-5">
          <TabsList className="h-11 w-full sm:w-auto">
            <TabsTrigger value="timeline" className="px-6">
              Timeline
            </TabsTrigger>
            <TabsTrigger value="compare" className="px-6">
              Compare
            </TabsTrigger>
          </TabsList>
          <TabsContent value="timeline">
            <Timeline data={data} hidden={hidden} onOpen={setOpen} />
          </TabsContent>
          <TabsContent value="compare">
            <Compare data={data} hidden={hidden} fullUrl={fullUrl} pair={pair} setPair={setPair} />
          </TabsContent>
        </Tabs>
      )}

      <AddPhotoDialog open={adding} onOpenChange={setAdding} data={data} onSaved={reload} />
      <PhotoViewer
        photo={open}
        data={data}
        hidden={hidden}
        fullUrl={fullUrl}
        onClose={() => setOpen(null)}
        onChanged={() => {
          setOpen(null);
          setPair(null);
          reload();
        }}
        onCompare={(ph) => {
          const others = data.photos
            .filter((x) => x.id !== ph.id && viewKey(x) === viewKey(ph))
            .sort((a, b) => a.taken_on.localeCompare(b.taken_on));
          const other = others[0];
          setOpen(null);
          if (other)
            setPair(
              other.taken_on <= ph.taken_on ? { before: other.id, after: ph.id } : { before: ph.id, after: other.id },
            );
          setTab("compare");
        }}
      />
    </div>
  );
}

function Thumb({
  photo,
  data,
  hidden,
  className,
}: {
  photo: Photo;
  data: PhotosData;
  hidden: boolean;
  className?: string;
}) {
  const url = data.thumbs[photo.id];
  return (
    <span className={`relative block overflow-hidden rounded-xl bg-muted ${className ?? ""}`}>
      {url && (
        // Signed links to private files can't go through the image optimiser.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt=""
          className={`h-full w-full object-cover ${hidden ? "scale-110 blur-xl" : ""}`}
          loading="lazy"
          draggable={false}
        />
      )}
    </span>
  );
}

function Timeline({ data, hidden, onOpen }: { data: PhotosData; hidden: boolean; onOpen: (p: Photo) => void }) {
  const { preferences: p } = usePreferences();
  const groups = useMemo(() => timeline(data.photos), [data.photos]);
  return (
    <div className="space-y-6">
      {groups.map((g) => {
        const withWeight = g.photos.find((x) => x.body_weight_kg !== null);
        const withFat = g.photos.find((x) => x.body_fat_percent !== null);
        return (
          <section key={g.date} aria-labelledby={`day-${g.date}`} data-testid="photo-day">
            <h2 id={`day-${g.date}`} className="mb-2 flex flex-wrap items-baseline gap-x-3 text-sm font-medium">
              {formatDate(g.date, p.date_format)}
              <span className="text-xs font-normal text-muted-foreground">
                {[
                  withWeight && !hidden ? formatWeight(withWeight.body_weight_kg!, p.weight_unit, p.locale) : null,
                  withFat && !hidden ? `${withFat.body_fat_percent}% body fat` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </h2>
            <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
              {g.photos.map((ph) => (
                <li key={ph.id}>
                  <button
                    type="button"
                    onClick={() => onOpen(ph)}
                    className="block w-full rounded-xl text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                    aria-label={`Open ${categoryName(ph)} photo from ${formatDate(ph.taken_on, p.date_format)}`}
                    data-testid="photo-thumb"
                  >
                    <Thumb photo={ph} data={data} hidden={hidden} className="aspect-[3/4]" />
                    <span className="mt-1 block truncate text-xs text-muted-foreground">{categoryName(ph)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

/* Adding a photo ------------------------------------------------------------ */

interface Draft {
  category: PhotoCategory;
  customName: string;
  date: IsoDate;
  notes: string;
  weight: string;
  fat: string;
}

function weightText(kg: number | null, unit: "kg" | "lb") {
  if (kg === null) return "";
  return String(round(unit === "lb" ? kgToLb(kg) : kg, 1));
}

function draftReadings(data: PhotosData, date: IsoDate, unit: "kg" | "lb") {
  const kg = readingNear(data.weights, date);
  const fat = readingNear(data.bodyFat, date, 7);
  return { weight: weightText(kg, unit), fat: fat === null ? "" : String(fat) };
}

function parseDraft(f: Draft, unit: "kg" | "lb") {
  const w = f.weight.trim() ? Number(f.weight) : null;
  const fat = f.fat.trim() ? Number(f.fat) : null;
  return {
    category: f.category,
    custom_category: f.category === "custom" ? f.customName.trim() || null : null,
    taken_on: f.date,
    notes: f.notes.trim() || null,
    body_weight_kg: w === null || Number.isNaN(w) ? null : round(unit === "lb" ? lbToKg(w) : w, 2),
    body_fat_percent: fat === null || Number.isNaN(fat) ? null : round(fat, 1),
  };
}

function DetailsFields({
  f,
  set,
  today,
  idPrefix,
  readingNote,
}: {
  f: Draft;
  set: <K extends keyof Draft>(k: K, v: Draft[K]) => void;
  today: IsoDate;
  idPrefix: string;
  readingNote?: string;
}) {
  const { preferences: p } = usePreferences();
  return (
    <div className="grid grid-cols-2 gap-3">
      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-view`}>View</Label>
        <select
          id={`${idPrefix}-view`}
          className={selectClass}
          value={f.category}
          onChange={(e) => set("category", e.target.value as PhotoCategory)}
        >
          {photoCategories.map((c) => (
            <option key={c} value={c}>
              {photoCategoryLabels[c]}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-date`}>Date taken</Label>
        <Input
          id={`${idPrefix}-date`}
          type="date"
          className="h-11"
          max={today}
          value={f.date}
          onChange={(e) => set("date", e.target.value)}
          required
        />
      </div>
      {f.category === "custom" && (
        <div className="col-span-2 space-y-1.5">
          <Label htmlFor={`${idPrefix}-custom`}>Category name</Label>
          <Input
            id={`${idPrefix}-custom`}
            className="h-11"
            maxLength={40}
            placeholder="For example, Flexed or Legs"
            value={f.customName}
            onChange={(e) => set("customName", e.target.value)}
            required
          />
        </div>
      )}
      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-weight`}>Body weight ({p.weight_unit})</Label>
        <Input
          id={`${idPrefix}-weight`}
          type="number"
          inputMode="decimal"
          step="0.1"
          min="0"
          className="h-11"
          value={f.weight}
          onChange={(e) => set("weight", e.target.value)}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-fat`}>Body fat (%)</Label>
        <Input
          id={`${idPrefix}-fat`}
          type="number"
          inputMode="decimal"
          step="0.1"
          min="0"
          max="75"
          className="h-11"
          value={f.fat}
          onChange={(e) => set("fat", e.target.value)}
        />
      </div>
      {readingNote && (
        <p className="col-span-2 text-xs text-muted-foreground" data-testid="photo-reading-note">
          {readingNote}
        </p>
      )}
      <div className="col-span-2 space-y-1.5">
        <Label htmlFor={`${idPrefix}-notes`}>Notes (optional)</Label>
        <Input
          id={`${idPrefix}-notes`}
          className="h-11"
          maxLength={500}
          value={f.notes}
          onChange={(e) => set("notes", e.target.value)}
        />
      </div>
    </div>
  );
}

function AddPhotoDialog({
  open,
  onOpenChange,
  data,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  data: PhotosData;
  onSaved: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        {open && <AddPhotoForm data={data} onDone={() => onOpenChange(false)} onSaved={onSaved} />}
      </DialogContent>
    </Dialog>
  );
}

function AddPhotoForm({ data, onDone, onSaved }: { data: PhotosData; onDone: () => void; onSaved: () => void }) {
  const { preferences: p } = usePreferences();
  const today = todayIn(p.timezone);
  const unit = p.weight_unit === "lb" ? "lb" : "kg";
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [f, setF] = useState<Draft>(() => ({
    category: "front",
    customName: "",
    date: today,
    notes: "",
    ...draftReadings(data, today, unit),
  }));
  const [saving, setSaving] = useState(false);
  const camera = useRef<HTMLInputElement>(null);
  const files = useRef<HTMLInputElement>(null);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) =>
    setF((cur) =>
      k === "date" ? { ...cur, date: v as IsoDate, ...draftReadings(data, v as IsoDate, unit) } : { ...cur, [k]: v },
    );

  const kg = readingNear(data.weights, f.date);
  const readingNote =
    kg !== null || readingNear(data.bodyFat, f.date, 7) !== null
      ? "Filled in from your Body page readings closest to this date. Change them if needed."
      : "No weigh-in near this date. You can type one in, or leave it blank.";

  const pick = (list: FileList | null) => {
    const chosen = list?.[0];
    if (!chosen) return;
    if (!chosen.type.startsWith("image/")) {
      toast.error("Choose a photo (JPEG, PNG, WebP or HEIC).");
      return;
    }
    if (preview) URL.revokeObjectURL(preview);
    setFile(chosen);
    setPreview(URL.createObjectURL(chosen));
  };

  async function save() {
    if (!file) return toast.error("Take or choose a photo first.");
    if (f.category === "custom" && !f.customName.trim()) return toast.error("Name the custom category.");
    setSaving(true);
    try {
      let compressed;
      try {
        compressed = await compressPhoto(file);
      } catch {
        toast.error("Couldn't read that photo. Try a JPEG or PNG, or take it again.");
        return;
      }
      const id = crypto.randomUUID();
      const path = `${data.userId}/${id}.jpg`;
      const storage = getSupabaseBrowserClient().storage.from(PHOTO_BUCKET);
      const up = await storage.upload(path, compressed.photo, { contentType: "image/jpeg", upsert: false });
      const upThumb = up.error
        ? up
        : await storage.upload(thumbPath(path), compressed.thumb, { contentType: "image/jpeg", upsert: false });
      if (up.error || upThumb.error) {
        if (!up.error) await storage.remove([path]);
        toast.error("Couldn't upload the photo. Check your connection and try again.");
        return;
      }
      const result = await addPhoto({
        id,
        storage_path: path,
        ...parseDraft(f, unit),
        width_px: compressed.width,
        height_px: compressed.height,
        size_bytes: compressed.photo.size,
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Photo saved.");
      if (preview) URL.revokeObjectURL(preview);
      onSaved();
      onDone();
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Add progress photo</DialogTitle>
        <DialogDescription>
          The photo is shrunk on this device and its location and camera details are removed before it&apos;s uploaded
          to your private storage.
        </DialogDescription>
      </DialogHeader>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <input
          ref={camera}
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(e) => pick(e.target.files)}
        />
        <input
          ref={files}
          type="file"
          accept="image/*"
          className="sr-only"
          tabIndex={-1}
          aria-label="Photo file"
          data-testid="photo-file"
          onChange={(e) => pick(e.target.files)}
        />
        {preview ? (
          <div className="space-y-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={preview} alt="Chosen photo" className="mx-auto max-h-64 rounded-xl object-contain" />
            <Button type="button" variant="outline" className="h-11 w-full" onClick={() => files.current?.click()}>
              Choose a different photo
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" className="h-20 flex-col" onClick={() => camera.current?.click()}>
              <Camera aria-hidden /> Take photo
            </Button>
            <Button type="button" variant="outline" className="h-20 flex-col" onClick={() => files.current?.click()}>
              <ImagePlus aria-hidden /> Choose file
            </Button>
          </div>
        )}
        <DetailsFields f={f} set={set} today={today} idPrefix="photo" readingNote={readingNote} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" className="h-11" onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit" className="h-11" disabled={saving || !file}>
            {saving ? "Saving…" : "Save photo"}
          </Button>
        </div>
      </form>
    </>
  );
}

/* Viewing, editing and deleting --------------------------------------------- */

function PhotoViewer({
  photo,
  data,
  hidden,
  fullUrl,
  onClose,
  onChanged,
  onCompare,
}: {
  photo: Photo | null;
  data: PhotosData;
  hidden: boolean;
  fullUrl: (path: string) => Promise<string | null>;
  onClose: () => void;
  onChanged: () => void;
  onCompare: (p: Photo) => void;
}) {
  return (
    <Dialog open={!!photo} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        {photo && (
          <ViewerBody
            key={photo.id}
            photo={photo}
            data={data}
            hidden={hidden}
            fullUrl={fullUrl}
            onChanged={onChanged}
            onCompare={onCompare}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function ViewerBody({
  photo,
  data,
  hidden,
  fullUrl,
  onChanged,
  onCompare,
}: {
  photo: Photo;
  data: PhotosData;
  hidden: boolean;
  fullUrl: (path: string) => Promise<string | null>;
  onChanged: () => void;
  onCompare: (p: Photo) => void;
}) {
  const { preferences: p } = usePreferences();
  const unit = p.weight_unit === "lb" ? "lb" : "kg";
  const url = useFullUrl(photo, fullUrl);
  const [mode, setMode] = useState<"view" | "edit" | "delete">("view");
  const [pending, start] = useTransition();
  const [f, setF] = useState<Draft>({
    category: photo.category,
    customName: photo.custom_category ?? "",
    date: photo.taken_on,
    notes: photo.notes ?? "",
    weight: weightText(photo.body_weight_kg, unit),
    fat: photo.body_fat_percent === null ? "" : String(photo.body_fat_percent),
  });
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setF((cur) => ({ ...cur, [k]: v }));
  const sameView = data.photos.filter((x) => viewKey(x) === viewKey(photo)).length;

  const save = () =>
    start(async () => {
      const result = await updatePhoto({ id: photo.id, ...parseDraft(f, unit) });
      if (!result.ok) return void toast.error(result.error);
      toast.success("Photo updated.");
      onChanged();
    });

  const remove = () =>
    start(async () => {
      const result = await deletePhotos([photo.id]);
      if (!result.ok) return void toast.error(result.error);
      toast.success("Photo deleted.");
      onChanged();
    });

  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {categoryName(photo)}, {formatDate(photo.taken_on, p.date_format)}
        </DialogTitle>
        <DialogDescription>
          {[
            photo.body_weight_kg !== null && !hidden
              ? formatWeight(photo.body_weight_kg, p.weight_unit, p.locale)
              : null,
            photo.body_fat_percent !== null && !hidden ? `${photo.body_fat_percent}% body fat` : null,
            photo.width_px && photo.height_px ? `${photo.width_px} × ${photo.height_px}` : null,
          ]
            .filter(Boolean)
            .join(" · ") || "Private progress photo"}
        </DialogDescription>
      </DialogHeader>
      {mode !== "edit" && (
        <div className="flex aspect-[3/4] max-h-[55dvh] w-full items-center justify-center overflow-hidden rounded-xl bg-black">
          {url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={url}
              alt={`${categoryName(photo)} progress photo from ${formatDate(photo.taken_on, p.date_format)}`}
              className={`h-full w-full object-contain ${hidden ? "blur-xl" : ""}`}
              data-testid="photo-full"
            />
          ) : (
            <Skeleton className="h-full w-full" />
          )}
        </div>
      )}
      {mode === "view" && (
        <>
          {photo.notes && <p className="text-sm">{photo.notes}</p>}
          <div className="flex flex-wrap gap-2">
            {sameView > 1 && (
              <Button variant="outline" className="h-11" onClick={() => onCompare(photo)}>
                Compare
              </Button>
            )}
            <Button variant="outline" className="h-11" onClick={() => setMode("edit")}>
              <Pencil aria-hidden /> Edit details
            </Button>
            <Button variant="outline" className="h-11 text-destructive" onClick={() => setMode("delete")}>
              <Trash2 aria-hidden /> Delete
            </Button>
          </div>
        </>
      )}
      {mode === "edit" && (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <DetailsFields f={f} set={set} today={todayIn(p.timezone)} idPrefix="photo-edit" />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" className="h-11" onClick={() => setMode("view")}>
              Cancel
            </Button>
            <Button type="submit" className="h-11" disabled={pending}>
              Save changes
            </Button>
          </div>
        </form>
      )}
      {mode === "delete" && (
        <div className="space-y-3 rounded-xl border border-destructive/40 p-3" role="alert">
          <p className="text-sm">
            Delete this photo for good? It&apos;s removed from your storage and can&apos;t be brought back. Export first
            if you want a copy.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" className="h-11" onClick={() => setMode("view")}>
              Keep it
            </Button>
            <Button variant="destructive" className="h-11" disabled={pending} onClick={remove}>
              Delete photo
            </Button>
          </div>
        </div>
      )}
    </>
  );
}

/* Comparing ------------------------------------------------------------------ */

function Compare({
  data,
  hidden,
  fullUrl,
  pair,
  setPair,
}: {
  data: PhotosData;
  hidden: boolean;
  fullUrl: (path: string) => Promise<string | null>;
  pair: { before: string; after: string } | null;
  setPair: (pair: { before: string; after: string } | null) => void;
}) {
  const { preferences: p } = usePreferences();
  const views = useMemo(() => {
    const seen = new Map<string, { key: string; label: string; count: number }>();
    for (const ph of data.photos) {
      const key = viewKey(ph);
      const cur = seen.get(key);
      seen.set(key, { key, label: categoryName(ph), count: (cur?.count ?? 0) + 1 });
    }
    return [...seen.values()].filter((v) => v.count >= 2);
  }, [data.photos]);
  const byId = new Map(data.photos.map((x) => [x.id, x]));
  const chosen = pair ? { before: byId.get(pair.before), after: byId.get(pair.after) } : null;
  const fallbackKey = views[0]?.key;
  const current =
    chosen?.before && chosen.after
      ? { before: chosen.before, after: chosen.after }
      : fallbackKey
        ? defaultComparison(data.photos, fallbackKey)
        : null;
  const [layout, setLayout] = useState<"side" | "slider">("side");

  if (!current)
    return (
      <Card>
        <CardContent className="py-8 text-center text-sm text-muted-foreground">
          Add at least two photos of the same view, on different days, to compare them.
        </CardContent>
      </Card>
    );

  const key = viewKey(current.before);
  const options = data.photos.filter((x) => viewKey(x) === key).sort((a, b) => a.taken_on.localeCompare(b.taken_on));
  const choose = (which: "before" | "after", id: string) =>
    setPair({ before: current.before.id, after: current.after.id, [which]: id });
  const label = (x: Photo) => `${formatDate(x.taken_on, p.date_format)}${x.notes ? `, ${x.notes.slice(0, 24)}` : ""}`;
  const days = daysBetween(current.before.taken_on, current.after.taken_on);
  const weightChange =
    current.before.body_weight_kg !== null && current.after.body_weight_kg !== null
      ? current.after.body_weight_kg - current.before.body_weight_kg
      : null;
  const fatChange =
    current.before.body_fat_percent !== null && current.after.body_fat_percent !== null
      ? current.after.body_fat_percent - current.before.body_fat_percent
      : null;
  const signed = (n: number, text: string) => (n > 0 ? `+${text}` : n < 0 ? `−${text.replace("-", "")}` : text);

  return (
    <Card>
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          Before and after
        </CardTitle>
        <CardDescription>Pick a view and any two dates.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="col-span-2 space-y-1.5 sm:col-span-1">
            <Label htmlFor="compare-view">View</Label>
            <select
              id="compare-view"
              className={selectClass}
              value={key}
              onChange={(e) => {
                const next = defaultComparison(data.photos, e.target.value);
                if (next) setPair({ before: next.before.id, after: next.after.id });
              }}
            >
              {views.map((v) => (
                <option key={v.key} value={v.key}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="compare-before">Before</Label>
            <select
              id="compare-before"
              className={selectClass}
              value={current.before.id}
              onChange={(e) => choose("before", e.target.value)}
            >
              {options.map((x) => (
                <option key={x.id} value={x.id}>
                  {label(x)}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="compare-after">After</Label>
            <select
              id="compare-after"
              className={selectClass}
              value={current.after.id}
              onChange={(e) => choose("after", e.target.value)}
            >
              {options.map((x) => (
                <option key={x.id} value={x.id}>
                  {label(x)}
                </option>
              ))}
            </select>
          </div>
          <div className="col-span-2 space-y-1.5 sm:col-span-1">
            <span className="text-sm font-medium" id="compare-layout">
              Layout
            </span>
            <div className="grid grid-cols-2 gap-1" role="group" aria-labelledby="compare-layout">
              {(["side", "slider"] as const).map((l) => (
                <Button
                  key={l}
                  type="button"
                  variant={layout === l ? "default" : "outline"}
                  className="h-11"
                  aria-pressed={layout === l}
                  onClick={() => setLayout(l)}
                >
                  {l === "side" ? "Side by side" : "Slider"}
                </Button>
              ))}
            </div>
          </div>
        </div>

        <p className="text-sm" data-testid="compare-summary">
          {Math.abs(days) === 1 ? "1 day" : `${Math.abs(days)} days`} apart
          {!hidden && weightChange !== null && (
            <>
              {" · "}weight {signed(weightChange, formatWeight(Math.abs(weightChange), p.weight_unit, p.locale))}
            </>
          )}
          {!hidden && fatChange !== null && (
            <>
              {" · "}body fat {signed(fatChange, `${Math.abs(round(fatChange, 1))} points`)}
            </>
          )}
        </p>

        {layout === "side" ? (
          <div className="grid grid-cols-2 gap-2">
            {[current.before, current.after].map((ph, i) => (
              <figure key={`${i}-${ph.id}`} className="space-y-1">
                <ComparePhoto photo={ph} fullUrl={fullUrl} hidden={hidden} />
                <figcaption className="text-center text-xs text-muted-foreground">
                  {i === 0 ? "Before" : "After"}, {formatDate(ph.taken_on, p.date_format)}
                </figcaption>
              </figure>
            ))}
          </div>
        ) : (
          <Slider before={current.before} after={current.after} fullUrl={fullUrl} hidden={hidden} />
        )}
      </CardContent>
    </Card>
  );
}

function ComparePhoto({
  photo,
  fullUrl,
  hidden,
  className,
}: {
  photo: Photo;
  fullUrl: (path: string) => Promise<string | null>;
  hidden: boolean;
  className?: string;
}) {
  const { preferences: p } = usePreferences();
  const url = useFullUrl(photo, fullUrl);
  return (
    <div
      className={`flex aspect-[3/4] w-full items-center justify-center overflow-hidden rounded-xl bg-black ${className ?? ""}`}
    >
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt={`${categoryName(photo)} photo from ${formatDate(photo.taken_on, p.date_format)}`}
          className={`h-full w-full object-contain ${hidden ? "blur-xl" : ""}`}
          draggable={false}
          data-testid="compare-photo"
        />
      ) : (
        <Skeleton className="h-full w-full" />
      )}
    </div>
  );
}

function Slider({
  before,
  after,
  fullUrl,
  hidden,
}: {
  before: Photo;
  after: Photo;
  fullUrl: (path: string) => Promise<string | null>;
  hidden: boolean;
}) {
  const { preferences: p } = usePreferences();
  const [pos, setPos] = useState(50);
  return (
    <div className="mx-auto max-w-md space-y-2">
      <div className="relative">
        <ComparePhoto photo={after} fullUrl={fullUrl} hidden={hidden} />
        <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}>
          <ComparePhoto photo={before} fullUrl={fullUrl} hidden={hidden} />
        </div>
        <div
          className="pointer-events-none absolute inset-y-0 w-0.5 bg-white/80"
          style={{ left: `${pos}%` }}
          aria-hidden
        />
        <span className="absolute top-2 left-2 rounded bg-black/60 px-2 py-0.5 text-xs text-white">Before</span>
        <span className="absolute top-2 right-2 rounded bg-black/60 px-2 py-0.5 text-xs text-white">After</span>
      </div>
      <Label htmlFor="compare-slider" className="sr-only">
        Before and after slider. Before {formatDate(before.taken_on, p.date_format)}, after{" "}
        {formatDate(after.taken_on, p.date_format)}
      </Label>
      <input
        id="compare-slider"
        type="range"
        min={0}
        max={100}
        value={pos}
        onChange={(e) => setPos(Number(e.target.value))}
        className="h-11 w-full accent-[var(--body)]"
      />
    </div>
  );
}

/* Export --------------------------------------------------------------------- */

function ExportButton({ photos }: { photos: Photo[] }) {
  const [progress, setProgress] = useState<string | null>(null);

  async function run() {
    setProgress(`Preparing 0 of ${photos.length}…`);
    try {
      const { zip } = await import("fflate");
      const storage = getSupabaseBrowserClient().storage.from(PHOTO_BUCKET);
      const files: Record<string, [Uint8Array, { level: 0 }]> = {};
      let done = 0;
      for (const ph of photos) {
        const { data, error } = await storage.download(ph.storage_path);
        if (error || !data) throw new Error("download");
        files[`photos/${exportName(ph)}`] = [new Uint8Array(await data.arrayBuffer()), { level: 0 }];
        done += 1;
        setProgress(`Preparing ${done} of ${photos.length}…`);
      }
      const csv = new TextEncoder().encode(exportCsv(photos));
      const out = await new Promise<Uint8Array>((resolve, reject) =>
        zip({ ...files, "photos.csv": csv }, (err, result) => (err ? reject(err) : resolve(result))),
      );
      const url = URL.createObjectURL(new Blob([out as BlobPart], { type: "application/zip" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `progress-photos-${new Date().toISOString().slice(0, 10)}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      toast.success(`Exported ${photos.length === 1 ? "1 photo" : `${photos.length} photos`}.`);
    } catch {
      toast.error("Couldn't export your photos. Check your connection and try again.");
    } finally {
      setProgress(null);
    }
  }

  return (
    <Button variant="outline" className="h-11" onClick={() => void run()} disabled={!!progress}>
      <Download aria-hidden /> {progress ?? "Export all (ZIP)"}
    </Button>
  );
}

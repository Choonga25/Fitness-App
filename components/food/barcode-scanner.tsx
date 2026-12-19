"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { Camera, FileText, Keyboard } from "lucide-react";
import { findByBarcode } from "@/app/(app)/nutrition/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { normaliseBarcode } from "@/lib/food/barcode";
import type { FoodRow } from "@/lib/food/types";

const FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e"];

interface Detector {
  detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]>;
}

/** Uses the browser's own barcode reader where there is one, else the self-hosted WebAssembly reader. */
async function createDetector(): Promise<Detector> {
  const native = (
    globalThis as {
      BarcodeDetector?: { new (o: { formats: string[] }): Detector; getSupportedFormats(): Promise<string[]> };
    }
  ).BarcodeDetector;
  if (native) {
    try {
      const supported = await native.getSupportedFormats();
      if (FORMATS.every((f) => supported.includes(f))) return new native({ formats: FORMATS });
    } catch {
      // Fall through to the WebAssembly reader.
    }
  }
  const { BarcodeDetector, prepareZXingModule } = await import("barcode-detector/ponyfill");
  prepareZXingModule({
    overrides: {
      locateFile: (path: string, prefix: string) =>
        path.endsWith(".wasm") ? "/wasm/zxing_reader.wasm" : prefix + path,
    },
  });
  return new BarcodeDetector({ formats: ["ean_13", "ean_8", "upc_a", "upc_e"] });
}

type Status =
  | { kind: "idle" }
  | { kind: "looking"; code: string }
  | { kind: "not_found"; code: string }
  | { kind: "message"; text: string };

/**
 * Scan a barcode with the camera or type it in (§7). The camera stays on this
 * device: frames are read in the browser and only the number is sent.
 */
export function BarcodeScanner({
  open,
  onOpenChange,
  onFound,
  onEnterLabel,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onFound: (food: FoodRow) => void;
  onEnterLabel: (barcode: string) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        {open && <Scanner onFound={onFound} onEnterLabel={onEnterLabel} />}
      </DialogContent>
    </Dialog>
  );
}

function Scanner({
  onFound,
  onEnterLabel,
}: {
  onFound: (food: FoodRow) => void;
  onEnterLabel: (barcode: string) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [camera, setCamera] = useState<"off" | "starting" | "on" | "error">("off");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [, startLookup] = useTransition();

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCamera("off");
  }, []);

  useEffect(() => stopCamera, [stopCamera]);

  const lookup = useCallback(
    (raw: string) => {
      const code = normaliseBarcode(raw);
      if (!code) {
        setStatus({ kind: "message", text: "That isn't a valid barcode. Check the numbers under the bars." });
        return;
      }
      stopCamera();
      setStatus({ kind: "looking", code });
      startLookup(async () => {
        const res = await findByBarcode(code);
        if (res.status === "found") onFound(res.food);
        else if (res.status === "not_found") setStatus({ kind: "not_found", code });
        else setStatus({ kind: "message", text: res.message });
      });
    },
    [onFound, stopCamera],
  );

  const startCamera = async () => {
    setCameraError(null);
    setStatus({ kind: "idle" });
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamera("error");
      setCameraError("This browser can't use the camera here. Type the barcode instead.");
      return;
    }
    setCamera("starting");
    try {
      const [stream, detector] = await Promise.all([
        navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false }),
        createDetector(),
      ]);
      streamRef.current = stream;
      const video = videoRef.current!;
      video.srcObject = stream;
      await video.play();
      setCamera("on");
      const scan = async () => {
        if (!streamRef.current) return;
        try {
          const codes = await detector.detect(video);
          const hit = codes.map((c) => normaliseBarcode(c.rawValue)).find(Boolean);
          if (hit) {
            if (navigator.vibrate) navigator.vibrate(60);
            lookup(hit);
            return;
          }
        } catch {
          // A frame that can't be read is skipped.
        }
        setTimeout(scan, 200);
      };
      scan();
    } catch (err) {
      stopCamera();
      setCamera("error");
      setCameraError(
        err instanceof DOMException && err.name === "NotAllowedError"
          ? "Camera access was blocked. Allow it in your browser settings, or type the barcode."
          : "Couldn't start the camera. Type the barcode instead.",
      );
    }
  };

  return (
    <div className="space-y-4">
      <DialogHeader>
        <DialogTitle>Scan a barcode</DialogTitle>
        <DialogDescription>Point the camera at the barcode, or type the numbers under it.</DialogDescription>
      </DialogHeader>

      <div className="relative aspect-[4/3] overflow-hidden rounded-xl bg-muted">
        <video
          ref={videoRef}
          className={camera === "on" ? "size-full object-cover" : "hidden"}
          playsInline
          muted
          aria-label="Camera view"
        />
        {camera === "on" && (
          <div className="pointer-events-none absolute inset-x-8 top-1/2 h-24 -translate-y-1/2 rounded-lg border-2 border-white/80" />
        )}
        {camera !== "on" && (
          <div className="absolute inset-0 grid place-items-center p-4 text-center">
            <div className="space-y-3">
              <Button type="button" className="h-11 rounded-xl" onClick={startCamera} disabled={camera === "starting"}>
                <Camera aria-hidden /> {camera === "starting" ? "Starting camera…" : "Start camera"}
              </Button>
              {cameraError && (
                <p role="alert" className="text-sm text-destructive">
                  {cameraError}
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          lookup(typed);
        }}
      >
        <label htmlFor="barcode-input" className="sr-only">
          Barcode number
        </label>
        <Input
          id="barcode-input"
          inputMode="numeric"
          autoComplete="off"
          value={typed}
          maxLength={18}
          onChange={(e) => setTyped(e.target.value)}
          placeholder="Barcode number"
          className="h-11 rounded-xl text-base"
        />
        <Button type="submit" variant="outline" className="h-11 rounded-xl" disabled={status.kind === "looking"}>
          <Keyboard aria-hidden /> Look up
        </Button>
      </form>

      <div aria-live="polite" className="text-sm">
        {status.kind === "looking" && <p className="text-muted-foreground">Looking up {status.code}…</p>}
        {status.kind === "message" && (
          <p role="alert" className="text-destructive">
            {status.text}
          </p>
        )}
        {status.kind === "not_found" && (
          <div className="space-y-2 rounded-xl border p-3" data-testid="barcode-not-found">
            <p>
              No nutrition information found for <span className="font-mono">{status.code}</span>. You can copy it from
              the pack and it will be found next time you scan it.
            </p>
            <Button type="button" className="h-11 rounded-xl" onClick={() => onEnterLabel(status.code)}>
              <FileText aria-hidden /> Enter the nutrition label
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

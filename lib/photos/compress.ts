/**
 * Shrinks a photo on the device and re-saves it as JPEG (§20). Drawing the
 * image onto a canvas and encoding it again keeps only the pixels, so GPS,
 * camera and all other metadata are dropped. The photo is turned the right
 * way up first, using its orientation tag.
 */
import { fittedSize, PHOTO_MAX_PX, PHOTO_QUALITY, THUMB_MAX_PX } from "@/lib/domain/photos";

export interface CompressedPhoto {
  photo: Blob;
  thumb: Blob;
  width: number;
  height: number;
}

async function encode(bitmap: ImageBitmap, max: number, quality: number) {
  const size = fittedSize(bitmap.width, bitmap.height, max);
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas isn't available.");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, size.width, size.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
  if (!blob) throw new Error("Couldn't encode the photo.");
  return { blob, ...size };
}

export async function compressPhoto(file: File): Promise<CompressedPhoto> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const photo = await encode(bitmap, PHOTO_MAX_PX, PHOTO_QUALITY);
    const thumb = await encode(bitmap, THUMB_MAX_PX, 0.75);
    return { photo: photo.blob, thumb: thumb.blob, width: photo.width, height: photo.height };
  } finally {
    bitmap.close();
  }
}

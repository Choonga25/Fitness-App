import { createHash } from "node:crypto";

/** A stable UUID (version 5 layout) from a name, so generated seeds keep the same ids. */
export function stableId(name: string): string {
  const h = createHash("sha1").update(`getjacked-starter:${name}`).digest();
  h[6] = (h[6] & 0x0f) | 0x50;
  h[8] = (h[8] & 0x3f) | 0x80;
  const x = h.subarray(0, 16).toString("hex");
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20, 32)}`;
}

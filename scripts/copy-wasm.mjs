// Copies the app's WebAssembly files into public/wasm so the app serves them
// itself instead of loading them from a CDN (PROJECT_SPEC.md §7, §9, §27):
// the barcode reader (zxing-wasm) and the meal planner's solver (HiGHS).
import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const target = join(process.cwd(), "public", "wasm");
mkdirSync(target, { recursive: true });

const files = [
  [require.resolve("zxing-wasm/reader/zxing_reader.wasm"), "zxing_reader.wasm"],
  [join(dirname(require.resolve("highs")), "highs.wasm"), "highs.wasm"],
];
for (const [source, name] of files) {
  copyFileSync(source, join(target, name));
  console.log(`Copied ${name} to public/wasm`);
}

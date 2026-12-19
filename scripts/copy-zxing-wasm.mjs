// Copies the barcode reader's WebAssembly file into public/ so the app serves
// it itself instead of loading it from a CDN (PROJECT_SPEC.md §7, §27).
import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const source = require.resolve("zxing-wasm/reader/zxing_reader.wasm");
const target = join(process.cwd(), "public", "wasm");
mkdirSync(target, { recursive: true });
copyFileSync(source, join(target, "zxing_reader.wasm"));
console.log("Copied zxing_reader.wasm to public/wasm");

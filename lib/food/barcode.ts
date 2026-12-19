/**
 * Barcode helpers (PROJECT_SPEC.md §7). Supermarket barcodes are GTINs:
 * EAN-13 in Australia, UPC-A (12 digits) on US products, EAN-8 and UPC-E (8
 * digits) on small packs, and GTIN-14 on cartons.
 */

/** Digits only, or null if it can't be a product barcode. */
export function normaliseBarcode(raw: string): string | null {
  const digits = raw.replace(/[\s-]/g, "");
  if (!/^\d+$/.test(digits)) return null;
  if (![8, 12, 13, 14].includes(digits.length)) return null;
  if (digits.length === 8) return digits; // EAN-8 or UPC-E: check digit rules differ, accept as typed
  return hasValidCheckDigit(digits) ? digits : null;
}

/** GS1 check digit: weights 3 and 1 alternate from the right, excluding the check digit. */
export function hasValidCheckDigit(code: string): boolean {
  const digits = code.split("").map(Number);
  const check = digits.pop()!;
  let sum = 0;
  digits.reverse().forEach((d, i) => (sum += d * (i % 2 === 0 ? 3 : 1)));
  return (10 - (sum % 10)) % 10 === check;
}

/** The same product can be stored as UPC-A (12) or as EAN-13 with a leading 0. */
export function barcodeVariants(code: string): string[] {
  if (code.length === 12) return [code, `0${code}`];
  if (code.length === 13 && code.startsWith("0")) return [code, code.slice(1)];
  return [code];
}

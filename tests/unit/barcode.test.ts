import { describe, expect, it } from "vitest";
import { barcodeVariants, hasValidCheckDigit, normaliseBarcode } from "@/lib/food/barcode";

describe("barcodes", () => {
  it("checks GS1 check digits", () => {
    expect(hasValidCheckDigit("9300000000019")).toBe(true); // made-up EAN-13 with a valid check digit
    expect(hasValidCheckDigit("9300000000018")).toBe(false);
    expect(hasValidCheckDigit("036000291452")).toBe(true); // UPC-A example from the GS1 specification
    expect(hasValidCheckDigit("4006381333931")).toBe(true); // EAN-13 example from the GS1 specification
  });
  it("normalises typed codes and rejects ones that can't be barcodes", () => {
    expect(normaliseBarcode(" 9300 0000-00019 ")).toBe("9300000000019");
    expect(normaliseBarcode("9300000000018")).toBeNull();
    expect(normaliseBarcode("12345")).toBeNull();
    expect(normaliseBarcode("abc")).toBeNull();
    expect(normaliseBarcode("96385074")).toBe("96385074");
  });
  it("matches UPC-A and EAN-13 forms of the same code", () => {
    expect(barcodeVariants("036000291452")).toEqual(["036000291452", "0036000291452"]);
    expect(barcodeVariants("0036000291452")).toEqual(["0036000291452", "036000291452"]);
    expect(barcodeVariants("9300000000017")).toEqual(["9300000000017"]);
  });
});

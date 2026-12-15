/**
 * Central app configuration (PROJECT_SPEC.md introduction and §3, §4).
 * The name, logo and branding are set here only, so a rename is a one-line change.
 */
export const appConfig = {
  name: "GetJacked",
  shortName: "GetJacked",
  description: "Private personal fitness tracker: nutrition, training, body progress and more.",
  /** Path to the logo in /public. Replace the file (or this path) to rebrand. */
  logo: "/brand/logo.svg",
  /** Theme colour used by the browser UI and installed app. */
  themeColor: { light: "#ffffff", dark: "#0b0b0f" },
  /** Regional defaults (§4). Each can be changed in Settings. */
  regional: {
    locale: "en-AU",
    timezone: "Australia/Sydney",
    currency: "AUD",
    dateFormat: "DD/MM/YYYY",
    weekStartsOn: 1, // Monday
    weightUnit: "kg",
    lengthUnit: "cm",
    distanceUnit: "km",
    volumeUnit: "ml",
    energyUnit: "kcal",
  },
  /** Owner contact used in the User-Agent that Open Food Facts requires (§7). Set in Phase 2. */
  foodApiContact: process.env.FOOD_API_CONTACT ?? "",
} as const;

export type AppConfig = typeof appConfig;

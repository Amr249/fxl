// Destination countries FXL ships to. Source: Business Data/BUSINESS-LOGIC.md (section 2).
// Names live in the dictionaries (t.countries). To add a country: here, seed-data.ts (cities, ports) and the dictionaries.
export const DEST_COUNTRIES = ['SA', 'SD', 'AE', 'KW', 'OM'] as const;
export type DestCountry = (typeof DEST_COUNTRIES)[number];

/** Countries where FXL has its own team and does customs clearance and domestic transport itself. */
export const HOME_COUNTRIES = ['SA', 'SD'] as const;

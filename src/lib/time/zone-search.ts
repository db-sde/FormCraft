/**
 * Finding a time zone from what someone types (round-two retest HF-67):
 * "Asia/Kolkata", "asia / kolkata", "Kolkata" and "India" all mean
 * Asia/Kolkata. A country with several zones isn't here: its cities are.
 */

/** Countries with one zone (or one most people use), by name and code. */
const COUNTRY_ZONES: Record<string, string> = {
  india: "Asia/Kolkata",
  in: "Asia/Kolkata",
  bharat: "Asia/Kolkata",
  "united kingdom": "Europe/London",
  uk: "Europe/London",
  britain: "Europe/London",
  england: "Europe/London",
  ireland: "Europe/Dublin",
  france: "Europe/Paris",
  germany: "Europe/Berlin",
  spain: "Europe/Madrid",
  italy: "Europe/Rome",
  netherlands: "Europe/Amsterdam",
  belgium: "Europe/Brussels",
  switzerland: "Europe/Zurich",
  austria: "Europe/Vienna",
  sweden: "Europe/Stockholm",
  norway: "Europe/Oslo",
  denmark: "Europe/Copenhagen",
  finland: "Europe/Helsinki",
  poland: "Europe/Warsaw",
  portugal: "Europe/Lisbon",
  greece: "Europe/Athens",
  turkey: "Europe/Istanbul",
  ukraine: "Europe/Kyiv",
  "united arab emirates": "Asia/Dubai",
  uae: "Asia/Dubai",
  "saudi arabia": "Asia/Riyadh",
  qatar: "Asia/Qatar",
  israel: "Asia/Jerusalem",
  egypt: "Africa/Cairo",
  nigeria: "Africa/Lagos",
  kenya: "Africa/Nairobi",
  "south africa": "Africa/Johannesburg",
  pakistan: "Asia/Karachi",
  bangladesh: "Asia/Dhaka",
  "sri lanka": "Asia/Colombo",
  nepal: "Asia/Kathmandu",
  china: "Asia/Shanghai",
  "hong kong": "Asia/Hong_Kong",
  taiwan: "Asia/Taipei",
  japan: "Asia/Tokyo",
  "south korea": "Asia/Seoul",
  korea: "Asia/Seoul",
  singapore: "Asia/Singapore",
  malaysia: "Asia/Kuala_Lumpur",
  thailand: "Asia/Bangkok",
  vietnam: "Asia/Ho_Chi_Minh",
  philippines: "Asia/Manila",
  indonesia: "Asia/Jakarta",
  "new zealand": "Pacific/Auckland",
  argentina: "America/Argentina/Buenos_Aires",
  colombia: "America/Bogota",
  peru: "America/Lima",
  chile: "America/Santiago",
};

const squash = (text: string) =>
  text
    .trim()
    .toLowerCase()
    .replace(/\s*\/\s*/g, "/")
    .replace(/[\s_]+/g, "_");

/** The country a zone is the main zone of, for the list's labels. */
export function countryOfZone(zone: string): string | null {
  for (const [name, z] of Object.entries(COUNTRY_ZONES)) {
    if (z === zone && name.length > 3)
      return name.replace(/\b\w/g, (c) => c.toUpperCase());
  }
  return null;
}

/**
 * The zone a typed name means, or null when it isn't one (yet): the full
 * name in any case and spacing, a city on its own when only one zone has
 * it, or a country's name.
 */
export function zoneFromText(zones: readonly string[], text: string): string | null {
  const wanted = squash(text);
  if (!wanted) return null;
  const exact = zones.find((z) => z.toLowerCase() === wanted);
  if (exact) return exact;
  if (!wanted.includes("/")) {
    const cities = zones.filter((z) => z.toLowerCase().split("/").pop() === wanted);
    if (cities.length === 1) return cities[0];
  }
  // A real zone even where the list names it by an older alias.
  return COUNTRY_ZONES[wanted.replace(/_/g, " ")] ?? null;
}

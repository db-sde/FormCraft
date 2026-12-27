import { canonicalZone } from "@/domains/forms/schedule";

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

/** Big cities that share another city's zone, so aren't in any list
 * (round-three retest: "Mumbai" found nothing). */
const CITY_ZONES: Record<string, string> = {
  mumbai: "Asia/Kolkata",
  bombay: "Asia/Kolkata",
  delhi: "Asia/Kolkata",
  "new delhi": "Asia/Kolkata",
  bengaluru: "Asia/Kolkata",
  bangalore: "Asia/Kolkata",
  chennai: "Asia/Kolkata",
  madras: "Asia/Kolkata",
  hyderabad: "Asia/Kolkata",
  pune: "Asia/Kolkata",
  ahmedabad: "Asia/Kolkata",
  jaipur: "Asia/Kolkata",
  lucknow: "Asia/Kolkata",
  "abu dhabi": "Asia/Dubai",
  islamabad: "Asia/Karachi",
  lahore: "Asia/Karachi",
  beijing: "Asia/Shanghai",
  osaka: "Asia/Tokyo",
  hanoi: "Asia/Ho_Chi_Minh",
  washington: "America/New_York",
  boston: "America/New_York",
  miami: "America/New_York",
  atlanta: "America/New_York",
  houston: "America/Chicago",
  dallas: "America/Chicago",
  austin: "America/Chicago",
  "san francisco": "America/Los_Angeles",
  seattle: "America/Los_Angeles",
  "san diego": "America/Los_Angeles",
  montreal: "America/Toronto",
  ottawa: "America/Toronto",
  manchester: "Europe/London",
  edinburgh: "Europe/London",
  munich: "Europe/Berlin",
  frankfurt: "Europe/Berlin",
  hamburg: "Europe/Berlin",
  milan: "Europe/Rome",
  barcelona: "Europe/Madrid",
  geneva: "Europe/Zurich",
  "cape town": "Africa/Johannesburg",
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
 * it, or a country's name. The list may name a zone the old way (Chrome
 * says Asia/Calcutta): today's name and the old one both find it, and
 * today's is what comes back (round-three retest HF-67).
 */
export function zoneFromText(zones: readonly string[], text: string): string | null {
  const wanted = squash(text);
  if (!wanted) return null;
  const is = (z: string) => z.toLowerCase() === wanted;
  const exact = zones.find((z) => is(z) || is(canonicalZone(z)));
  if (exact) return canonicalZone(exact);
  const words = wanted.replace(/_/g, " ");
  if (!wanted.includes("/")) {
    const city = (z: string) => z.toLowerCase().split("/").pop() === wanted;
    const cities = new Set(
      zones.filter((z) => city(z) || city(canonicalZone(z))).map(canonicalZone),
    );
    if (cities.size === 1) return [...cities][0];
    if (cities.size === 0 && CITY_ZONES[words]) return CITY_ZONES[words];
  }
  return COUNTRY_ZONES[words] ?? null;
}

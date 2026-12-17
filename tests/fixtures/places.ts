import type { PlaceFiles } from "@/domains/choice-lists/geonames";

/**
 * A few places in GeoNames' own file layout (P3 spec 57), for tests: no
 * test downloads the real files. India (Maharashtra, Delhi), the United
 * States (California) and Singapore (no regions).
 */
const country = (iso2: string, name: string, id: number) =>
  [iso2, "", "", "", name, "", "", "", "", "", "", "", "", "", "", "", id].join("\t");
const city = (
  id: number,
  name: string,
  cc: string,
  admin1: string,
  population: number,
  feature = "PPL",
) =>
  [
    id,
    name,
    name.normalize("NFD").replace(/\p{M}+/gu, ""),
    "",
    "0",
    "0",
    "P",
    feature,
    cc,
    "",
    admin1,
    "",
    "",
    "",
    population,
    "",
    "",
    "",
    "",
  ].join("\t");

export const PLACES_FIXTURE: PlaceFiles = {
  countries: [
    "#ISO\tISO3\tISO-Numeric\tfips\tCountry\tCapital\tArea\tPopulation\tContinent\ttld\tCurrencyCode\tCurrencyName\tPhone\tPostal\tPostalRegex\tLanguages\tgeonameid",
    country("IN", "India", 1269750),
    country("US", "United States", 6252001),
    country("SG", "Singapore", 1880251),
  ].join("\n"),
  admin1: [
    "IN.16\tMaharashtra\tMaharashtra\t1264418",
    "IN.07\tDelhi\tDelhi\t1273293",
    "US.CA\tCalifornia\tCalifornia\t5332921",
  ].join("\n"),
  cities: [
    city(1275339, "Mumbai", "IN", "16", 12691836, "PPLA"),
    city(1259229, "Pune", "IN", "16", 3124458, "PPLA2"),
    city(1259652, "Pimpri-Chinchwad", "IN", "16", 1727692),
    city(1264728, "Lonavala", "IN", "16", 57698),
    city(1270260, "Thāne", "IN", "16", 1841488),
    city(9990001, "Small Village", "IN", "16", 2400),
    city(1273294, "Delhi", "IN", "07", 10927986, "PPLA"),
    city(1261481, "New Delhi", "IN", "07", 317797, "PPLC"),
    city(5391959, "San Francisco", "US", "CA", 864816),
    city(1880252, "Singapore", "SG", "", 3547809, "PPLC"),
  ].join("\n"),
};

export const NO_MINIMUM = { countries: 0, admin1: 0, cities: 0 };

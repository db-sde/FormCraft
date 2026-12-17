import { inflateRawSync } from "node:zlib";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

type Client = SupabaseClient<Database>;

/**
 * Places for dependent dropdowns (P3 spec 57), from GeoNames' dump files
 * (CC BY 4.0): countryInfo.txt, admin1CodesASCII.txt and cities1000.zip.
 * cities1000 also covers the 5,000 and 15,000 sizes: a form filters by
 * population. Loaded by `scripts/load-places.ts` and, every 3 months, by
 * /api/cron/places.
 */

export const GEONAMES_FILES = {
  countries: "countryInfo.txt",
  admin1: "admin1CodesASCII.txt",
  cities: "cities1000.zip",
} as const;

export const geonamesBase = () =>
  process.env.GEONAMES_BASE?.replace(/\/$/, "") ||
  "https://download.geonames.org/export/dump";

export type GeoCountry = { iso2: string; name: string; geoname_id: number | null };
export type GeoAdmin1 = {
  code: string;
  country_iso2: string;
  name: string;
  geoname_id: number | null;
};
export type GeoCity = {
  geoname_id: number;
  country_iso2: string;
  admin1_code: string;
  name: string;
  ascii_name: string;
  population: number;
  feature_code: string;
};

const int = (s: string | undefined) => {
  const n = Number.parseInt(s ?? "", 10);
  return Number.isFinite(n) ? n : null;
};
const lines = (text: string) =>
  text.split(/\r?\n/).filter((l) => l.trim() !== "" && !l.startsWith("#"));

export function parseCountries(text: string): GeoCountry[] {
  return lines(text)
    .map((l) => l.split("\t"))
    .filter((c) => /^[A-Z]{2}$/.test(c[0] ?? "") && c[4])
    .map((c) => ({ iso2: c[0], name: c[4].trim(), geoname_id: int(c[16]) }));
}

export function parseAdmin1(text: string): GeoAdmin1[] {
  return lines(text)
    .map((l) => l.split("\t"))
    .filter((c) => /^[A-Z]{2}\.[A-Za-z0-9]{1,20}$/.test(c[0] ?? "") && c[1])
    .map((c) => ({
      code: c[0],
      country_iso2: c[0].slice(0, 2),
      name: c[1].trim(),
      geoname_id: int(c[3]),
    }));
}

export function parseCities(text: string): GeoCity[] {
  const out: GeoCity[] = [];
  for (const l of lines(text)) {
    const c = l.split("\t");
    const id = int(c[0]);
    if (id === null || !/^[A-Z]{2}$/.test(c[8] ?? "") || !c[1]) continue;
    out.push({
      geoname_id: id,
      country_iso2: c[8],
      admin1_code: `${c[8]}.${(c[10] ?? "").trim() || "00"}`,
      name: c[1].trim(),
      ascii_name: (c[2] ?? "").trim() || c[1].trim(),
      population: int(c[14]) ?? 0,
      feature_code: (c[7] ?? "").trim(),
    });
  }
  return out;
}

/**
 * Cities whose region isn't in the regions file (and countries with no
 * regions, such as Singapore) go under "{iso2}.00": named after the
 * country when it has no regions of its own, else "Other areas". The
 * State level then has a choice for them, picked for the respondent when
 * it's the only one.
 */
export function tidyPlaces(
  countries: GeoCountry[],
  admin1: GeoAdmin1[],
  cities: GeoCity[],
): { countries: GeoCountry[]; admin1: GeoAdmin1[]; cities: GeoCity[] } {
  const known = new Set(countries.map((c) => c.iso2));
  const regions = new Set(admin1.map((a) => a.code));
  const withRegions = new Set(admin1.map((a) => a.country_iso2));
  const names = new Map(countries.map((c) => [c.iso2, c.name]));
  const extra = new Map<string, GeoAdmin1>();
  const tidied = cities
    .filter((c) => known.has(c.country_iso2))
    .map((c) => {
      if (regions.has(c.admin1_code)) return c;
      const code = `${c.country_iso2}.00`;
      if (!extra.has(code) && !regions.has(code)) {
        extra.set(code, {
          code,
          country_iso2: c.country_iso2,
          name: withRegions.has(c.country_iso2)
            ? "Other areas"
            : (names.get(c.country_iso2) ?? c.country_iso2),
          geoname_id: null,
        });
      }
      return { ...c, admin1_code: code };
    });
  return {
    countries,
    admin1: [...admin1.filter((a) => known.has(a.country_iso2)), ...extra.values()],
    cities: tidied,
  };
}

/** The one file in a .zip (GeoNames' cities files), as text. */
export function unzipSingle(zip: Uint8Array): string {
  const buf = Buffer.from(zip.buffer, zip.byteOffset, zip.byteLength);
  // The end of central directory record: within the last 64 KB.
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("Not a zip file.");
  const central = buf.readUInt32LE(eocd + 16);
  if (buf.readUInt32LE(central) !== 0x02014b50) throw new Error("Not a zip file.");
  const method = buf.readUInt16LE(central + 10);
  const size = buf.readUInt32LE(central + 20);
  const local = buf.readUInt32LE(central + 42);
  if (buf.readUInt32LE(local) !== 0x04034b50) throw new Error("Not a zip file.");
  const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
  const data = buf.subarray(start, start + size);
  if (method === 0) return data.toString("utf8");
  if (method === 8) return inflateRawSync(data).toString("utf8");
  throw new Error("Unsupported zip compression.");
}

export type PlaceFiles = { countries: string; admin1: string; cities: string };

/** The three files from GeoNames (or GEONAMES_BASE in tests). */
export async function downloadPlaces(fetcher: typeof fetch = fetch): Promise<PlaceFiles> {
  const base = geonamesBase();
  const get = async (name: string) => {
    const res = await fetcher(`${base}/${name}`, {
      signal: AbortSignal.timeout(120_000),
    });
    if (!res.ok) throw new Error(`GeoNames ${name}: HTTP ${res.status}`);
    return new Uint8Array(await res.arrayBuffer());
  };
  const [countries, admin1, cities] = await Promise.all([
    get(GEONAMES_FILES.countries),
    get(GEONAMES_FILES.admin1),
    get(GEONAMES_FILES.cities),
  ]);
  const text = (b: Uint8Array) => Buffer.from(b).toString("utf8");
  return {
    countries: text(countries),
    admin1: text(admin1),
    cities: unzipSingle(cities),
  };
}

const BATCH = 2_000;

/**
 * Loads (or reloads) the places: every row seen is upserted with this
 * load's time, then rows the files no longer have are removed. A file
 * that looks wrong (too few rows) stops the load before anything is
 * removed. Saved answers keep their labels either way.
 */
export async function loadPlaces(
  admin: Client,
  files: PlaceFiles,
  options: {
    minimum?: { countries: number; admin1: number; cities: number };
    /** Remove places the files no longer have (the reload); tests that
     * add a few places keep the rest. */
    prune?: boolean;
  } = {},
): Promise<{ countries: number; admin1: number; cities: number }> {
  const tidy = tidyPlaces(
    parseCountries(files.countries),
    parseAdmin1(files.admin1),
    parseCities(files.cities),
  );
  const min = options.minimum ?? { countries: 200, admin1: 3000, cities: 100_000 };
  if (
    tidy.countries.length < min.countries ||
    tidy.admin1.length < min.admin1 ||
    tidy.cities.length < min.cities
  ) {
    throw new Error(
      `GeoNames files look incomplete (${tidy.countries.length} countries, ${tidy.admin1.length} regions, ${tidy.cities.length} cities).`,
    );
  }
  const loadedAt = new Date().toISOString();
  const put = async <T extends object>(
    table: "geo_countries" | "geo_admin1" | "geo_cities",
    rows: T[],
    key: string,
  ) => {
    for (let i = 0; i < rows.length; i += BATCH) {
      const batch = rows.slice(i, i + BATCH).map((r) => ({ ...r, loaded_at: loadedAt }));
      const { error } = await admin
        .from(table)
        .upsert(batch as never, { onConflict: key });
      if (error) throw new Error(`${table}: ${error.message}`);
    }
    if (options.prune === false) return;
    const { error } = await admin.from(table).delete().lt("loaded_at", loadedAt);
    if (error) throw new Error(`${table}: ${error.message}`);
  };
  await put("geo_countries", tidy.countries, "iso2");
  await put("geo_admin1", tidy.admin1, "code");
  await put("geo_cities", tidy.cities, "geoname_id");
  return {
    countries: tidy.countries.length,
    admin1: tidy.admin1.length,
    cities: tidy.cities.length,
  };
}

/**
 * Loads the place data for dependent dropdowns (P3 spec 57) from
 * GeoNames (CC BY 4.0) into geo_countries, geo_admin1 and geo_cities.
 *
 *   npm run places:load                 # downloads the files from GeoNames
 *   npm run places:load -- <folder>     # uses countryInfo.txt,
 *                                       # admin1CodesASCII.txt and
 *                                       # cities1000.zip from a folder
 *
 * Uses NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY from
 * .env.local (or the environment). The app reloads the data every
 * 3 months by itself (/api/cron/places).
 */
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/lib/supabase/database.types";
import {
  downloadPlaces,
  GEONAMES_FILES,
  loadPlaces,
  unzipSingle,
  type PlaceFiles,
} from "../src/domains/choice-lists/geonames";

async function fromFolder(folder: string): Promise<PlaceFiles> {
  const read = (name: string) => readFile(join(folder, name));
  return {
    countries: (await read(GEONAMES_FILES.countries)).toString("utf8"),
    admin1: (await read(GEONAMES_FILES.admin1)).toString("utf8"),
    cities: unzipSingle(await read(GEONAMES_FILES.cities)),
  };
}

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");
    process.exit(1);
  }
  const folder = process.argv[2];
  const files = folder ? await fromFolder(folder) : await downloadPlaces();
  const admin = createClient<Database>(url, key, { auth: { persistSession: false } });
  const counts = await loadPlaces(admin, files);
  console.log(
    `Loaded ${counts.countries} countries, ${counts.admin1} states or regions and ${counts.cities} places.`,
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});

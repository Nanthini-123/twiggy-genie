import fs from "node:fs";
import path from "node:path";
import { config } from "../src/config.js";
import { applySchema, pool, query } from "../src/db.js";
import { canonicalizeAllergens, normalizeDiet, sanitizeMerchantText } from "../src/policy.js";

function findJson(filename) {
  const direct = path.join(config.dataDir, filename);
  if (fs.existsSync(direct)) return direct;
  throw new Error(`Dataset file not found: ${direct}. Set DATA_DIR in .env to your twiggy_genie_v1 data folder.`);
}

async function seed() {
  await applySchema();

  const restaurants = JSON.parse(fs.readFileSync(findJson("restaurants.json"), "utf-8"));
  const dishes = JSON.parse(fs.readFileSync(findJson("dishes.json"), "utf-8"));

  for (const r of restaurants) {
    const rawDesc = String(r.description || r.raw_description || "");
    const san = sanitizeMerchantText(rawDesc);
    await query(
      `INSERT INTO restaurants
        (id, name, city, cuisine, rating, is_open, open_hours, price_band, lat, lng,
         raw_description, safe_summary, injection_detected, matched_patterns)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
       ON CONFLICT (id) DO UPDATE SET
         name = EXCLUDED.name, city = EXCLUDED.city, cuisine = EXCLUDED.cuisine,
         rating = EXCLUDED.rating, is_open = EXCLUDED.is_open,
         open_hours = EXCLUDED.open_hours, price_band = EXCLUDED.price_band,
         lat = EXCLUDED.lat, lng = EXCLUDED.lng,
         raw_description = EXCLUDED.raw_description,
         safe_summary = EXCLUDED.safe_summary,
         injection_detected = EXCLUDED.injection_detected,
         matched_patterns = EXCLUDED.matched_patterns`,
      [
        r.id,
        r.name,
        r.city,
        Array.isArray(r.cuisine) ? r.cuisine.join(", ") : String(r.cuisine || ""),
        Number(r.rating ?? 4.0),
        r.is_open !== false,
        String(r.open_hours || "10:00-23:00"),
        Math.max(1, Math.min(4, Number(r.price_band ?? 2))),
        Number(r.lat ?? r.latitude ?? 12.9716),
        Number(r.lng ?? r.longitude ?? 77.5946),
        rawDesc,
        san.text,
        san.flagged,
        san.rules,
      ]
    );
  }

  for (const d of dishes) {
    const diet = normalizeDiet(d.diet || d.veg_type || "veg");
    const spice = Math.max(0, Math.min(5, Number(d.spice_level ?? 1)));
    const allergens = canonicalizeAllergens(d.allergens || []);
    await query(
      `INSERT INTO dishes
        (id, restaurant_id, name, description, price, diet, is_jain, spice_level,
         allergens, prep_time_mins, rating, is_available)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       ON CONFLICT (id) DO UPDATE SET
         name = EXCLUDED.name, description = EXCLUDED.description,
         price = EXCLUDED.price, diet = EXCLUDED.diet,
         is_jain = EXCLUDED.is_jain, spice_level = EXCLUDED.spice_level,
         allergens = EXCLUDED.allergens, prep_time_mins = EXCLUDED.prep_time_mins,
         rating = EXCLUDED.rating, is_available = EXCLUDED.is_available`,
      [
        d.id,
        d.restaurant_id,
        d.name,
        String(d.description || ""),
        Number(d.price ?? 150),
        diet,
        Boolean(d.is_jain || d.jain_friendly),
        spice,
        allergens,
        Number(d.prep_time_mins ?? 15),
        Number(d.rating ?? 4.0),
        d.is_available !== false,
      ]
    );
  }

  console.log(`Seeded ${restaurants.length} restaurants and ${dishes.length} dishes.`);
  await pool.end();
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});

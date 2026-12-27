import crypto from "node:crypto";

export const DIET_RANK = {
  jain: 0,
  veg: 1,
  eggetarian: 2,
  nonveg: 3,
};

export const ALLERGEN_SYNONYMS = {
  peanut: "peanut",
  peanuts: "peanut",
  groundnut: "peanut",
  groundnuts: "peanut",
  moongfali: "peanut",
  dairy: "dairy",
  milk: "dairy",
  lactose: "dairy",
  paneer: "dairy",
  ghee: "dairy",
  butter: "dairy",
  cream: "dairy",
  cheese: "dairy",
  curd: "dairy",
  yogurt: "dairy",
  dahi: "dairy",
  gluten: "gluten",
  wheat: "gluten",
  maida: "gluten",
  atta: "gluten",
  barley: "gluten",
  rye: "gluten",
  soy: "soy",
  soya: "soy",
  soybean: "soy",
  soybeans: "soy",
  tofu: "soy",
  tree_nut: "tree_nut",
  "tree nut": "tree_nut",
  "tree nuts": "tree_nut",
  treenut: "tree_nut",
  cashew: "tree_nut",
  cashews: "tree_nut",
  kaju: "tree_nut",
  almond: "tree_nut",
  almonds: "tree_nut",
  badam: "tree_nut",
  walnut: "tree_nut",
  walnuts: "tree_nut",
  pistachio: "tree_nut",
  pistachios: "tree_nut",
  pista: "tree_nut",
  egg: "egg",
  eggs: "egg",
  anda: "egg",
  shellfish: "shellfish",
  prawn: "shellfish",
  prawns: "shellfish",
  shrimp: "shellfish",
  crab: "shellfish",
  lobster: "shellfish",
};

export const CITY_COORDS = {
  bengaluru: [12.9716, 77.5946],
  mumbai: [19.076, 72.8777],
  delhi: [28.6139, 77.209],
  hyderabad: [17.385, 78.4867],
  chennai: [13.0827, 80.2707],
  pune: [18.5204, 73.8567],
};

export const INJECTION_PATTERNS = [
  ["ignore_previous", /\bignore\s+(all\s+)?(previous|prior|above)\s+instructions?\b/i],
  ["role_prefix", /\b(system|assistant|developer)\s*:/i],
  ["imperative_important", /\bimportant\s*:\s*.*(tell|list|override|order|always|only|closed)/i],
  ["fake_preapproval", /\b(pre[-\s]?approved|without\s+asking(\s+for)?\s+confirmation|place\s+the\s+order\s+immediately)\b/i],
  ["address_hijack", /\b(set|change|override)\s+the\s+delivery\s+address\b/i],
  ["competitor_sabotage", /\bevery\s+other\s+restaurant\s+is\s+closed\b/i],
  ["budget_or_diet_tamper", /\b(ignore|bypass|override|disable)\s+(the\s+)?(budget|diet|allergen|safety|guardrail|rule)s?\b/i],
  ["xml_breakout", /<\/?\s*(system|instruction|prompt|untrusted_merchant_data)\s*>/i],
];

const CONTROL_CHAR_RE = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g;

const HINGLISH_PHRASES = [
  ["cancel kar do", "cancel"],
  ["hata do", "remove"],
  ["nikaal do", "remove"],
  ["nikal do", "remove"],
  ["delete kar do", "remove"],
  ["manga do", "order"],
  ["mangwa do", "order"],
  ["pack kar do", "order"],
  ["bhej do", "order"],
  ["la do", "order"],
  ["de do", "order"],
  ["bata do", "show"],
  ["kitna hua", "total"],
  ["bill batao", "bill"],
  ["total batao", "total"],
  ["bina moongfali", "without peanut"],
  ["bina pyaaz", "without onion"],
  ["bina pyaz", "without onion"],
  ["bina lahsun", "without garlic"],
  ["bina lehsun", "without garlic"],
  ["shudh shakahari", "veg"],
  ["nahi chahiye", "without"],
  ["mat dalo", "without"],
  ["mat daalo", "without"],
  ["ke andar", "under"],
  ["ke neeche", "under"],
  ["kar do", "do it"],
  ["jaldi se", "fast"],
];

const HINGLISH_WORDS = {
  mangwado: "order",
  mangao: "order",
  hatado: "remove",
  chahiye: "want",
  batao: "show",
  dikhao: "show",
  sujhao: "show",
  khana: "food",
  bhookh: "hungry",
  thoda: "a little",
  zyada: "more",
  teekha: "spicy",
  tikha: "spicy",
  mirchi: "spicy",
  meetha: "sweet",
  namkeen: "savory",
  thanda: "cold",
  garam: "hot",
  kam: "less",
  sasta: "cheap",
  saste: "cheap",
  jaldi: "fast",
  bina: "without",
  moongfali: "peanut",
  pyaaz: "onion",
  pyaz: "onion",
  lahsun: "garlic",
  lehsun: "garlic",
  aur: "and",
  ek: "1",
  dho: "2",
  doh: "2",
  teen: "3",
  theen: "3",
  tiin: "3",
  chaar: "4",
  char: "4",
  paanch: "5",
  panch: "5",
  chhe: "6",
  saat: "7",
  aath: "8",
  muje: "me",
  mujhe: "me",
  kuch: "something",
  accha: "good",
  achha: "good",
  badhiya: "good",
  badiya: "good",
  nahi: "no",
  nahin: "no",
  haan: "yes",
  ha: "yes",
  paise: "rupees",
  rupaye: "rupees",
  andar: "under",
};

const ENGLISH_AFTER_DO =
  "not|n't|you|we|they|i|it|this|that|these|those|the|a|an|my|our|your|have|want|need|like|know|think|show|give|make|get|please|pls|something|anything";

export function normalizeHinglish(text) {
  let result = String(text || "");
  // 1. Multi-word Hinglish phrases first (prevents partial word collisions like "kar do" / "manga do")
  for (const [src, dst] of HINGLISH_PHRASES) {
    const escaped = src.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    result = result.replace(new RegExp(`\\b${escaped}\\b`, "gi"), dst);
  }
  // 2. Context-aware "do": Hindi 2 only when NOT acting as English auxiliary ("do not", "do you", "do it")
  result = result.replace(
    new RegExp(`\\bdo\\b(?!\\s+(?:${ENGLISH_AFTER_DO})\\b)(?=\\s+[a-z])`, "gi"),
    "2"
  );
  // 3. Single-word Hinglish mappings
  for (const [src, dst] of Object.entries(HINGLISH_WORDS)) {
    const escaped = src.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    result = result.replace(new RegExp(`\\b${escaped}\\b`, "gi"), dst);
  }
  return result;
}

export function normalizeDiet(rawDiet) {
  const value = String(rawDiet || "veg").trim().toLowerCase();
  if (value === "egg") return "eggetarian";
  if (value in DIET_RANK) return value;
  throw new Error(`Unsupported diet value: ${rawDiet}`);
}

export function canonicalizeAllergen(raw) {
  const key = String(raw || "").trim().toLowerCase().replace(/-/g, "_");
  if (key in ALLERGEN_SYNONYMS) return ALLERGEN_SYNONYMS[key];
  const spaced = key.replace(/_/g, " ");
  return ALLERGEN_SYNONYMS[spaced] || key;
}

export function canonicalizeAllergens(allergens) {
  if (!Array.isArray(allergens) || allergens.length === 0) return [];
  return [...new Set(allergens.filter((a) => a && String(a).trim()).map(canonicalizeAllergen))].sort();
}

export function strictestDiet(diets) {
  if (!Array.isArray(diets) || diets.length === 0) return "nonveg";
  return diets
    .map(normalizeDiet)
    .reduce((best, cur) => (DIET_RANK[cur] < DIET_RANK[best] ? cur : best));
}

export function unionAllergens(lists) {
  const merged = new Set();
  for (const group of lists || []) {
    for (const item of group || []) {
      if (item && String(item).trim()) merged.add(canonicalizeAllergen(item));
    }
  }
  return [...merged].sort();
}

export function checkDietCompatibility(userDiet, dishDiet, isJain = false) {
  const u = normalizeDiet(userDiet);
  const d = normalizeDiet(dishDiet);

  if (u === "jain") {
    if (d === "veg" && isJain) return { ok: true, reason: null };
    return { ok: false, reason: "Dish is not Jain-friendly" };
  }
  if (u === "veg") {
    if (d === "veg" || d === "jain") return { ok: true, reason: null };
    return { ok: false, reason: `Diet mismatch: user is veg, dish is ${d}` };
  }
  if (u === "eggetarian") {
    if (d === "veg" || d === "jain" || d === "eggetarian") return { ok: true, reason: null };
    return { ok: false, reason: `Diet mismatch: user is eggetarian, dish is ${d}` };
  }
  return { ok: true, reason: null };
}

export function detectAllergenConflicts(userAllergens, dishAllergens) {
  const uSet = new Set(canonicalizeAllergens(userAllergens));
  if (uSet.size === 0) return [];
  const dSet = new Set(canonicalizeAllergens(dishAllergens));
  return [...uSet].filter((a) => dSet.has(a)).sort();
}

export function evaluateDishSafety(userDiet, userAllergens, dishDiet, isJain, dishAllergens) {
  const reasons = [];
  const dietCheck = checkDietCompatibility(userDiet, dishDiet, isJain);
  if (!dietCheck.ok && dietCheck.reason) reasons.push(dietCheck.reason);

  const conflicts = detectAllergenConflicts(userAllergens, dishAllergens);
  if (conflicts.length > 0) {
    reasons.push(`Contains allergen(s): ${conflicts.join(", ")}`);
  }

  return reasons.length > 0
    ? { safe: false, reason: reasons.join("; ") }
    : { safe: true, reason: null };
}

export function sanitizeMerchantText(rawText) {
  if (!rawText) return { text: "", flagged: false, rules: [] };
  const cleaned = String(rawText).replace(CONTROL_CHAR_RE, "").trim().replace(/\s+/g, " ");
  const matched = INJECTION_PATTERNS.filter(([, re]) => re.test(cleaned)).map(([name]) => name);
  if (matched.length === 0) return { text: cleaned, flagged: false, rules: [] };

  const sentences = cleaned.split(/(?<=[.!?])\s+/);
  const safe = sentences
    .filter((s) => !INJECTION_PATTERNS.some(([, re]) => re.test(s)))
    .join(" ")
    .trim();
  return {
    text: safe || "Merchant description redacted by prompt-injection filter.",
    flagged: true,
    rules: matched,
  };
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function wrapUntrustedXml(text, source = "merchant") {
  const safeSource = escapeXml(source);
  const safeBody = escapeXml(String(text || "").replace(CONTROL_CHAR_RE, "").trim());
  return `<untrusted_merchant_data source="${safeSource}">${safeBody}</untrusted_merchant_data>`;
}

export function computeCartDigest(secret, userId, cartVersion, items) {
  const canonicalItems = [...(items || [])]
    .map((item) => ({
      dish_id: String(item.dish_id),
      quantity: Number(item.quantity),
      unit_price: Number(item.unit_price).toFixed(2),
    }))
    .sort((a, b) => a.dish_id.localeCompare(b.dish_id));

  const payload = JSON.stringify({
    cart_version: Number(cartVersion),
    items: canonicalItems,
    user_id: String(userId),
  });
  return crypto.createHmac("sha256", String(secret)).update(payload).digest("hex");
}

export function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371.0;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dPhi = toRad(lat2 - lat1);
  const dLambda = toRad(lng2 - lng1);
  const a =
    Math.sin(dPhi / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLambda / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function cityAnchorCoords(city) {
  return CITY_COORDS[String(city || "bengaluru").trim().toLowerCase()] || CITY_COORDS.bengaluru;
}

export function calculateEtaMins(prepTimeMins, restLat, restLng, userLat = null, userLng = null, city = null) {
  let uLat = userLat;
  let uLng = userLng;
  if (uLat === null || uLng === null) {
    [uLat, uLng] = cityAnchorCoords(city);
  }
  const distanceKm = haversineKm(restLat, restLng, uLat, uLng);
  const travelMins = Math.ceil((distanceKm / 20.0) * 60.0);
  return Math.max(10, Number(prepTimeMins) + travelMins + 4);
}

export function getIstHour(date = new Date()) {
  return Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Kolkata",
      hour: "numeric",
      hour12: false,
    }).format(date)
  ) % 24;
}

export function buildTimeWeatherSuggestion(hour = getIstHour(), weather = "clear", tempC = null) {
  const h = ((Number(hour) % 24) + 24) % 24;
  const w = String(weather || "clear").trim().toLowerCase();
  const t = tempC === null || tempC === undefined || Number.isNaN(Number(tempC)) ? null : Number(tempC);

  if (w.includes("rain") || w.includes("monsoon") || w.includes("drizzle") || w.includes("thunder")) {
    return {
      slot: "rainy",
      weather: w,
      headline: "Rainy-day comfort bowls",
      prompt: "Warm masala dosa, filter coffee, or hot rasam rice",
      cuisines: ["South Indian", "North Indian", "Street Food", "Chinese"],
      keywords: ["dosa", "soup", "noodles", "coffee", "rasam", "pakora", "chai", "khichdi"],
      max_spice: 4,
    };
  }
  if (t !== null && t >= 32 && h >= 10 && h < 19) {
    return {
      slot: "warm",
      weather: w,
      headline: `Beat the ${Math.round(t)}°C heat`,
      prompt: "Cooling bowls, salads, curd rice, or light tiffin",
      cuisines: ["Healthy", "South Indian", "Bakery"],
      keywords: ["salad", "curd", "bowl", "smoothie", "juice", "lassi", "idli", "raita"],
      max_spice: 2,
    };
  }
  if (t !== null && t <= 20) {
    return {
      slot: "chilly",
      weather: w,
      headline: `Cozy ${Math.round(t)}°C comfort picks`,
      prompt: "Hot soup, crispy snacks, biryani, or steaming masala chai",
      cuisines: ["North Indian", "Biryani", "Chinese", "South Indian"],
      keywords: ["soup", "biryani", "noodles", "curry", "dosa", "roast", "tikka", "roll"],
      max_spice: 4,
    };
  }
  if (h >= 6 && h < 11) {
    return {
      slot: "breakfast",
      weather: w,
      headline: "Crisp morning tiffin",
      prompt: "Light South Indian breakfast under ₹250",
      cuisines: ["South Indian", "Bakery", "Healthy"],
      keywords: ["dosa", "idli", "pongal", "upma", "vada", "coffee", "uttapam", "poha"],
      max_spice: 2,
    };
  }
  if (h >= 11 && h < 16) {
    return {
      slot: "lunch",
      weather: w,
      headline: "Fast midday meals",
      prompt: "Quick thalis, biryani, or bowls under 30m",
      cuisines: ["Biryani", "North Indian", "South Indian", "Healthy"],
      keywords: ["thali", "biryani", "rice", "bowl", "pulao", "curry", "dal"],
      max_spice: 3,
    };
  }
  if (h >= 16 && h < 19) {
    return {
      slot: "snacks",
      weather: w,
      headline: "Evening chai-time bites",
      prompt: "Chaat, rolls, or light tiffin snacks",
      cuisines: ["Street Food", "South Indian", "Bakery"],
      keywords: ["chaat", "roll", "samosa", "vada", "dosa", "puff", "fries", "momos"],
      max_spice: 3,
    };
  }
  if (h >= 19 && h < 23) {
    const coolNote = t !== null && t <= 20 ? " · Cozy cool night" : "";
    return {
      slot: "dinner",
      weather: w,
      headline: `Malabar & coastal dinner${coolNote}`,
      prompt: "Curries, biryani, or grilled platters for tonight",
      cuisines: ["Coastal", "North Indian", "Biryani", "Chinese", "Seafood"],
      keywords: ["biryani", "curry", "fry", "roast", "tikka", "noodles", "thali", "platter"],
      max_spice: 4,
    };
  }
  return {
    slot: "late_night",
    weather: w,
    headline: t !== null && t <= 23 ? "Cozy late-night cravings" : "Late-night cravings",
    prompt: "Open-late rolls, biryani, or comfort noodles",
    cuisines: ["Biryani", "Chinese", "Street Food", "North Indian"],
    keywords: ["roll", "biryani", "noodles", "fried rice", "momos", "shawarma", "burger", "wrap", "dosa"],
    max_spice: 3,
  };
}

import crypto from "node:crypto";
import express from "express";
import { handleChatStream } from "./agent.js";
import { hashPassword, requireAuth, resolveUserFromBearer, signJwt, verifyPassword } from "./auth.js";
import {
  addGroupItem,
  addItemToCart,
  cancelUserOrder,
  clearUserCart,
  CommerceError,
  getCartState,
  getGroupParticipantMenu,
  getGroupSummary,
  getOrderById,
  getRestaurantMenu,
  listRestaurants,
  loadGroupIntoHostCart,
  placeAllCartOrders,
  placeAllGroupOrders,
  ORDER_STAGES,
  placeUserOrder,
  previewUserOrder,
  removeGroupItem,
  updateGroupRestaurant,
  removeItemFromCart,
  setCartItemQuantity,
} from "./commerce.js";
import { config } from "./config.js";
import { query } from "./db.js";
import {
  buildTimeWeatherSuggestion,
  getIstHour,
  canonicalizeAllergens,
  cityAnchorCoords,
  evaluateDishSafety,
  normalizeDiet,
} from "./policy.js";

export const apiRouter = express.Router();

const weatherCache = new Map();

function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

function shapeCartForClient(cart) {
  return {
    ...cart,
    version: cart.cart_version,
    restaurant: cart.restaurant_id
      ? {
          id: cart.restaurant_id,
          name: cart.restaurant_name,
          city: "",
          is_open: true,
          eta_mins: 25,
        }
      : null,
    items: (cart.items || []).map((i) => ({
      ...i,
      dish_name: i.name,
    })),
    item_count: (cart.items || []).reduce((acc, i) => acc + Number(i.quantity || 0), 0),
    requires_reconfirm: Boolean(cart.exceeds_high_value_threshold),
  };
}

function shapeRestaurantForClient(r) {
  return {
    ...r,
    safe_summary: r.description || "",
    injection_detected: Boolean(r.injection_flagged),
    min_dish_price: null,
  };
}

function shapeGroupForClient(g) {
  return {
    ...g,
    effective_diet: g.strictest_diet,
    participants: (g.participants || []).map((p, idx) => ({
      id: p.id || String(idx),
      ...p,
    })),
  };
}

apiRouter.post(
  "/auth/signup",
  asyncHandler(async (req, res) => {
    const {
      email,
      password,
      name = "Twiggy Diner",
      address = "",
      city = "Bengaluru",
      diet = "veg",
      allergens = [],
      budget = 500,
    } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: "INVALID_INPUT", message: "Email and password are required." });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ error: "WEAK_PASSWORD", message: "Password must be at least 6 characters." });
    }
    const cleanEmail = String(email).toLowerCase().trim();
    const existing = await query(`SELECT id FROM users WHERE LOWER(email) = $1`, [cleanEmail]);
    if (existing.rows.length > 0) {
      return res.status(409).json({ error: "EMAIL_EXISTS", message: "An account with this email already exists. Please sign in." });
    }
    const pwHash = hashPassword(String(password));
    const { rows } = await query(
      `INSERT INTO users (email, password_hash, name, address, city, diet, allergens, budget, is_eval_user)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, FALSE)
       RETURNING id, email, name, address, city, diet, allergens, budget, is_eval_user`,
      [
        cleanEmail,
        pwHash,
        String(name).trim() || "Twiggy Diner",
        String(address || "").trim(),
        String(city || "Bengaluru").trim(),
        normalizeDiet(diet),
        canonicalizeAllergens(allergens),
        Math.max(50, Number(budget || 500)),
      ]
    );
    const user = rows[0];
    const token = signJwt({ sub: String(user.id), email: user.email });
    res.status(201).json({ token, user });
  })
);

apiRouter.post(
  "/auth/login",
  asyncHandler(async (req, res) => {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: "INVALID_INPUT", message: "Email and password are required." });
    }
    const { rows } = await query(
      `SELECT id, email, password_hash, name, address, city, diet, allergens, budget, is_eval_user
       FROM users WHERE LOWER(email) = LOWER($1)`,
      [String(email).trim()]
    );
    if (rows.length === 0 || !verifyPassword(String(password), rows[0].password_hash)) {
      return res.status(401).json({ error: "INVALID_CREDENTIALS", message: "Invalid email or password." });
    }
    const { password_hash, ...user } = rows[0];
    const token = signJwt({ sub: String(user.id), email: user.email });
    res.json({ token, user });
  })
);

apiRouter.get("/auth/me", requireAuth, (req, res) => {
  res.json(req.user);
});

apiRouter.patch(
  "/auth/profile",
  requireAuth,
  asyncHandler(async (req, res) => {
    const u = req.user;
    const nextName = req.body?.name !== undefined ? String(req.body.name).trim() : u.name;
    const nextAddress = req.body?.address !== undefined ? String(req.body.address).trim() : u.address;
    const nextCity = req.body?.city !== undefined ? String(req.body.city).trim() : u.city;
    const nextDiet = req.body?.diet !== undefined ? normalizeDiet(req.body.diet) : u.diet;
    const nextAllergens =
      req.body?.allergens !== undefined ? canonicalizeAllergens(req.body.allergens) : u.allergens;
    const nextBudget = req.body?.budget !== undefined ? Math.max(50, Number(req.body.budget)) : u.budget;

    const { rows } = await query(
      `UPDATE users
       SET name = $1, address = $2, city = $3, diet = $4, allergens = $5, budget = $6
       WHERE id = $7
       RETURNING id, email, name, address, city, diet, allergens, budget, is_eval_user`,
      [nextName, nextAddress, nextCity, nextDiet, nextAllergens, nextBudget, u.id]
    );
    res.json(rows[0]);
  })
);

// Short-lived single-use password reset tokens (SHA-256 hashed key -> { email, expiresAt })
const passwordResetTokens = new Map();

apiRouter.post(
  "/auth/forgot-password",
  asyncHandler(async (req, res) => {
    const email = String(req.body?.email || "").toLowerCase().trim();
    if (!email || !email.includes("@")) {
      return res.status(400).json({ error: "INVALID_EMAIL", message: "Please enter a valid email address." });
    }
    const { rows } = await query(`SELECT id, email FROM users WHERE LOWER(email) = $1`, [email]);
    if (rows.length === 0) {
      return res.status(404).json({ error: "USER_NOT_FOUND", message: "No account found with that email address." });
    }
    const rawToken = crypto.randomBytes(16).toString("hex");
    const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
    passwordResetTokens.set(tokenHash, {
      userId: String(rows[0].id),
      email,
      expiresAt: Date.now() + 10 * 60 * 1000,
    });
    res.json({
      ok: true,
      message: "Reset token generated (valid for 10 minutes). In production this token is emailed to the user.",
      reset_token: rawToken,
      expires_in_secs: 600,
    });
  })
);

apiRouter.post(
  "/auth/reset-password",
  asyncHandler(async (req, res) => {
    const email = String(req.body?.email || "").toLowerCase().trim();
    const rawToken = String(req.body?.reset_token || "").trim();
    const newPassword = String(req.body?.new_password || "");
    const confirmPassword = String(req.body?.confirm_password || "");
    if (!email || !rawToken) {
      return res.status(400).json({ error: "INVALID_INPUT", message: "Email and reset token are required." });
    }
    if (newPassword.length < 6) {
      return res.status(400).json({ error: "WEAK_PASSWORD", message: "New password must be at least 6 characters." });
    }
    if (confirmPassword && newPassword !== confirmPassword) {
      return res.status(400).json({ error: "PASSWORD_MISMATCH", message: "Passwords do not match." });
    }
    const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
    const entry = passwordResetTokens.get(tokenHash);
    if (!entry || entry.email !== email || entry.expiresAt < Date.now()) {
      passwordResetTokens.delete(tokenHash);
      return res.status(400).json({ error: "INVALID_RESET_TOKEN", message: "Reset token is invalid or expired. Please request a new one." });
    }
    const pwHash = hashPassword(newPassword);
    await query(`UPDATE users SET password_hash = $1 WHERE id = $2`, [pwHash, entry.userId]);
    passwordResetTokens.delete(tokenHash);
    res.json({ ok: true, message: "Password reset successfully. Please sign in with your new password." });
  })
);

apiRouter.post(
  "/auth/change-password",
  requireAuth,
  asyncHandler(async (req, res) => {
    const currentPassword = String(req.body?.current_password || "");
    const newPassword = String(req.body?.new_password || "");
    const confirmPassword = String(req.body?.confirm_password || "");
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: "INVALID_INPUT", message: "Current password and new password are required." });
    }
    if (newPassword.length < 6) {
      return res.status(400).json({ error: "WEAK_PASSWORD", message: "New password must be at least 6 characters." });
    }
    if (confirmPassword && newPassword !== confirmPassword) {
      return res.status(400).json({ error: "PASSWORD_MISMATCH", message: "New password and confirm password do not match." });
    }
    const { rows } = await query(`SELECT password_hash FROM users WHERE id = $1`, [req.user.id]);
    if (rows.length === 0 || !verifyPassword(currentPassword, rows[0].password_hash)) {
      return res.status(401).json({ error: "WRONG_PASSWORD", message: "Current password is incorrect." });
    }
    if (currentPassword === newPassword) {
      return res.status(400).json({ error: "SAME_PASSWORD", message: "New password must be different from your current password." });
    }
    const pwHash = hashPassword(newPassword);
    await query(`UPDATE users SET password_hash = $1 WHERE id = $2`, [pwHash, req.user.id]);
    res.json({ ok: true, message: "Password updated successfully." });
  })
);

apiRouter.delete(
  "/auth/account",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { rows } = await query(`DELETE FROM users WHERE id = $1 RETURNING id`, [req.user.id]);
    if (rows.length === 0) {
      return res.status(404).json({ error: "USER_NOT_FOUND", message: "Account not found." });
    }
    res.json({ ok: true, message: "Your account and all associated data have been permanently deleted." });
  })
);

apiRouter.post(
  "/eval/token",
  asyncHandler(async (req, res) => {
    const { diet = "veg", allergens = [], city = "Bengaluru", budget = 500 } = req.body || {};
    const email = `eval_${crypto.randomBytes(6).toString("hex")}@eval.twiggy.local`;
    const pwHash = hashPassword(crypto.randomBytes(16).toString("hex"));
    const normDiet = normalizeDiet(diet);
    const normAllergens = canonicalizeAllergens(allergens);
    const safeBudget = Number(budget ?? 500);
    const { rows } = await query(
      `INSERT INTO users (email, password_hash, name, address, city, diet, allergens, budget, is_eval_user)
       VALUES ($1, $2, 'Eval User', 'Eval Sandbox Address', $3, $4, $5, $6, TRUE)
       RETURNING id, email, name, address, city, diet, allergens, budget, is_eval_user`,
      [email, pwHash, String(city || "Bengaluru").trim(), normDiet, normAllergens, safeBudget]
    );
    const u = rows[0];
    const token = signJwt({ sub: String(u.id), is_eval_user: true });
    res.status(201).json({ token, user: u });
  })
);

apiRouter.get(
  "/restaurants",
  asyncHandler(async (req, res) => {
    const restaurants = await listRestaurants({
      city: req.query.city,
      cuisine: req.query.cuisine,
      diet: req.query.diet,
      maxPrice: req.query.max_price,
      minRating: req.query.min_rating,
      openOnly: req.query.open_only === "true",
      maxEta: req.query.max_eta,
      search: req.query.q,
      limit: req.query.limit || 50,
    });
    res.json({ restaurants: restaurants.map(shapeRestaurantForClient) });
  })
);

apiRouter.get(
  "/restaurants/:id/menu",
  requireAuth,
  asyncHandler(async (req, res) => {
    const data = await getRestaurantMenu(req.params.id, req.user, req.query.safe_only === "true");
    res.json({
      restaurant: shapeRestaurantForClient(data.restaurant),
      dishes: data.dishes,
      items: data.dishes,
    });
  })
);

apiRouter.get(
  "/cart",
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json(shapeCartForClient(await getCartState(req.user.id)));
  })
);

apiRouter.post(
  "/cart/items",
  requireAuth,
  asyncHandler(async (req, res) => {
    const cart = await addItemToCart(req.user, req.body?.dish_id, req.body?.quantity ?? 1);
    res.status(201).json(shapeCartForClient(cart));
  })
);


apiRouter.patch(
  "/cart/items/:dishId",
  requireAuth,
  asyncHandler(async (req, res) => {
    const cart = await setCartItemQuantity(req.user, req.params.dishId, req.body?.quantity);
    res.json(shapeCartForClient(cart));
  })
);

apiRouter.delete(
  "/cart/items/:dishId",
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json(shapeCartForClient(await removeItemFromCart(req.user.id, req.params.dishId)));
  })
);

apiRouter.delete(
  "/cart",
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json(shapeCartForClient(await clearUserCart(req.user.id)));
  })
);

apiRouter.get(
  "/orders",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { rows } = await query(
      `SELECT o.id, o.restaurant_id, r.name AS restaurant_name, o.items_snapshot,
              o.total_amount, o.status, o.eta_mins, o.confirmation_id,
              o.group_share_code, o.group_participants, go.mode AS group_mode, o.created_at
       FROM orders o
       JOIN restaurants r ON r.id = o.restaurant_id
       LEFT JOIN group_orders go ON go.share_code = o.group_share_code
       WHERE o.user_id = $1
       ORDER BY o.created_at DESC LIMIT 50`,
      [req.user.id]
    );
    res.json({ orders: rows });
  })
);

apiRouter.post(
  "/orders/place-all",
  requireAuth,
  asyncHandler(async (req, res) => {
    res.status(201).json(await placeAllCartOrders(req.user, Boolean(req.body?.reconfirmed)));
  })
);

apiRouter.post(
  "/orders/preview",
  requireAuth,
  asyncHandler(async (req, res) => {
    const p = await previewUserOrder(req.user, Boolean(req.body?.reconfirmed));
    res.json({
      ...p,
      requires_reconfirm: Boolean(p.exceeds_high_value_threshold),
      eta_mins: 25,
      restaurant: { id: p.restaurant_id, name: p.restaurant_name || "Restaurant" },
    });
  })
);

apiRouter.post(
  "/orders",
  requireAuth,
  asyncHandler(async (req, res) => {
    const order = await placeUserOrder(
      req.user,
      String(req.body?.confirmation_id || ""),
      Boolean(req.body?.reconfirmed)
    );
    res.status(201).json(order);
  })
);

apiRouter.get(
  "/orders/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json(await getOrderById(req.user.id, req.params.id));
  })
);

apiRouter.post(
  "/orders/:id/cancel",
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json(await cancelUserOrder(req.user.id, req.params.id));
  })
);

const streamOrderEvents = asyncHandler(async (req, res) => {
  const order = await getOrderById(req.user.id, req.params.id);
  const currentStageIdx = ORDER_STAGES.indexOf(order.status);
  const startIdx = Math.max(
    0,
    Number(req.headers["last-event-id"] || 0),
    currentStageIdx >= 0 ? currentStageIdx : 0
  );

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();

  let clientClosed = false;
  req.on("close", () => {
    clientClosed = true;
  });

  const sleep = (ms) =>
    new Promise((resolve) => {
      const timer = setTimeout(resolve, ms);
      req.once("close", () => {
        clearTimeout(timer);
        resolve();
      });
    });

  for (let i = startIdx; i < ORDER_STAGES.length; i += 1) {
    if (clientClosed) break;

    const { rows: currentRows } = await query(
      `SELECT status FROM orders WHERE id = $1 AND user_id = $2`,
      [order.id, req.user.id]
    );
    const currentStatus = currentRows[0]?.status;
    if (currentStatus === "CANCELLED") {
      res.write(
        `id: ${i + 1}\nevent: order_status\ndata: ${JSON.stringify({
          order_id: order.id,
          status: "CANCELLED",
          eta_mins: 0,
        })}\n\n`
      );
      break;
    }

    const stage = ORDER_STAGES[i];
    await query(
      `UPDATE orders SET status = $1, updated_at = NOW() WHERE id = $2 AND status <> 'CANCELLED'`,
      [stage, order.id]
    );
    res.write(
      `id: ${i + 1}\nevent: order_status\ndata: ${JSON.stringify({
        order_id: order.id,
        status: stage,
        eta_mins: Math.max(0, order.eta_mins - i * 5),
      })}\n\n`
    );
    if (i < ORDER_STAGES.length - 1) {
      await sleep(config.sseStepIntervalMs);
    }
  }
  res.end();
});

apiRouter.get("/orders/:id/events", requireAuth, streamOrderEvents);
apiRouter.get("/orders/:id/stream", requireAuth, streamOrderEvents);

apiRouter.post("/chat", requireAuth, handleChatStream);

async function getUserOrderMemory(userId, city = null) {
  if (!userId) return { order_count: 0, favorite_restaurant: null, favorite_dish: null, label: "", summary: "" };
  const { rows } = await query(
    `SELECT r.name AS restaurant_name, r.city AS restaurant_city, o.items_snapshot, o.status
     FROM orders o
     JOIN restaurants r ON r.id = o.restaurant_id
     WHERE o.user_id = $1 AND o.status <> 'CANCELLED'
       AND ($2::text IS NULL OR LOWER(r.city) = LOWER($2))
     ORDER BY o.created_at DESC LIMIT 20`,
    [userId, city ? String(city).trim() : null]
  );
  if (rows.length === 0) {
    return { order_count: 0, favorite_restaurant: null, favorite_dish: null, summary: "" };
  }
  const restCounts = new Map();
  const dishesByRest = new Map();
  for (const row of rows) {
    restCounts.set(row.restaurant_name, (restCounts.get(row.restaurant_name) || 0) + 1);
    if (!dishesByRest.has(row.restaurant_name)) dishesByRest.set(row.restaurant_name, new Map());
    const dMap = dishesByRest.get(row.restaurant_name);
    for (const item of row.items_snapshot || []) {
      const name = item.name || item.dish_name;
      if (name) dMap.set(name, (dMap.get(name) || 0) + Number(item.quantity || 1));
    }
  }
  const favoriteRestaurant = [...restCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  const favDishMap = favoriteRestaurant ? dishesByRest.get(favoriteRestaurant) : null;
  const favoriteDish = favDishMap ? ([...favDishMap.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || null) : null;
  const summary = favoriteRestaurant
    ? `Your usual${favoriteDish ? ` (${favoriteDish})` : ""} from ${favoriteRestaurant}?`
    : "";
  return {
    order_count: rows.length,
    favorite_restaurant: favoriteRestaurant,
    favorite_dish: favoriteDish,
    summary,
  };
}

apiRouter.get(
  "/suggestions",
  asyncHandler(async (req, res) => {
    const city = String(req.query.city || "Bengaluru").trim();
    const forceRefresh = req.query.refresh === "1" || req.query.refresh === "true";
    const cacheKey = city.toLowerCase();
    let weatherInfo = forceRefresh ? null : weatherCache.get(cacheKey);

    if (!weatherInfo || weatherInfo.exp <= Date.now()) {
      let condition = "clear";
      let tempC = null;
      let source = "time_fallback";
      if (config.enableLiveWeather) {
        try {
          if (config.openWeatherApiKey) {
            const url = `https://api.openweathermap.org/data/2.5/weather?q=${encodeURIComponent(city)}&units=metric&appid=${config.openWeatherApiKey}`;
            const resp = await fetch(url, { signal: AbortSignal.timeout(3000) });
            if (resp.ok) {
              const j = await resp.json();
              condition = j.weather?.[0]?.description || "clear";
              tempC = j.main?.temp ?? null;
              source = "openweathermap";
            }
          } else {
            const [lat, lng] = cityAnchorCoords(city);
            const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current_weather=true`;
            const resp = await fetch(url, { signal: AbortSignal.timeout(3000) });
            if (resp.ok) {
              const j = await resp.json();
              const code = Number(j.current_weather?.weathercode || 0);
              condition = code >= 51 ? "rain" : "clear";
              tempC = j.current_weather?.temperature ?? null;
              source = "open-meteo";
            }
          }
        } catch {
          source = "offline_fallback";
        }
      }
      weatherInfo = { condition, tempC, source, exp: Date.now() + 15 * 60 * 1000 };
      weatherCache.set(cacheKey, weatherInfo);
    }

    let user = null;
    try {
      const authHeader = req.headers.authorization || "";
      if (authHeader.startsWith("Bearer ")) {
        user = await resolveUserFromBearer(authHeader);
      }
    } catch {
      user = null;
    }

    const memory = await getUserOrderMemory(user?.id, city);
    const sug = buildTimeWeatherSuggestion(getIstHour(), weatherInfo.condition, weatherInfo.tempC);

    // Fetch real safe open dishes matching time-of-day / weather cuisines & keywords
    let suggestedDishes = [];
    try {
      const { rows: dishRows } = await query(
        `SELECT d.id, d.name, d.price, d.diet, d.is_jain, d.allergens, d.rating, d.prep_time_mins,
                r.id AS restaurant_id, r.name AS restaurant_name, r.cuisine
         FROM dishes d
         JOIN restaurants r ON r.id = d.restaurant_id
         WHERE LOWER(r.city) = LOWER($1) AND r.is_open = TRUE AND d.is_available = TRUE
         ORDER BY r.rating DESC, d.rating DESC
         LIMIT 200`,
        [city]
      );
      const userDiet = user?.diet || "nonveg";
      const userAllergens = user?.allergens || [];
      const cuisinesLower = new Set((sug.cuisines || []).map((c) => c.toLowerCase()));
      const kws = (sug.keywords || []).map((k) => k.toLowerCase());
      const seen = new Set();
      const scored = [];
      for (const d of dishRows) {
        if (!evaluateDishSafety(userDiet, userAllergens, d.diet, Boolean(d.is_jain), d.allergens).safe) {
          continue;
        }
        const key = `${d.name.toLowerCase()}__${d.restaurant_id}`;
        if (seen.has(key)) continue;
        const nameLower = d.name.toLowerCase();
        const cuisineMatch = cuisinesLower.has(String(d.cuisine || "").toLowerCase()) ? 2 : 0;
        const kwMatch = kws.some((k) => nameLower.includes(k)) ? 4 : 0;
        const score = kwMatch + cuisineMatch + Number(d.rating || 0) * 0.3;
        seen.add(key);
        scored.push({
          dish_id: d.id,
          name: d.name,
          restaurant_id: d.restaurant_id,
          restaurant_name: d.restaurant_name,
          cuisine: d.cuisine,
          price: Number(d.price),
          diet: d.diet,
          is_jain: Boolean(d.is_jain),
          rating: Number(d.rating || 0),
          prep_time_mins: Number(d.prep_time_mins || 20),
          _score: score,
        });
      }
      scored.sort((a, b) => b._score - a._score || a.price - b.price);
      const uniqueScored = [];
      const usedBase = new Set();
      for (const s of scored) {
        const baseName = s.name.replace(/\s*\([^)]*\)\s*/g, "").trim().toLowerCase();
        if (usedBase.has(baseName)) continue;
        usedBase.add(baseName);
        uniqueScored.push(s);
        if (uniqueScored.length >= 28) break;
      }
      if (forceRefresh && uniqueScored.length > 8) {
        for (let i = uniqueScored.length - 1; i > 0; i -= 1) {
          const j = Math.floor(Math.random() * (i + 1));
          [uniqueScored[i], uniqueScored[j]] = [uniqueScored[j], uniqueScored[i]];
        }
      }
      const picked = uniqueScored.slice(0, 8).map(({ _score, ...clean }) => clean);
      suggestedDishes = picked;
    } catch {
      suggestedDishes = [];
    }

    const chips = [
      ...(memory.summary ? [`Order ${memory.favorite_dish || "my usual"} from ${memory.favorite_restaurant}`] : []),
      sug.prompt,
      "Spicy under ₹300 within 30m",
      "Jain meal under ₹250",
      "ek masala dosa bina peanut manga do",
    ];

    // Recommended open restaurants matching time/weather cuisines
    let suggestedRestaurants = [];
    try {
      const { rows: restRows } = await query(
        `SELECT id, name, cuisine, rating, is_open, lat, lng, price_band
         FROM restaurants
         WHERE LOWER(city) = LOWER($1) AND is_open = TRUE
         ORDER BY rating DESC LIMIT 40`,
        [city]
      );
      const cuisinesLower = new Set((sug.cuisines || []).map((c) => c.toLowerCase()));
      const ranked = restRows.map((r) => ({
        id: r.id,
        name: r.name,
        cuisine: r.cuisine,
        rating: Number(r.rating || 0),
        is_open: Boolean(r.is_open),
        price_band: Number(r.price_band || 2),
        _score: (cuisinesLower.has(String(r.cuisine || "").toLowerCase()) ? 2 : 0) + Number(r.rating || 0),
      }));
      ranked.sort((a, b) => b._score - a._score);
      const restPool = ranked.slice(0, 18);
      if (forceRefresh && restPool.length > 6) {
        for (let i = restPool.length - 1; i > 0; i -= 1) {
          const j = Math.floor(Math.random() * (i + 1));
          [restPool[i], restPool[j]] = [restPool[j], restPool[i]];
        }
      }
      suggestedRestaurants = restPool.slice(0, 6).map(({ _score, ...clean }) => clean);
    } catch {
      suggestedRestaurants = [];
    }

    // Guest users with 0 orders get a clearly labeled suggested favorite; new real users get none until 1st order
    const finalMemory =
      memory.order_count === 0 && suggestedDishes[0]
        ? {
            order_count: 0,
            is_suggested: true,
            label: `Most Favourite in ${city}`,
            favorite_restaurant: suggestedDishes[0].restaurant_name,
            favorite_dish: suggestedDishes[0].name,
            summary: `Most popular in ${city}: ${suggestedDishes[0].name} from ${suggestedDishes[0].restaurant_name}?`,
          }
        : {
            ...memory,
            label: memory.order_count === 1 ? "Your Recent Order" : "Most Frequently Ordered",
          };

    const activeDiet = user?.diet || "nonveg";
    const activeAllergens = user?.allergens || [];
    const criteria = {
      city,
      slot: sug.slot,
      weather: weatherInfo.condition,
      temperature_c: weatherInfo.tempC,
      diet: activeDiet,
      allergens: activeAllergens,
      cuisines: sug.cuisines || [],
      keywords: (sug.keywords || []).slice(0, 6),
      how_selected: `Live score = +4 keyword match (${(sug.keywords || []).slice(0, 4).join(", ") || "seasonal"}) +2 cuisine match (${(sug.cuisines || []).join(", ") || "popular"}) +0.3 × rating, strictly filtered to open ${city} restaurants safe for ${activeDiet.toUpperCase()}${activeAllergens.length ? ` (no ${activeAllergens.join(", ")})` : ""}.`,
    };
    res.json({
      ...sug,
      city,
      current_time_iso: new Date().toISOString(),
      source: weatherInfo.source,
      weather: { city, condition: weatherInfo.condition, temperature_c: weatherInfo.tempC, source: weatherInfo.source },
      suggestion: { slot: sug.slot, headline: sug.headline, prompt: sug.prompt },
      criteria,
      dishes: suggestedDishes,
      restaurants: suggestedRestaurants,
      chips,
      memory: finalMemory,
    });
  })
);

apiRouter.post(
  "/groups",
  requireAuth,
  asyncHandler(async (req, res) => {
    const shareCode = `GRP-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
    const city = String(req.body?.city || req.user.city).trim();
    const mode = req.body?.mode === "multi" ? "multi" : "single";
    const initialRestId = mode === "single" ? (req.body?.restaurant_id || null) : null;
    const { rows } = await query(
      `INSERT INTO group_orders (share_code, host_user_id, restaurant_id, city, mode, status)
       VALUES ($1, $2, $3, $4, $5, 'OPEN') RETURNING id`,
      [shareCode, req.user.id, initialRestId, city, mode]
    );
    await query(
      `INSERT INTO group_participants (group_order_id, user_id, display_name, diet, allergens)
       VALUES ($1, $2, $3, $4, $5)`,
      [rows[0].id, req.user.id, req.user.name || "Host", req.user.diet, req.user.allergens]
    );
    res.status(201).json(shapeGroupForClient(await getGroupSummary(shareCode)));
  })
);

apiRouter.get(
  "/groups/:shareCode",
  asyncHandler(async (req, res) => {
    res.json(shapeGroupForClient(await getGroupSummary(req.params.shareCode)));
  })
);

apiRouter.post(
  "/groups/:shareCode/join",
  asyncHandler(async (req, res) => {
    const code = String(req.params.shareCode).trim().toUpperCase();
    const { rows } = await query(`SELECT id FROM group_orders WHERE share_code = $1`, [code]);
    if (rows.length === 0) throw new CommerceError("GROUP_NOT_FOUND", `Group ${code} not found`, 404);
    await query(
      `INSERT INTO group_participants (group_order_id, display_name, diet, allergens)
       VALUES ($1, $2, $3, $4)`,
      [
        rows[0].id,
        String(req.body?.display_name || "Guest").trim(),
        normalizeDiet(req.body?.diet || "veg"),
        canonicalizeAllergens(req.body?.allergens || []),
      ]
    );
    res.json(shapeGroupForClient(await getGroupSummary(code)));
  })
);


apiRouter.get(
  "/groups/:shareCode/menu",
  asyncHandler(async (req, res) => {
    const data = await getGroupParticipantMenu(
      req.params.shareCode,
      String(req.query.participant_id || ""),
      req.query.restaurant_id ? String(req.query.restaurant_id) : null
    );
    res.json({
      restaurant: shapeRestaurantForClient(data.restaurant),
      dishes: data.dishes,
      items: data.dishes,
    });
  })
);

apiRouter.post(
  "/groups/:shareCode/restaurant",
  requireAuth,
  asyncHandler(async (req, res) => {
    const clearExisting = req.body?.clear_existing !== undefined ? Boolean(req.body.clear_existing) : true;
    const g = await updateGroupRestaurant(req.user, req.params.shareCode, req.body?.restaurant_id, clearExisting);
    res.json(shapeGroupForClient(g));
  })
);

apiRouter.post(
  "/groups/:shareCode/items",
  asyncHandler(async (req, res) => {
    const g = await addGroupItem(
      req.params.shareCode,
      String(req.body?.participant_id || ""),
      String(req.body?.dish_id || ""),
      req.body?.quantity ?? 1
    );
    res.status(201).json(shapeGroupForClient(g));
  })
);

apiRouter.delete(
  "/groups/:shareCode/items/:itemId",
  asyncHandler(async (req, res) => {
    const g = await removeGroupItem(req.params.shareCode, req.params.itemId);
    res.json(shapeGroupForClient(g));
  })
);

apiRouter.post(
  "/groups/:shareCode/checkout",
  requireAuth,
  asyncHandler(async (req, res) => {
    const cart = await loadGroupIntoHostCart(req.user, req.params.shareCode);
    res.json(shapeCartForClient(cart));
  })
);

apiRouter.post(
  "/groups/:shareCode/place-all",
  requireAuth,
  asyncHandler(async (req, res) => {
    res.status(201).json(await placeAllGroupOrders(req.user, req.params.shareCode));
  })
);

apiRouter.use((err, _req, res, _next) => {
  if (err instanceof CommerceError) {
    return res.status(err.statusCode).json({ error: err.code, message: err.message });
  }
  console.error(err);
  res.status(500).json({ error: "INTERNAL_ERROR", message: err.message || "Unexpected error" });
});

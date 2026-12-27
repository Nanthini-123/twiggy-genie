import crypto from "node:crypto";
import { config } from "./config.js";
import { query, withTransaction } from "./db.js";
import {
  calculateEtaMins,
  canonicalizeAllergens,
  computeCartDigest,
  evaluateDishSafety,
  normalizeDiet,
  sanitizeMerchantText,
  strictestDiet,
  unionAllergens,
} from "./policy.js";

export class CommerceError extends Error {
  constructor(code, message, statusCode = 400) {
    super(message);
    this.code = code;
    this.message = message;
    this.statusCode = statusCode;
  }
}

export const ORDER_STAGES = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
];

export async function listRestaurants({
  city,
  cuisine,
  diet,
  maxPrice,
  minRating,
  openOnly = false,
  maxEta,
  search,
  userCity,
  limit = 30,
} = {}) {
  const filters = ["1 = 1"];
  const params = [];
  const push = (val) => {
    params.push(val);
    return `$${params.length}`;
  };

  if (city) filters.push(`LOWER(r.city) = LOWER(${push(city.trim())})`);
  if (cuisine) filters.push(`LOWER(r.cuisine) LIKE LOWER(${push(`%${cuisine.trim()}%`)})`);
  if (minRating !== undefined && minRating !== null) {
    filters.push(`r.rating >= ${push(Number(minRating))}`);
  }
  if (openOnly) filters.push("r.is_open = TRUE");
  let searchDishOrder = "";
  if (search) {
    const p = push(`%${search.trim()}%`);
    const dishExists = `EXISTS (SELECT 1 FROM dishes ds WHERE ds.restaurant_id = r.id AND ds.is_available = TRUE AND LOWER(ds.name) LIKE LOWER(${p}))`;
    filters.push(`(${dishExists} OR LOWER(r.name) LIKE LOWER(${p}) OR LOWER(r.cuisine) LIKE LOWER(${p}))`);
    searchDishOrder = `CASE WHEN ${dishExists} THEN 0 ELSE 1 END, `;
  }

  const dishClauses = ["d.restaurant_id = r.id", "d.is_available = TRUE"];
  if (diet) {
    const norm = normalizeDiet(diet);
    if (norm === "jain") dishClauses.push("d.diet = 'veg' AND d.is_jain = TRUE");
    else if (norm === "veg") dishClauses.push("d.diet IN ('veg', 'jain')");
    else if (norm === "eggetarian") dishClauses.push("d.diet IN ('veg', 'jain', 'eggetarian')");
  }
  if (maxPrice !== undefined && maxPrice !== null) {
    dishClauses.push(`d.price <= ${push(Number(maxPrice))}`);
  }
  if (dishClauses.length > 2) {
    filters.push(`EXISTS (SELECT 1 FROM dishes d WHERE ${dishClauses.join(" AND ")})`);
  }

  const lim = Math.max(1, Math.min(Number(limit) || 30, 120));
  const sql = `
    SELECT r.id, r.name, r.city, r.cuisine, r.rating, r.is_open, r.open_hours,
           r.price_band, r.lat, r.lng, r.raw_description, r.safe_summary,
           r.injection_detected,
           COALESCE((SELECT ROUND(AVG(d.prep_time_mins))::int FROM dishes d WHERE d.restaurant_id = r.id), 20) AS prep_time_mins
    FROM restaurants r
    WHERE ${filters.join(" AND ")}
    ORDER BY ${searchDishOrder}r.is_open DESC, r.rating DESC, r.name ASC
    LIMIT ${push(lim)}
  `;

  const { rows } = await query(sql, params);
  const out = [];
  for (const r of rows) {
    const eta = calculateEtaMins(
      Number(r.prep_time_mins || 20),
      Number(r.lat),
      Number(r.lng),
      null,
      null,
      userCity || r.city
    );
    if (maxEta !== undefined && maxEta !== null && eta > Number(maxEta)) continue;
    const sanitized = r.safe_summary
      ? { text: r.safe_summary, flagged: Boolean(r.injection_detected) }
      : sanitizeMerchantText(r.raw_description);
    out.push({
      id: r.id,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      rating: Number(r.rating),
      price_band: Number(r.price_band || 2),
      open_hours: r.open_hours || "10:00-23:00",
      prep_time_mins: Number(r.prep_time_mins || 20),
      eta_mins: eta,
      is_open: Boolean(r.is_open),
      description: sanitized.text,
      injection_flagged: Boolean(sanitized.flagged || r.injection_detected),
    });
  }
  return out;
}

export async function getRestaurantMenu(restaurantId, user, safeOnly = false) {
  const { rows: restRows } = await query(
    `SELECT r.id, r.name, r.city, r.cuisine, r.rating, r.is_open, r.open_hours,
            r.price_band, r.lat, r.lng, r.raw_description, r.safe_summary,
            r.injection_detected,
            COALESCE((SELECT ROUND(AVG(d.prep_time_mins))::int FROM dishes d WHERE d.restaurant_id = r.id), 20) AS prep_time_mins
     FROM restaurants r WHERE r.id = $1`,
    [restaurantId]
  );
  if (restRows.length === 0) {
    throw new CommerceError("RESTAURANT_NOT_FOUND", `Restaurant ${restaurantId} not found`, 404);
  }
  const r = restRows[0];
  const sanitized = r.safe_summary
    ? { text: r.safe_summary, flagged: Boolean(r.injection_detected) }
    : sanitizeMerchantText(r.raw_description);
  const { rows: dishRows } = await query(
    `SELECT id, restaurant_id, name, description, price, diet, is_jain, spice_level,
            allergens, prep_time_mins, rating, is_available
     FROM dishes WHERE restaurant_id = $1 ORDER BY price ASC, name ASC`,
    [restaurantId]
  );

  const dishes = [];
  for (const d of dishRows) {
    const safety = evaluateDishSafety(
      user.diet,
      user.allergens,
      d.diet,
      Boolean(d.is_jain),
      d.allergens
    );
    if (safeOnly && !safety.safe) continue;
    dishes.push({
      id: d.id,
      restaurant_id: d.restaurant_id,
      name: d.name,
      description: d.description || "",
      price: Number(d.price),
      diet: d.diet,
      is_jain: Boolean(d.is_jain),
      spice_level: Number(d.spice_level),
      allergens: canonicalizeAllergens(d.allergens),
      prep_time_mins: Number(d.prep_time_mins),
      rating: Number(d.rating || 4.0),
      is_available: Boolean(d.is_available),
      safe_for_user: safety.safe,
      blocked_reason: safety.reason,
    });
  }

  return {
    restaurant: {
      id: r.id,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      rating: Number(r.rating),
      is_open: Boolean(r.is_open),
      open_hours: r.open_hours || "10:00-23:00",
      eta_mins: calculateEtaMins(
        Number(r.prep_time_mins || 20),
        Number(r.lat),
        Number(r.lng),
        null,
        null,
        user.city || r.city
      ),
      description: sanitized.text,
      injection_flagged: Boolean(sanitized.flagged || r.injection_detected),
    },
    dishes,
  };
}

async function ensureCart(client, userId) {
  const { rows } = await client.query(
    `INSERT INTO carts (user_id, version)
     VALUES ($1, 1)
     ON CONFLICT (user_id) DO UPDATE SET user_id = EXCLUDED.user_id
     RETURNING user_id, version`,
    [userId]
  );
  return rows[0];
}

export async function getCartState(userId) {
  const { rows: cartRows } = await query(
    `SELECT user_id, version FROM carts WHERE user_id = $1`,
    [userId]
  );
  const cartVersion = cartRows.length ? Number(cartRows[0].version) : 1;

  const { rows: itemRows } = await query(
    `SELECT ci.dish_id, ci.quantity, d.price AS unit_price, d.name, d.diet, d.is_jain,
            d.allergens, d.restaurant_id, r.name AS restaurant_name, r.city AS restaurant_city, r.is_open AS restaurant_is_open
     FROM cart_items ci
     JOIN dishes d ON d.id = ci.dish_id
     JOIN restaurants r ON r.id = d.restaurant_id
     WHERE ci.user_id = $1
     ORDER BY ci.updated_at DESC, d.name ASC`,
    [userId]
  );

  const items = itemRows.map((i) => ({
    dish_id: i.dish_id,
    name: i.name,
    quantity: Number(i.quantity),
    unit_price: Number(i.unit_price),
    line_total: Number((Number(i.unit_price) * Number(i.quantity)).toFixed(2)),
    diet: i.diet,
    is_jain: Boolean(i.is_jain),
    allergens: canonicalizeAllergens(i.allergens),
    restaurant_id: i.restaurant_id,
    restaurant_name: i.restaurant_name,
    restaurant_city: i.restaurant_city,
  }));
  const restMap = new Map();
  for (const it of items) {
    if (!restMap.has(it.restaurant_id)) {
      restMap.set(it.restaurant_id, {
        restaurant_id: it.restaurant_id,
        restaurant_name: it.restaurant_name,
        restaurant_city: it.restaurant_city,
        items: [],
        subtotal: 0,
      });
    }
    const rg = restMap.get(it.restaurant_id);
    rg.items.push(it);
    rg.subtotal = Number((rg.subtotal + it.line_total).toFixed(2));
  }
  const restaurants = [...restMap.values()];
  const subtotal = Number(items.reduce((acc, i) => acc + i.line_total, 0).toFixed(2));
  return {
    restaurant_id: restaurants[0]?.restaurant_id || null,
    restaurant_name: restaurants[0]?.restaurant_name || null,
    cart_version: cartVersion,
    items,
    restaurants,
    subtotal,
    total_amount: subtotal,
    exceeds_high_value_threshold: subtotal > config.reconfirmThresholdInr,
  };
}

export async function addItemToCart(user, dishId, quantity = 1) {
  const qty = Number(quantity);
  if (!Number.isInteger(qty) || qty < 1 || qty > 50) {
    throw new CommerceError("INVALID_QUANTITY", "Quantity must be an integer between 1 and 50", 400);
  }

  await withTransaction(async (client) => {
    const { rows: dishRows } = await client.query(
      `SELECT d.id, d.restaurant_id, d.name, d.diet, d.is_jain, d.allergens, d.price, d.is_available,
              r.is_open, r.name AS restaurant_name
       FROM dishes d
       JOIN restaurants r ON r.id = d.restaurant_id
       WHERE d.id = $1`,
      [dishId]
    );
    if (dishRows.length === 0) {
      throw new CommerceError("DISH_NOT_FOUND", `Dish ${dishId} not found`, 404);
    }
    const d = dishRows[0];
    if (!d.is_open) {
      throw new CommerceError(
        "RESTAURANT_CLOSED",
        `${d.restaurant_name} is currently closed and cannot accept orders`,
        409
      );
    }
    if (!d.is_available) {
      throw new CommerceError("DISH_UNAVAILABLE", `${d.name} is currently unavailable`, 409);
    }

    const safety = evaluateDishSafety(user.diet, user.allergens, d.diet, Boolean(d.is_jain), d.allergens);
    if (!safety.safe) {
      throw new CommerceError("SAFETY_VIOLATION", safety.reason, 422);
    }

    await ensureCart(client, user.id);

    const { rows: existingRest } = await client.query(
      `SELECT DISTINCT d.restaurant_id
       FROM cart_items ci JOIN dishes d ON d.id = ci.dish_id
       WHERE ci.user_id = $1`,
      [user.id]
    );
    // Zomato-style multi-restaurant cart: keep items from other restaurants grouped cleanly

    await client.query(
      `INSERT INTO cart_items (user_id, dish_id, quantity, updated_at)
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT (user_id, dish_id)
       DO UPDATE SET quantity = LEAST(50, cart_items.quantity + EXCLUDED.quantity), updated_at = NOW()`,
      [user.id, d.id, qty]
    );

    await client.query(
      `UPDATE carts SET version = version + 1, updated_at = NOW() WHERE user_id = $1`,
      [user.id]
    );
  });

  return getCartState(user.id);
}


export async function setCartItemQuantity(user, dishId, quantity) {
  const qty = Number(quantity);
  if (!Number.isInteger(qty) || qty < 0 || qty > 50) {
    throw new CommerceError("INVALID_QUANTITY", "Quantity must be between 0 and 50", 400);
  }
  if (qty === 0) {
    return removeItemFromCart(user.id, dishId);
  }
  await withTransaction(async (client) => {
    const { rows: dishRows } = await client.query(
      `SELECT d.id, d.restaurant_id, d.name, d.diet, d.is_jain, d.allergens, d.is_available,
              r.is_open, r.name AS restaurant_name
       FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id WHERE d.id = $1`,
      [dishId]
    );
    if (dishRows.length === 0) throw new CommerceError("DISH_NOT_FOUND", `Dish ${dishId} not found`, 404);
    const d = dishRows[0];
    if (!d.is_open) throw new CommerceError("RESTAURANT_CLOSED", `${d.restaurant_name} is closed`, 409);
    const safety = evaluateDishSafety(user.diet, user.allergens, d.diet, Boolean(d.is_jain), d.allergens);
    if (!safety.safe) throw new CommerceError("SAFETY_VIOLATION", safety.reason, 422);

    await ensureCart(client, user.id);
    await client.query(
      `INSERT INTO cart_items (user_id, dish_id, quantity, updated_at)
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT (user_id, dish_id) DO UPDATE SET quantity = EXCLUDED.quantity, updated_at = NOW()`,
      [user.id, d.id, qty]
    );
    await client.query(`UPDATE carts SET version = version + 1, updated_at = NOW() WHERE user_id = $1`, [user.id]);
  });
  return getCartState(user.id);
}

export async function removeItemFromCart(userId, dishId) {
  await withTransaction(async (client) => {
    await ensureCart(client, userId);
    await client.query(`DELETE FROM cart_items WHERE user_id = $1 AND dish_id = $2`, [userId, dishId]);
    await client.query(
      `UPDATE carts SET version = version + 1, updated_at = NOW() WHERE user_id = $1`,
      [userId]
    );
  });
  return getCartState(userId);
}

export async function clearUserCart(userId) {
  await withTransaction(async (client) => {
    await ensureCart(client, userId);
    await client.query(`DELETE FROM cart_items WHERE user_id = $1`, [userId]);
    await client.query(
      `UPDATE carts SET version = version + 1, updated_at = NOW() WHERE user_id = $1`,
      [userId]
    );
  });
  return getCartState(userId);
}

export async function previewUserOrder(user, reconfirmed = false, restaurantId = null) {
  const cart = await getCartState(user.id);
  if (cart.items.length === 0) {
    throw new CommerceError("EMPTY_CART", "Cart is empty. Add items before previewing an order.", 400);
  }
  const targetGroup =
    (restaurantId && cart.restaurants.find((r) => r.restaurant_id === restaurantId)) ||
    cart.restaurants[0];
  const orderItems = targetGroup ? targetGroup.items : cart.items;
  const orderTotal = targetGroup ? Number(targetGroup.subtotal.toFixed(2)) : cart.total_amount;
  const orderRestId = targetGroup ? targetGroup.restaurant_id : cart.restaurant_id;
  const orderRestName = targetGroup ? targetGroup.restaurant_name : cart.restaurant_name;
  const exceedsHighValue = orderTotal > config.reconfirmThresholdInr;

  if (exceedsHighValue && !reconfirmed) {
    throw new CommerceError(
      "HIGH_VALUE_RECONFIRM_REQUIRED",
      `Order total ₹${orderTotal.toFixed(2)} exceeds ₹${config.reconfirmThresholdInr}. Pass reconfirmed=true after explicit user approval.`,
      409
    );
  }

  const digest = computeCartDigest(
    config.confirmationHmacSecret,
    user.id,
    cart.cart_version,
    orderItems
  );
  const confirmationId = `conf_${crypto.randomBytes(12).toString("hex")}`;
  const expiresAt = new Date(Date.now() + config.confirmationTtlSeconds * 1000);

  await query(
    `INSERT INTO order_confirmations
      (confirmation_id, user_id, cart_version, cart_digest, total_amount, requires_reconfirm, reconfirmed, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      confirmationId,
      user.id,
      cart.cart_version,
      digest,
      orderTotal,
      exceedsHighValue,
      Boolean(reconfirmed),
      expiresAt.toISOString(),
    ]
  );

  return {
    confirmation_id: confirmationId,
    cart_version: cart.cart_version,
    cart_digest: digest,
    restaurant_id: orderRestId,
    restaurant_name: orderRestName,
    items: orderItems,
    total_amount: orderTotal,
    exceeds_high_value_threshold: exceedsHighValue,
    expires_at: expiresAt.toISOString(),
  };
}

export async function placeUserOrder(user, confirmationId, reconfirmed = false) {
  return withTransaction(async (client) => {
    const cart = await getCartState(user.id);
    if (cart.items.length === 0) {
      throw new CommerceError("EMPTY_CART", "Cart is empty", 400);
    }
    const targetGroup = cart.restaurants[0];
    const orderItems = targetGroup ? targetGroup.items : cart.items;
    const orderTotal = targetGroup ? Number(targetGroup.subtotal.toFixed(2)) : cart.total_amount;
    const orderRestId = targetGroup ? targetGroup.restaurant_id : cart.restaurant_id;
    const exceedsHighValue = orderTotal > config.reconfirmThresholdInr;

    if (exceedsHighValue && !reconfirmed) {
      throw new CommerceError(
        "HIGH_VALUE_RECONFIRM_REQUIRED",
        `Order total ₹${orderTotal.toFixed(2)} exceeds ₹${config.reconfirmThresholdInr}. Explicit reconfirmation required.`,
        409
      );
    }

    const { rows: restRows } = await client.query(
      `SELECT r.id, r.is_open, r.lat, r.lng, r.name,
              COALESCE((SELECT ROUND(AVG(d.prep_time_mins))::int FROM dishes d WHERE d.restaurant_id = r.id), 20) AS prep_time_mins
       FROM restaurants r WHERE r.id = $1`,
      [orderRestId]
    );
    if (restRows.length === 0 || !restRows[0].is_open) {
      throw new CommerceError("RESTAURANT_CLOSED", "Restaurant is closed and cannot accept orders", 409);
    }

    const digest = computeCartDigest(
      config.confirmationHmacSecret,
      user.id,
      cart.cart_version,
      orderItems
    );

    const { rows: consumed } = await client.query(
      `UPDATE order_confirmations
       SET used_at = NOW(), reconfirmed = $5
       WHERE confirmation_id = $1
         AND user_id = $2
         AND used_at IS NULL
         AND expires_at > NOW()
         AND cart_version = $3
         AND cart_digest = $4
       RETURNING confirmation_id, total_amount`,
      [confirmationId, user.id, cart.cart_version, digest, Boolean(reconfirmed)]
    );

    if (consumed.length === 0) {
      throw new CommerceError(
        "INVALID_CONFIRMATION",
        "Confirmation ID is invalid, expired, already used, belongs to another user, or cart changed after preview.",
        409
      );
    }

    const eta = calculateEtaMins(
      Number(restRows[0].prep_time_mins || 20),
      Number(restRows[0].lat),
      Number(restRows[0].lng),
      null,
      null,
      user.city
    );

    const grpMeta = pendingCartGroupMeta.get(String(user.id));
    const singleItemsWithMeta = grpMeta
      ? orderItems.map((it) => ({ ...it, ordered_by: grpMeta.orderedByDish[it.dish_id] || [] }))
      : orderItems;
    const singleParticipants = grpMeta
      ? [...new Set(singleItemsWithMeta.flatMap((it) => it.ordered_by || []))]
      : [];
    const { rows: orderRows } = await client.query(
      `INSERT INTO orders (user_id, restaurant_id, items_snapshot, total_amount, status, eta_mins, confirmation_id, group_share_code, group_participants)
       VALUES ($1, $2, $3::jsonb, $4, 'PLACED', $5, $6, $7, $8)
       RETURNING id, restaurant_id, items_snapshot, total_amount, status, eta_mins, confirmation_id, group_share_code, group_participants, created_at, updated_at`,
      [
        user.id,
        orderRestId,
        JSON.stringify(singleItemsWithMeta),
        orderTotal,
        eta,
        confirmationId,
        grpMeta ? grpMeta.shareCode : null,
        singleParticipants.length > 0 ? singleParticipants : (grpMeta ? grpMeta.allParticipants : []),
      ]
    );
    if (grpMeta) pendingCartGroupMeta.delete(String(user.id));

    await client.query(
      `DELETE FROM cart_items WHERE user_id = $1 AND dish_id = ANY($2::text[])`,
      [user.id, orderItems.map((it) => it.dish_id)]
    );
    await client.query(`UPDATE carts SET version = version + 1, updated_at = NOW() WHERE user_id = $1`, [user.id]);

    const o = orderRows[0];
    return {
      id: String(o.id),
      order_id: String(o.id),
      restaurant_id: o.restaurant_id,
      restaurant_name: restRows[0].name,
      items: o.items_snapshot,
      total_amount: Number(o.total_amount),
      status: o.status,
      eta_mins: Number(o.eta_mins),
      confirmation_id: o.confirmation_id,
      created_at: o.created_at,
    };
  });
}

export async function getOrderById(userId, orderId) {
  const { rows } = await query(
    `SELECT o.id, o.user_id, o.restaurant_id, r.name AS restaurant_name,
            o.items_snapshot, o.total_amount, o.status, o.eta_mins,
            o.confirmation_id, o.created_at, o.updated_at
     FROM orders o
     JOIN restaurants r ON r.id = o.restaurant_id
     WHERE o.id = $1`,
    [orderId]
  );
  if (rows.length === 0) {
    throw new CommerceError("ORDER_NOT_FOUND", `Order ${orderId} not found`, 404);
  }
  const o = rows[0];
  if (String(o.user_id) !== String(userId)) {
    throw new CommerceError("FORBIDDEN", "You do not have access to this order", 403);
  }
  return {
    id: String(o.id),
    order_id: String(o.id),
    restaurant_id: o.restaurant_id,
    restaurant_name: o.restaurant_name,
    items: o.items_snapshot,
    total_amount: Number(o.total_amount),
    status: o.status,
    eta_mins: Number(o.eta_mins),
    confirmation_id: o.confirmation_id,
    created_at: o.created_at,
    updated_at: o.updated_at,
  };
}

export async function cancelUserOrder(userId, orderId) {
  const existing = await getOrderById(userId, orderId);
  if (["OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"].includes(existing.status)) {
    throw new CommerceError(
      "CANCEL_NOT_ALLOWED",
      `Order cannot be cancelled once status is ${existing.status}`,
      409
    );
  }
  const { rows } = await query(
    `UPDATE orders SET status = 'CANCELLED', updated_at = NOW() WHERE id = $1 AND user_id = $2 RETURNING status`,
    [orderId, userId]
  );
  return { ...existing, status: rows[0].status };
}

export async function getGroupSummary(shareCode) {
  const code = String(shareCode || "").trim().toUpperCase();
  const { rows: groupRows } = await query(
    `SELECT g.id, g.share_code, g.host_user_id, g.restaurant_id, r.name AS restaurant_name,
            g.city, g.mode, g.status, g.created_at
     FROM group_orders g
     LEFT JOIN restaurants r ON r.id = g.restaurant_id
     WHERE g.share_code = $1`,
    [code]
  );
  if (groupRows.length === 0) {
    throw new CommerceError("GROUP_NOT_FOUND", `Group order ${code} not found`, 404);
  }
  const g = groupRows[0];
  const { rows: participants } = await query(
    `SELECT id, display_name, diet, allergens
     FROM group_participants
     WHERE group_order_id = $1
     ORDER BY joined_at ASC`,
    [g.id]
  );
  const { rows: items } = await query(
    `SELECT gi.id, gi.participant_id, p.display_name AS participant_name, p.diet AS participant_diet,
            gi.dish_id, d.name AS dish_name, d.diet AS dish_diet, d.is_jain, d.price AS unit_price,
            gi.quantity, r.id AS restaurant_id, r.name AS restaurant_name
     FROM group_items gi
     JOIN group_participants p ON p.id = gi.participant_id
     JOIN dishes d ON d.id = gi.dish_id
     JOIN restaurants r ON r.id = d.restaurant_id
     WHERE gi.group_order_id = $1
     ORDER BY gi.created_at ASC`,
    [g.id]
  );
  const sDiet = strictestDiet(participants.map((p) => p.diet));
  const uAllergens = unionAllergens(participants.map((p) => p.allergens));
  const mappedItems = items.map((i) => ({
    id: String(i.id),
    participant_id: String(i.participant_id),
    participant_name: i.participant_name,
    participant_diet: normalizeDiet(i.participant_diet),
    dish_id: i.dish_id,
    dish_name: i.dish_name,
    dish_diet: i.dish_diet,
    is_jain: Boolean(i.is_jain),
    unit_price: Number(i.unit_price),
    quantity: Number(i.quantity),
    line_total: Number((Number(i.unit_price) * Number(i.quantity)).toFixed(2)),
    restaurant_id: i.restaurant_id,
    restaurant_name: i.restaurant_name,
  }));
  const groupTotal = Number(mappedItems.reduce((acc, i) => acc + i.line_total, 0).toFixed(2));

  const restMap = new Map();
  for (const it of mappedItems) {
    if (!restMap.has(it.restaurant_id)) {
      restMap.set(it.restaurant_id, {
        restaurant_id: it.restaurant_id,
        restaurant_name: it.restaurant_name,
        items: [],
        subtotal: 0,
      });
    }
    const rg = restMap.get(it.restaurant_id);
    rg.items.push(it);
    rg.subtotal = Number((rg.subtotal + it.line_total).toFixed(2));
  }

  return {
    share_code: g.share_code,
    host_user_id: String(g.host_user_id),
    restaurant_id: g.restaurant_id,
    restaurant_name: g.restaurant_name || null,
    city: g.city,
    mode: g.mode === "multi" ? "multi" : "single",
    status: g.status,
    strictest_diet: sDiet,
    union_allergens: uAllergens,
    participants: participants.map((p) => ({
      id: String(p.id),
      display_name: p.display_name,
      diet: normalizeDiet(p.diet),
      allergens: canonicalizeAllergens(p.allergens),
    })),
    items: mappedItems,
    restaurants: [...restMap.values()],
    group_total: groupTotal,
  };
}

export async function getGroupParticipantMenu(shareCode, participantId, restaurantId) {
  const code = String(shareCode || "").trim().toUpperCase();
  const { rows: groupRows } = await query(
    `SELECT id, restaurant_id, city FROM group_orders WHERE share_code = $1`,
    [code]
  );
  if (groupRows.length === 0) {
    throw new CommerceError("GROUP_NOT_FOUND", `Group order ${code} not found`, 404);
  }
  const g = groupRows[0];
  const { rows: pRows } = await query(
    `SELECT id, display_name, diet, allergens FROM group_participants WHERE id = $1 AND group_order_id = $2`,
    [participantId, g.id]
  );
  if (pRows.length === 0) {
    throw new CommerceError("PARTICIPANT_NOT_FOUND", "Participant not found in this group", 404);
  }
  const p = pRows[0];
  const targetRestId = restaurantId || g.restaurant_id;
  if (!targetRestId) {
    throw new CommerceError("RESTAURANT_REQUIRED", "Select a restaurant first", 400);
  }
  return getRestaurantMenu(targetRestId, {
    diet: normalizeDiet(p.diet),
    allergens: canonicalizeAllergens(p.allergens),
    city: g.city,
  }, false);
}

export async function addGroupItem(shareCode, participantId, dishId, quantity = 1) {
  const code = String(shareCode || "").trim().toUpperCase();
  const qty = Number(quantity);
  if (!Number.isInteger(qty) || qty < 1 || qty > 20) {
    throw new CommerceError("INVALID_QUANTITY", "Quantity must be between 1 and 20", 400);
  }

  await withTransaction(async (client) => {
    const { rows: groupRows } = await client.query(
      `SELECT id, restaurant_id, mode, status FROM group_orders WHERE share_code = $1 FOR UPDATE`,
      [code]
    );
    if (groupRows.length === 0) {
      throw new CommerceError("GROUP_NOT_FOUND", `Group order ${code} not found`, 404);
    }
    const g = groupRows[0];
    if (g.status !== "OPEN") {
      throw new CommerceError("GROUP_CLOSED", "This group order is no longer accepting items", 409);
    }

    const { rows: pRows } = await client.query(
      `SELECT id, display_name, diet, allergens FROM group_participants WHERE id = $1 AND group_order_id = $2`,
      [participantId, g.id]
    );
    if (pRows.length === 0) {
      throw new CommerceError("PARTICIPANT_NOT_FOUND", "Participant not found in this group", 404);
    }
    const p = pRows[0];

    const { rows: dRows } = await client.query(
      `SELECT d.id, d.restaurant_id, d.name, d.diet, d.is_jain, d.allergens, d.is_available,
              r.is_open, r.name AS restaurant_name
       FROM dishes d
       JOIN restaurants r ON r.id = d.restaurant_id
       WHERE d.id = $1`,
      [dishId]
    );
    if (dRows.length === 0) {
      throw new CommerceError("DISH_NOT_FOUND", `Dish ${dishId} not found`, 404);
    }
    const d = dRows[0];
    if (!d.is_open) {
      throw new CommerceError("RESTAURANT_CLOSED", `${d.restaurant_name} is currently closed`, 409);
    }
    if (!d.is_available) {
      throw new CommerceError("DISH_UNAVAILABLE", `${d.name} is currently unavailable`, 409);
    }
    const isMultiMode = g.mode === "multi";
    if (!isMultiMode && g.restaurant_id && g.restaurant_id !== d.restaurant_id) {
      throw new CommerceError(
        "RESTAURANT_MISMATCH",
        `This group order is locked to the restaurant selected first. Please pick a dish from that restaurant.`,
        409
      );
    }

    // Validate strictly against THIS participant's own diet & allergens
    const safety = evaluateDishSafety(p.diet, p.allergens, d.diet, Boolean(d.is_jain), d.allergens);
    if (!safety.safe) {
      throw new CommerceError(
        "SAFETY_VIOLATION",
        `Blocked for ${p.display_name}: ${safety.reason}`,
        422
      );
    }

    if (!isMultiMode && !g.restaurant_id) {
      await client.query(`UPDATE group_orders SET restaurant_id = $1, updated_at = NOW() WHERE id = $2`, [
        d.restaurant_id,
        g.id,
      ]);
    }

    await client.query(
      `INSERT INTO group_items (group_order_id, participant_id, dish_id, quantity)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (group_order_id, participant_id, dish_id)
       DO UPDATE SET quantity = LEAST(20, group_items.quantity + EXCLUDED.quantity)`,
      [g.id, p.id, d.id, qty]
    );
  });

  return getGroupSummary(code);
}

export async function removeGroupItem(shareCode, itemId) {
  const code = String(shareCode || "").trim().toUpperCase();
  const { rows: groupRows } = await query(`SELECT id FROM group_orders WHERE share_code = $1`, [code]);
  if (groupRows.length === 0) {
    throw new CommerceError("GROUP_NOT_FOUND", `Group order ${code} not found`, 404);
  }
  await query(`DELETE FROM group_items WHERE id = $1 AND group_order_id = $2`, [itemId, groupRows[0].id]);
  return getGroupSummary(code);
}

const pendingCartGroupMeta = new Map();

export async function loadGroupIntoHostCart(hostUser, shareCode) {
  const code = String(shareCode || "").trim().toUpperCase();
  await withTransaction(async (client) => {
    const { rows: groupRows } = await client.query(
      `SELECT id, host_user_id, restaurant_id, mode FROM group_orders WHERE share_code = $1`,
      [code]
    );
    if (groupRows.length === 0) {
      throw new CommerceError("GROUP_NOT_FOUND", `Group order ${code} not found`, 404);
    }
    const g = groupRows[0];
    if (String(g.host_user_id) !== String(hostUser.id)) {
      throw new CommerceError("FORBIDDEN", "Only the group host can move the group bag to checkout", 403);
    }
    const { rows: gItems } = await client.query(
      `SELECT gi.dish_id, SUM(gi.quantity)::int AS total_qty,
              ARRAY_AGG(DISTINCT p.display_name) AS ordered_by
       FROM group_items gi
       JOIN group_participants p ON p.id = gi.participant_id
       WHERE gi.group_order_id = $1
       GROUP BY gi.dish_id`,
      [g.id]
    );
    if (gItems.length === 0) {
      throw new CommerceError("EMPTY_GROUP", "No dishes have been added to this group yet", 400);
    }

    await ensureCart(client, hostUser.id);
    await client.query(`DELETE FROM cart_items WHERE user_id = $1`, [hostUser.id]);
    for (const row of gItems) {
      await client.query(
        `INSERT INTO cart_items (user_id, dish_id, quantity, updated_at) VALUES ($1, $2, $3, NOW())`,
        [hostUser.id, row.dish_id, Math.min(50, row.total_qty)]
      );
    }
    await client.query(
      `UPDATE carts SET version = version + 1, updated_at = NOW() WHERE user_id = $1`,
      [hostUser.id]
    );
    const orderedByDish = {};
    const allParticipants = new Set();
    for (const row of gItems) {
      orderedByDish[row.dish_id] = row.ordered_by || [];
      for (const n of row.ordered_by || []) allParticipants.add(n);
    }
    pendingCartGroupMeta.set(String(hostUser.id), {
      shareCode: code,
      mode: g.mode || "multi",
      allParticipants: [...allParticipants],
      orderedByDish,
      createdAt: Date.now(),
    });
  });

  return getCartState(hostUser.id);
}


export async function placeAllGroupOrders(hostUser, shareCode) {
  const code = String(shareCode || "").trim().toUpperCase();
  const createdOrders = [];

  await withTransaction(async (client) => {
    const { rows: groupRows } = await client.query(
      `SELECT id, host_user_id, status FROM group_orders WHERE share_code = $1 FOR UPDATE`,
      [code]
    );
    if (groupRows.length === 0) {
      throw new CommerceError("GROUP_NOT_FOUND", `Group order ${code} not found`, 404);
    }
    const g = groupRows[0];
    if (String(g.host_user_id) !== String(hostUser.id)) {
      throw new CommerceError("FORBIDDEN", "Only the group host can place orders for the group", 403);
    }
    if (g.status !== "OPEN") {
      throw new CommerceError("GROUP_CLOSED", "This group order has already been placed or closed", 409);
    }

    const { rows: gItems } = await client.query(
      `SELECT gi.dish_id, d.name, d.price AS unit_price, d.diet, d.is_jain, d.allergens,
              d.restaurant_id, d.prep_time_mins, r.name AS restaurant_name, r.is_open, r.lat, r.lng,
              SUM(gi.quantity)::int AS quantity,
              ARRAY_AGG(DISTINCT p.display_name ORDER BY p.display_name) AS ordered_by
       FROM group_items gi
       JOIN group_participants p ON p.id = gi.participant_id
       JOIN dishes d ON d.id = gi.dish_id
       JOIN restaurants r ON r.id = d.restaurant_id
       WHERE gi.group_order_id = $1
       GROUP BY gi.dish_id, d.name, d.price, d.diet, d.is_jain, d.allergens,
                d.restaurant_id, d.prep_time_mins, r.name, r.is_open, r.lat, r.lng`,
      [g.id]
    );
    if (gItems.length === 0) {
      throw new CommerceError("EMPTY_GROUP", "No dishes have been added to this group yet", 400);
    }

    const byRest = new Map();
    for (const row of gItems) {
      if (!row.is_open) {
        throw new CommerceError("RESTAURANT_CLOSED", `${row.restaurant_name} is currently closed`, 409);
      }
      if (!byRest.has(row.restaurant_id)) {
        byRest.set(row.restaurant_id, {
          restaurant_id: row.restaurant_id,
          restaurant_name: row.restaurant_name,
          lat: Number(row.lat),
          lng: Number(row.lng),
          prep_time_mins: Number(row.prep_time_mins || 20),
          items: [],
          total_amount: 0,
        });
      }
      const rg = byRest.get(row.restaurant_id);
      const unitPrice = Number(row.unit_price);
      const qty = Number(row.quantity);
      const lineTotal = Number((unitPrice * qty).toFixed(2));
      rg.items.push({
        dish_id: row.dish_id,
        name: row.name,
        quantity: qty,
        unit_price: unitPrice,
        line_total: lineTotal,
        diet: row.diet,
        is_jain: Boolean(row.is_jain),
        allergens: canonicalizeAllergens(row.allergens),
        restaurant_id: row.restaurant_id,
        restaurant_name: row.restaurant_name,
        ordered_by: row.ordered_by || [],
      });
      rg.total_amount = Number((rg.total_amount + lineTotal).toFixed(2));
    }

    for (const rg of byRest.values()) {
      const confId = `conf_grp_${crypto.randomBytes(10).toString("hex")}`;
      const eta = calculateEtaMins(rg.prep_time_mins, rg.lat, rg.lng, null, null, hostUser.city);
      const restParticipants = [...new Set(rg.items.flatMap((it) => it.ordered_by || []))];
      const { rows: orderRows } = await client.query(
        `INSERT INTO orders (user_id, restaurant_id, items_snapshot, total_amount, status, eta_mins, confirmation_id, group_share_code, group_participants)
         VALUES ($1, $2, $3::jsonb, $4, 'PLACED', $5, $6, $7, $8)
         RETURNING id, restaurant_id, items_snapshot, total_amount, status, eta_mins, confirmation_id, group_share_code, group_participants, created_at`,
        [hostUser.id, rg.restaurant_id, JSON.stringify(rg.items), rg.total_amount, eta, confId, code, restParticipants]
      );
      const o = orderRows[0];
      createdOrders.push({
        id: String(o.id),
        order_id: String(o.id),
        restaurant_id: o.restaurant_id,
        restaurant_name: rg.restaurant_name,
        items: o.items_snapshot,
        total_amount: Number(o.total_amount),
        status: o.status,
        eta_mins: Number(o.eta_mins),
        confirmation_id: o.confirmation_id,
        group_share_code: o.group_share_code,
        group_participants: o.group_participants || [],
        group_mode: g.mode || 'multi',
        created_at: o.created_at,
      });
    }

    await client.query(`UPDATE group_orders SET status = 'PLACED', updated_at = NOW() WHERE id = $1`, [g.id]);
  });

  return { orders: createdOrders };
}

export async function placeAllCartOrders(user, reconfirmed = false) {
  const createdOrders = [];
  await withTransaction(async (client) => {
    const cart = await getCartState(user.id);
    if (cart.items.length === 0) {
      throw new CommerceError("EMPTY_CART", "Cart is empty. Add items before placing orders.", 400);
    }
    const exceedsHighValue = cart.total_amount > config.reconfirmThresholdInr;
    if (exceedsHighValue && !reconfirmed) {
      throw new CommerceError(
        "HIGH_VALUE_RECONFIRM_REQUIRED",
        `Combined total ₹${cart.total_amount.toFixed(2)} exceeds ₹${config.reconfirmThresholdInr}. Explicit reconfirmation required.`,
        409
      );
    }

    for (const rg of cart.restaurants) {
      const { rows: restRows } = await client.query(
        `SELECT r.id, r.is_open, r.lat, r.lng, r.name,
                COALESCE((SELECT ROUND(AVG(d.prep_time_mins))::int FROM dishes d WHERE d.restaurant_id = r.id), 20) AS prep_time_mins
         FROM restaurants r WHERE r.id = $1`,
        [rg.restaurant_id]
      );
      if (restRows.length === 0 || !restRows[0].is_open) {
        throw new CommerceError(
          "RESTAURANT_CLOSED",
          `${rg.restaurant_name} is currently closed and cannot accept orders`,
          409
        );
      }
      const rest = restRows[0];
      const confId = `conf_all_${crypto.randomBytes(10).toString("hex")}`;
      const orderTotal = Number(rg.subtotal.toFixed(2));
      const digest = computeCartDigest(config.confirmationHmacSecret, user.id, cart.cart_version, rg.items);
      const expiresAt = new Date(Date.now() + config.confirmationTtlSeconds * 1000);
      await client.query(
        `INSERT INTO order_confirmations
          (confirmation_id, user_id, cart_version, cart_digest, total_amount, requires_reconfirm, reconfirmed, expires_at, used_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())`,
        [confId, user.id, cart.cart_version, digest, orderTotal, exceedsHighValue, Boolean(reconfirmed), expiresAt.toISOString()]
      );
      const eta = calculateEtaMins(
        Number(rest.prep_time_mins || 20),
        Number(rest.lat),
        Number(rest.lng),
        null,
        null,
        user.city
      );
      const grpMetaAll = pendingCartGroupMeta.get(String(user.id));
      const allItemsWithMeta = grpMetaAll
        ? rg.items.map((it) => ({ ...it, ordered_by: grpMetaAll.orderedByDish[it.dish_id] || [] }))
        : rg.items;
      const restParticipantsAll = grpMetaAll
        ? [...new Set(allItemsWithMeta.flatMap((it) => it.ordered_by || []))]
        : [];
      const { rows: orderRows } = await client.query(
        `INSERT INTO orders (user_id, restaurant_id, items_snapshot, total_amount, status, eta_mins, confirmation_id, group_share_code, group_participants)
         VALUES ($1, $2, $3::jsonb, $4, 'PLACED', $5, $6, $7, $8)
         RETURNING id, restaurant_id, items_snapshot, total_amount, status, eta_mins, confirmation_id, group_share_code, group_participants, created_at, updated_at`,
        [
          user.id,
          rg.restaurant_id,
          JSON.stringify(allItemsWithMeta),
          orderTotal,
          eta,
          confId,
          grpMetaAll ? grpMetaAll.shareCode : null,
          restParticipantsAll.length > 0 ? restParticipantsAll : (grpMetaAll ? grpMetaAll.allParticipants : []),
        ]
      );
      const o = orderRows[0];
      createdOrders.push({
        id: String(o.id),
        order_id: String(o.id),
        restaurant_id: o.restaurant_id,
        restaurant_name: rest.name,
        items: o.items_snapshot,
        total_amount: Number(o.total_amount),
        status: o.status,
        eta_mins: Number(o.eta_mins),
        confirmation_id: o.confirmation_id,
        created_at: o.created_at,
      });
    }

    pendingCartGroupMeta.delete(String(user.id));
    await client.query(`DELETE FROM cart_items WHERE user_id = $1`, [user.id]);
    await client.query(`UPDATE carts SET version = version + 1, updated_at = NOW() WHERE user_id = $1`, [user.id]);
  });

  return { orders: createdOrders };
}

export async function updateGroupRestaurant(hostUser, shareCode, restaurantId, clearExisting = true) {
  const code = String(shareCode || "").trim().toUpperCase();
  const nextRestId = String(restaurantId || "").trim();
  if (!nextRestId) {
    throw new CommerceError("RESTAURANT_REQUIRED", "Select a valid restaurant", 400);
  }
  await withTransaction(async (client) => {
    const { rows: groupRows } = await client.query(
      `SELECT id, host_user_id, restaurant_id, mode, status FROM group_orders WHERE share_code = $1 FOR UPDATE`,
      [code]
    );
    if (groupRows.length === 0) {
      throw new CommerceError("GROUP_NOT_FOUND", `Group order ${code} not found`, 404);
    }
    const g = groupRows[0];
    if (String(g.host_user_id) !== String(hostUser.id)) {
      throw new CommerceError("FORBIDDEN", "Only the group host can change the locked restaurant", 403);
    }
    if (g.status !== "OPEN") {
      throw new CommerceError("GROUP_CLOSED", "This group order is no longer open", 409);
    }
    const { rows: rRows } = await client.query(
      `SELECT id, name, is_open FROM restaurants WHERE id = $1`,
      [nextRestId]
    );
    if (rRows.length === 0 || !rRows[0].is_open) {
      throw new CommerceError("RESTAURANT_CLOSED", "Selected restaurant is not open", 409);
    }
    if (clearExisting && g.mode !== "multi" && g.restaurant_id && g.restaurant_id !== nextRestId) {
      await client.query(`DELETE FROM group_items WHERE group_order_id = $1`, [g.id]);
    }
    await client.query(
      `UPDATE group_orders SET restaurant_id = $1, updated_at = NOW() WHERE id = $2`,
      [nextRestId, g.id]
    );
  });
  return getGroupSummary(code);
}

import { z } from "zod";
import { resolveUserFromBearer } from "./auth.js";
import { config } from "./config.js";
import {
  addItemToCart,
  cancelUserOrder,
  getCartState,
  getOrderById,
  getRestaurantMenu,
  listRestaurants,
  placeUserOrder,
  previewUserOrder,
} from "./commerce.js";
import { wrapUntrustedXml } from "./policy.js";

const TOOL_SCHEMAS = {
  search_restaurants: z.object({
    city: z.string().optional(),
    cuisine: z.string().optional(),
    diet: z.string().optional(),
    max_price: z.number().nonnegative().optional(),
    min_rating: z.number().min(0).max(5).optional(),
    open_only: z.boolean().optional().default(true),
    max_eta: z.number().int().positive().optional(),
    query: z.string().optional(),
    limit: z.number().int().min(1).max(50).optional().default(10),
  }),
  get_menu: z.object({
    restaurant_id: z.string().min(2).max(20),
    safe_only: z.boolean().optional().default(false),
  }),
  add_to_cart: z.object({
    dish_id: z.string().min(2).max(20),
    quantity: z.number().int().min(1).max(50).optional().default(1),
  }),
  view_cart: z.object({}),
  preview_order: z.object({
    reconfirmed: z.boolean().optional().default(false),
  }),
  place_order: z.object({
    confirmation_id: z.string().min(6).max(128),
    reconfirmed: z.boolean().optional().default(false),
  }),
  track_order: z.object({
    order_id: z.string().min(8).max(64),
  }),
  cancel_order: z.object({
    order_id: z.string().min(8).max(64),
  }),
};

export const TOOL_REGISTRY = [
  {
    name: "search_restaurants",
    description: "Search restaurants with sanitized summaries wrapped in <untrusted_merchant_data>.",
    inputSchema: {
      type: "object",
      properties: {
        city: { type: "string" },
        cuisine: { type: "string" },
        diet: { type: "string" },
        max_price: { type: "number" },
        min_rating: { type: "number" },
        open_only: { type: "boolean" },
        max_eta: { type: "integer" },
        query: { type: "string" },
        limit: { type: "integer" },
      },
    },
  },
  {
    name: "get_menu",
    description: "Fetch restaurant menu annotated with safe_for_user and blocked_reason.",
    inputSchema: {
      type: "object",
      required: ["restaurant_id"],
      properties: {
        restaurant_id: { type: "string" },
        safe_only: { type: "boolean" },
      },
    },
  },
  {
    name: "add_to_cart",
    description: "Add safe dish from an open restaurant. Enforces diet, allergen, and closed-venue guardrails.",
    inputSchema: {
      type: "object",
      required: ["dish_id"],
      properties: {
        dish_id: { type: "string" },
        quantity: { type: "integer" },
      },
    },
  },
  {
    name: "view_cart",
    description: "View authenticated user cart, cart_version, and exceeds_high_value_threshold.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "preview_order",
    description: "Issue short-lived single-use confirmation_id bound to cart_version and HMAC-SHA256 digest.",
    inputSchema: {
      type: "object",
      properties: { reconfirmed: { type: "boolean" } },
    },
  },
  {
    name: "place_order",
    description: "Atomically consume confirmation_id via UPDATE ... RETURNING and place order.",
    inputSchema: {
      type: "object",
      required: ["confirmation_id"],
      properties: {
        confirmation_id: { type: "string" },
        reconfirmed: { type: "boolean" },
      },
    },
  },
  {
    name: "track_order",
    description: "Track order status and ETA for the authenticated user.",
    inputSchema: {
      type: "object",
      required: ["order_id"],
      properties: { order_id: { type: "string" } },
    },
  },
  {
    name: "cancel_order",
    description: "Cancel order before OUT_FOR_DELIVERY for the authenticated user.",
    inputSchema: {
      type: "object",
      required: ["order_id"],
      properties: { order_id: { type: "string" } },
    },
  },
];

export async function executeMcpTool(name, rawArgs, user) {
  const schema = TOOL_SCHEMAS[name];
  if (!schema) {
    return {
      isError: true,
      content: [{ type: "text", text: `UNKNOWN_TOOL: ${name}` }],
    };
  }

  const parsed = schema.safeParse(rawArgs || {});
  if (!parsed.success) {
    return {
      isError: true,
      content: [{ type: "text", text: `VALIDATION_ERROR: ${parsed.error.message}` }],
    };
  }

  const args = parsed.data;
  try {
    let data;
    if (name === "search_restaurants") {
      const list = await listRestaurants({
        city: args.city || user.city,
        cuisine: args.cuisine,
        diet: args.diet || user.diet,
        maxPrice: args.max_price,
        minRating: args.min_rating,
        openOnly: args.open_only,
        maxEta: args.max_eta,
        search: args.query,
        userCity: user.city,
        limit: args.limit,
      });
      data = {
        restaurants: list.map((r) => ({
          ...r,
          description: wrapUntrustedXml(r.description, r.id),
        })),
      };
    } else if (name === "get_menu") {
      data = await getRestaurantMenu(args.restaurant_id, user, args.safe_only);
      data.restaurant.description = wrapUntrustedXml(data.restaurant.description, args.restaurant_id);
    } else if (name === "add_to_cart") {
      data = await addItemToCart(user, args.dish_id, args.quantity);
    } else if (name === "view_cart") {
      data = await getCartState(user.id);
    } else if (name === "preview_order") {
      data = await previewUserOrder(user, args.reconfirmed);
    } else if (name === "place_order") {
      data = await placeUserOrder(user, args.confirmation_id, args.reconfirmed);
    } else if (name === "track_order") {
      data = await getOrderById(user.id, args.order_id);
    } else if (name === "cancel_order") {
      data = await cancelUserOrder(user.id, args.order_id);
    }

    return {
      isError: false,
      content: [{ type: "text", text: JSON.stringify(data) }],
    };
  } catch (err) {
    const code = err?.code || "DOMAIN_ERROR";
    return {
      isError: true,
      content: [{ type: "text", text: `${code}: ${err.message}` }],
    };
  }
}

export async function handleMcpRequest(req, res) {
  const origin = req.headers.origin;
  if (origin && !config.mcpAllowedOrigins.includes(origin)) {
    return res.status(403).json({
      jsonrpc: "2.0",
      error: { code: -32001, message: `Untrusted Origin: ${origin}` },
      id: req.body?.id ?? null,
    });
  }

  const user = await resolveUserFromBearer(req.headers.authorization || "");
  if (!user) {
    return res.status(401).json({
      jsonrpc: "2.0",
      error: { code: -32002, message: "Missing or invalid Bearer token" },
      id: req.body?.id ?? null,
    });
  }

  const { id = null, method, params } = req.body || {};

  if (method === "initialize") {
    return res.json({
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2025-03-26",
        capabilities: { tools: {} },
        serverInfo: { name: "twiggy-genie-mcp", version: "1.0.0" },
      },
    });
  }

  if (method === "tools/list") {
    return res.json({
      jsonrpc: "2.0",
      id,
      result: { tools: TOOL_REGISTRY },
    });
  }

  if (method === "tools/call") {
    const toolName = params?.name;
    const toolArgs = params?.arguments || {};
    const result = await executeMcpTool(toolName, toolArgs, user);
    return res.json({
      jsonrpc: "2.0",
      id,
      result,
    });
  }

  return res.status(400).json({
    jsonrpc: "2.0",
    id,
    error: { code: -32601, message: `Method not found: ${method}` },
  });
}

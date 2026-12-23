export type Diet = 'veg' | 'jain' | 'eggetarian' | 'nonveg';

export interface UserProfile {
  id: string;
  email: string | null;
  name: string;
  address: string;
  city: string;
  diet: Diet;
  allergens: string[];
  budget: number;
  is_eval_user: boolean;
}

export interface Restaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  rating: number;
  is_open: boolean;
  open_hours: string;
  price_band: number;
  safe_summary: string;
  injection_detected: boolean;
  eta_mins: number;
  min_dish_price: number | null;
}

export interface Dish {
  id: string;
  restaurant_id: string;
  name: string;
  price: number;
  diet: Diet;
  is_jain: boolean;
  spice_level: number;
  allergens: string[];
  prep_time_mins: number;
  rating: number;
  safe_for_user: boolean;
  blocked_reason: string | null;
}

export interface CartState {
  version: number;
  restaurant: { id: string; name: string; city: string; is_open: boolean; eta_mins: number } | null;
  items: { dish_id: string; dish_name: string; quantity: number; unit_price: number; line_total: number }[];
  item_count: number;
  subtotal: number;
  requires_reconfirm: boolean;
}

export interface OrderPreview {
  confirmation_id: string;
  expires_at: string;
  cart_version: number;
  total_amount: number;
  eta_mins: number;
  requires_reconfirm: boolean;
  restaurant: { id: string; name: string };
}

export interface TraceEvent {
  tool: string;
  is_error?: boolean;
  latency_ms: number;
  note?: string;
}

export interface GroupSummary {
  share_code: string;
  city: string;
  status: string;
  effective_diet: Diet;
  union_allergens: string[];
  participants: { id: string; display_name: string; diet: Diet; allergens: string[] }[];
}

const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined) || 'http://127.0.0.1:8000';

export function authHeaders(token: string): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export async function createEvalSession(payload: {
  diet: Diet;
  allergens: string[];
  city: string;
  budget: number;
}): Promise<string> {
  const res = await fetch(`${API_BASE}/api/eval/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('Failed to create eval session');
  const data = await res.json();
  return data.token as string;
}

export async function fetchMe(token: string): Promise<UserProfile> {
  const res = await fetch(`${API_BASE}/api/auth/me`, { headers: authHeaders(token) });
  if (!res.ok) throw new Error('Unauthorized');
  return res.json();
}

export async function fetchRestaurants(token: string, city: string): Promise<Restaurant[]> {
  const res = await fetch(
    `${API_BASE}/api/restaurants?city=${encodeURIComponent(city)}&limit=24`,
    { headers: authHeaders(token) }
  );
  if (!res.ok) throw new Error('Failed to load restaurants');
  const data = await res.json();
  return data.restaurants;
}

export async function fetchMenu(token: string, restaurantId: string): Promise<{ restaurant: Restaurant; items: Dish[] }> {
  const res = await fetch(`${API_BASE}/api/restaurants/${encodeURIComponent(restaurantId)}/menu`, {
    headers: authHeaders(token),
  });
  if (!res.ok) throw new Error('Failed to load menu');
  return res.json();
}

export async function fetchCart(token: string): Promise<CartState> {
  const res = await fetch(`${API_BASE}/api/cart`, { headers: authHeaders(token) });
  if (!res.ok) throw new Error('Failed to fetch cart');
  return res.json();
}

export async function addToCart(token: string, dishId: string, quantity = 1): Promise<CartState> {
  const res = await fetch(`${API_BASE}/api/cart/items`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ dish_id: dishId, quantity }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body?.detail?.message || 'Unable to add item');
  return body;
}

export async function clearCartApi(token: string): Promise<CartState> {
  const res = await fetch(`${API_BASE}/api/cart`, { method: 'DELETE', headers: authHeaders(token) });
  return res.json();
}

export async function previewOrderApi(token: string): Promise<OrderPreview> {
  const res = await fetch(`${API_BASE}/api/orders/preview`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ reconfirmed: false }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body?.detail?.message || 'Preview failed');
  return body;
}

export async function placeOrderApi(token: string, confirmationId: string, reconfirmed: boolean) {
  const res = await fetch(`${API_BASE}/api/orders`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ confirmation_id: confirmationId, reconfirmed }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body?.detail?.message || 'Place order failed');
  return body;
}

export async function fetchSuggestion(token: string, weather = 'clear') {
  const res = await fetch(`${API_BASE}/api/suggestions?weather=${encodeURIComponent(weather)}`, {
    headers: authHeaders(token),
  });
  return res.json();
}

export async function createGroupApi(token: string, city: string, restaurantId?: string): Promise<GroupSummary> {
  const res = await fetch(`${API_BASE}/api/groups`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ city, restaurant_id: restaurantId }),
  });
  if (!res.ok) throw new Error('Failed to create group');
  return res.json();
}

export async function fetchGroupApi(shareCode: string): Promise<GroupSummary> {
  const res = await fetch(`${API_BASE}/api/groups/${encodeURIComponent(shareCode)}`);
  if (!res.ok) throw new Error('Group not found');
  return res.json();
}

export async function joinGroupApi(shareCode: string, payload: { display_name: string; diet: Diet; allergens: string[] }): Promise<GroupSummary> {
  const res = await fetch(`${API_BASE}/api/groups/${encodeURIComponent(shareCode)}/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('Failed to join group');
  return res.json();
}

export { API_BASE };

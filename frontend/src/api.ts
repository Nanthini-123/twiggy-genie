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

export interface CartRestaurantGroup {
  restaurant_id: string;
  restaurant_name: string;
  restaurant_city?: string;
  items: { dish_id: string; name?: string; dish_name?: string; quantity: number; unit_price: number; line_total: number; restaurant_id?: string; restaurant_name?: string }[];
  subtotal: number;
}

export interface CartState {
  version: number;
  restaurant: { id: string; name: string; city: string; is_open: boolean; eta_mins: number } | null;
  items: { dish_id: string; dish_name: string; quantity: number; unit_price: number; line_total: number; restaurant_id?: string; restaurant_name?: string }[];
  restaurants?: CartRestaurantGroup[];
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
  name: string;
  tool?: string;
  args?: Record<string, unknown>;
  status?: string;
  is_error?: boolean;
  latency_ms: number;
  note?: string;
}

export interface SuggestedDish {
  dish_id: string;
  name: string;
  restaurant_id: string;
  restaurant_name: string;
  cuisine: string;
  price: number;
  diet: Diet;
  is_jain: boolean;
  rating: number;
  prep_time_mins: number;
}

export interface SuggestionPayload {
  current_time_iso?: string;
  weather: { city: string; condition: string; temperature_c: number | null; source: string };
  suggestion: { slot: string; headline: string; prompt: string };
  criteria?: {
    city: string;
    slot: string;
    weather: string;
    temperature_c: number | null;
    diet: string;
    allergens: string[];
    cuisines: string[];
    keywords: string[];
    how_selected: string;
  };
  dishes?: SuggestedDish[];
  restaurants?: Array<{ id: string; name: string; cuisine: string; rating: number; is_open: boolean; price_band: number }>;
  chips: string[];
  memory: { order_count: number; is_suggested?: boolean;
    label?: string; favorite_restaurant: string | null; favorite_dish?: string | null; summary: string };
}

export interface GroupItem {
  id: string;
  participant_id: string;
  participant_name: string;
  participant_diet: Diet;
  dish_id: string;
  dish_name: string;
  dish_diet: Diet;
  is_jain: boolean;
  unit_price: number;
  quantity: number;
  line_total: number;
  restaurant_id: string;
  restaurant_name: string;
}

export interface GroupSummary {
  share_code: string;
  host_user_id?: string;
  restaurant_id?: string | null;
  restaurant_name?: string | null;
  city: string;
  mode?: 'single' | 'multi';
  status: string;
  effective_diet: Diet;
  union_allergens: string[];
  participants: { id: string; display_name: string; diet: Diet; allergens: string[] }[];
  items?: GroupItem[];
  restaurants?: { restaurant_id: string; restaurant_name: string; items: GroupItem[]; subtotal: number }[];
  group_total?: number;
}

export const API_BASE =
  (import.meta.env.VITE_API_BASE as string | undefined) ||
  (typeof window !== 'undefined' &&
  window.location.hostname !== 'localhost' &&
  window.location.hostname !== '127.0.0.1'
    ? ''
    : 'http://127.0.0.1:3001');

export function authHeaders(token: string): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

async function parseError(res: Response, fallback: string): Promise<string> {
  try {
    const body = await res.json();
    return body?.message || body?.detail?.message || body?.error || fallback;
  } catch {
    return fallback;
  }
}

export async function signupApi(payload: {
  name: string;
  email: string;
  password: string;
  address: string;
  city: string;
  diet: Diet;
  allergens: string[];
  budget: number;
}): Promise<{ token: string; user: UserProfile }> {
  const res = await fetch(`${API_BASE}/api/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not create account'));
  return res.json();
}

export async function loginApi(payload: {
  email: string;
  password: string;
}): Promise<{ token: string; user: UserProfile }> {
  const res = await fetch(`${API_BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Invalid email or password'));
  return res.json();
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
  if (!res.ok) throw new Error(await parseError(res, 'Failed to create session'));
  const data = await res.json();
  return data.token as string;
}

export async function fetchMe(token: string): Promise<UserProfile> {
  const res = await fetch(`${API_BASE}/api/auth/me`, { headers: authHeaders(token) });
  if (!res.ok) throw new Error('Unauthorized');
  return res.json();
}

export async function updateProfileApi(
  token: string,
  payload: Partial<Pick<UserProfile, 'address' | 'city' | 'diet' | 'allergens' | 'budget' | 'name'>>
): Promise<UserProfile> {
  const res = await fetch(`${API_BASE}/api/auth/profile`, {
    method: 'PATCH',
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Failed to update profile'));
  return res.json();
}

export async function fetchRestaurants(token: string, city: string): Promise<Restaurant[]> {
  const res = await fetch(
    `${API_BASE}/api/restaurants?city=${encodeURIComponent(city)}&limit=30`,
    { headers: authHeaders(token) }
  );
  if (!res.ok) throw new Error(await parseError(res, 'Failed to load restaurants'));
  const data = await res.json();
  return data.restaurants || [];
}

export async function fetchMenu(
  token: string,
  restaurantId: string
): Promise<{ restaurant: Restaurant; items: Dish[] }> {
  const res = await fetch(`${API_BASE}/api/restaurants/${encodeURIComponent(restaurantId)}/menu`, {
    headers: authHeaders(token),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Failed to load menu'));
  return res.json();
}

export async function fetchCart(token: string): Promise<CartState> {
  const res = await fetch(`${API_BASE}/api/cart`, { headers: authHeaders(token) });
  if (!res.ok) throw new Error(await parseError(res, 'Failed to fetch cart'));
  return res.json();
}

export async function addToCart(token: string, dishId: string, quantity = 1): Promise<CartState> {
  const res = await fetch(`${API_BASE}/api/cart/items`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ dish_id: dishId, quantity }),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Unable to add item'));
  return res.json();
}


export async function setCartQtyApi(token: string, dishId: string, quantity: number): Promise<CartState> {
  const res = await fetch(`${API_BASE}/api/cart/items/${encodeURIComponent(dishId)}`, {
    method: 'PATCH',
    headers: authHeaders(token),
    body: JSON.stringify({ quantity }),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Unable to update quantity'));
  return res.json();
}

export async function clearCartApi(token: string): Promise<CartState> {
  const res = await fetch(`${API_BASE}/api/cart`, { method: 'DELETE', headers: authHeaders(token) });
  return res.json();
}

export async function previewOrderApi(token: string, restaurantId?: string | null, reconfirmed = false): Promise<OrderPreview> {
  const res = await fetch(`${API_BASE}/api/orders/preview`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({
      reconfirmed,
      ...(restaurantId ? { restaurant_id: restaurantId } : {}),
    }),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Preview failed'));
  return res.json();
}

export async function placeAllCartOrdersApi(token: string, reconfirmed: boolean) {
  const res = await fetch(`${API_BASE}/api/orders/place-all`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ reconfirmed }),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not place all orders'));
  return res.json();
}

export async function placeOrderApi(token: string, confirmationId: string, reconfirmed: boolean) {
  const res = await fetch(`${API_BASE}/api/orders`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ confirmation_id: confirmationId, reconfirmed }),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Place order failed'));
  return res.json();
}

export async function fetchSuggestion(token: string, city?: string, forceRefresh = false): Promise<SuggestionPayload> {
  const params = new URLSearchParams();
  if (city) params.set('city', city);
  if (forceRefresh) {
    params.set('refresh', '1');
    params.set('_t', String(Date.now()));
  }
  const q = params.toString() ? `?${params.toString()}` : '';
  const res = await fetch(`${API_BASE}/api/suggestions${q}`, { headers: authHeaders(token) });
  if (!res.ok) throw new Error('Suggestions unavailable');
  return res.json();
}

export async function createGroupApi(
  token: string,
  city: string,
  restaurantId?: string,
  mode: 'single' | 'multi' = 'single'
): Promise<GroupSummary> {
  const res = await fetch(`${API_BASE}/api/groups`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ city, restaurant_id: mode === 'single' ? restaurantId : undefined, mode }),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Failed to create group'));
  return res.json();
}

export async function placeAllGroupOrdersApi(
  token: string,
  shareCode: string
): Promise<{ orders: OrderRecord[] }> {
  const res = await fetch(`${API_BASE}/api/groups/${encodeURIComponent(shareCode)}/place-all`, {
    method: 'POST',
    headers: authHeaders(token),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Failed to place group orders'));
  return res.json();
}

export async function fetchGroupApi(shareCode: string): Promise<GroupSummary> {
  const res = await fetch(`${API_BASE}/api/groups/${encodeURIComponent(shareCode)}`);
  if (!res.ok) throw new Error(await parseError(res, 'Group not found'));
  return res.json();
}

export async function joinGroupApi(
  shareCode: string,
  payload: { display_name: string; diet: Diet; allergens: string[] }
): Promise<GroupSummary> {
  const res = await fetch(`${API_BASE}/api/groups/${encodeURIComponent(shareCode)}/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Failed to join group'));
  return res.json();
}

export interface OrderRecord {
  id: string;
  restaurant_id: string;
  restaurant_name: string;
  items_snapshot: { dish_id?: string; name?: string; dish_name?: string; quantity: number; unit_price?: number; line_total?: number }[];
  total_amount: number | string;
  status: string;
  eta_mins: number;
  confirmation_id: string;
  group_share_code?: string | null;
  group_participants?: string[];
  group_mode?: 'single' | 'multi' | null;
  created_at: string;
}

export async function fetchOrdersApi(token: string): Promise<OrderRecord[]> {
  const res = await fetch(`${API_BASE}/api/orders`, { headers: authHeaders(token) });
  if (!res.ok) throw new Error(await parseError(res, 'Failed to fetch orders'));
  const data = await res.json();
  return data.orders || [];
}

export async function cancelOrderApi(token: string, orderId: string): Promise<OrderRecord> {
  const res = await fetch(`${API_BASE}/api/orders/${encodeURIComponent(orderId)}/cancel`, {
    method: 'POST',
    headers: authHeaders(token),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Failed to cancel order'));
  return res.json();
}

export async function fetchGroupMenuApi(
  shareCode: string,
  participantId: string,
  restaurantId?: string
): Promise<{ restaurant: Restaurant; items: Dish[] }> {
  const params = new URLSearchParams({ participant_id: participantId });
  if (restaurantId) params.set('restaurant_id', restaurantId);
  const res = await fetch(
    `${API_BASE}/api/groups/${encodeURIComponent(shareCode)}/menu?${params.toString()}`
  );
  if (!res.ok) throw new Error(await parseError(res, 'Failed to load participant menu'));
  return res.json();
}

export async function addGroupItemApi(
  shareCode: string,
  participantId: string,
  dishId: string,
  quantity = 1
): Promise<GroupSummary> {
  const res = await fetch(`${API_BASE}/api/groups/${encodeURIComponent(shareCode)}/items`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ participant_id: participantId, dish_id: dishId, quantity }),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Blocked by participant safety guardrail'));
  return res.json();
}

export async function removeGroupItemApi(shareCode: string, itemId: string): Promise<GroupSummary> {
  const res = await fetch(
    `${API_BASE}/api/groups/${encodeURIComponent(shareCode)}/items/${encodeURIComponent(itemId)}`,
    { method: 'DELETE' }
  );
  if (!res.ok) throw new Error(await parseError(res, 'Failed to remove group item'));
  return res.json();
}

export async function checkoutGroupApi(token: string, shareCode: string): Promise<CartState> {
  const res = await fetch(`${API_BASE}/api/groups/${encodeURIComponent(shareCode)}/checkout`, {
    method: 'POST',
    headers: authHeaders(token),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Failed to load group bag into cart'));
  return res.json();
}

export async function updateGroupRestaurantApi(token: string, shareCode: string, restaurantId: string, clearExisting = true): Promise<GroupSummary> {
  const res = await fetch(`${API_BASE}/api/groups/${encodeURIComponent(shareCode)}/restaurant`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ restaurant_id: restaurantId, clear_existing: clearExisting }),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not change group restaurant'));
  return res.json();
}

export async function forgotPasswordApi(email: string): Promise<{ ok: boolean; message: string; reset_token?: string; expires_in_secs?: number }> {
  const res = await fetch(`${API_BASE}/api/auth/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not request password reset'));
  return res.json();
}

export async function resetPasswordApi(
  email: string,
  resetToken: string,
  newPassword: string,
  confirmPassword: string
): Promise<{ ok: boolean; message: string }> {
  const res = await fetch(`${API_BASE}/api/auth/reset-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email,
      reset_token: resetToken,
      new_password: newPassword,
      confirm_password: confirmPassword,
    }),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Password reset failed'));
  return res.json();
}

export async function changePasswordApi(
  token: string,
  currentPassword: string,
  newPassword: string,
  confirmPassword: string
): Promise<{ ok: boolean; message: string }> {
  const res = await fetch(`${API_BASE}/api/auth/change-password`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({
      current_password: currentPassword,
      new_password: newPassword,
      confirm_password: confirmPassword,
    }),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not change password'));
  return res.json();
}

export async function deleteAccountApi(token: string): Promise<{ ok: boolean; message: string }> {
  const res = await fetch(`${API_BASE}/api/auth/account`, {
    method: 'DELETE',
    headers: authHeaders(token),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not delete account'));
  return res.json();
}

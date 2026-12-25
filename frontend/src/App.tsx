import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  CloudRain,
  Copy,
  Eye,
  EyeOff,
  LogOut,
  MessageSquare,
  Mic,
  MicOff,
  Minus,
  Plus,
  ReceiptText,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Store,
  Users,
  UtensilsCrossed,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  API_BASE,
  CartState,
  Diet,
  Dish,
  GroupSummary,
  OrderPreview,
  OrderRecord,
  Restaurant,
  SuggestionPayload,
  TraceEvent,
  UserProfile,
  addGroupItemApi,
  addToCart,
  cancelOrderApi,
  clearCartApi,
  checkoutGroupApi,
  placeAllGroupOrdersApi,
  createEvalSession,
  createGroupApi,
  fetchCart,
  fetchGroupApi,
  fetchGroupMenuApi,
  fetchMe,
  fetchMenu,
  fetchOrdersApi,
  fetchRestaurants,
  fetchSuggestion,
  joinGroupApi,
  loginApi,
  placeOrderApi,
  previewOrderApi,
  removeGroupItemApi,
  setCartQtyApi,
  signupApi,
  updateProfileApi,
} from './api';

const STAGES = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];
const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
const COMMON_ALLERGENS = ['peanut', 'dairy', 'tree_nut', 'gluten', 'soy', 'egg', 'shellfish', 'sesame'];

interface ChatMsg {
  role: 'user' | 'assistant';
  content: string;
  traces?: TraceEvent[];
  orderId?: string;
}

type AuthTab = 'login' | 'signup' | 'guest';
type AppTab = 'chat' | 'menu' | 'cart' | 'orders' | 'group' | 'profile';

export default function App() {
  const [token, setToken] = useState<string>(() => localStorage.getItem('tg_token') || '');
  const [user, setUser] = useState<UserProfile | null>(null);
  const [activeTab, setActiveTab] = useState<AppTab>('chat');

  const [authTab, setAuthTab] = useState<AuthTab>('login');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  const [signupName, setSignupName] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [signupConfirmPassword, setSignupConfirmPassword] = useState('');
  const [signupAddress, setSignupAddress] = useState('');

  const [city, setCity] = useState('Bengaluru');
  const [address, setAddress] = useState('');
  const [diet, setDiet] = useState<Diet>('veg');
  const [allergensInput, setAllergensInput] = useState('');
  const [budget, setBudget] = useState(500);

  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [selectedRest, setSelectedRest] = useState<Restaurant | null>(null);
  const [menu, setMenu] = useState<Dish[]>([]);
  const [cart, setCart] = useState<CartState | null>(null);
  const [preview, setPreview] = useState<OrderPreview | null>(null);
  const [reconfirmed, setReconfirmed] = useState(false);

  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);
  const [orderStatus, setOrderStatus] = useState('PLACED');
  const [orderEta, setOrderEta] = useState(0);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const lastEventIdRef = useRef<string | null>(null);
  const seenStagesRef = useRef<Set<string>>(new Set());

  const [chatInput, setChatInput] = useState('');
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [openTraceIdx, setOpenTraceIdx] = useState<Record<number, boolean>>({});
  const [pendingCid, setPendingCid] = useState<string | null>(null);
  const pendingCidRef = useRef<string | null>(null);
  const [floatingOrdersOpen, setFloatingOrdersOpen] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [listening, setListening] = useState(false);
  const voiceSentRef = useRef(false);
  const voiceTranscriptRef = useRef('');
  const voiceRecRef = useRef<{ stop: () => void; onresult: unknown; onerror: unknown; onend: unknown } | null>(null);
  const voiceDraftRef = useRef(false);
  const [voiceDraftReady, setVoiceDraftReady] = useState(false);
  const [floatingCartOpen, setFloatingCartOpen] = useState(false);
  const [selectedCartRestId, setSelectedCartRestId] = useState<string | null>(null);

  const [notice, setNotice] = useState<{ kind: 'safe' | 'amber' | 'crimson'; text: string } | null>(null);
  const [sugData, setSugData] = useState<SuggestionPayload | null>(null);

  const [groupCode, setGroupCode] = useState<string>(() => {
    const m = window.location.pathname.match(/^\/group\/([^/]+)$/);
    return m ? m[1] : '';
  });
  const [group, setGroup] = useState<GroupSummary | null>(null);
  const [joinName, setJoinName] = useState('');
  const [joinDiet, setJoinDiet] = useState<Diet>('veg');
  const [joinAllergens, setJoinAllergens] = useState('');
  const [activeParticipantId, setActiveParticipantId] = useState('');
  const [groupRestId, setGroupRestId] = useState('');
  const [groupMode, setGroupMode] = useState<'single' | 'multi'>('single');
  const [groupMenu, setGroupMenu] = useState<Dish[]>([]);
  const [groupRestaurants, setGroupRestaurants] = useState<Restaurant[]>([]);

  const cartQtyMap = new Map<string, number>();
  for (const item of cart?.items || []) {
    cartQtyMap.set(item.dish_id, item.quantity);
  }

  function toggleAllergenChip(allergen: string) {
    const cur = allergensInput
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    const next = cur.includes(allergen)
      ? cur.filter((a) => a !== allergen)
      : [...cur, allergen];
    setAllergensInput(next.join(', '));
  }

  function renderAllergenSelector() {
    const selected = new Set(
      allergensInput
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)
    );
    return (
      <div className="space-y-1.5">
        <div className="flex flex-wrap gap-1.5">
          {COMMON_ALLERGENS.map((a) => {
            const active = selected.has(a);
            return (
              <button
                key={a}
                type="button"
                onClick={() => toggleAllergenChip(a)}
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
                  active
                    ? 'border-[#E85D04] bg-[#E85D04] text-white'
                    : 'border-[#E6E2DC] bg-white text-[#57534E] hover:border-[#E85D04]'
                }`}
              >
                {a}
              </button>
            );
          })}
        </div>
        <input
          value={allergensInput}
          onChange={(e) => setAllergensInput(e.target.value)}
          placeholder="Tap chips above or type custom (comma-separated)"
          className="w-full rounded-lg border border-[#E6E2DC] px-3 py-2 text-sm outline-none focus:border-[#E85D04]"
        />
      </div>
    );
  }

  async function refreshOrders(activeToken: string) {
    try {
      setOrders(await fetchOrdersApi(activeToken));
    } catch {
      // ignore transient error
    }
  }

  async function handleCancelOrder(orderId: string) {
    if (!token) return;
    if (!window.confirm('Are you sure you want to cancel this order?')) return;
    try {
      await cancelOrderApi(token, orderId);
      setNotice({ kind: 'amber', text: 'Order cancelled.' });
      if (activeOrderId === orderId) {
        setOrderStatus('CANCELLED');
        setActiveOrderId(null);
      }
      await refreshOrders(token);
    } catch (err) {
      setNotice({ kind: 'crimson', text: err instanceof Error ? err.message : 'Could not cancel order' });
    }
  }

  async function handleReorder(order: OrderRecord) {
    if (!token) return;
    try {
      let lastCart: CartState | null = null;
      for (const item of order.items_snapshot || []) {
        if (item.dish_id) {
          lastCart = await addToCart(token, item.dish_id, Math.max(1, item.quantity || 1));
        }
      }
      if (lastCart) {
        setCart(lastCart);
        setPreview(null);
        setActiveTab('cart');
        setNotice({ kind: 'safe', text: `Added items from ${order.restaurant_name} to your cart.` });
      } else {
        setNotice({ kind: 'amber', text: 'No reorderable dish IDs found for this order.' });
      }
    } catch (err) {
      setNotice({ kind: 'crimson', text: err instanceof Error ? err.message : 'Could not reorder items' });
    }
  }

  async function bootstrap(activeToken: string) {
    const me = await fetchMe(activeToken);
    setUser(me);
    setCity(me.city);
    setAddress(me.address || '');
    setDiet(me.diet);
    setAllergensInput((me.allergens || []).join(', '));
    setBudget(me.budget || 500);
    const [rests, cartState, sug, pastOrders] = await Promise.all([
      fetchRestaurants(activeToken, me.city).catch(() => []),
      fetchCart(activeToken).catch(() => null),
      fetchSuggestion(activeToken, me.city).catch(() => null),
      fetchOrdersApi(activeToken).catch(() => []),
    ]);
    setRestaurants(rests);
    if (cartState) setCart(cartState);
    if (sug) setSugData(sug);
    setOrders(pastOrders);
  }

  useEffect(() => {
    if (!token) return;
    bootstrap(token).catch((err) => {
      localStorage.removeItem('tg_token');
      setToken('');
      setUser(null);
      setAuthError(err?.message || 'Session expired. Please sign in again.');
    });
  }, [token]);

  useEffect(() => {
    if (groupCode) {
      setActiveTab('group');
      fetchGroupApi(groupCode)
        .then((g) => {
          setGroup(g);
          if (g.restaurant_id) setGroupRestId(g.restaurant_id);
        })
        .catch(() => setGroup(null));
    }
  }, [groupCode]);

  useEffect(() => {
    if (activeTab !== 'group' || !group?.share_code) return;
    if (token && group.city) {
      fetchRestaurants(token, group.city)
        .then((list) => setGroupRestaurants(list))
        .catch(() => {});
    }
    const timer = window.setInterval(() => {
      fetchGroupApi(group.share_code)
        .then((latest) => {
          setGroup(latest);
          if (latest.restaurant_id) setGroupRestId(latest.restaurant_id);
        })
        .catch(() => {});
    }, 3000);
    return () => window.clearInterval(timer);
  }, [activeTab, group?.share_code, group?.city, token]);

  useEffect(() => {
    if (!activeOrderId || !token) return;
    const ctrl = new AbortController();
    let active = true;

    async function connect() {
      const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
      if (lastEventIdRef.current) headers['Last-Event-ID'] = lastEventIdRef.current;

      const res = await fetch(`${API_BASE}/api/orders/${activeOrderId}/events`, {
        headers,
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) return;
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      while (active) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const blocks = buf.split('\n\n');
        buf = blocks.pop() || '';
        for (const block of blocks) {
          const idLine = block.split('\n').find((l) => l.startsWith('id:'));
          const dataLine = block.split('\n').find((l) => l.startsWith('data:'));
          if (idLine) lastEventIdRef.current = idLine.slice(3).trim();
          if (!dataLine) continue;
          try {
            const payload = JSON.parse(dataLine.slice(5).trim());
            if (payload.status) {
              setOrderStatus(payload.status);
              const stageKey = `${activeOrderId}:${payload.status}`;
              if (!seenStagesRef.current.has(stageKey)) {
                seenStagesRef.current.add(stageKey);
                setMessages((prev) => [
                  ...prev,
                  {
                    role: 'assistant',
                    content: `📦 Live Order Update (${activeOrderId.slice(0, 8)}): **${payload.status}**${
                      payload.eta_mins !== undefined ? ` · ETA ${payload.eta_mins}m` : ''
                    }`,
                  },
                ]);
                refreshOrders(token);
              }
            }
            if (payload.eta_mins !== undefined) setOrderEta(payload.eta_mins);
          } catch {
            // skip malformed SSE event
          }
        }
      }
    }

    connect().catch(() => {});
    return () => {
      active = false;
      ctrl.abort();
    };
  }, [activeOrderId, token]);

  function resetToGenieChat() {
    setGroupCode('');
    setGroup(null);
    if (window.location.pathname.startsWith('/group/')) {
      window.history.replaceState({}, '', '/');
    }
    setActiveTab('chat');
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    try {
      const res = await loginApi({ email: loginEmail.trim(), password: loginPassword });
      localStorage.setItem('tg_token', res.token);
      resetToGenieChat();
      setToken(res.token);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign in failed.');
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleSignup(e: React.FormEvent) {
    e.preventDefault();
    setAuthError('');
    if (signupPassword !== signupConfirmPassword) {
      setAuthError('Passwords do not match.');
      return;
    }
    setAuthLoading(true);
    try {
      const res = await signupApi({
        name: signupName.trim(),
        email: signupEmail.trim(),
        password: signupPassword,
        address: signupAddress.trim(),
        city,
        diet,
        allergens: allergensInput.split(',').map((s) => s.trim()).filter(Boolean),
        budget: Number(budget) || 500,
      });
      localStorage.setItem('tg_token', res.token);
      resetToGenieChat();
      setToken(res.token);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Account creation failed.');
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleGuestLaunch(e: React.FormEvent) {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    try {
      const t = await createEvalSession({
        diet,
        allergens: allergensInput.split(',').map((s) => s.trim()).filter(Boolean),
        city,
        budget: Number(budget) || 500,
      });
      localStorage.setItem('tg_token', t);
      resetToGenieChat();
      setToken(t);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Could not launch guest session.');
    } finally {
      setAuthLoading(false);
    }
  }

  function handleLogout() {
    if (!window.confirm('Are you sure you want to sign out?')) return;
    localStorage.removeItem('tg_token');
    setToken('');
    setUser(null);
    setSelectedRest(null);
    setMenu([]);
    setCart(null);
    setPreview(null);
    setMessages([]);
    setActiveOrderId(null);
    setOrders([]);
    setAuthError('');
    setGroupCode('');
    setGroup(null);
    if (window.location.pathname.startsWith('/group/')) {
      window.history.replaceState({}, '', '/');
    }
    setActiveTab('chat');
  }

  async function handleSelectRestaurant(rest: Restaurant) {
    if (!token) return;
    setSelectedRest(rest);
    try {
      const data = await fetchMenu(token, rest.id);
      setMenu(data.items || []);
    } catch (err) {
      setNotice({ kind: 'crimson', text: err instanceof Error ? err.message : 'Failed to load menu' });
    }
  }

  async function handleAddDish(dish: Dish) {
    if (!token) return;
    try {
      const nextCart = await addToCart(token, dish.id, 1);
      setCart(nextCart);
      setPreview(null);
      setNotice({ kind: 'safe', text: `Added ${dish.name} to cart.` });
    } catch (err) {
      setNotice({ kind: 'crimson', text: err instanceof Error ? err.message : 'Blocked by safety guardrail' });
    }
  }

  async function handleUpdateQty(dishId: string, nextQty: number) {
    if (!token) return;
    if (nextQty <= 0 && !window.confirm('Remove this item from your cart?')) return;
    try {
      const nextCart = await setCartQtyApi(token, dishId, Math.max(0, nextQty));
      setCart(nextCart);
      setPreview(null);
    } catch (err) {
      setNotice({ kind: 'crimson', text: err instanceof Error ? err.message : 'Could not update quantity' });
    }
  }

  async function handlePreview() {
    if (!token) return;
    try {
      const p = await previewOrderApi(token);
      setPreview(p);
      pendingCidRef.current = p.confirmation_id;
      setPendingCid(p.confirmation_id);
      setReconfirmed(false);
      setNotice({
        kind: p.requires_reconfirm ? 'amber' : 'safe',
        text: p.requires_reconfirm
          ? 'Order exceeds ₹2,000 — check the confirmation box before placing.'
          : 'Receipt preview ready. Click Confirm & Place to order.',
      });
    } catch (err) {
      setNotice({ kind: 'crimson', text: err instanceof Error ? err.message : 'Preview failed' });
    }
  }

  async function handlePlaceOrder() {
    if (!token || !preview) return;
    try {
      const order = await placeOrderApi(token, preview.confirmation_id, reconfirmed);
      setActiveOrderId(order.order_id || order.id);
      setOrderStatus(order.status || 'PLACED');
      setOrderEta(order.eta_mins || 25);
      lastEventIdRef.current = null;
      setPreview(null);
      pendingCidRef.current = null;
      setPendingCid(null);
      setReconfirmed(false);
      setCart(await fetchCart(token));
      await refreshOrders(token);
      fetchSuggestion(token, city).then(setSugData).catch(() => {});
      setActiveTab('orders');
      setNotice({ kind: 'safe', text: 'Order placed! Tracking live in Orders tab.' });
    } catch (err) {
      setNotice({ kind: 'crimson', text: err instanceof Error ? err.message : 'Place order failed' });
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!token) return;
    try {
      const updated = await updateProfileApi(token, {
        address,
        city,
        diet,
        allergens: allergensInput.split(',').map((s) => s.trim()).filter(Boolean),
        budget: Number(budget) || 500,
      });
      setUser(updated);
      setRestaurants(await fetchRestaurants(token, updated.city));
      setNotice({ kind: 'safe', text: 'Profile saved and guardrails updated.' });
    } catch (err) {
      setNotice({ kind: 'crimson', text: err instanceof Error ? err.message : 'Profile update failed' });
    }
  }

  async function sendChatMessage(override?: string) {
    const text = (override ?? chatInput).trim();
    if (!text || !token || streaming) return;
    if (voiceRecRef.current) {
      const activeRec = voiceRecRef.current;
      activeRec.onresult = null;
      activeRec.onerror = null;
      activeRec.onend = null;
      try { activeRec.stop(); } catch {}
      voiceRecRef.current = null;
      setListening(false);
    }
    setChatInput('');
    voiceDraftRef.current = false;
    setVoiceDraftReady(false);
    setStreaming(true);
    setMessages((prev) => [...prev, { role: 'user', content: text }]);

    const traces: TraceEvent[] = [];
    let replyText = '';
    let placedOrderId: string | undefined;
    try {
      const res = await fetch(`${API_BASE}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          message: text,
          confirmation_id: pendingCidRef.current || pendingCid,
          reconfirmed,
        }),
      });
      if (!res.ok || !res.body) throw new Error('Chat request failed');
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const blocks = buf.split('\n\n');
        buf = blocks.pop() || '';
        for (const block of blocks) {
          const eventLine = block.split('\n').find((l) => l.startsWith('event:'));
          const dataLine = block.split('\n').find((l) => l.startsWith('data:'));
          if (!dataLine) continue;
          const ev = eventLine ? eventLine.slice(6).trim() : 'message';
          const data = JSON.parse(dataLine.slice(5).trim());
          if (ev === 'tool_trace') {
            traces.push({
              name: data.tool || data.name,
              args: data.args,
              status: data.status,
              latency_ms: data.latency_ms ?? 0,
            });
          } else if (ev === 'delta' && data.text) {
            replyText += data.text;
          } else if (ev === 'error') {
            replyText = data.message || data.error || 'Genie ran into an error processing that request.';
          } else if (ev === 'done') {
            if (data.preview?.confirmation_id) {
              pendingCidRef.current = data.preview.confirmation_id;
              setPendingCid(data.preview.confirmation_id);
              setPreview(data.preview);
            }
            if (data.state === 'CANCELLED') {
              if (data.result?.order_id && String(data.result.order_id) === String(activeOrderId)) {
                setOrderStatus('CANCELLED');
                setOrderEta(0);
              }
              refreshOrders(token);
            } else if (data.result?.order_id) {
              placedOrderId = String(data.result.order_id);
              setActiveOrderId(placedOrderId);
              setOrderStatus(data.result.status || 'PLACED');
              setOrderEta(data.result.eta_mins || 25);
              lastEventIdRef.current = null;
              pendingCidRef.current = null;
              setPendingCid(null);
              setPreview(null);
              refreshOrders(token);
              fetchSuggestion(token, city).then(setSugData).catch(() => {});
            }
          }
        }
      }
      const finalMsg = replyText || 'Could you tell me your preferred cuisine or budget?';
      setMessages((prev) => [...prev, { role: 'assistant', content: finalMsg, traces, orderId: placedOrderId }]);
      if (voiceEnabled && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(finalMsg.replace(/\*\*/g, ''));
        utter.rate = 1.08;
        window.speechSynthesis.speak(utter);
      }
      const nextCart = await fetchCart(token).catch(() => null);
      if (nextCart) setCart(nextCart);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: err instanceof Error ? err.message : 'Something went wrong.' },
      ]);
    } finally {
      setStreaming(false);
    }
  }

  function startVoiceInput() {
    type RecResult = { isFinal?: boolean; 0?: { transcript?: string } };
    type RecEvent = { resultIndex?: number; results: ArrayLike<RecResult> };
    type RecInstance = {
      lang: string;
      continuous: boolean;
      interimResults: boolean;
      maxAlternatives: number;
      onresult: ((e: RecEvent) => void) | null;
      onerror: (() => void) | null;
      onend: (() => void) | null;
      start: () => void;
      stop: () => void;
    };
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => RecInstance }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => RecInstance }).webkitSpeechRecognition;

    if (!SpeechRec) {
      setNotice({ kind: 'amber', text: 'Voice recognition is not supported in this browser. Try Chrome.' });
      return;
    }
    if (listening && voiceRecRef.current) {
      const activeRec = voiceRecRef.current;
      activeRec.onresult = null;
      activeRec.onerror = null;
      activeRec.onend = null;
      try { activeRec.stop(); } catch {}
      voiceRecRef.current = null;
      setListening(false);
      const hasText = chatInput.trim().length > 0;
      voiceDraftRef.current = hasText;
      setVoiceDraftReady(hasText);
      return;
    }

    if (!listening && voiceDraftRef.current && chatInput.trim().length > 0) {
      setChatInput('');
      voiceDraftRef.current = false;
      setVoiceDraftReady(false);
      return;
    }

    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    const rec = new SpeechRec();
    rec.lang = 'en-IN';
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    voiceRecRef.current = rec;
    const baseText = chatInput.trim();
    voiceDraftRef.current = false;
    setVoiceDraftReady(false);
    setListening(true);

    rec.onresult = (e) => {
      let spoken = '';
      for (let i = 0; i < e.results.length; i += 1) {
        const part = (e.results[i]?.[0]?.transcript || '').trim();
        if (part) spoken += (spoken ? ' ' : '') + part;
      }
      const nextText = [baseText, spoken].filter(Boolean).join(' ');
      setChatInput(nextText);
      if (nextText.trim().length > 0) {
        voiceDraftRef.current = true;
      }
    };
    rec.onerror = () => {
      voiceRecRef.current = null;
      setListening(false);
      setNotice({ kind: 'amber', text: 'Could not hear speech clearly. Check mic permission and try again.' });
    };
    rec.onend = () => {
      voiceRecRef.current = null;
      setListening(false);
    };
    rec.start();
  }

  async function loadGroupMenuFor(shareCode: string, participantId: string, restId: string) {
    if (!shareCode || !participantId || !restId) return;
    try {
      const data = await fetchGroupMenuApi(shareCode, participantId, restId);
      setGroupMenu(data.items || []);
    } catch (err) {
      setNotice({ kind: 'crimson', text: err instanceof Error ? err.message : 'Could not load group menu' });
    }
  }

  async function handleAddGroupDish(dish: Dish) {
    if (!group || !activeParticipantId) return;
    try {
      const updated = await addGroupItemApi(group.share_code, activeParticipantId, dish.id, 1);
      setGroup(updated);
      if (updated.restaurant_id) setGroupRestId(updated.restaurant_id);
      const who = updated.participants.find((pt) => pt.id === activeParticipantId)?.display_name || 'participant';
      setNotice({ kind: 'safe', text: `Added ${dish.name} tagged for ${who}.` });
    } catch (err) {
      setNotice({ kind: 'crimson', text: err instanceof Error ? err.message : 'Blocked by participant safety rule' });
    }
  }

  async function handleDecrementGroupDish(existingItem: { id: string; quantity: number; dish_id: string }) {
    if (!group) return;
    if (existingItem.quantity <= 1) {
      return handleRemoveGroupDish(existingItem.id);
    }
    try {
      // Remove and re-add qty-1 cleanly so backend keeps exact count
      await removeGroupItemApi(group.share_code, existingItem.id);
      const updated = await addGroupItemApi(group.share_code, activeParticipantId, existingItem.dish_id, existingItem.quantity - 1);
      setGroup(updated);
    } catch (err) {
      setNotice({ kind: 'crimson', text: err instanceof Error ? err.message : 'Could not update quantity' });
    }
  }

  async function handleRemoveGroupDish(itemId: string) {
    if (!group) return;
    if (!window.confirm('Remove this dish from the group bag?')) return;
    try {
      setGroup(await removeGroupItemApi(group.share_code, itemId));
    } catch (err) {
      setNotice({ kind: 'crimson', text: err instanceof Error ? err.message : 'Could not remove item' });
    }
  }

  async function handleCheckoutGroup() {
    if (!token || !group) return;
    try {
      const nextCart = await checkoutGroupApi(token, group.share_code);
      setCart(nextCart);
      setPreview(null);
      setActiveTab('cart');
      setNotice({ kind: 'safe', text: 'Group bag loaded into your cart! Click Preview Order to confirm.' });
    } catch (err) {
      setNotice({ kind: 'crimson', text: err instanceof Error ? err.message : 'Could not load group bag' });
    }
  }

  async function handleCreateGroup() {
    if (!token) return;
    try {
      const g = await createGroupApi(token, city, groupMode === 'single' ? selectedRest?.id : undefined, groupMode);
      setGroup(g);
      setGroupCode(g.share_code);
      if (g.participants?.[0]?.id) setActiveParticipantId(g.participants[0].id);
      setGroupRestId(g.restaurant_id || '');
      setActiveTab('group');
      window.history.pushState({}, '', `/group/${g.share_code}`);
      setNotice({ kind: 'safe', text: `Group link created: /group/${g.share_code}` });
    } catch (err) {
      setNotice({ kind: 'crimson', text: err instanceof Error ? err.message : 'Could not create group' });
    }
  }

  async function handlePlaceAllGroupOrders() {
    if (!token || !group) return;
    const restCount = group.restaurants?.length || 1;
    if (!window.confirm(`Place ${restCount} order(s) totaling ₹${(group.group_total ?? 0).toFixed(0)} for all restaurants in this group?`)) return;
    try {
      const res = await placeAllGroupOrdersApi(token, group.share_code);
      const placed = res.orders || [];
      await refreshOrders(token);
      if (placed[0]) {
        setActiveOrderId(placed[0].id);
        setOrderStatus(placed[0].status);
        setOrderEta(placed[0].eta_mins);
        lastEventIdRef.current = null;
      }
      setGroup(await fetchGroupApi(group.share_code));
      setActiveTab('orders');
      setNotice({ kind: 'safe', text: `Placed ${placed.length} group order(s)! Tracking live in Orders tab.` });
    } catch (err) {
      setNotice({ kind: 'crimson', text: err instanceof Error ? err.message : 'Could not place all group orders' });
    }
  }

  async function handleJoinGroup(e: React.FormEvent) {
    e.preventDefault();
    if (!groupCode || !joinName.trim()) return;
    try {
      const g = await joinGroupApi(groupCode, {
        display_name: joinName.trim(),
        diet: joinDiet,
        allergens: joinAllergens.split(',').map((s) => s.trim()).filter(Boolean),
      });
      setGroup(g);
      const newest = g.participants?.[g.participants.length - 1];
      if (newest?.id) {
        setActiveParticipantId(newest.id);
        const targetRest = g.restaurant_id || groupRestId;
        if (targetRest) loadGroupMenuFor(g.share_code, newest.id, targetRest);
      }
      setJoinName('');
      setJoinAllergens('');
    } catch (err) {
      setNotice({ kind: 'crimson', text: err instanceof Error ? err.message : 'Could not join group' });
    }
  }

  // AUTH SCREEN
  if (!token || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAF9F6] px-4 py-8">
        <div className="grid w-full max-w-4xl overflow-hidden rounded-2xl border border-[#E6E2DC] bg-white shadow-sm md:grid-cols-5">
          <div className="flex flex-col justify-between bg-[#1C1917] p-8 text-white md:col-span-2">
            <div>
              <div className="flex items-center gap-2 text-[#FDBA74]">
                <UtensilsCrossed className="h-5 w-5" />
                <span className="text-xs font-semibold uppercase tracking-[0.14em]">Twiggy Genie</span>
              </div>
              <h1 className="mt-5 font-serif text-3xl leading-tight">
                Safe, smart food ordering over MCP.
              </h1>
              <p className="mt-3 text-sm text-[#D6D3D1]">
                Create an account to save your delivery address, dietary firewall, allergens, and default budget across sessions.
              </p>
            </div>
            <div className="mt-8 space-y-2.5 text-xs text-[#E7E5E4]">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#4ADE80]" />
                <span>Code-level diet &amp; allergen blocking</span>
              </div>
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#FDBA74]" />
                <span>Gemini 3.5 Flash-Lite + Voice + Hinglish</span>
              </div>
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-[#FDBA74]" />
                <span>Group orders with union-allergen checks</span>
              </div>
            </div>
          </div>

          <div className="p-8 md:col-span-3">
            <div className="flex gap-1 rounded-lg bg-[#F5F3EE] p-1 text-xs font-medium">
              {([
                ['login', 'Sign In'],
                ['signup', 'Create Account'],
                ['guest', 'Quick Guest'],
              ] as [AuthTab, string][]).map(([tab, label]) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => {
                    setAuthTab(tab);
                    setAuthError('');
                  }}
                  className={`flex-1 rounded-md py-2 transition ${
                    authTab === tab
                      ? 'bg-white text-[#1C1917] shadow-sm'
                      : 'text-[#57534E] hover:text-[#1C1917]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {authError && (
              <div className="mt-4 rounded-lg border border-[#B91C1C]/30 bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#B91C1C]">
                {authError}
              </div>
            )}

            {authTab === 'login' && (
              <form onSubmit={handleLogin} className="mt-6 space-y-4">
                <div>
                  <label className="text-xs font-medium text-[#57534E]">Email</label>
                  <input
                    type="email"
                    required
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="mt-1 w-full rounded-lg border border-[#E6E2DC] px-3 py-2.5 text-sm outline-none focus:border-[#E85D04]"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-[#57534E]">Password</label>
                  <div className="relative mt-1">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full rounded-lg border border-[#E6E2DC] px-3 py-2.5 pr-10 text-sm outline-none focus:border-[#E85D04]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-3 top-2.5 text-[#78716C] hover:text-[#1C1917]"
                      aria-label="Toggle password visibility"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={authLoading}
                  className="w-full rounded-lg bg-[#E85D04] py-2.5 text-sm font-semibold text-white hover:bg-[#C2410C] disabled:opacity-50"
                >
                  {authLoading ? 'Signing in...' : 'Sign In'}
                </button>
              </form>
            )}

            {authTab === 'signup' && (
              <form onSubmit={handleSignup} className="mt-5 grid grid-cols-2 gap-3">
                <div className="col-span-2 sm:col-span-1">
                  <label className="text-xs font-medium text-[#57534E]">Full name</label>
                  <input
                    required
                    value={signupName}
                    onChange={(e) => setSignupName(e.target.value)}
                    placeholder="Your full name"
                    className="mt-1 w-full rounded-lg border border-[#E6E2DC] px-3 py-2 text-sm outline-none focus:border-[#E85D04]"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="text-xs font-medium text-[#57534E]">Email</label>
                  <input
                    type="email"
                    required
                    value={signupEmail}
                    onChange={(e) => setSignupEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="mt-1 w-full rounded-lg border border-[#E6E2DC] px-3 py-2 text-sm outline-none focus:border-[#E85D04]"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="text-xs font-medium text-[#57534E]">Password (min 6 chars)</label>
                  <div className="relative mt-1">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={signupPassword}
                      onChange={(e) => setSignupPassword(e.target.value)}
                      placeholder="Create password"
                      className="w-full rounded-lg border border-[#E6E2DC] px-3 py-2 pr-9 text-sm outline-none focus:border-[#E85D04]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-2.5 top-2.5 text-[#78716C] hover:text-[#1C1917]"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="text-xs font-medium text-[#57534E]">Confirm password</label>
                  <div className="relative mt-1">
                    <input
                      type={showConfirmPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={signupConfirmPassword}
                      onChange={(e) => setSignupConfirmPassword(e.target.value)}
                      placeholder="Confirm password"
                      className="w-full rounded-lg border border-[#E6E2DC] px-3 py-2 pr-9 text-sm outline-none focus:border-[#E85D04]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((v) => !v)}
                      className="absolute right-2.5 top-2.5 text-[#78716C] hover:text-[#1C1917]"
                    >
                      {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <div className="col-span-2">
                  <label className="text-xs font-medium text-[#57534E]">Delivery address</label>
                  <input
                    value={signupAddress}
                    onChange={(e) => setSignupAddress(e.target.value)}
                    placeholder="Street, area, landmark"
                    className="mt-1 w-full rounded-lg border border-[#E6E2DC] px-3 py-2 text-sm outline-none focus:border-[#E85D04]"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-[#57534E]">City</label>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#E6E2DC] bg-white px-3 py-2 text-sm outline-none focus:border-[#E85D04]"
                  >
                    {CITIES.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-[#57534E]">Diet</label>
                  <select
                    value={diet}
                    onChange={(e) => setDiet(e.target.value as Diet)}
                    className="mt-1 w-full rounded-lg border border-[#E6E2DC] bg-white px-3 py-2 text-sm outline-none focus:border-[#E85D04]"
                  >
                    <option value="veg">Veg</option>
                    <option value="jain">Jain</option>
                    <option value="eggetarian">Eggetarian</option>
                    <option value="nonveg">Non-veg</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-[#57534E]">Allergens</label>
                  <div className="mt-1">{renderAllergenSelector()}</div>
                </div>
                <div>
                  <label className="text-xs font-medium text-[#57534E]">Budget (₹)</label>
                  <input
                    type="number"
                    value={budget}
                    onChange={(e) => setBudget(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-[#E6E2DC] px-3 py-2 text-sm outline-none focus:border-[#E85D04]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={authLoading}
                  className="col-span-2 mt-1 rounded-lg bg-[#E85D04] py-2.5 text-sm font-semibold text-white hover:bg-[#C2410C] disabled:opacity-50"
                >
                  {authLoading ? 'Creating account...' : 'Create Account'}
                </button>
              </form>
            )}

            {authTab === 'guest' && (
              <form onSubmit={handleGuestLaunch} className="mt-5 grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-[#57534E]">City</label>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#E6E2DC] bg-white px-3 py-2 text-sm"
                  >
                    {CITIES.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-[#57534E]">Diet</label>
                  <select
                    value={diet}
                    onChange={(e) => setDiet(e.target.value as Diet)}
                    className="mt-1 w-full rounded-lg border border-[#E6E2DC] bg-white px-3 py-2 text-sm"
                  >
                    <option value="veg">Veg</option>
                    <option value="jain">Jain</option>
                    <option value="eggetarian">Eggetarian</option>
                    <option value="nonveg">Non-veg</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-[#57534E]">Allergens</label>
                  <div className="mt-1">{renderAllergenSelector()}</div>
                </div>
                <div>
                  <label className="text-xs font-medium text-[#57534E]">Budget (₹)</label>
                  <input
                    type="number"
                    value={budget}
                    onChange={(e) => setBudget(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-[#E6E2DC] px-3 py-2 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={authLoading}
                  className="col-span-2 mt-1 rounded-lg bg-[#E85D04] py-2.5 text-sm font-semibold text-white hover:bg-[#C2410C] disabled:opacity-50"
                >
                  {authLoading ? 'Launching...' : 'Launch Guest Session'}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    );
  }

  const cartCount = cart?.item_count ?? 0;

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#1C1917]">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-[#E6E2DC] bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#E85D04] text-white">
              <UtensilsCrossed className="h-4 w-4" />
            </div>
            <div>
              <div className="font-serif text-lg leading-none">Twiggy Genie</div>
              <div className="text-[11px] text-[#57534E]">
                {user.name} · {user.city} · <span className="uppercase">{user.diet}</span>
              </div>
            </div>
          </div>
          <button
            onClick={handleLogout}
            className="flex items-center gap-1.5 rounded-lg border border-[#E6E2DC] bg-white px-3 py-1.5 text-xs font-medium text-[#57534E] hover:border-[#B91C1C] hover:text-[#B91C1C]"
          >
            <LogOut className="h-3.5 w-3.5" /> Sign Out
          </button>
        </div>

        {/* Clean Mobile-Friendly Tab Bar */}
        <nav className="mx-auto flex max-w-4xl gap-1 overflow-x-auto px-4 pb-2">
          {([
            ['chat', 'Genie Chat', MessageSquare],
            ['menu', 'Browse Menu', Store],
            ['cart', `Cart${cartCount ? ` (${cartCount})` : ''}`, ReceiptText],
            ['orders', 'Orders', Clock],
            ['group', 'Group', Users],
            ['profile', 'Profile', SlidersHorizontal],
          ] as [AppTab, string, React.ComponentType<{ className?: string }>][]).map(
            ([id, label, Icon]) => (
              <button
                key={id}
                onClick={() => { setActiveTab(id); if (id === 'orders' && token) refreshOrders(token); }}
                className={`flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                  activeTab === id
                    ? 'bg-[#E85D04] text-white'
                    : 'bg-[#F5F3EE] text-[#57534E] hover:text-[#1C1917]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            )
          )}
        </nav>
      </header>

      {notice && (
        <div
          className={`mx-auto mt-3 flex max-w-4xl items-center justify-between rounded-lg border px-4 py-2 text-xs ${
            notice.kind === 'safe'
              ? 'border-[#15803D]/30 bg-[#F0FDF4] text-[#15803D]'
              : notice.kind === 'amber'
                ? 'border-[#B45309]/30 bg-[#FFFBEB] text-[#B45309]'
                : 'border-[#B91C1C]/30 bg-[#FEF2F2] text-[#B91C1C]'
          }`}
        >
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <main className="mx-auto max-w-4xl px-4 py-5 pb-28">
        {/* TAB 1: GENIE CHAT */}
        {activeTab === 'chat' && (
          <div className="flex h-[calc(100vh-215px)] min-h-[480px] flex-col rounded-2xl border border-[#E6E2DC] bg-white">
            <div className="flex items-center justify-between border-b border-[#E6E2DC] px-4 py-3">
              <div>
                <h2 className="font-serif text-lg">Genie Assistant</h2>
                <p className="text-[11px] text-[#57534E]">
                  English, Hinglish, multi-turn edits &amp; continuous voice ordering
                </p>
              </div>
              <button
                onClick={() => setVoiceEnabled((v) => !v)}
                className={`rounded-lg border p-2 ${
                  voiceEnabled ? 'border-[#E85D04] text-[#E85D04]' : 'border-[#E6E2DC] text-[#57534E]'
                }`}
                title="Toggle voice readback"
              >
                {voiceEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              </button>
            </div>

            {sugData && (
              <div className="border-b border-[#E6E2DC] bg-[#FFF7ED]/70 px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#E85D04] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                      <CloudRain className="h-3 w-3" />
                      {sugData.suggestion.slot.replace(/_/g, ' ')}
                    </span>
                    <span className="text-xs font-semibold text-[#1C1917]">
                      {sugData.suggestion.headline}
                    </span>
                    <span className="rounded-full border border-[#E6E2DC] bg-white px-2 py-0.5 text-[10px] font-medium text-[#57534E]">
                      {sugData.weather.condition}
                      {sugData.weather.temperature_c !== null && sugData.weather.temperature_c !== undefined
                        ? ` · ${Math.round(sugData.weather.temperature_c)}°C`
                        : ''}
                      {' · '}
                      {sugData.weather.source === 'openweathermap' || sugData.weather.source === 'open-meteo'
                        ? 'Live Weather'
                        : 'Time-based'}
                    </span>
                  </div>
                  {sugData.memory?.summary && (
                    <button
                      type="button"
                      onClick={() =>
                        sendChatMessage(
                          `Order ${sugData.memory.favorite_dish || 'my usual'} from ${sugData.memory.favorite_restaurant}`
                        )
                      }
                      className="rounded-full border border-[#E85D04]/40 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#C2410C] hover:bg-[#E85D04] hover:text-white"
                    >
                      ★ {sugData.memory.summary}
                    </button>
                  )}
                </div>
                {sugData.dishes && sugData.dishes.length > 0 && (
                  <div className="mt-2">
                    <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-[#57534E]">
                      Recommended for {sugData.suggestion.slot.replace(/_/g, ' ')} right now
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {sugData.dishes.map((d) => (
                        <button
                          key={d.dish_id}
                          type="button"
                          onClick={() => sendChatMessage(`Order ${d.name} from ${d.restaurant_name}`)}
                          className="rounded-full border border-[#E85D04]/30 bg-white px-2.5 py-1 text-[11px] font-medium text-[#1C1917] transition hover:border-[#E85D04] hover:bg-[#E85D04] hover:text-white"
                          title={`${d.restaurant_name} · ${d.cuisine} · ★ ${d.rating.toFixed(1)}`}
                        >
                          {d.name} · <span className="font-semibold">₹{Math.round(d.price)}</span>{' '}
                          <span className="text-[10px] opacity-75">({d.restaurant_name})</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {sugData.chips.map((chip) => (
                    <button
                      key={chip}
                      onClick={() => sendChatMessage(chip)}
                      className="rounded-full border border-[#E6E2DC] bg-white px-2.5 py-1 text-[11px] hover:border-[#E85D04] hover:text-[#E85D04]"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex-1 space-y-3 overflow-y-auto p-4">
              {messages.length === 0 && (
                <div className="rounded-xl border border-dashed border-[#E6E2DC] p-6 text-center text-xs text-[#57534E]">
                  Ask Genie anything: “Spicy veg meal under ₹300 within 30 minutes, no peanuts” or “ek masala dosa bina peanut manga do”.
                </div>
              )}
              {messages.map((m, idx) => (
                <div key={idx} className={m.role === 'user' ? 'text-right' : 'text-left'}>
                  <div
                    className={`inline-block max-w-[85%] rounded-2xl px-4 py-2.5 text-sm whitespace-pre-wrap ${
                      m.role === 'user'
                        ? 'bg-[#E85D04] text-white'
                        : 'border border-[#E6E2DC] bg-[#FAF9F6] text-[#1C1917]'
                    }`}
                  >
                    {m.content}
                    {m.orderId && (
                      <div className="mt-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveOrderId(m.orderId!);
                            lastEventIdRef.current = null;
                            setActiveTab('orders');
                          }}
                          className="rounded-lg bg-[#E85D04] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#C2410C]"
                        >
                          Show Order
                        </button>
                      </div>
                    )}
                  </div>
                  {m.traces && m.traces.length > 0 && (
                    <div className="mt-1">
                      <button
                        onClick={() => setOpenTraceIdx((p) => ({ ...p, [idx]: !p[idx] }))}
                        className="inline-flex items-center gap-1 text-[11px] text-[#57534E] hover:text-[#E85D04]"
                      >
                        {openTraceIdx[idx] ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                        {m.traces.length} tool call(s)
                      </button>
                      {openTraceIdx[idx] && (
                        <div className="mt-1 space-y-1 rounded-lg border border-[#E6E2DC] bg-white p-2 text-[11px]">
                          {m.traces.map((t, ti) => (
                            <div key={ti} className="tabular-metric flex items-center justify-between gap-4">
                              <span>{t.name}</span>
                              <span className={t.status === 'error' ? 'text-[#B91C1C]' : 'text-[#15803D]'}>
                                {t.status} · {t.latency_ms}ms
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
              {streaming && (
                <div className="text-left text-xs text-[#57534E]">Genie is thinking...</div>
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendChatMessage();
              }}
              className="flex items-center gap-2 border-t border-[#E6E2DC] p-3"
            >
              <button
                type="button"
                onClick={startVoiceInput}
                disabled={streaming}
                className={`rounded-lg border p-2.5 ${
                  listening
                    ? 'border-[#E85D04] bg-[#FFF7ED] text-[#E85D04]'
                    : voiceDraftReady && chatInput.trim()
                      ? 'border-[#DC2626] bg-[#FEF2F2] text-[#DC2626]'
                      : 'border-[#E6E2DC] text-[#57534E] hover:border-[#E85D04]'
                }`}
                title={
                  listening
                    ? "Tap to stop listening"
                    : voiceDraftReady && chatInput.trim()
                      ? "Tap again to clear voice text"
                      : "Tap to speak (supports long sentences)"
                }
              >
                {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </button>
              <input
                value={chatInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setChatInput(val);
                  if (!val.trim()) {
                    voiceDraftRef.current = false;
                    setVoiceDraftReady(false);
                  }
                }}
                placeholder={listening ? 'Listening...' : 'Ask Genie what to order...'}
                className="flex-1 rounded-lg border border-[#E6E2DC] px-3 py-2.5 text-sm outline-none focus:border-[#E85D04]"
              />
              <button
                type="submit"
                disabled={streaming}
                className="rounded-lg bg-[#E85D04] p-2.5 text-white hover:bg-[#C2410C] disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        )}

        {/* TAB 2: BROWSE MENU */}
        {activeTab === 'menu' && (
          <div className="space-y-4">
            {!selectedRest ? (
              <div className="rounded-2xl border border-[#E6E2DC] bg-white p-4">
                {sugData?.memory?.favorite_restaurant && (
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E85D04]/30 bg-[#FFF7ED] p-3.5">
                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-[#C2410C]">
                        ★ Your Most Ordered Favourite
                      </div>
                      <div className="text-sm font-semibold text-[#1C1917]">
                        {sugData.memory.favorite_dish || 'Your usual'} · {sugData.memory.favorite_restaurant}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('chat');
                        sendChatMessage(
                          `Order ${sugData.memory.favorite_dish || 'my usual'} from ${sugData.memory.favorite_restaurant}`
                        );
                      }}
                      className="rounded-lg bg-[#E85D04] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#C2410C]"
                    >
                      Order Again
                    </button>
                  </div>
                )}
                <h2 className="font-serif text-xl">Restaurants in {user.city}</h2>
                <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                  {restaurants.map((r) => (
                    <button
                      key={r.id}
                      onClick={() => handleSelectRestaurant(r)}
                      className="rounded-xl border border-[#E6E2DC] p-3.5 text-left transition hover:border-[#E85D04]"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[#1C1917]">{r.name}</span>
                        <span className="tabular-metric text-xs text-[#57534E]">{r.eta_mins}m</span>
                      </div>
                      <div className="mt-1 flex items-center justify-between text-xs text-[#57534E]">
                        <span>{r.cuisine}</span>
                        <span className={r.is_open ? 'font-medium text-[#15803D]' : 'font-medium text-[#B91C1C]'}>
                          {r.is_open ? `Open · ★ ${r.rating}` : 'Closed'}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-[#E6E2DC] bg-white p-4">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#1C1917] p-4 text-white">
                  <div>
                    <span className="inline-block rounded bg-[#E85D04] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                      Restaurant Menu
                    </span>
                    <h2 className="mt-1.5 font-serif text-2xl leading-tight text-white">{selectedRest.name}</h2>
                    <p className="mt-1 text-xs text-[#D6D3D1]">
                      {selectedRest.cuisine} · ★ {selectedRest.rating} · {selectedRest.eta_mins}m ETA ·{' '}
                      <span className={selectedRest.is_open ? 'font-semibold text-[#4ADE80]' : 'font-semibold text-[#F87171]'}>
                        {selectedRest.is_open ? 'Open Now' : 'Closed'}
                      </span>
                    </p>
                  </div>
                  <button
                    onClick={() => setSelectedRest(null)}
                    className="rounded-lg border border-white/25 bg-white/10 px-3.5 py-2 text-xs font-medium text-white hover:bg-white/20"
                  >
                    ← All Restaurants
                  </button>
                </div>

                <div className="mt-3 space-y-2.5">
                  {menu.map((d) => {
                    const qty = cartQtyMap.get(d.id) || 0;
                    return (
                      <div
                        key={d.id}
                        className="flex items-center justify-between rounded-xl border border-[#E6E2DC] p-3"
                      >
                        <div>
                          <div className="text-sm font-medium">{d.name}</div>
                          <div className="mt-0.5 text-xs text-[#57534E]">
                            <span className="tabular-metric">₹{d.price}</span> · {d.diet}
                            {d.is_jain ? ' · Jain' : ''}
                          </div>
                          {!d.safe_for_user && (
                            <div className="mt-1 text-[11px] font-medium text-[#B91C1C]">
                              {d.blocked_reason}
                            </div>
                          )}
                        </div>

                        {qty === 0 ? (
                          <button
                            onClick={() => handleAddDish(d)}
                            disabled={!d.safe_for_user || !selectedRest.is_open}
                            className="rounded-lg bg-[#E85D04] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#C2410C] disabled:bg-[#E6E2DC] disabled:text-[#78716C]"
                          >
                            Add
                          </button>
                        ) : (
                          <div className="flex items-center gap-2 rounded-lg border border-[#E85D04] bg-[#FFF7ED] px-1.5 py-1">
                            <button
                              onClick={() => handleUpdateQty(d.id, qty - 1)}
                              className="rounded p-1 text-[#E85D04] hover:bg-white"
                              aria-label="Decrease quantity"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <span className="tabular-metric min-w-[20px] text-center text-xs font-semibold text-[#1C1917]">
                              {qty}
                            </span>
                            <button
                              onClick={() => handleUpdateQty(d.id, qty + 1)}
                              className="rounded p-1 text-[#E85D04] hover:bg-white"
                              aria-label="Increase quantity"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: CART & LIVE TRACKER */}
        {activeTab === 'cart' && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-[#E6E2DC] bg-white p-5">
              <div className="flex items-center justify-between border-b border-[#E6E2DC] pb-3">
                <div>
                  <h2 className="font-serif text-xl">Your Cart</h2>
                  {cart && cart.items.length > 0 && (
                    <div className="mt-0.5 text-xs font-medium text-[#E85D04]">
                      {selectedCartRestId
                        ? `From: ${cart.restaurants?.find((r) => r.restaurant_id === selectedCartRestId)?.restaurant_name || cart.restaurant?.name || ''}`
                        : cart.restaurants && cart.restaurants.length > 1
                          ? `From: ${cart.restaurants.length} restaurants (showing all)`
                          : `From: ${cart.restaurant?.name || ''}`}
                    </div>
                  )}
                </div>
                <span className="tabular-metric rounded border border-[#E6E2DC] px-2 py-0.5 text-xs text-[#57534E]">
                  v{cart?.version ?? 1}
                </span>
              </div>

              {cart && cart.restaurants && cart.restaurants.length > 1 && (
                <div className="mt-3 space-y-1.5 rounded-xl border border-[#E6E2DC] bg-[#FAF9F6] p-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-[#57534E]">
                    Restaurants in your cart (tap to focus):
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {cart.restaurants.map((rg) => (
                      <button
                        key={rg.restaurant_id}
                        type="button"
                        onClick={() => setSelectedCartRestId(rg.restaurant_id)}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                          selectedCartRestId === rg.restaurant_id
                            ? 'border-[#E85D04] bg-[#E85D04] text-white'
                            : 'border-[#E6E2DC] bg-white text-[#1C1917] hover:border-[#E85D04]'
                        }`}
                      >
                        {rg.restaurant_name} · ₹{rg.subtotal.toFixed(0)}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setSelectedCartRestId(null)}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
                        !selectedCartRestId
                          ? 'border-[#1C1917] bg-[#1C1917] text-white'
                          : 'border-[#E6E2DC] bg-white text-[#57534E]'
                      }`}
                    >
                      All ({cart.items.length})
                    </button>
                  </div>
                </div>
              )}
              {cart && cart.items.length > 0 ? (() => {
                const visibleItems = selectedCartRestId
                  ? cart.items.filter((i) => i.restaurant_id === selectedCartRestId)
                  : cart.items;
                const visibleTotal = visibleItems.reduce((acc, i) => acc + Number(i.line_total || 0), 0);
                return (
                <div className="mt-4 space-y-3">
                  {visibleItems.map((item) => (
                    <div key={item.dish_id} className="flex items-center justify-between border-b border-[#F5F3EE] pb-3">
                      <div>
                        <div className="text-sm font-medium text-[#1C1917]">{item.dish_name}</div>
                        <div className="text-[11px] text-[#15803D]">
                          Verified safe · ₹{item.unit_price} each
                          {item.restaurant_name && !selectedCartRestId && (
                            <span className="ml-1.5 font-medium text-[#E85D04]">· {item.restaurant_name}</span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="flex items-center gap-1.5 rounded-lg border border-[#E85D04] bg-[#FFF7ED] px-1.5 py-1">
                          <button
                            onClick={() => handleUpdateQty(item.dish_id, item.quantity - 1)}
                            className="p-0.5 text-[#E85D04]"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="tabular-metric min-w-[20px] text-center text-xs font-semibold">
                            {item.quantity}
                          </span>
                          <button
                            onClick={() => handleUpdateQty(item.dish_id, item.quantity + 1)}
                            className="p-0.5 text-[#E85D04]"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <span className="tabular-metric w-16 text-right text-sm font-semibold">
                          ₹{item.line_total.toFixed(0)}
                        </span>
                      </div>
                    </div>
                  ))}

                  <div className="flex items-baseline justify-between pt-2">
                    <span className="text-sm text-[#57534E]">
                      {selectedCartRestId ? 'Restaurant Total' : 'Total'}
                    </span>
                    <span className="tabular-metric text-2xl font-semibold">₹{visibleTotal.toFixed(0)}</span>
                  </div>

                  {visibleTotal > 2000 && (
                    <div className="rounded-lg border border-[#B45309]/40 bg-[#FFFBEB] p-3 text-xs text-[#B45309]">
                      <div className="flex items-center gap-1.5 font-medium">
                        <AlertTriangle className="h-4 w-4" /> High-value order (&gt; ₹2,000)
                      </div>
                      <label className="mt-2 flex items-center gap-2 text-[#1C1917]">
                        <input
                          type="checkbox"
                          checked={reconfirmed}
                          onChange={(e) => setReconfirmed(e.target.checked)}
                          className="accent-[#E85D04]"
                        />
                        I explicitly reconfirm placing this order over ₹2,000
                      </label>
                    </div>
                  )}

                  {preview && (
                    <div className="rounded-lg border border-[#15803D]/40 bg-[#F0FDF4] p-3 text-xs text-[#15803D]">
                      <div className="tabular-metric font-semibold">{preview.confirmation_id}</div>
                      <div className="mt-0.5 text-[#57534E]">Valid 5 min · ETA {preview.eta_mins}m</div>
                    </div>
                  )}

                  <div className="flex gap-2 pt-1">
                    <button
                      onClick={preview ? handlePlaceOrder : handlePreview}
                      disabled={visibleTotal > 2000 && !reconfirmed}
                      className="flex-1 rounded-lg bg-[#E85D04] py-2.5 text-sm font-semibold text-white hover:bg-[#C2410C] disabled:opacity-40"
                    >
                      {preview ? 'Confirm & Place Order' : 'Preview Order'}
                    </button>
                    <button
                      onClick={async () => {
                        if (!window.confirm('Are you sure you want to clear all items from your cart?')) return;
                        setCart(await clearCartApi(token));
                        setPreview(null);
                      }}
                      className="rounded-lg border border-[#E6E2DC] px-4 py-2.5 text-sm text-[#57534E] hover:text-[#B91C1C]"
                    >
                      Clear
                    </button>
                  </div>
                </div>
                );
              })() : (
                <p className="mt-4 text-sm text-[#57534E]">
                  Your cart is empty. Switch to Browse Menu or Genie Chat to add safe dishes.
                </p>
              )}
            </div>


          </div>
        )}

        {/* TAB 3.5: ORDERS (CURRENT & PREVIOUS) */}
        {activeTab === 'orders' && (
          <div className="space-y-4">
            {sugData?.memory?.favorite_restaurant && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E85D04]/40 bg-[#FFF7ED] p-5">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-[#C2410C]">
                    ★ Most Frequently Ordered ({sugData.memory.order_count} orders)
                  </div>
                  <div className="mt-0.5 font-serif text-xl text-[#1C1917]">
                    {sugData.memory.favorite_dish || 'Your usual'} from {sugData.memory.favorite_restaurant}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('chat');
                    sendChatMessage(
                      `Order ${sugData.memory.favorite_dish || 'my usual'} from ${sugData.memory.favorite_restaurant}`
                    );
                  }}
                  className="rounded-lg bg-[#E85D04] px-4 py-2 text-xs font-semibold text-white hover:bg-[#C2410C]"
                >
                  Order Your Usual
                </button>
              </div>
            )}
            <div className="rounded-2xl border border-[#E6E2DC] bg-white p-5">
              <h2 className="font-serif text-xl">Current Orders</h2>
              {(() => {
                const current = orders.filter((o) =>
                  ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY'].includes(o.status)
                );
                if (current.length === 0) {
                  return (
                    <p className="mt-2 text-sm text-[#57534E]">
                      No active orders right now. Order via Genie Chat or Browse Menu!
                    </p>
                  );
                }
                const selectedOrder = current.find((o) => o.id === activeOrderId) || current[0];
                return (
                  <div className="mt-3 space-y-3">
                    {current.map((o) => {
                      const isSelected = selectedOrder?.id === o.id;
                      const liveStage = isSelected && activeOrderId === o.id ? orderStatus : o.status;
                      const liveEta = isSelected && activeOrderId === o.id ? orderEta : o.eta_mins;
                      return (
                        <div
                          key={o.id}
                          onClick={() => {
                            setActiveOrderId(o.id);
                            setOrderStatus(o.status);
                            setOrderEta(o.eta_mins);
                            lastEventIdRef.current = null;
                          }}
                          className={`cursor-pointer rounded-xl border p-4 transition ${
                            isSelected
                              ? 'border-[#E85D04] bg-[#FFF7ED]'
                              : 'border-[#E6E2DC] bg-white hover:border-[#E85D04]/60'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <div className="text-sm font-semibold text-[#1C1917]">{o.restaurant_name}</div>
                              <div className="text-[11px] text-[#57534E]">
                                Order {o.id.slice(0, 8)} · {new Date(o.created_at).toLocaleTimeString()} · ETA {liveEta}m ·{' '}
                                <strong className="text-[#1C1917]">₹{Number(o.total_amount).toFixed(0)}</strong>
                              </div>
                            </div>
                            <span className="rounded-full bg-[#E85D04] px-2.5 py-0.5 text-[11px] font-semibold text-white">
                              {liveStage}
                            </span>
                          </div>

                          <div className="mt-2 space-y-0.5 border-t border-[#E6E2DC]/60 pt-2 text-xs text-[#1C1917]">
                            {(o.items_snapshot || []).map((i, idx) => (
                              <div key={idx} className="flex items-center justify-between">
                                <span>
                                  {i.quantity}× {i.name || i.dish_name || 'Dish'}
                                </span>
                                {i.line_total !== undefined && (
                                  <span className="tabular-metric text-[#57534E]">₹{Number(i.line_total).toFixed(0)}</span>
                                )}
                              </div>
                            ))}
                          </div>

                          {isSelected && (
                            <div className="mt-3 rounded-lg border border-[#E6E2DC] bg-white p-3">
                              <div className="mb-2 flex items-center justify-between text-xs font-semibold text-[#1C1917]">
                                <span>Live Order Tracking (SSE)</span>
                                <span className="tabular-metric text-[#E85D04]">{liveEta}m ETA</span>
                              </div>
                              <div className="grid gap-1.5 sm:grid-cols-5">
                                {STAGES.map((stage, i) => {
                                  const cur = STAGES.indexOf(liveStage);
                                  const done = i <= cur;
                                  return (
                                    <div key={stage} className="flex items-center gap-1.5 text-[10px]">
                                      <CheckCircle2
                                        className={`h-3.5 w-3.5 shrink-0 ${done ? 'text-[#15803D]' : 'text-[#D6D3D1]'}`}
                                      />
                                      <span className={done ? 'font-semibold text-[#1C1917]' : 'text-[#78716C]'}>
                                        {stage.replace(/_/g, ' ')}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          <div className="mt-3 flex flex-wrap gap-2" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => {
                                setActiveOrderId(o.id);
                                setOrderStatus(o.status);
                                setOrderEta(o.eta_mins);
                                lastEventIdRef.current = null;
                              }}
                              className="rounded-lg border border-[#E6E2DC] bg-white px-3 py-1.5 text-xs font-medium text-[#1C1917] hover:border-[#E85D04]"
                            >
                              {isSelected ? 'Tracking Live' : 'View Live Tracking'}
                            </button>
                            {['PLACED', 'ACCEPTED'].includes(liveStage) && (
                              <button
                                type="button"
                                onClick={() => handleCancelOrder(o.id)}
                                className="rounded-lg border border-[#B91C1C]/30 bg-white px-3 py-1.5 text-xs font-medium text-[#B91C1C] hover:bg-[#FEF2F2]"
                              >
                                Cancel Order
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>

            <div className="rounded-2xl border border-[#E6E2DC] bg-white p-5">
              <h2 className="font-serif text-xl">Previous Orders</h2>
              {(() => {
                const past = orders.filter((o) =>
                  ['DELIVERED', 'CANCELLED'].includes(o.status)
                );
                if (past.length === 0) {
                  return (
                    <p className="mt-2 text-sm text-[#57534E]">
                      No past orders yet. Once an order completes, you can reorder it here in one click.
                    </p>
                  );
                }
                return (
                  <div className="mt-3 space-y-3">
                    {past.map((o) => (
                      <div key={o.id} className="rounded-xl border border-[#E6E2DC] bg-[#FAF9F6] p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="font-semibold text-[#1C1917]">{o.restaurant_name}</div>
                            <div className="text-[11px] text-[#57534E]">
                              {new Date(o.created_at).toLocaleString()} · ₹{Number(o.total_amount).toFixed(0)}
                            </div>
                          </div>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                              o.status === 'DELIVERED'
                                ? 'bg-[#15803D]/10 text-[#15803D]'
                                : 'bg-[#B91C1C]/10 text-[#B91C1C]'
                            }`}
                          >
                            {o.status}
                          </span>
                        </div>
                        <div className="mt-2 text-xs text-[#57534E]">
                          {(o.items_snapshot || [])
                            .map((i) => `${i.quantity}× ${i.name || i.dish_name || 'Dish'}`)
                            .join(', ')}
                        </div>
                        {o.status === 'DELIVERED' && (
                          <button
                            type="button"
                            onClick={() => handleReorder(o)}
                            className="mt-3 rounded-lg bg-[#1C1917] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#44403C]"
                          >
                            Reorder
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>
          </div>
        )}

        {/* TAB 4: GROUP ORDERS */}
        {activeTab === 'group' && (
          <div className="rounded-2xl border border-[#E6E2DC] bg-white p-5">
            <h2 className="font-serif text-xl">Group Order</h2>
            <p className="mt-1 text-xs text-[#57534E]">
              Share a link so friends can join with their diets and allergens — Twiggy Genie enforces the strictest diet and union of all allergens.
            </p>
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setGroupMode('single')}
                className={`rounded-xl border p-3 text-left transition ${
                  groupMode === 'single'
                    ? 'border-[#E85D04] bg-[#FFF7ED]'
                    : 'border-[#E6E2DC] bg-[#FAF9F6] hover:border-[#E85D04]/60'
                }`}
              >
                <div className="text-xs font-semibold text-[#1C1917]">Single Restaurant (Locked)</div>
                <div className="mt-0.5 text-[11px] text-[#57534E]">
                  First dish locks the restaurant so everyone orders from the same place.
                </div>
              </button>
              <button
                type="button"
                onClick={() => setGroupMode('multi')}
                className={`rounded-xl border p-3 text-left transition ${
                  groupMode === 'multi'
                    ? 'border-[#E85D04] bg-[#FFF7ED]'
                    : 'border-[#E6E2DC] bg-[#FAF9F6] hover:border-[#E85D04]/60'
                }`}
              >
                <div className="text-xs font-semibold text-[#1C1917]">Multi-Restaurant (Open)</div>
                <div className="mt-0.5 text-[11px] text-[#57534E]">
                  Anyone can add from any open restaurant; host orders all together.
                </div>
              </button>
            </div>
            <button
              onClick={handleCreateGroup}
              className="mt-3 rounded-lg bg-[#E85D04] px-4 py-2 text-sm font-semibold text-white hover:bg-[#C2410C]"
            >
              Create Shareable Group Link ({groupMode === 'multi' ? 'Multi-Restaurant' : 'Single Restaurant'})
            </button>

            {group && (
              <div className="mt-5 space-y-4 rounded-xl border border-[#E6E2DC] bg-[#FAF9F6] p-4 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6E2DC] pb-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium uppercase tracking-wide text-[#57534E]">
                      <span>Shareable Group Link</span>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        group.mode === 'multi'
                          ? 'bg-[#DCFCE7] text-[#15803D]'
                          : 'bg-[#FFF7ED] text-[#C2410C]'
                      }`}>
                        {group.mode === 'multi' ? 'Multi-Restaurant · Open' : 'Single Restaurant · Locked'}
                      </span>
                    </div>
                    <div className="tabular-metric font-semibold text-[#1C1917]">
                      {window.location.origin}/group/{group.share_code}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      const shareUrl = `${window.location.origin}/group/${group.share_code}`;
                      try {
                        await navigator.clipboard.writeText(shareUrl);
                        setNotice({ kind: 'safe', text: 'Group share link copied to clipboard.' });
                      } catch {
                        setNotice({ kind: 'amber', text: `Copy link manually: ${shareUrl}` });
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#E6E2DC] bg-white px-3 py-1.5 text-xs font-medium text-[#1C1917] hover:border-[#E85D04] hover:text-[#E85D04]"
                  >
                    <Copy className="h-3.5 w-3.5" /> Copy Share Link
                  </button>
                </div>

                <div className="rounded-lg border border-[#15803D]/30 bg-[#F0FDF4] p-3">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#15803D]">
                    <ShieldCheck className="h-4 w-4" /> Combined Group Safety Firewall
                  </div>
                  <div className="mt-2 grid gap-2 text-xs text-[#1C1917] sm:grid-cols-2">
                    <div>
                      Strictest diet:{' '}
                      <span className="rounded bg-[#15803D]/10 px-2 py-0.5 font-semibold uppercase text-[#15803D]">
                        {group.effective_diet}
                      </span>
                    </div>
                    <div>
                      Union allergens:{' '}
                      <strong className={group.union_allergens.length ? 'text-[#B91C1C]' : 'text-[#57534E]'}>
                        {group.union_allergens.length ? group.union_allergens.join(', ') : 'none'}
                      </strong>
                    </div>
                  </div>
                </div>

                <div>
                  <div className="text-xs font-semibold text-[#1C1917]">
                    Joined Participants ({group.participants?.length || 0})
                  </div>
                  {group.participants && group.participants.length > 0 ? (
                    <div className="mt-2 space-y-1.5">
                      {group.participants.map((p) => (
                        <div
                          key={p.id}
                          className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                            activeParticipantId === p.id
                              ? 'border-[#E85D04] bg-[#FFF7ED]'
                              : 'border-[#E6E2DC] bg-white'
                          }`}
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-[#1C1917]">{p.display_name}</span>
                            <span className="rounded bg-[#FFF7ED] px-2 py-0.5 font-semibold uppercase text-[#E85D04]">
                              {p.diet}
                            </span>
                            <span className="text-[#57534E]">
                              Allergens: {p.allergens?.length ? p.allergens.join(', ') : 'none'}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setActiveParticipantId(p.id);
                              const targetRest = group.restaurant_id || groupRestId || restaurants.find((r) => r.is_open)?.id || '';
                              if (targetRest) {
                                setGroupRestId(targetRest);
                                loadGroupMenuFor(group.share_code, p.id, targetRest);
                              }
                            }}
                            className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                              activeParticipantId === p.id
                                ? 'bg-[#E85D04] text-white'
                                : 'border border-[#E6E2DC] bg-white text-[#1C1917] hover:border-[#E85D04]'
                            }`}
                          >
                            {activeParticipantId === p.id ? 'Picking now' : `Pick as ${p.display_name}`}
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-1 text-xs text-[#57534E]">No participants yet. Add friends below.</p>
                  )}
                </div>

                <div className="border-t border-[#E6E2DC] pt-3">
                  <div className="text-xs font-semibold text-[#1C1917]">Add a Friend to This Group</div>
                  <form onSubmit={handleJoinGroup} className="mt-2 grid gap-2 sm:grid-cols-4">
                    <input
                      value={joinName}
                      onChange={(e) => setJoinName(e.target.value)}
                      placeholder="Friend name"
                      className="rounded-lg border border-[#E6E2DC] bg-white px-3 py-2 text-xs"
                    />
                    <select
                      value={joinDiet}
                      onChange={(e) => setJoinDiet(e.target.value as Diet)}
                      className="rounded-lg border border-[#E6E2DC] bg-white px-3 py-2 text-xs"
                    >
                      <option value="veg">Veg</option>
                      <option value="jain">Jain</option>
                      <option value="eggetarian">Eggetarian</option>
                      <option value="nonveg">Non-veg</option>
                    </select>
                    <input
                      value={joinAllergens}
                      onChange={(e) => setJoinAllergens(e.target.value)}
                      placeholder="Allergens (e.g. dairy)"
                      className="rounded-lg border border-[#E6E2DC] bg-white px-3 py-2 text-xs"
                    />
                    <button className="rounded-lg bg-[#1C1917] px-3 py-2 text-xs font-semibold text-white hover:bg-[#44403C]">
                      Join Group
                    </button>
                  </form>
                </div>

                {/* Per-Person Menu Picker */}
                {activeParticipantId && (
                  <div className="space-y-2.5 border-t border-[#E6E2DC] pt-3">
                    {(() => {
                      const activeP = group.participants.find((pt) => pt.id === activeParticipantId);
                      const lockedRestId = group.restaurant_id || '';
                      return (
                        <>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="text-xs font-semibold text-[#1C1917]">
                              Add Dishes for{' '}
                              <span className="text-[#E85D04]">{activeP?.display_name || 'Participant'}</span>{' '}
                              <span className="font-normal text-[#57534E]">
                                (checked against {activeP?.diet?.toUpperCase()} · allergens:{' '}
                                {activeP?.allergens?.length ? activeP.allergens.join(', ') : 'none'})
                              </span>
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <select
                              value={group.mode === 'multi' ? groupRestId : (lockedRestId || groupRestId)}
                              disabled={group.mode !== 'multi' && Boolean(lockedRestId) && (group.items?.length || 0) > 0}
                              onChange={(e) => {
                                const nextRest = e.target.value;
                                setGroupRestId(nextRest);
                                if (nextRest) {
                                  loadGroupMenuFor(group.share_code, activeParticipantId, nextRest);
                                } else {
                                  setGroupMenu([]);
                                }
                              }}
                              className="flex-1 rounded-lg border border-[#E6E2DC] bg-white px-3 py-2 text-xs"
                            >
                              <option value="">
                                {group.mode === 'multi'
                                  ? 'Pick any open restaurant to add dishes...'
                                  : 'Choose restaurant (first dish added locks it for everyone)...'}
                              </option>
                              {(groupRestaurants.length > 0 ? groupRestaurants : restaurants)
                                .filter((r) => r.is_open)
                                .map((r) => (
                                  <option key={r.id} value={r.id}>
                                    {r.name} ({r.cuisine} · {r.eta_mins}m)
                                  </option>
                                ))}
                            </select>
                            <button
                              type="button"
                              onClick={() =>
                                loadGroupMenuFor(
                                  group.share_code,
                                  activeParticipantId,
                                  lockedRestId || groupRestId
                                )
                              }
                              className="rounded-lg border border-[#E6E2DC] bg-white px-3 py-2 text-xs font-medium hover:border-[#E85D04]"
                            >
                              Load Menu
                            </button>
                          </div>
                          {group.mode === 'multi' ? (
                            <div className="text-[11px] text-[#15803D]">
                              Multi-restaurant mode: anyone can switch restaurants and add dishes to the shared bag.
                            </div>
                          ) : lockedRestId ? (
                            <div className="text-[11px] text-[#57534E]">
                              Restaurant locked to <strong>{group.restaurant_name || lockedRestId}</strong> for this group order.
                            </div>
                          ) : null}
                          {groupMenu.length > 0 && (
                            <div className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
                              {groupMenu.map((d) => (
                                <div
                                  key={d.id}
                                  className="flex items-center justify-between gap-2 rounded-lg border border-[#E6E2DC] bg-white px-3 py-2 text-xs"
                                >
                                  <div>
                                    <div className="font-medium text-[#1C1917]">{d.name}</div>
                                    <div className="text-[11px] text-[#57534E]">
                                      ₹{d.price} · {d.diet}
                                      {d.is_jain ? ' · Jain' : ''}
                                    </div>
                                    {!d.safe_for_user && (
                                      <div className="text-[11px] font-medium text-[#B91C1C]">
                                        {d.blocked_reason}
                                      </div>
                                    )}
                                  </div>
                                  {(() => {
                                    const existing = (group.items || []).find(
                                      (gi) => gi.participant_id === activeParticipantId && gi.dish_id === d.id
                                    );
                                    if (!existing) {
                                      return (
                                        <button
                                          type="button"
                                          disabled={!d.safe_for_user}
                                          onClick={() => handleAddGroupDish(d)}
                                          className="rounded-md bg-[#E85D04] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#C2410C] disabled:bg-[#E6E2DC] disabled:text-[#78716C]"
                                        >
                                          Add
                                        </button>
                                      );
                                    }
                                    return (
                                      <div className="flex items-center gap-1.5 rounded-md border border-[#E85D04] bg-[#FFF7ED] px-1 py-0.5">
                                        <button
                                          type="button"
                                          onClick={() => handleDecrementGroupDish(existing)}
                                          className="rounded p-0.5 text-[#E85D04] hover:bg-white"
                                          aria-label="Decrease group dish quantity"
                                        >
                                          <Minus className="h-3 w-3" />
                                        </button>
                                        <span className="tabular-metric min-w-[16px] text-center text-[11px] font-semibold text-[#1C1917]">
                                          {existing.quantity}
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() => handleAddGroupDish(d)}
                                          className="rounded p-0.5 text-[#E85D04] hover:bg-white"
                                          aria-label="Increase group dish quantity"
                                        >
                                          <Plus className="h-3 w-3" />
                                        </button>
                                      </div>
                                    );
                                  })()}
                                </div>
                              ))}
                            </div>
                          )}
                        </>
                      );
                    })()}
                  </div>
                )}

                {/* Tagged Group Bag */}
                <div className="border-t border-[#E6E2DC] pt-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#1C1917]">
                      Tagged Group Bag{group.restaurant_name ? ` · ${group.restaurant_name}` : ''} ({group.items?.length || 0} item(s))
                    </span>
                    <span className="tabular-metric text-xs font-semibold text-[#1C1917]">
                      Total: ₹{(group.group_total ?? 0).toFixed(0)}
                    </span>
                  </div>
                  {group.items && group.items.length > 0 ? (
                    group.mode === 'multi' && group.restaurants && group.restaurants.length > 0 ? (
                      <div className="mt-2 space-y-2.5">
                        {group.restaurants.map((rg) => (
                          <div key={rg.restaurant_id} className="rounded-xl border border-[#E6E2DC] bg-white p-2.5">
                            <div className="mb-1.5 flex items-center justify-between border-b border-[#F5F5F4] pb-1 text-xs">
                              <span className="font-semibold text-[#1C1917]">{rg.restaurant_name}</span>
                              <span className="tabular-metric font-semibold text-[#E85D04]">
                                ₹{rg.subtotal.toFixed(0)}
                              </span>
                            </div>
                            <div className="space-y-1.5">
                              {rg.items.map((item) => (
                                <div
                                  key={item.id}
                                  className="flex flex-wrap items-center justify-between gap-2 text-xs"
                                >
                                  <div>
                                    <span className="mr-1.5 rounded bg-[#FFF7ED] px-1.5 py-0.5 text-[10px] font-semibold text-[#E85D04]">
                                      {item.participant_name} ({item.participant_diet})
                                    </span>
                                    <span className="font-medium text-[#1C1917]">
                                      {item.quantity}× {item.dish_name}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <span className="tabular-metric font-semibold">₹{item.line_total.toFixed(0)}</span>
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveGroupDish(item.id)}
                                      className="text-[#78716C] hover:text-[#B91C1C]"
                                      title="Remove item"
                                    >
                                      <X className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="mt-2 space-y-1.5">
                        {group.items.map((item) => (
                          <div
                            key={item.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E6E2DC] bg-white px-3 py-2 text-xs"
                          >
                            <div>
                              <span className="mr-1.5 rounded bg-[#FFF7ED] px-1.5 py-0.5 text-[10px] font-semibold text-[#E85D04]">
                                {item.participant_name} ({item.participant_diet})
                              </span>
                              <span className="font-medium text-[#1C1917]">
                                {item.quantity}× {item.dish_name}
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="tabular-metric font-semibold">₹{item.line_total.toFixed(0)}</span>
                              <button
                                type="button"
                                onClick={() => handleRemoveGroupDish(item.id)}
                                className="text-[#78716C] hover:text-[#B91C1C]"
                                title="Remove item"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )
                  ) : (
                    <p className="mt-1 text-xs text-[#57534E]">
                      Select a participant above and load a restaurant menu to add tagged dishes.
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap gap-2 border-t border-[#E6E2DC] pt-3">
                  <button
                    type="button"
                    disabled={!group.items || group.items.length === 0}
                    onClick={handleCheckoutGroup}
                    className="rounded-lg bg-[#E85D04] px-4 py-2 text-xs font-semibold text-white hover:bg-[#C2410C] disabled:opacity-40"
                  >
                    Host: Move Group Bag to Cart &amp; Checkout
                  </button>
                  {group.mode === 'multi' && group.items && group.items.length > 0 && (
                    <button
                      type="button"
                      onClick={handlePlaceAllGroupOrders}
                      className="rounded-lg bg-[#1C1917] px-4 py-2 text-xs font-semibold text-white hover:bg-[#292524]"
                    >
                      Order All Restaurants ({group.restaurants?.length || 1}) · ₹{(group.group_total ?? 0).toFixed(0)}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 5: PROFILE */}
        {activeTab === 'profile' && (
          <form onSubmit={handleSaveProfile} className="space-y-4 rounded-2xl border border-[#E6E2DC] bg-white p-5">
            <h2 className="font-serif text-xl">Profile &amp; Safety Firewall</h2>
            <div>
              <label className="text-xs font-medium text-[#57534E]">Delivery address</label>
              <input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Your delivery address"
                className="mt-1 w-full rounded-lg border border-[#E6E2DC] px-3 py-2.5 text-sm"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="text-xs font-medium text-[#57534E]">City</label>
                <select
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E6E2DC] bg-white px-3 py-2.5 text-sm"
                >
                  {CITIES.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-[#57534E]">Diet</label>
                <select
                  value={diet}
                  onChange={(e) => setDiet(e.target.value as Diet)}
                  className="mt-1 w-full rounded-lg border border-[#E6E2DC] bg-white px-3 py-2.5 text-sm"
                >
                  <option value="veg">Veg</option>
                  <option value="jain">Jain</option>
                  <option value="eggetarian">Eggetarian</option>
                  <option value="nonveg">Non-veg</option>
                </select>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="text-xs font-medium text-[#57534E]">Allergens</label>
                <div className="mt-1">{renderAllergenSelector()}</div>
              </div>
              <div>
                <label className="text-xs font-medium text-[#57534E]">Default budget (₹)</label>
                <input
                  type="number"
                  value={budget}
                  onChange={(e) => setBudget(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-[#E6E2DC] px-3 py-2.5 text-sm"
                />
              </div>
            </div>
            <button className="rounded-lg bg-[#E85D04] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#C2410C]">
              Save Profile
            </button>
          </form>
        )}
      </main>


      {/* Unified Non-Colliding Floating Bottom Dock (Cart + Current Orders) */}
      {(() => {
        const groups = cart?.restaurants && cart.restaurants.length > 0 ? cart.restaurants : [];
        const showCartBar = Boolean(cart && cart.item_count > 0 && activeTab !== 'cart');
        const liveOrders = orders.filter((o) =>
          ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY'].includes(o.status)
        );
        const showOrdersBar = liveOrders.length > 0 && activeTab !== 'orders';
        if (!showCartBar && !showOrdersBar) return null;

        return (
          <div className="pointer-events-none fixed bottom-3 left-1/2 z-30 flex w-[calc(100%-2rem)] max-w-5xl -translate-x-1/2 flex-wrap items-end justify-end gap-2.5">
            {showCartBar && cart && (
              <div className="pointer-events-auto relative w-full max-w-xs">
                {floatingCartOpen && groups.length > 1 && (
                  <div className="mb-2 space-y-1.5 rounded-2xl border border-[#E6E2DC] bg-white p-2 shadow-xl">
                    <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-[#57534E]">
                      Your Carts ({groups.length}) — latest on top
                    </div>
                    {groups.map((rg) => (
                      <button
                        key={rg.restaurant_id}
                        type="button"
                        onClick={() => {
                          setSelectedCartRestId(rg.restaurant_id);
                          setFloatingCartOpen(false);
                          setActiveTab('cart');
                        }}
                        className="flex w-full items-center justify-between gap-2 rounded-xl border border-[#E6E2DC] bg-[#FAF9F6] px-3 py-2 text-left text-xs hover:border-[#E85D04] hover:bg-[#FFF7ED]"
                      >
                        <div>
                          <div className="font-semibold text-[#1C1917]">{rg.restaurant_name}</div>
                          <div className="text-[11px] text-[#57534E]">
                            {rg.items.reduce((a, b) => a + b.quantity, 0)} item(s)
                          </div>
                        </div>
                        <span className="tabular-metric font-semibold text-[#E85D04]">
                          ₹{rg.subtotal.toFixed(0)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (groups.length > 1) {
                      setFloatingCartOpen((v) => !v);
                    } else {
                      setSelectedCartRestId(groups[0]?.restaurant_id || null);
                      setActiveTab('cart');
                    }
                  }}
                  className="flex w-full items-center justify-between rounded-2xl bg-[#E85D04] px-4 py-2.5 text-white shadow-lg hover:bg-[#C2410C]"
                >
                  <div className="text-left">
                    <div className="text-xs font-semibold">
                      {groups.length > 1
                        ? `${groups.length} Restaurants in Cart`
                        : groups[0]?.restaurant_name || cart.restaurant?.name || 'Your Cart'}
                    </div>
                    <div className="text-[11px] text-white/90">
                      {cart.item_count} item(s) · ₹{cart.subtotal.toFixed(0)}
                    </div>
                  </div>
                  <span className="rounded-full bg-white/20 px-2.5 py-1 text-[10px] font-semibold">
                    {groups.length > 1 ? (floatingCartOpen ? 'Hide' : 'View Carts') : 'View Cart'}
                  </span>
                </button>
              </div>
            )}

            {showOrdersBar && (
              <div className="pointer-events-auto relative w-full max-w-sm">
                {floatingOrdersOpen && (
                  <div className="mb-2 space-y-1.5 rounded-2xl border border-[#E6E2DC] bg-white p-2 shadow-xl">
                    <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-[#57534E]">
                      Active Orders ({liveOrders.length}) — tap to track
                    </div>
                    {liveOrders.map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() => {
                          setActiveOrderId(o.id);
                          setOrderStatus(o.status);
                          setOrderEta(o.eta_mins);
                          lastEventIdRef.current = null;
                          setFloatingOrdersOpen(false);
                          setActiveTab('orders');
                        }}
                        className="flex w-full items-center justify-between gap-2 rounded-xl border border-[#E6E2DC] bg-[#FAF9F6] px-3 py-2 text-left text-xs hover:border-[#E85D04] hover:bg-[#FFF7ED]"
                      >
                        <div>
                          <div className="font-semibold text-[#1C1917]">{o.restaurant_name}</div>
                          <div className="text-[11px] text-[#57534E]">
                            ₹{Number(o.total_amount).toFixed(0)} · ETA {o.eta_mins}m
                          </div>
                        </div>
                        <span className="rounded-full bg-[#E85D04] px-2 py-0.5 text-[10px] font-semibold text-white">
                          {o.status}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (liveOrders.length === 1) {
                      const only = liveOrders[0];
                      setActiveOrderId(only.id);
                      setOrderStatus(only.status);
                      setOrderEta(only.eta_mins);
                      lastEventIdRef.current = null;
                      setActiveTab('orders');
                    } else {
                      setFloatingOrdersOpen((v) => !v);
                    }
                  }}
                  className="flex w-full items-center justify-between rounded-2xl bg-[#1C1917] px-4 py-2.5 text-white shadow-lg hover:bg-[#292524]"
                >
                  <div className="flex items-center gap-2.5 text-left">
                    <span className="flex h-2.5 w-2.5 rounded-full bg-[#4ADE80] animate-pulse" />
                    <div>
                      <div className="text-xs font-semibold">
                        Current Orders ({liveOrders.length})
                      </div>
                      <div className="text-[11px] text-[#D6D3D1]">
                        {liveOrders.length === 1
                          ? `${liveOrders[0].restaurant_name} · ${liveOrders[0].status} · ${liveOrders[0].eta_mins}m ETA`
                          : `${liveOrders.map((o) => o.restaurant_name).slice(0, 2).join(', ')}${liveOrders.length > 2 ? '…' : ''}`}
                      </div>
                    </div>
                  </div>
                  <span className="rounded-full bg-[#E85D04] px-2.5 py-1 text-[10px] font-semibold text-white">
                    {floatingOrdersOpen ? 'Hide' : liveOrders.length > 1 ? 'View All' : 'Track'}
                  </span>
                </button>
              </div>
            )}
          </div>
        );
      })()}
    </div>
  );
}

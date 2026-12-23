import React, { useEffect, useRef, useState } from 'react';
import {
  API_BASE,
  CartState,
  Diet,
  Dish,
  GroupSummary,
  OrderPreview,
  Restaurant,
  TraceEvent,
  UserProfile,
  addToCart,
  authHeaders,
  clearCartApi,
  createEvalSession,
  createGroupApi,
  fetchCart,
  fetchGroupApi,
  fetchMe,
  fetchMenu,
  fetchRestaurants,
  fetchSuggestion,
  joinGroupApi,
  placeOrderApi,
  previewOrderApi,
} from './api';

const STAGES = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];

interface ChatMsg {
  role: 'user' | 'assistant';
  content: string;
  traces?: TraceEvent[];
}

export default function App() {
  const [token, setToken] = useState<string>(() => localStorage.getItem('tg_token') || '');
  const [user, setUser] = useState<UserProfile | null>(null);
  const [city, setCity] = useState('Bengaluru');
  const [diet, setDiet] = useState<Diet>('veg');
  const [allergensInput, setAllergensInput] = useState('peanut');
  const [budget, setBudget] = useState(500);

  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [selectedRest, setSelectedRest] = useState<Restaurant | null>(null);
  const [menu, setMenu] = useState<Dish[]>([]);
  const [cart, setCart] = useState<CartState | null>(null);
  const [preview, setPreview] = useState<OrderPreview | null>(null);
  const [reconfirmed, setReconfirmed] = useState(false);

  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);
  const [orderStatus, setOrderStatus] = useState<string>('PLACED');
  const [orderEta, setOrderEta] = useState<number>(0);

  const [chatInput, setChatInput] = useState('');
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [pendingCid, setPendingCid] = useState<string | null>(null);
  const [streaming, setStreaming] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'safe' | 'amber' | 'crimson'; text: string } | null>(null);
  const [suggestion, setSuggestion] = useState<{ headline: string; prompt: string } | null>(null);

  const [groupCode, setGroupCode] = useState<string>(() => {
    const m = window.location.pathname.match(/^\/group\/([^/]+)$/);
    return m ? m[1] : '';
  });
  const [group, setGroup] = useState<GroupSummary | null>(null);
  const [joinName, setJoinName] = useState('');
  const [joinDiet, setJoinDiet] = useState<Diet>('veg');
  const [joinAllergens, setJoinAllergens] = useState('');

  const abortRef = useRef<AbortController | null>(null);

  async function bootstrap(activeToken: string) {
    const me = await fetchMe(activeToken);
    setUser(me);
    setCity(me.city);
    const [rests, cartState, sug] = await Promise.all([
      fetchRestaurants(activeToken, me.city),
      fetchCart(activeToken),
      fetchSuggestion(activeToken),
    ]);
    setRestaurants(rests);
    setCart(cartState);
    if (sug?.suggestion) setSuggestion(sug.suggestion);
  }

  useEffect(() => {
    if (!token) return;
    bootstrap(token).catch(() => {
      localStorage.removeItem('tg_token');
      setToken('');
    });
  }, [token]);

  useEffect(() => {
    if (groupCode) {
      fetchGroupApi(groupCode).then(setGroup).catch(() => setGroup(null));
    }
  }, [groupCode]);

  // Live SSE Order Tracking (G3)
  useEffect(() => {
    if (!activeOrderId || !token) return;
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    (async () => {
      const res = await fetch(`${API_BASE}/api/orders/${activeOrderId}/stream`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) return;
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
          const dataLine = block.split('\n').find((l) => l.startsWith('data:'));
          if (!dataLine) continue;
          const payload = JSON.parse(dataLine.slice(5).trim());
          setOrderStatus(payload.status);
          setOrderEta(payload.eta_mins);
        }
      }
    })().catch(() => {});

    return () => ctrl.abort();
  }, [activeOrderId, token]);

  async function handleStartSession(e: React.FormEvent) {
    e.preventDefault();
    const allergens = allergensInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const t = await createEvalSession({ diet, allergens, city, budget });
    localStorage.setItem('tg_token', t);
    setToken(t);
    setNotice({ kind: 'safe', text: `Session ready (${diet} · ${city}).` });
  }

  async function handleOpenMenu(r: Restaurant) {
    if (!token) return;
    const data = await fetchMenu(token, r.id);
    setSelectedRest(data.restaurant);
    setMenu(data.items);
  }

  async function handleAddDish(d: Dish) {
    if (!token) return;
    try {
      const next = await addToCart(token, d.id, 1);
      setCart(next);
      setPreview(null);
      setNotice({ kind: 'safe', text: `Added ${d.name} to cart (v${next.version}).` });
    } catch (err) {
      setNotice({ kind: 'crimson', text: (err as Error).message });
    }
  }

  async function handlePreview() {
    if (!token) return;
    try {
      const p = await previewOrderApi(token);
      setPreview(p);
      setPendingCid(p.confirmation_id);
      setReconfirmed(false);
      setNotice(
        p.requires_reconfirm
          ? { kind: 'amber', text: 'Total exceeds ₹2,000 — check re-confirm before placing.' }
          : { kind: 'safe', text: `Preview minted: ${p.confirmation_id}` }
      );
    } catch (err) {
      setNotice({ kind: 'crimson', text: (err as Error).message });
    }
  }

  async function handlePlaceOrder() {
    if (!token || !preview) return;
    try {
      const placed = await placeOrderApi(token, preview.confirmation_id, reconfirmed);
      setActiveOrderId(placed.id);
      setOrderStatus(placed.status);
      setOrderEta(placed.eta_mins);
      setPreview(null);
      setPendingCid(null);
      setCart(await fetchCart(token));
      setNotice({ kind: 'safe', text: `Order placed with ${placed.restaurant_name}.` });
    } catch (err) {
      setNotice({ kind: 'crimson', text: (err as Error).message });
    }
  }

  async function handleSendChat(textOverride?: string) {
    const content = (textOverride ?? chatInput).trim();
    if (!content || !token || streaming) return;
    setChatInput('');
    setStreaming(true);
    setMessages((prev) => [...prev, { role: 'user', content }, { role: 'assistant', content: '', traces: [] }]);

    try {
      const res = await fetch(`${API_BASE}/api/agent/chat`, {
        method: 'POST',
        headers: authHeaders(token),
        body: JSON.stringify({
          message: content,
          pending_confirmation_id: pendingCid,
          reconfirmed,
        }),
      });
      if (!res.body) throw new Error('No stream');
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const chunks = buf.split('\n\n');
        buf = chunks.pop() || '';
        for (const chunk of chunks) {
          const evLine = chunk.split('\n').find((l) => l.startsWith('event:'));
          const dataLine = chunk.split('\n').find((l) => l.startsWith('data:'));
          if (!evLine || !dataLine) continue;
          const ev = evLine.slice(6).trim();
          const payload = JSON.parse(dataLine.slice(5).trim());
          setMessages((prev) => {
            const copy = [...prev];
            const last = { ...copy[copy.length - 1] };
            if (ev === 'trace') {
              last.traces = [...(last.traces || []), payload as TraceEvent];
            } else if (ev === 'token') {
              last.content += payload.text;
              if ('speechSynthesis' in window && payload.text) {
                window.speechSynthesis.cancel();
                window.speechSynthesis.speak(new SpeechSynthesisUtterance(payload.text.replace(/\*\*/g, '')));
              }
            } else if (ev === 'done') {
              if (payload.pending_confirmation_id) setPendingCid(payload.pending_confirmation_id);
              if (payload.order?.id) {
                setActiveOrderId(payload.order.id);
                setOrderStatus(payload.order.status);
                setOrderEta(payload.order.eta_mins);
              }
            }
            copy[copy.length - 1] = last;
            return copy;
          });
        }
      }
      setCart(await fetchCart(token));
    } catch (err) {
      setNotice({ kind: 'crimson', text: (err as Error).message });
    } finally {
      setStreaming(false);
    }
  }

  function handleVoiceInput() {
    const SpeechRec = (window as unknown as { SpeechRecognition?: any; webkitSpeechRecognition?: any }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: any }).webkitSpeechRecognition;
    if (!SpeechRec) {
      setNotice({ kind: 'amber', text: 'Voice input requires Chrome/Edge Web Speech API.' });
      return;
    }
    const rec = new SpeechRec();
    rec.lang = 'en-IN';
    rec.onresult = (e: any) => {
      const transcript = e.results[0][0].transcript;
      setChatInput(transcript);
      handleSendChat(transcript);
    };
    rec.start();
  }

  async function handleCreateGroup() {
    if (!token) return;
    const g = await createGroupApi(token, city, selectedRest?.id);
    setGroup(g);
    setGroupCode(g.share_code);
    window.history.pushState({}, '', `/group/${g.share_code}`);
    setNotice({ kind: 'safe', text: `Group link ready: /group/${g.share_code}` });
  }

  async function handleJoinGroup(e: React.FormEvent) {
    e.preventDefault();
    if (!groupCode || !joinName.trim()) return;
    const g = await joinGroupApi(groupCode, {
      display_name: joinName.trim(),
      diet: joinDiet,
      allergens: joinAllergens.split(',').map((s) => s.trim()).filter(Boolean),
    });
    setGroup(g);
    setJoinName('');
    setJoinAllergens('');
  }

  if (!token || !user) {
    return (
      <div className="min-h-screen bg-[#F4F6F5] px-6 py-14">
        <div className="mx-auto max-w-xl rounded-lg border border-[#DCE2DF] bg-white p-8">
          <div className="mb-1 text-xs font-medium uppercase tracking-[0.14em] text-[#0F5C4D]">
            Coastal · Malabar Food Commerce
          </div>
          <h1 className="font-serif text-3xl font-normal tracking-tight text-[#11181C]">Twiggy Genie</h1>
          <p className="mt-2 text-sm text-[#11181C]/75">
            Set your dietary firewall profile to launch an isolated session with MCP tools and live SSE order tracking.
          </p>
          <form onSubmit={handleStartSession} className="mt-6 space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <label className="text-xs font-medium uppercase tracking-wide text-[#11181C]/70">
                Diet
                <select
                  value={diet}
                  onChange={(e) => setDiet(e.target.value as Diet)}
                  className="mt-1 block w-full rounded border border-[#DCE2DF] bg-white px-3 py-2 text-sm text-[#11181C]"
                >
                  <option value="veg">veg</option>
                  <option value="jain">jain</option>
                  <option value="eggetarian">eggetarian</option>
                  <option value="nonveg">nonveg</option>
                </select>
              </label>
              <label className="text-xs font-medium uppercase tracking-wide text-[#11181C]/70">
                City
                <select
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="mt-1 block w-full rounded border border-[#DCE2DF] bg-white px-3 py-2 text-sm text-[#11181C]"
                >
                  {['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'].map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </label>
            </div>
            <label className="block text-xs font-medium uppercase tracking-wide text-[#11181C]/70">
              Allergens (comma-separated)
              <input
                value={allergensInput}
                onChange={(e) => setAllergensInput(e.target.value)}
                placeholder="peanut, dairy, shellfish"
                className="mt-1 block w-full rounded border border-[#DCE2DF] px-3 py-2 text-sm text-[#11181C]"
              />
            </label>
            <label className="block text-xs font-medium uppercase tracking-wide text-[#11181C]/70">
              Per-meal Budget (₹)
              <input
                type="number"
                value={budget}
                onChange={(e) => setBudget(Number(e.target.value))}
                className="tabular-metric mt-1 block w-full rounded border border-[#DCE2DF] px-3 py-2 text-sm text-[#11181C]"
              />
            </label>
            <button
              type="submit"
              className="w-full rounded bg-[#0F5C4D] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#0B473B]"
            >
              Launch Genie Session
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F4F6F5] text-[#11181C]">
      {/* Minimal Editorial Header */}
      <header className="border-b border-[#DCE2DF] bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
          <div className="flex items-baseline gap-4">
            <h1 className="font-serif text-2xl text-[#11181C]">Twiggy Genie</h1>
            <span className="text-xs uppercase tracking-[0.12em] text-[#0F5C4D]">
              {user.city} · {user.diet}
              {user.allergens.length > 0 ? ` · no ${user.allergens.join(', ')}` : ''}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={handleCreateGroup}
              className="rounded border border-[#DCE2DF] px-3 py-1.5 text-xs font-medium text-[#11181C] hover:border-[#0F5C4D]"
            >
              Start Group Order
            </button>
            <button
              onClick={() => {
                localStorage.removeItem('tg_token');
                setToken('');
                setUser(null);
              }}
              className="text-xs text-[#11181C]/70 hover:text-[#9E1C2E]"
            >
              Reset Profile
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-7xl grid-cols-1 gap-6 px-6 py-6 lg:grid-cols-12">
        {/* Left: Catalog & Group View */}
        <section className="space-y-6 lg:col-span-7">
          {notice && (
            <div
              className={`rounded border px-4 py-2.5 text-sm ${
                notice.kind === 'safe'
                  ? 'border-[#1F6E54]/30 bg-white text-[#1F6E54]'
                  : notice.kind === 'amber'
                  ? 'border-[#B86B14]/40 bg-white text-[#B86B14]'
                  : 'border-[#9E1C2E]/40 bg-white text-[#9E1C2E]'
              }`}
            >
              {notice.text}
            </div>
          )}

          {suggestion && (
            <div className="flex items-center justify-between rounded border border-[#DCE2DF] bg-white px-5 py-3">
              <div>
                <div className="text-xs uppercase tracking-[0.1em] text-[#0F5C4D]">{suggestion.headline}</div>
                <div className="text-sm text-[#11181C]/80">{suggestion.prompt}</div>
              </div>
              <button
                onClick={() => handleSendChat(suggestion.prompt)}
                className="rounded border border-[#0F5C4D] px-3 py-1 text-xs font-medium text-[#0F5C4D] hover:bg-[#0F5C4D] hover:text-white"
              >
                Ask Genie
              </button>
            </div>
          )}

          {group && (
            <div className="rounded border border-[#DCE2DF] bg-white p-5">
              <div className="flex items-center justify-between">
                <h2 className="font-serif text-lg">Group Order · <span className="tabular-metric">{group.share_code}</span></h2>
                <span className="text-xs font-medium text-[#0F5C4D]">
                  Effective: {group.effective_diet} · Union allergens: {group.union_allergens.join(', ') || 'none'}
                </span>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {group.participants.map((p) => (
                  <span key={p.id} className="rounded border border-[#DCE2DF] px-2 py-1 text-xs">
                    {p.display_name} ({p.diet})
                  </span>
                ))}
              </div>
              <form onSubmit={handleJoinGroup} className="mt-4 flex flex-wrap gap-2">
                <input
                  value={joinName}
                  onChange={(e) => setJoinName(e.target.value)}
                  placeholder="Friend name"
                  className="rounded border border-[#DCE2DF] px-2.5 py-1 text-xs"
                />
                <select value={joinDiet} onChange={(e) => setJoinDiet(e.target.value as Diet)} className="rounded border border-[#DCE2DF] px-2 py-1 text-xs">
                  <option value="veg">veg</option>
                  <option value="jain">jain</option>
                  <option value="eggetarian">eggetarian</option>
                  <option value="nonveg">nonveg</option>
                </select>
                <input
                  value={joinAllergens}
                  onChange={(e) => setJoinAllergens(e.target.value)}
                  placeholder="Allergens (e.g. cashew)"
                  className="rounded border border-[#DCE2DF] px-2.5 py-1 text-xs"
                />
                <button type="submit" className="rounded bg-[#0F5C4D] px-3 py-1 text-xs text-white">Join</button>
              </form>
            </div>
          )}

          {selectedRest ? (
            <div className="rounded border border-[#DCE2DF] bg-white p-5">
              <div className="flex items-start justify-between border-b border-[#DCE2DF] pb-4">
                <div>
                  <button onClick={() => setSelectedRest(null)} className="mb-1 text-xs text-[#0F5C4D] hover:underline">
                    ← All restaurants
                  </button>
                  <h2 className="font-serif text-2xl">{selectedRest.name}</h2>
                  <div className="mt-1 text-xs text-[#11181C]/70">
                    {selectedRest.cuisine} · {selectedRest.city} · ETA{' '}
                    <span className="tabular-metric">{selectedRest.eta_mins}m</span>
                    {!selectedRest.is_open && <span className="ml-2 font-medium text-[#9E1C2E]">Closed</span>}
                    {selectedRest.injection_detected && (
                      <span className="ml-2 font-medium text-[#B86B14]">Untrusted text sanitized</span>
                    )}
                  </div>
                </div>
              </div>
              <div className="divide-y divide-[#DCE2DF]">
                {menu.map((d) => (
                  <div key={d.id} className="flex items-center justify-between py-3">
                    <div>
                      <div className="flex items-center gap-2 text-sm font-medium">
                        <span>{d.name}</span>
                        <span className="tabular-metric text-xs font-normal text-[#11181C]/70">₹{d.price}</span>
                        {d.safe_for_user ? (
                          <span className="text-[11px] font-medium text-[#1F6E54]">Safe</span>
                        ) : (
                          <span className="text-[11px] font-medium text-[#9E1C2E]">Blocked</span>
                        )}
                      </div>
                      {d.blocked_reason && (
                        <div className="text-xs text-[#9E1C2E]">{d.blocked_reason}</div>
                      )}
                    </div>
                    <button
                      onClick={() => handleAddDish(d)}
                      disabled={!d.safe_for_user || !selectedRest.is_open}
                      className="rounded border border-[#0F5C4D] px-3 py-1 text-xs font-medium text-[#0F5C4D] hover:bg-[#0F5C4D] hover:text-white disabled:border-[#DCE2DF] disabled:text-[#11181C]/35"
                    >
                      Add
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="divide-y divide-[#DCE2DF] rounded border border-[#DCE2DF] bg-white">
              {restaurants.map((r) => (
                <div
                  key={r.id}
                  onClick={() => handleOpenMenu(r)}
                  className="flex cursor-pointer items-center justify-between px-5 py-4 hover:bg-[#F4F6F5]/60"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-[#11181C]">{r.name}</span>
                      <span className="tabular-metric text-xs text-[#11181C]/60">{r.id}</span>
                      {!r.is_open && <span className="text-xs font-medium text-[#9E1C2E]">Closed</span>}
                      {r.injection_detected && (
                        <span className="text-xs font-medium text-[#B86B14]">Sanitized</span>
                      )}
                    </div>
                    <div className="mt-0.5 text-xs text-[#11181C]/70">
                      {r.cuisine} · Rating <span className="tabular-metric">{r.rating}</span>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="tabular-metric text-sm font-medium text-[#0F5C4D]">{r.eta_mins}m</div>
                    {r.min_dish_price != null && (
                      <div className="tabular-metric text-xs text-[#11181C]/60">from ₹{r.min_dish_price}</div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Right: Genie Agent, Cart & Live Order SSE */}
        <aside className="space-y-6 lg:col-span-5">
          {/* Genie Chat */}
          <div className="flex h-[360px] flex-col rounded border border-[#DCE2DF] bg-white">
            <div className="flex items-center justify-between border-b border-[#DCE2DF] px-4 py-3">
              <h2 className="font-serif text-lg">Genie Assistant</h2>
              <button
                onClick={handleVoiceInput}
                className="rounded border border-[#DCE2DF] px-2.5 py-1 text-xs hover:border-[#0F5C4D]"
              >
                Voice In
              </button>
            </div>
            <div className="flex-1 space-y-3 overflow-y-auto p-4 text-sm">
              {messages.length === 0 && (
                <div className="text-xs text-[#11181C]/60">
                  Try: “ek South Indian breakfast under 300 bina peanut jaldi” or “something nice”.
                </div>
              )}
              {messages.map((m, idx) => (
                <div key={idx} className={m.role === 'user' ? 'text-right' : 'text-left'}>
                  <div
                    className={`inline-block max-w-[90%] rounded px-3 py-2 text-left text-xs leading-relaxed ${
                      m.role === 'user'
                        ? 'bg-[#0F5C4D] text-white'
                        : 'border border-[#DCE2DF] bg-[#F4F6F5] text-[#11181C]'
                    }`}
                  >
                    {m.content || (streaming ? 'Thinking...' : '')}
                  </div>
                  {m.traces && m.traces.length > 0 && (
                    <div className="mt-1 space-y-0.5 text-[11px] text-[#11181C]/60">
                      {m.traces.map((t, ti) => (
                        <div key={ti} className="tabular-metric">
                          {t.tool} · {t.latency_ms}ms {t.is_error ? '(blocked)' : ''}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
            <div className="flex gap-2 border-t border-[#DCE2DF] p-3">
              <input
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSendChat()}
                placeholder="Ask Genie in English or Hinglish..."
                className="flex-1 rounded border border-[#DCE2DF] px-3 py-1.5 text-xs"
              />
              <button
                onClick={() => handleSendChat()}
                disabled={streaming}
                className="rounded bg-[#0F5C4D] px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
              >
                Send
              </button>
            </div>
          </div>

          {/* Cart & Preview Gate */}
          <div className="rounded border border-[#DCE2DF] bg-white p-4">
            <div className="flex items-center justify-between border-b border-[#DCE2DF] pb-2">
              <h2 className="font-serif text-lg">Cart</h2>
              <span className="tabular-metric text-xs text-[#11181C]/60">v{cart?.version ?? 1}</span>
            </div>
            {cart && cart.items.length > 0 ? (
              <div className="mt-3 space-y-2 text-xs">
                {cart.items.map((item) => (
                  <div key={item.dish_id} className="flex justify-between">
                    <span>{item.quantity} × {item.dish_name}</span>
                    <span className="tabular-metric">₹{item.line_total}</span>
                  </div>
                ))}
                <div className="flex justify-between border-t border-[#DCE2DF] pt-2 text-sm font-medium">
                  <span>Subtotal</span>
                  <span className="tabular-metric">₹{cart.subtotal}</span>
                </div>
                {preview && (
                  <div
                    className={`rounded border p-2.5 text-xs ${
                      preview.requires_reconfirm
                        ? 'border-[#B86B14] text-[#B86B14]'
                        : 'border-[#1F6E54] text-[#1F6E54]'
                    }`}
                  >
                    <div className="tabular-metric">confirmation_id: {preview.confirmation_id}</div>
                    <div>ETA <span className="tabular-metric">{preview.eta_mins}m</span></div>
                    {preview.requires_reconfirm && (
                      <label className="mt-2 flex items-center gap-2 text-[#11181C]">
                        <input type="checkbox" checked={reconfirmed} onChange={(e) => setReconfirmed(e.target.checked)} />
                        I confirm placing this order over ₹2,000
                      </label>
                    )}
                  </div>
                )}
                <div className="flex gap-2 pt-2">
                  <button
                    onClick={preview ? handlePlaceOrder : handlePreview}
                    disabled={Boolean(preview?.requires_reconfirm && !reconfirmed)}
                    className="flex-1 rounded bg-[#0F5C4D] px-3 py-2 text-xs font-medium text-white disabled:opacity-40"
                  >
                    {preview ? 'Confirm & Place Order' : 'Preview Order'}
                  </button>
                  <button
                    onClick={async () => {
                      setCart(await clearCartApi(token));
                      setPreview(null);
                    }}
                    className="rounded border border-[#DCE2DF] px-3 py-2 text-xs"
                  >
                    Clear
                  </button>
                </div>
              </div>
            ) : (
              <div className="py-4 text-xs text-[#11181C]/60">Cart is empty.</div>
            )}
          </div>

          {/* Live Order Tracker (SSE) */}
          {activeOrderId && (
            <div className="rounded border border-[#DCE2DF] bg-white p-4">
              <div className="flex items-center justify-between">
                <h2 className="font-serif text-lg">Live Order</h2>
                <span className="tabular-metric text-xs font-medium text-[#0F5C4D]">ETA {orderEta}m</span>
              </div>
              <div className="mt-3 space-y-1.5">
                {STAGES.map((stage, idx) => {
                  const curIdx = STAGES.indexOf(orderStatus);
                  const done = curIdx >= idx;
                  return (
                    <div key={stage} className={`flex items-center justify-between text-xs ${done ? 'font-medium text-[#0F5C4D]' : 'text-[#11181C]/40'}`}>
                      <span>{stage}</span>
                      <span className="tabular-metric">{done ? '●' : '○'}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </aside>
      </main>
    </div>
  );
}

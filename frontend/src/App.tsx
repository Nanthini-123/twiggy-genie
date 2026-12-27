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
  Phone,
  PhoneOff,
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
  forgotPasswordApi,
  resetPasswordApi,
  changePasswordApi,
  deleteAccountApi,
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
  placeAllCartOrdersApi,
  placeOrderApi,
  previewOrderApi,
  removeGroupItemApi,
  setCartQtyApi,
  signupApi,
  updateGroupRestaurantApi,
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
  liveStatus?: string;
  liveEta?: number;
}

type AuthTab = 'login' | 'signup' | 'guest';
type AppTab = 'chat' | 'menu' | 'picks' | 'cart' | 'orders' | 'group' | 'profile';

export default function App() {
  const [token, setToken] = useState<string>(() => localStorage.getItem('tg_token') || '');
  const [user, setUser] = useState<UserProfile | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<{
    title: string;
    message: string;
    cancelLabel?: string;
    confirmLabel: string;
    tone?: 'orange' | 'crimson';
    resolve: (accepted: boolean) => void;
  } | null>(null);

  function askConfirm(opts: {
    title: string;
    message: string;
    cancelLabel?: string;
    confirmLabel: string;
    tone?: 'orange' | 'crimson';
  }): Promise<boolean> {
    return new Promise((resolve) => {
      setConfirmDialog({ ...opts, resolve });
    });
  }

  useEffect(() => {
    if (!confirmDialog) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        confirmDialog?.resolve(false);
        setConfirmDialog(null);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmDialog]);
  const [activeTab, setActiveTab] = useState<AppTab>('chat');
  const [showChatTracker, setShowChatTracker] = useState(false);
  useEffect(() => {
    if (!showChatTracker || !token || activeTab !== 'chat') return;
    refreshOrders(token);
    const id = window.setInterval(() => {
      refreshOrders(token);
    }, 4000);
    return () => window.clearInterval(id);
  }, [showChatTracker, token, activeTab]);



  const [authTab, setAuthTab] = useState<'login' | 'signup' | 'guest' | 'forgot'>('login');
  const [forgotEmail, setForgotEmail] = useState('');
  const [resetTokenInput, setResetTokenInput] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [resetConfirmPassword, setResetConfirmPassword] = useState('');
  const [resetTokenSent, setResetTokenSent] = useState(false);
  const [showResetNewPw, setShowResetNewPw] = useState(false);
  const [showResetConfirmPw, setShowResetConfirmPw] = useState(false);
  const [currPw, setCurrPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmNewPw, setConfirmNewPw] = useState('');
  const [showCurrPw, setShowCurrPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmNewPw, setShowConfirmNewPw] = useState(false);
  const [pwBusy, setPwBusy] = useState(false);
  const [showProfileReset, setShowProfileReset] = useState(false);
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
  const [browseSearch, setBrowseSearch] = useState('');
  const [browseOpenOnly, setBrowseOpenOnly] = useState(false);
  const [browseMaxPrice, setBrowseMaxPrice] = useState(0);
  const [browseCuisine, setBrowseCuisine] = useState('');
  const [browseMaxEta, setBrowseMaxEta] = useState(0);
  const [browseSort, setBrowseSort] = useState<'rating' | 'eta' | 'price' | 'name'>('rating');
  const [browseAllergen, setBrowseAllergen] = useState('');
  const [menuCustomAllergen, setMenuCustomAllergen] = useState('');
  const [menuSearch, setMenuSearch] = useState('');
  const [menuMaxPrice, setMenuMaxPrice] = useState(0);
  const [menuDietFilter, setMenuDietFilter] = useState<'all' | Diet>('all');
  const [menuSafeOnly, setMenuSafeOnly] = useState(false);
  const [menuExcludeAllergens, setMenuExcludeAllergens] = useState<string[]>([]);
  const [menuSpiceFilter, setMenuSpiceFilter] = useState<'all' | 'mild' | 'medium' | 'spicy'>('all');
  const [menuSort, setMenuSort] = useState<'recommended' | 'price_asc' | 'price_desc' | 'rating'>('recommended');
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
  const [voiceCallActive, setVoiceCallActive] = useState(false);
  const [voiceLang, setVoiceLang] = useState<'en-IN' | 'hi-IN'>('en-IN');
  const [liveStatus, setLiveStatus] = useState<'idle' | 'listening' | 'thinking' | 'speaking'>('idle');
  const [liveTranscript, setLiveTranscript] = useState('');
  const [liveLastReply, setLiveLastReply] = useState('');
  const liveTimerRef = useRef<number | null>(null);
  const liveBufferRef = useRef('');
  const liveRecRef = useRef<{ stop: () => void; onresult: unknown; onerror: unknown; onend: unknown; onspeechstart?: unknown } | null>(null);
  const liveSendingRef = useRef(false);
  const lastSpokenTextRef = useRef('');
  const lastSpeakEndRef = useRef(0);
  const liveIdleTimerRef = useRef<number | null>(null);
  const liveSpeakGenRef = useRef(0);
  const LIVE_IDLE_TIMEOUT_MS = 3 * 60 * 1000;
  const voiceCallRef = useRef(false);
  const [showOtherAllergen, setShowOtherAllergen] = useState(false);
  const [otherAllergenText, setOtherAllergenText] = useState('');

  function clearLiveIdleTimer() {
    if (liveIdleTimerRef.current) {
      window.clearTimeout(liveIdleTimerRef.current);
      liveIdleTimerRef.current = null;
    }
  }

  function resetLiveIdleTimer() {
    clearLiveIdleTimer();
    if (!voiceCallRef.current) return;
    liveIdleTimerRef.current = window.setTimeout(() => {
      if (voiceCallRef.current) {
        stopLiveCall();
        setNotice({ kind: 'amber', text: 'Live call ended after 3 minutes of inactivity. Tap Live anytime to resume.' });
      }
    }, LIVE_IDLE_TIMEOUT_MS);
  }

  function stopLiveRecOnly() {
    if (liveTimerRef.current) {
      window.clearTimeout(liveTimerRef.current);
      liveTimerRef.current = null;
    }
    if (liveRecRef.current) {
      try {
        liveRecRef.current.onresult = null;
        liveRecRef.current.onerror = null;
        liveRecRef.current.onend = null;
        liveRecRef.current.stop();
      } catch {
        // ignore
      }
      liveRecRef.current = null;
    }
  }

  function isInterruptPhrase(transcript: string): boolean {
    return /\b(?:stop|wait|ruko|ruk|hold on|excuse me|hey genie|genie|cancel|quiet|mute|bas|suno|pause|listen|shut up|band karo|actually|no wait|change that|instead)\b/i.test(
      transcript.trim()
    );
  }

  function normalizeForEcho(raw: string): string {
    const numMap: Record<string, string> = {
      zero: '0', one: '1', two: '2', three: '3', four: '4',
      five: '5', six: '6', seven: '7', eight: '8', nine: '9',
      rs: 'rupees', rupee: 'rupees', inr: 'rupees',
      ether: 'eta', either: 'eta', eater: 'eta', data: 'eta',
      min: 'mins', minute: 'mins', minutes: 'mins',
      star: 'rating', stars: 'rating',
    };
    return raw
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => numMap[w] || w)
      .join(' ')
      .trim();
  }

  function fuzzyWordMatch(a: string, b: string): boolean {
    if (a === b) return true;
    const bothDigits = /^\d+$/.test(a) && /^\d+$/.test(b);
    if (bothDigits) {
      if (a.length >= 2 && b.length >= 2 && (a.includes(b) || b.includes(a))) return true;
      if (a.length >= 2 && b.length >= 2 && Math.abs(Number(a) - Number(b)) <= 5) return true;
    }
    if (a.length >= 3 && b.length >= 3) {
      if (a.slice(0, 3) === b.slice(0, 3)) return true;
      if (a.includes(b) || b.includes(a)) return true;
    }
    if (Math.abs(a.length - b.length) <= 1 && Math.min(a.length, b.length) >= 3) {
      let i = 0;
      let j = 0;
      let edits = 0;
      while (i < a.length && j < b.length) {
        if (a[i] === b[j]) {
          i += 1;
          j += 1;
        } else {
          edits += 1;
          if (edits > 1) return false;
          if (a.length > b.length) i += 1;
          else if (b.length > a.length) j += 1;
          else {
            i += 1;
            j += 1;
          }
        }
      }
      return edits + (a.length - i) + (b.length - j) <= 1;
    }
    return false;
  }

  function isPriceOrEtaEchoFragment(tNorm: string): boolean {
    const tokens = tNorm.split(' ').filter(Boolean);
    if (tokens.length === 0) return false;
    const metaSet = new Set(['rupees', 'eta', 'mins', 'rating', 'to', 'from', 'around', 'about', 'for', 'and', 'rs']);
    let metaOrNum = 0;
    for (const tk of tokens) {
      if (/^\d+$/.test(tk) || metaSet.has(tk)) metaOrNum += 1;
    }
    return metaOrNum >= 2 && metaOrNum / tokens.length >= 0.6;
  }

  function isLikelyGenieEcho(transcript: string, duringSpeech = false): boolean {
    const spoken = lastSpokenTextRef.current;
    if (!spoken) return false;
    if (isInterruptPhrase(transcript)) return false;
    const tNorm = normalizeForEcho(transcript);
    const sNorm = normalizeForEcho(spoken);
    if (!tNorm) return true;
    if (tNorm.length >= 4 && sNorm.includes(tNorm)) return true;
    const msSinceSpeak = Date.now() - lastSpeakEndRef.current;
    if ((duringSpeech || msSinceSpeak < 6000) && isPriceOrEtaEchoFragment(tNorm)) return true;
    const tWords = tNorm.split(' ').filter((w) => w.length >= 1);
    const sWords = sNorm.split(' ').filter((w) => w.length >= 1);
    if (tWords.length === 0) return true;
    let hits = 0;
    for (const tw of tWords) {
      if (sWords.some((sw) => fuzzyWordMatch(tw, sw))) hits += 1;
    }
    const ratio = hits / tWords.length;
    if (duringSpeech) {
      if (tWords.length === 1) return ratio >= 0.9 || tWords[0].length < 4;
      return ratio >= 0.35;
    }
    return msSinceSpeak < 5000 && ratio >= 0.4;
  }

  function splitSpeechChunks(text: string): string[] {
    const sentences = text.split(/(?<=[.!?\n])\s+/).map((x) => x.trim()).filter(Boolean);
    const chunks: string[] = [];
    let current = '';
    for (const part of sentences) {
      if ((current + ' ' + part).trim().length <= 220) {
        current = (current + ' ' + part).trim();
      } else {
        if (current) chunks.push(current);
        current = part.length <= 220 ? part : part.slice(0, 220);
      }
    }
    if (current) chunks.push(current);
    return chunks.length > 0 ? chunks : [text];
  }

  function speakTextForCall(raw: string, onEnd?: () => void) {
    const myGen = liveSpeakGenRef.current + 1;
    liveSpeakGenRef.current = myGen;
    stopLiveRecOnly();
    liveBufferRef.current = '';
    setLiveTranscript('');
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      onEnd?.();
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const cleaned = raw
        .replace(/₹\s*/g, 'rupees ')
        .replace(/★|⭐|🌶|️|•|–|—/g, ' ')
        .replace(/\*\*|\*|__|_|`|#|>/g, ' ')
        .replace(/\n+/g, '. ')
        .replace(/\s+/g, ' ')
        .trim();
      if (!cleaned) {
        onEnd?.();
        return;
      }
      lastSpokenTextRef.current = cleaned;
      const chunks = splitSpeechChunks(cleaned);

      const speakChunk = (idx: number) => {
        if (liveSpeakGenRef.current !== myGen || !voiceCallRef.current) return;
        if (idx >= chunks.length) {
          lastSpeakEndRef.current = Date.now();
          resetLiveIdleTimer();
          window.setTimeout(() => {
            if (liveSpeakGenRef.current === myGen) onEnd?.();
          }, 500);
          return;
        }
        const utt = new SpeechSynthesisUtterance(chunks[idx]);
        utt.rate = 1.06;
        utt.lang = voiceLang;
        utt.onend = () => speakChunk(idx + 1);
        utt.onerror = () => speakChunk(idx + 1);
        window.speechSynthesis.speak(utt);
      };

      speakChunk(0);

      // Hands-free auto-interrupt: keep mic open with strict fuzzy echo suppression
      window.setTimeout(() => {
        if (
          liveSpeakGenRef.current === myGen &&
          voiceCallRef.current &&
          !liveSendingRef.current &&
          !liveRecRef.current
        ) {
          startLiveListening({ keepSpeakingStatus: true });
        }
      }, 180);
    } catch {
      onEnd?.();
    }
  }

  function stopLiveCall() {
    liveSpeakGenRef.current += 1;
    clearLiveIdleTimer();
    voiceCallRef.current = false;
    setVoiceCallActive(false);
    setLiveStatus('idle');
    setLiveTranscript('');
    liveBufferRef.current = '';
    if (liveTimerRef.current) {
      window.clearTimeout(liveTimerRef.current);
      liveTimerRef.current = null;
    }
    if (liveRecRef.current) {
      try {
        liveRecRef.current.onresult = null;
        liveRecRef.current.onerror = null;
        liveRecRef.current.onend = null;
        liveRecRef.current.stop();
      } catch {
        // ignore
      }
      liveRecRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  function interruptLiveSpeech() {
    liveSpeakGenRef.current += 1;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    lastSpeakEndRef.current = 0;
    lastSpokenTextRef.current = '';
    liveSendingRef.current = false;
    resetLiveIdleTimer();
    setLiveStatus('listening');
    if (voiceCallRef.current && !liveRecRef.current) {
      startLiveListening();
    }
  }

  function startLiveListening(opts?: { keepSpeakingStatus?: boolean }) {
    if (!voiceCallRef.current) return;
    const w = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        continuous: boolean;
        interimResults: boolean;
        maxAlternatives: number;
        onresult: ((e: { resultIndex?: number; results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        onspeechstart?: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        continuous: boolean;
        interimResults: boolean;
        maxAlternatives: number;
        onresult: ((e: { resultIndex?: number; results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        onspeechstart?: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
    };
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechRec) {
      setNotice({ kind: 'amber', text: 'Live voice call requires Chrome or Edge speech recognition.' });
      stopLiveCall();
      return;
    }
    if (liveRecRef.current) {
      try {
        liveRecRef.current.onresult = null;
        liveRecRef.current.onerror = null;
        liveRecRef.current.onend = null;
        liveRecRef.current.stop();
      } catch {
        // ignore
      }
      liveRecRef.current = null;
    }
    const rec = new SpeechRec();
    rec.lang = voiceLang;
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    liveRecRef.current = rec;
    liveBufferRef.current = '';
    setLiveTranscript('');
    if (!opts?.keepSpeakingStatus) {
      setLiveStatus('listening');
    }

    rec.onresult = (e) => {
      if (!voiceCallRef.current || liveSendingRef.current) return;
      const startIdx = typeof e.resultIndex === 'number' ? Math.max(0, e.resultIndex) : 0;
      let fresh = '';
      for (let i = startIdx; i < e.results.length; i += 1) {
        const part = (e.results[i]?.[0]?.transcript || '').trim();
        if (part) fresh += (fresh ? ' ' : '') + part;
      }
      const spoken = fresh.trim();
      if (!spoken) return;
      const isSpeakingNow =
        typeof window !== 'undefined' &&
        'speechSynthesis' in window &&
        (window.speechSynthesis.speaking || window.speechSynthesis.pending);
      if (isSpeakingNow) {
        if (isLikelyGenieEcho(spoken, true)) return;
        liveSpeakGenRef.current += 1;
        window.speechSynthesis.cancel();
        lastSpeakEndRef.current = 0;
        lastSpokenTextRef.current = '';
        liveBufferRef.current = '';
        setLiveStatus('listening');
        if (isInterruptPhrase(spoken) && spoken.split(/\s+/).length <= 2) {
          setLiveTranscript('');
          resetLiveIdleTimer();
          return;
        }
      } else if (isLikelyGenieEcho(spoken, false)) {
        return;
      }
      resetLiveIdleTimer();
      liveBufferRef.current = spoken;
      setLiveTranscript(spoken);
      if (liveTimerRef.current) window.clearTimeout(liveTimerRef.current);
      liveTimerRef.current = window.setTimeout(async () => {
        const finalUtterance = liveBufferRef.current.trim();
        if (!finalUtterance || !voiceCallRef.current || liveSendingRef.current) return;
        liveSendingRef.current = true;
        setLiveStatus('thinking');
        try {
          if (liveRecRef.current) {
            liveRecRef.current.onresult = null;
            liveRecRef.current.onerror = null;
            liveRecRef.current.onend = null;
            liveRecRef.current.stop();
            liveRecRef.current = null;
          }
        } catch {
          // ignore
        }
        liveBufferRef.current = '';
        await sendChatMessage(finalUtterance);
        liveSendingRef.current = false;
      }, 1150);
    };

    rec.onerror = () => {
      liveRecRef.current = null;
      if (voiceCallRef.current && !liveSendingRef.current) {
        const speakingNow =
          typeof window !== 'undefined' &&
          'speechSynthesis' in window &&
          (window.speechSynthesis.speaking || window.speechSynthesis.pending);
        window.setTimeout(() => {
          if (voiceCallRef.current && !liveSendingRef.current && !liveRecRef.current) {
            startLiveListening({ keepSpeakingStatus: speakingNow });
          }
        }, 350);
      }
    };

    rec.onend = () => {
      liveRecRef.current = null;
      if (voiceCallRef.current && !liveSendingRef.current) {
        const speakingNow =
          typeof window !== 'undefined' &&
          'speechSynthesis' in window &&
          (window.speechSynthesis.speaking || window.speechSynthesis.pending);
        window.setTimeout(() => {
          if (voiceCallRef.current && !liveSendingRef.current && !liveRecRef.current) {
            startLiveListening({ keepSpeakingStatus: speakingNow });
          }
        }, 250);
      }
    };

    try {
      rec.start();
    } catch {
      setNotice({ kind: 'amber', text: 'Could not start microphone. Allow mic permission and try Live again.' });
      stopLiveCall();
    }
  }

  function startLiveCall() {
    if (listening) {
      if (voiceRecRef.current) {
        try {
          voiceRecRef.current.onresult = null;
          voiceRecRef.current.onerror = null;
          voiceRecRef.current.onend = null;
          voiceRecRef.current.stop();
        } catch {
          // ignore
        }
        voiceRecRef.current = null;
      }
      setListening(false);
    }
    voiceCallRef.current = true;
    resetLiveIdleTimer();
    setVoiceCallActive(true);
    setLiveLastReply('');
    setLiveStatus('speaking');
    speakTextForCall('Live chat ready. What would you like to order?', () => {
      if (voiceCallRef.current && !liveSendingRef.current) {
        startLiveListening();
      }
    });
  }
  const [floatingCartOpen, setFloatingCartOpen] = useState(false);
  const [selectedCartRestId, setSelectedCartRestId] = useState<string | null>(null);

  const [notice, setNotice] = useState<{ kind: 'safe' | 'amber' | 'crimson'; text: string } | null>(null);
  const [sugData, setSugData] = useState<SuggestionPayload | null>(null);
  const [picksRefreshing, setPicksRefreshing] = useState(false);
  const [nowClock, setNowClock] = useState(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNowClock(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!token || !city) return;
    const refreshId = window.setInterval(() => {
      fetchSuggestion(token, city).then(setSugData).catch(() => {});
    }, 10 * 60 * 1000);
    return () => window.clearInterval(refreshId);
  }, [token, city]);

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
  const [loadGroupInput, setLoadGroupInput] = useState('');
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
    const list = allergensInput
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    const addAllergens = (raw: string) => {
      const additions = raw.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
      const merged = [...new Set([...list, ...additions])];
      setAllergensInput(merged.join(', '));
    };
    return (
      <div className="space-y-2">
        <select
          value=""
          onChange={(e) => {
            const val = e.target.value;
            if (!val) return;
            if (val === '__others__') {
              setShowOtherAllergen(true);
            } else {
              addAllergens(val);
            }
          }}
          className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#4F46E5]"
        >
          <option value="">Select allergen to add...</option>
          {COMMON_ALLERGENS.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
          <option value="__others__">Others...</option>
        </select>
        {showOtherAllergen && (
          <div className="flex gap-2">
            <input
              value={otherAllergenText}
              onChange={(e) => setOtherAllergenText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (otherAllergenText.trim()) {
                    addAllergens(otherAllergenText);
                    setOtherAllergenText('');
                    setShowOtherAllergen(false);
                  }
                }
              }}
              placeholder="Enter other allergen(s), comma-separated"
              className="flex-1 rounded-lg border border-[#E2E8F0] px-3 py-2 text-xs outline-none focus:border-[#4F46E5]"
            />
            <button
              type="button"
              onClick={() => {
                if (otherAllergenText.trim()) {
                  addAllergens(otherAllergenText);
                  setOtherAllergenText('');
                }
                setShowOtherAllergen(false);
              }}
              className="rounded-lg bg-[#4F46E5] px-3 py-2 text-xs font-semibold text-white hover:bg-[#3730A3]"
            >
              Add
            </button>
          </div>
        )}
        {list.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {list.map((a) => (
              <span
                key={a}
                className="inline-flex items-center gap-1 rounded-full bg-[#4F46E5] px-2.5 py-0.5 text-[11px] font-medium text-white"
              >
                {a}
                <button
                  type="button"
                  onClick={() => setAllergensInput(list.filter((x) => x !== a).join(', '))}
                  className="ml-0.5 hover:opacity-75"
                  aria-label={`Remove ${a}`}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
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
    const ok = await askConfirm({
      title: 'Cancel this order?',
      message: 'This will cancel your order immediately and stop live delivery tracking.',
      cancelLabel: 'Keep order',
      confirmLabel: 'Cancel order',
      tone: 'crimson',
    });
    if (!ok) return;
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
              const nextEta = payload.eta_mins !== undefined ? Number(payload.eta_mins) : undefined;
              if (nextEta !== undefined) setOrderEta(nextEta);
              const oid = activeOrderId || '';
              if (oid) {
                setMessages((prev) => {
                  const idx = prev.findIndex((m) => m.role === 'assistant' && m.orderId === oid);
                  if (idx < 0) return prev;
                  const copy = [...prev];
                  copy[idx] = {
                    ...copy[idx],
                    liveStatus: payload.status,
                    liveEta: nextEta ?? copy[idx].liveEta,
                  };
                  return copy;
                });
              }
              const stageKey = `${activeOrderId}:${payload.status}`;
              if (!seenStagesRef.current.has(stageKey)) {
                seenStagesRef.current.add(stageKey);
                refreshOrders(token);
              }
            } else if (payload.eta_mins !== undefined) {
              setOrderEta(payload.eta_mins);
            }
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

  async function handleForgotRequest(e?: React.FormEvent, targetEmail?: string) {
    e?.preventDefault();
    const em = (targetEmail ?? forgotEmail).trim();
    if (!em) {
      setAuthError('Please enter your email address.');
      return;
    }
    setAuthLoading(true);
    setAuthError('');
    try {
      const res = await forgotPasswordApi(em);
      setForgotEmail(em);
      if (res.reset_token) setResetTokenInput(res.reset_token);
      setResetTokenSent(true);
      setNotice({ kind: 'amber', text: res.message });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not generate reset token.';
      setAuthError(msg);
      setNotice({ kind: 'crimson', text: msg });
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleResetSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (resetNewPassword.length < 6) {
      setAuthError('New password must be at least 6 characters.');
      return;
    }
    if (resetNewPassword !== resetConfirmPassword) {
      setAuthError('New password and confirm password do not match.');
      return;
    }
    setAuthLoading(true);
    setAuthError('');
    try {
      const res = await resetPasswordApi(forgotEmail.trim(), resetTokenInput.trim(), resetNewPassword, resetConfirmPassword);
      setResetTokenSent(false);
      setResetTokenInput('');
      setResetNewPassword('');
      setResetConfirmPassword('');
      setShowProfileReset(false);
      setNotice({ kind: 'safe', text: res.message });
      if (!token) {
        setLoginEmail(forgotEmail.trim());
        setAuthTab('login');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not reset password.';
      setAuthError(msg);
      setNotice({ kind: 'crimson', text: msg });
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleChangePasswordSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!token) return;
    if (newPw.length < 6) {
      setNotice({ kind: 'crimson', text: 'New password must be at least 6 characters.' });
      return;
    }
    if (newPw !== confirmNewPw) {
      setNotice({ kind: 'crimson', text: 'New password and confirm password do not match.' });
      return;
    }
    setPwBusy(true);
    try {
      const res = await changePasswordApi(token, currPw, newPw, confirmNewPw);
      setCurrPw('');
      setNewPw('');
      setConfirmNewPw('');
      setNotice({ kind: 'safe', text: res.message });
    } catch (err) {
      setNotice({ kind: 'crimson', text: err instanceof Error ? err.message : 'Could not change password.' });
    } finally {
      setPwBusy(false);
    }
  }

  async function handleDeleteAccount() {
    if (!token) return;
    const ok = await askConfirm({
      title: 'Delete your account permanently?',
      message: 'This will permanently erase your profile, saved allergens, cart items, orders, and preferences. This action cannot be undone.',
      cancelLabel: 'Keep account',
      confirmLabel: 'Delete forever',
      tone: 'crimson',
    });
    if (!ok) return;
    try {
      await deleteAccountApi(token);
      localStorage.removeItem('twiggy_token');
      setToken('');
      setUser(null);
      setCart(null);
      setOrders([]);
      setMessages([]);
      setGroup(null);
      setActiveTab('chat');
      setAuthTab('login');
      setNotice({ kind: 'amber', text: 'Your account has been permanently deleted.' });
    } catch (err) {
      setNotice({ kind: 'crimson', text: err instanceof Error ? err.message : 'Could not delete account.' });
    }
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

  async function handleLogout() {
    const ok = await askConfirm({
      title: 'Sign out?',
      message: 'You will be returned to the sign-in screen. Your saved profile and orders will stay safe.',
      cancelLabel: 'Stay signed in',
      confirmLabel: 'Sign out',
      tone: 'orange',
    });
    if (!ok) return;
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
    if (nextQty <= 0) {
      const ok = await askConfirm({
        title: 'Remove item from cart?',
        message: 'This dish will be removed from your cart.',
        cancelLabel: 'Keep item',
        confirmLabel: 'Remove',
        tone: 'crimson',
      });
      if (!ok) return;
    }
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
      const p = await previewOrderApi(token, selectedCartRestId, reconfirmed);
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

  async function handlePlaceAllCartOrders() {
    if (!token || !cart || !cart.restaurants?.length) return;
    const restCount = cart.restaurants.length;
    const ok = await askConfirm({
      title: `Place ${restCount} orders?`,
      message: `This will place separate orders for all ${restCount} restaurants in your cart totaling ₹${cart.subtotal.toFixed(0)}.`,
      cancelLabel: 'Go back',
      confirmLabel: `Place ${restCount} Orders`,
      tone: 'orange',
    });
    if (!ok) return;
    try {
      const res = await placeAllCartOrdersApi(token, reconfirmed);
      const placed = res.orders || [];
      if (placed[0]) {
        setActiveOrderId(placed[0].order_id || placed[0].id);
        setOrderStatus(placed[0].status || 'PLACED');
        setOrderEta(placed[0].eta_mins || 25);
        lastEventIdRef.current = null;
      }
      setPreview(null);
      pendingCidRef.current = null;
      setPendingCid(null);
      setReconfirmed(false);
      setSelectedCartRestId(null);
      setCart(await fetchCart(token));
      await refreshOrders(token);
      fetchSuggestion(token, city).then(setSugData).catch(() => {});
      setActiveTab('orders');
      setNotice({ kind: 'safe', text: `Placed ${placed.length} order(s)! Tracking all live in Orders tab.` });
    } catch (err) {
      setNotice({ kind: 'crimson', text: err instanceof Error ? err.message : 'Could not place all orders' });
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!token) return;
    if (user && cart && cart.items.length > 0) {
      const nextAlg = allergensInput.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean).sort().join(',');
      const curAlg = [...(user.allergens || [])].map((s) => s.trim().toLowerCase()).filter(Boolean).sort().join(',');
      const changed: string[] = [];
      if (city.trim().toLowerCase() !== String(user.city || '').trim().toLowerCase()) changed.push('city');
      if (diet !== user.diet) changed.push('diet');
      if (nextAlg !== curAlg) changed.push('allergens');
      if (changed.length > 0) {
        const ok = await askConfirm({
          title: 'Update profile & clear cart?',
          message: `Changing your profile settings (${changed.join(', ')}) will remove ${cart.items.length} existing item(s) from your cart so everything stays safe and in your selected city.`,
          cancelLabel: 'Cancel',
          confirmLabel: 'Update & clear cart',
          tone: 'crimson',
        });
        if (!ok) return;
        try {
          setCart(await clearCartApi(token));
          setPreview(null);
        } catch {
          // continue updating profile
        }
      }
    }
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
    let placedOrderStatus: string | undefined;
    let placedOrderEta: number | undefined;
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
            } else if (data.state !== 'AWAIT_CONFIRM') {
              pendingCidRef.current = null;
              setPendingCid(null);
              setPreview(null);
            }
            if (data.state === 'CANCELLED') {
              if (data.result?.order_id && String(data.result.order_id) === String(activeOrderId)) {
                setOrderStatus('CANCELLED');
                setOrderEta(0);
              }
              refreshOrders(token);
            } else if (data.result?.order_id) {
              placedOrderId = String(data.result.order_id);
              placedOrderStatus = data.result.status || 'PLACED';
              placedOrderEta = data.result.eta_mins !== undefined ? Number(data.result.eta_mins) : 25;
              setActiveOrderId(placedOrderId);
              setOrderStatus(placedOrderStatus || 'PLACED');
              setOrderEta(placedOrderEta);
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
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: finalMsg,
          traces,
          orderId: placedOrderId,
          liveStatus: placedOrderStatus,
          liveEta: placedOrderEta,
        },
      ]);
      if (voiceCallRef.current) {
        setLiveLastReply(finalMsg);
        setLiveStatus('speaking');
        liveSendingRef.current = false;
        speakTextForCall(finalMsg, () => {
          if (voiceCallRef.current && !liveSendingRef.current) {
            startLiveListening();
          }
        });
      } else if (voiceEnabled && 'speechSynthesis' in window) {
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
    rec.lang = voiceLang;
    (rec as unknown as { onspeechstart?: () => void }).onspeechstart = () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    voiceRecRef.current = rec;
    const baseText = chatInput.trim();
    voiceDraftRef.current = false;
    setVoiceDraftReady(false);
    setListening(true);

    rec.onresult = (e) => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window && window.speechSynthesis.speaking) {
        window.speechSynthesis.cancel();
      }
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
    const ok = await askConfirm({
      title: 'Remove dish from group?',
      message: 'This dish will be removed from the shared group order bag.',
      cancelLabel: 'Keep dish',
      confirmLabel: 'Remove',
      tone: 'crimson',
    });
    if (!ok) return;
    try {
      setGroup(await removeGroupItemApi(group.share_code, itemId));
    } catch (err) {
      setNotice({ kind: 'crimson', text: err instanceof Error ? err.message : 'Could not remove item' });
    }
  }

  async function handleCheckoutGroup() {
    if (!token || !group) return;
    const restCount = group.restaurants?.length || 1;
    const ok = await askConfirm({
      title: 'Move group bag to your cart?',
      message: `This will merge all items from ${restCount} restaurant(s) totaling ₹${(group.group_total ?? 0).toFixed(0)} into your cart for group ${group.share_code}.`,
      cancelLabel: 'Keep editing',
      confirmLabel: 'Move to cart',
      tone: 'orange',
    });
    if (!ok) return;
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
    const ok = await askConfirm({
      title: `Place ${restCount} group order${restCount > 1 ? 's' : ''}?`,
      message: `This will place orders totaling ₹${(group.group_total ?? 0).toFixed(0)} across all restaurants in this group.`,
      cancelLabel: 'Go back',
      confirmLabel: 'Place orders',
      tone: 'orange',
    });
    if (!ok) return;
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
      <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] px-4 py-8">
        <div className="grid w-full max-w-4xl overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-sm md:grid-cols-5">
          <div className="flex flex-col justify-between bg-gradient-to-br from-[#0F172A] via-[#1E1B4B] to-[#4F46E5] p-8 text-white md:col-span-2">
            <div>
              <div className="flex items-center gap-2 text-[#5EEAD4]">
                <UtensilsCrossed className="h-5 w-5" />
                <span className="text-xs font-semibold uppercase tracking-[0.14em]">Twiggy Genie</span>
              </div>
              <h1 className="mt-5 font-serif text-3xl leading-tight">
                Safe, smart food ordering over MCP.
              </h1>
              <p className="mt-3 text-sm text-[#CBD5E1]">
                Create an account to save your delivery address, dietary firewall, allergens, and default budget across sessions.
              </p>
            </div>
            <div className="mt-8 space-y-2.5 text-xs text-[#E7E5E4]">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#4ADE80]" />
                <span>Code-level diet &amp; allergen blocking</span>
              </div>
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#5EEAD4]" />
                <span>Gemini 3.5 Flash-Lite + Voice + Hinglish</span>
              </div>
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-[#5EEAD4]" />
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
                      ? 'bg-white text-[#0F172A] shadow-sm'
                      : 'text-[#475569] hover:text-[#0F172A]'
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
                  <label className="text-xs font-medium text-[#475569]">Email</label>
                  <input
                    type="email"
                    required
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2.5 text-sm outline-none focus:border-[#4F46E5]"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-[#475569]">Password</label>
                  <div className="relative mt-1">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full rounded-lg border border-[#E2E8F0] px-3 py-2.5 pr-10 text-sm outline-none focus:border-[#4F46E5]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-3 top-2.5 text-[#78716C] hover:text-[#0F172A]"
                      aria-label="Toggle password visibility"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthError('');
                      setForgotEmail(loginEmail);
                      setResetTokenSent(false);
                      setAuthTab('forgot');
                    }}
                    className="text-xs font-semibold text-[#4F46E5] hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>
                <button
                  type="submit"
                  disabled={authLoading}
                  className="w-full rounded-lg bg-[#4F46E5] py-2.5 text-sm font-semibold text-white hover:bg-[#3730A3] disabled:opacity-50"
                >
                  {authLoading ? 'Signing in...' : 'Sign In'}
                </button>
              </form>
            )}

            {authTab === 'forgot' && (
              <div className="mt-6 space-y-4">
                <div className="rounded-lg border border-[#F59E0B]/40 bg-[#FFFBEB] px-3 py-2 text-[11px] text-[#92400E]">
                  Enter your account email to receive a 10-minute single-use reset token. (Demo mode displays the token here directly; production sends it by email.)
                </div>
                {!resetTokenSent ? (
                  <form onSubmit={(e) => handleForgotRequest(e)} className="space-y-3">
                    <div>
                      <label className="text-xs font-medium text-[#475569]">Registered Email</label>
                      <input
                        type="email"
                        required
                        value={forgotEmail}
                        onChange={(e) => setForgotEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2.5 text-sm outline-none focus:border-[#4F46E5]"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={authLoading}
                      className="w-full rounded-lg bg-[#4F46E5] py-2.5 text-sm font-semibold text-white hover:bg-[#3730A3] disabled:opacity-50"
                    >
                      {authLoading ? 'Generating token...' : 'Send Reset Token'}
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleResetSubmit} className="space-y-3">
                    <div>
                      <label className="text-xs font-medium text-[#475569]">Reset Token (10-min TTL)</label>
                      <input
                        required
                        value={resetTokenInput}
                        onChange={(e) => setResetTokenInput(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 font-mono text-xs outline-none focus:border-[#4F46E5]"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-[#475569]">New Password</label>
                      <div className="relative mt-1">
                        <input
                          type={showResetNewPw ? 'text' : 'password'}
                          required
                          minLength={6}
                          value={resetNewPassword}
                          onChange={(e) => setResetNewPassword(e.target.value)}
                          placeholder="At least 6 characters"
                          className="w-full rounded-lg border border-[#E2E8F0] px-3 py-2 pr-10 text-sm outline-none focus:border-[#4F46E5]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowResetNewPw((v) => !v)}
                          className="absolute right-3 top-2 text-[#78716C] hover:text-[#0F172A]"
                          aria-label="Toggle new password visibility"
                        >
                          {showResetNewPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>
                    <div>
                      <label className="text-xs font-medium text-[#475569]">Confirm New Password</label>
                      <div className="relative mt-1">
                        <input
                          type={showResetConfirmPw ? 'text' : 'password'}
                          required
                          minLength={6}
                          value={resetConfirmPassword}
                          onChange={(e) => setResetConfirmPassword(e.target.value)}
                          placeholder="Re-enter new password"
                          className="w-full rounded-lg border border-[#E2E8F0] px-3 py-2 pr-10 text-sm outline-none focus:border-[#4F46E5]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowResetConfirmPw((v) => !v)}
                          className="absolute right-3 top-2 text-[#78716C] hover:text-[#0F172A]"
                          aria-label="Toggle confirm password visibility"
                        >
                          {showResetConfirmPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={authLoading}
                      className="w-full rounded-lg bg-[#4F46E5] py-2.5 text-sm font-semibold text-white hover:bg-[#3730A3] disabled:opacity-50"
                    >
                      {authLoading ? 'Resetting...' : 'Reset Password'}
                    </button>
                  </form>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setAuthError('');
                    setAuthTab('login');
                  }}
                  className="w-full text-center text-xs font-medium text-[#475569] hover:text-[#0F172A]"
                >
                  ← Back to Sign In
                </button>
              </div>
            )}

            {authTab === 'signup' && (
              <form onSubmit={handleSignup} className="mt-5 grid grid-cols-2 gap-3">
                <div className="col-span-2 sm:col-span-1">
                  <label className="text-xs font-medium text-[#475569]">Full name</label>
                  <input
                    required
                    value={signupName}
                    onChange={(e) => setSignupName(e.target.value)}
                    placeholder="Your full name"
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm outline-none focus:border-[#4F46E5]"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="text-xs font-medium text-[#475569]">Email</label>
                  <input
                    type="email"
                    required
                    value={signupEmail}
                    onChange={(e) => setSignupEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm outline-none focus:border-[#4F46E5]"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="text-xs font-medium text-[#475569]">Password (min 6 chars)</label>
                  <div className="relative mt-1">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={signupPassword}
                      onChange={(e) => setSignupPassword(e.target.value)}
                      placeholder="Create password"
                      className="w-full rounded-lg border border-[#E2E8F0] px-3 py-2 pr-9 text-sm outline-none focus:border-[#4F46E5]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-2.5 top-2.5 text-[#78716C] hover:text-[#0F172A]"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="text-xs font-medium text-[#475569]">Confirm password</label>
                  <div className="relative mt-1">
                    <input
                      type={showConfirmPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={signupConfirmPassword}
                      onChange={(e) => setSignupConfirmPassword(e.target.value)}
                      placeholder="Confirm password"
                      className="w-full rounded-lg border border-[#E2E8F0] px-3 py-2 pr-9 text-sm outline-none focus:border-[#4F46E5]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((v) => !v)}
                      className="absolute right-2.5 top-2.5 text-[#78716C] hover:text-[#0F172A]"
                    >
                      {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <div className="col-span-2">
                  <label className="text-xs font-medium text-[#475569]">Delivery address</label>
                  <input
                    value={signupAddress}
                    onChange={(e) => setSignupAddress(e.target.value)}
                    placeholder="Street, area, landmark"
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm outline-none focus:border-[#4F46E5]"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-[#475569]">City</label>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm outline-none focus:border-[#4F46E5]"
                  >
                    {CITIES.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-[#475569]">Diet</label>
                  <select
                    value={diet}
                    onChange={(e) => setDiet(e.target.value as Diet)}
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm outline-none focus:border-[#4F46E5]"
                  >
                    <option value="veg">Veg</option>
                    <option value="jain">Jain</option>
                    <option value="eggetarian">Eggetarian</option>
                    <option value="nonveg">Non-veg</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-[#475569]">Allergens</label>
                  <div className="mt-1">{renderAllergenSelector()}</div>
                </div>
                <div>
                  <label className="text-xs font-medium text-[#475569]">Budget (₹)</label>
                  <input
                    type="number"
                    value={budget}
                    onChange={(e) => setBudget(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm outline-none focus:border-[#4F46E5]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={authLoading}
                  className="col-span-2 mt-1 rounded-lg bg-[#4F46E5] py-2.5 text-sm font-semibold text-white hover:bg-[#3730A3] disabled:opacity-50"
                >
                  {authLoading ? 'Creating account...' : 'Create Account'}
                </button>
              </form>
            )}

            {authTab === 'guest' && (
              <form onSubmit={handleGuestLaunch} className="mt-5 grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-[#475569]">City</label>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm"
                  >
                    {CITIES.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-[#475569]">Diet</label>
                  <select
                    value={diet}
                    onChange={(e) => setDiet(e.target.value as Diet)}
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm"
                  >
                    <option value="veg">Veg</option>
                    <option value="jain">Jain</option>
                    <option value="eggetarian">Eggetarian</option>
                    <option value="nonveg">Non-veg</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-[#475569]">Allergens</label>
                  <div className="mt-1">{renderAllergenSelector()}</div>
                </div>
                <div>
                  <label className="text-xs font-medium text-[#475569]">Budget (₹)</label>
                  <input
                    type="number"
                    value={budget}
                    onChange={(e) => setBudget(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={authLoading}
                  className="col-span-2 mt-1 rounded-lg bg-[#4F46E5] py-2.5 text-sm font-semibold text-white hover:bg-[#3730A3] disabled:opacity-50"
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
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A]">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-[#E2E8F0] bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#4F46E5] text-white">
              <UtensilsCrossed className="h-4 w-4" />
            </div>
            <div>
              <div className="font-serif text-lg leading-none">Twiggy Genie</div>
              <div className="text-[11px] text-[#475569]">
                {user.name} · {user.city} · <span className="uppercase">{user.diet}</span>
              </div>
            </div>
          </div>
          <button
            onClick={handleLogout}
            className="flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-medium text-[#475569] hover:border-[#B91C1C] hover:text-[#B91C1C]"
          >
            <LogOut className="h-3.5 w-3.5" /> Sign Out
          </button>
        </div>

        {/* Clean Mobile-Friendly Tab Bar */}
        <nav className="mx-auto flex max-w-4xl gap-1 overflow-x-auto px-4 pb-2">
          {([
            ['chat', 'Genie Chat', MessageSquare],
            ['menu', 'Browse Menu', Store],
            ['picks', 'Weather & Picks', CloudRain],
            ['cart', `Cart${cartCount ? ` (${cartCount})` : ''}`, ReceiptText],
            ['orders', 'Orders', Clock],
            ['group', 'Group', Users],
            ['profile', 'Profile', SlidersHorizontal],
          ] as [AppTab, string, React.ComponentType<{ className?: string }>][]).map(
            ([id, label, Icon]) => (
              <button
                key={id}
                onClick={() => { setActiveTab(id); if (id === 'orders' && token) refreshOrders(token); }}
                className={`flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  activeTab === id
                    ? 'bg-[#0F172A] text-white shadow-sm'
                    : 'bg-[#F1F5F9] text-[#334155] hover:bg-[#E2E8F0] hover:text-[#0F172A]'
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
              ? 'border-[#4338CA]/30 bg-[#EEF2FF] text-[#4338CA]'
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

      <main className="mx-auto max-w-5xl px-4 py-5 pb-28">
        {/* TAB 1: GENIE CHAT */}
        {activeTab === 'chat' && (
          <div className="flex h-[calc(100vh-145px)] min-h-[620px] flex-col overflow-hidden rounded-2xl border border-[#CBD5E1] bg-white shadow-md">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-gradient-to-r from-[#0F172A] to-[#1E1B4B] px-4 py-3 text-white">
              <div>
                <h2 className="font-serif text-lg text-white">Genie Assistant</h2>
                <p className="text-[11px] text-indigo-100/85">
                  English, Hinglish, multi-turn edits &amp; continuous voice ordering
                </p>
              </div>
              <div className="flex items-center gap-2">
                {(() => {
                  const activeCount = orders.filter((o) =>
                    ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY'].includes(o.status)
                  ).length;
                  return (
                    <button
                      type="button"
                      onClick={() => {
                        setShowChatTracker((prev) => {
                          const next = !prev;
                          if (next && token) refreshOrders(token);
                          return next;
                        });
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                        showChatTracker
                          ? 'border-white bg-white text-[#1E1B4B] shadow-sm'
                          : 'border-indigo-300/60 bg-white/10 text-white hover:bg-white/20'
                      }`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${
                          activeCount > 0
                            ? 'animate-pulse bg-amber-300'
                            : 'bg-slate-300/70'
                        }`}
                      />
                      Track Current Orders{activeCount > 0 ? ` (${activeCount})` : ''}
                    </button>
                  );
                })()}
                <button
                  onClick={() => setVoiceEnabled((v) => !v)}
                  className={`rounded-lg border p-2 transition ${
                    voiceEnabled
                      ? 'border-indigo-300/60 bg-white/15 text-white'
                      : 'border-white/20 bg-white/5 text-slate-300 hover:text-white'
                  }`}
                  title="Toggle voice readback"
                >
                  {voiceEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {showChatTracker && (() => {
              const liveOrders = orders.filter((o) =>
                ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY'].includes(o.status)
              );
              const steps = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];
              return (
                <div className="max-h-56 overflow-y-auto border-b border-[#CBD5E1] bg-[#EEF2FF] px-4 py-3">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wide text-[#1E1B4B]">
                      Live Active Orders ({liveOrders.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowChatTracker(false)}
                      className="rounded px-2 py-0.5 text-[11px] font-semibold text-[#3730A3] hover:bg-white"
                    >
                      Close
                    </button>
                  </div>
                  {liveOrders.length === 0 ? (
                    <div className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-2.5 text-xs text-[#475569]">
                      No active orders right now. Place an order in chat and it will appear here with live status updates.
                    </div>
                  ) : (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {liveOrders.map((ord) => {
                        const curIdx = Math.max(0, steps.indexOf(ord.status));
                        const pct = Math.round(((curIdx + 1) / steps.length) * 100);
                        return (
                          <div
                            key={ord.id}
                            className="rounded-xl border border-[#C7D2FE] bg-white p-3 shadow-sm"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="truncate text-xs font-bold text-[#0F172A]">
                                  {ord.restaurant_name}
                                </p>
                                <p className="text-[10px] text-[#64748B]">
                                  #{String(ord.id).slice(0, 8)} · ₹{Math.round(Number(ord.total_amount || 0))}
                                </p>
                              </div>
                              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#E0E7FF] px-2 py-0.5 text-[10px] font-bold text-[#3730A3]">
                                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#4F46E5]" />
                                {ord.status.replace(/_/g, ' ')}
                              </span>
                            </div>
                            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
                              <div
                                className="h-full rounded-full bg-[#4F46E5] transition-all duration-500"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <div className="mt-1 flex justify-between text-[9px] font-medium text-[#64748B]">
                              {steps.map((s, si) => (
                                <span
                                  key={s}
                                  className={si <= curIdx ? 'font-bold text-[#4F46E5]' : ''}
                                >
                                  {s === 'OUT_FOR_DELIVERY' ? 'OTW' : s.slice(0, 4)}
                                </span>
                              ))}
                            </div>
                            <div className="mt-2 flex items-center justify-between gap-2 text-[10px]">
                              <span className="font-semibold text-[#334155]">
                                ETA ~{ord.eta_mins}m
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveOrderId(ord.id);
                                  lastEventIdRef.current = null;
                                  setShowChatTracker(false);
                                  setActiveTab('orders');
                                }}
                                className="rounded bg-[#0F172A] px-2 py-0.5 font-semibold text-white hover:bg-[#3730A3]"
                              >
                                Show Order
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}

            {sugData && (
              <div className="border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#0F172A] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                      <CloudRain className="h-3 w-3" />
                      {sugData.suggestion.slot.replace(/_/g, ' ')}
                    </span>
                    <span className="text-xs font-semibold text-[#0F172A]">
                      {sugData.suggestion.headline}
                    </span>
                    <span className="rounded-full border border-[#E2E8F0] bg-white px-2 py-0.5 text-[10px] font-medium text-[#475569]">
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
                      className="rounded-full border border-[#4F46E5]/40 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#3730A3] hover:bg-[#4F46E5] hover:text-white"
                    >
                      ★ {sugData.memory.summary}
                    </button>
                  )}
                </div>
                {sugData.dishes && sugData.dishes.length > 0 && (
                  <div className="mt-2">
                    <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-[#475569]">
                      Recommended for {sugData.suggestion.slot.replace(/_/g, ' ')} right now
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {sugData.dishes.slice(0, 3).map((d) => (
                        <button
                          key={d.dish_id}
                          type="button"
                          onClick={() => sendChatMessage(`Order ${d.name} from ${d.restaurant_name}`)}
                          className="rounded-full border border-[#4F46E5]/30 bg-white px-2.5 py-1 text-[11px] font-medium text-[#0F172A] transition hover:border-[#4F46E5] hover:bg-[#4F46E5] hover:text-white"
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
                  {sugData.chips.slice(0, 3).map((chip) => (
                    <button
                      key={chip}
                      onClick={() => sendChatMessage(chip)}
                      className="rounded-full border border-[#E2E8F0] bg-white px-2.5 py-1 text-[11px] hover:border-[#4F46E5] hover:text-[#4F46E5]"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex-1 space-y-3 overflow-y-auto p-4">
              {messages.length === 0 && (
                <div className="rounded-xl border border-dashed border-[#E2E8F0] p-6 text-center text-xs text-[#475569]">
                  Ask Genie anything: “Spicy veg meal under ₹300 within 30 minutes, no peanuts” or “ek masala dosa bina peanut manga do”.
                </div>
              )}
              {messages.map((m, idx) => (
                <div key={idx} className={m.role === 'user' ? 'text-right' : 'text-left'}>
                  <div
                    className={`inline-block max-w-[85%] rounded-2xl px-4 py-2.5 text-sm whitespace-pre-wrap ${
                      m.role === 'user'
                        ? 'bg-[#0F172A] text-white shadow-sm'
                        : 'border border-[#E2E8F0] bg-[#F1F5F9] text-[#0F172A]'
                    }`}
                  >
                    {m.content}
                    {m.orderId && (
                      <div className="mt-2.5 space-y-2">
                        {m.liveStatus && (() => {
                          const steps = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];
                          const curIdx = Math.max(0, steps.indexOf(m.liveStatus));
                          const pct = m.liveStatus === 'CANCELLED' ? 0 : Math.round(((curIdx + 1) / steps.length) * 100);
                          return (
                            <div className="rounded-lg border border-[#4F46E5]/25 bg-white p-2.5 text-[11px]">
                              <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 font-semibold text-[#0F172A]">
                                  <span
                                    className={`h-2 w-2 rounded-full ${
                                      m.liveStatus === 'DELIVERED'
                                        ? 'bg-[#4338CA]'
                                        : m.liveStatus === 'CANCELLED'
                                          ? 'bg-[#B91C1C]'
                                          : 'animate-pulse bg-[#4F46E5]'
                                    }`}
                                  />
                                  Live: {m.liveStatus.replace(/_/g, ' ')}
                                </span>
                                <span className="tabular-metric text-[10px] font-medium text-[#475569]">
                                  {m.liveStatus === 'DELIVERED'
                                    ? 'Completed'
                                    : m.liveStatus === 'CANCELLED'
                                      ? 'Cancelled'
                                      : m.liveEta !== undefined
                                        ? `ETA ~${m.liveEta}m`
                                        : 'Streaming SSE'}
                                </span>
                              </div>
                              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
                                <div
                                  className={`h-full rounded-full transition-all duration-500 ${
                                    m.liveStatus === 'DELIVERED' ? 'bg-[#4338CA]' : 'bg-[#4F46E5]'
                                  }`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                              <div className="mt-1 flex justify-between text-[9px] font-medium text-[#64748B]">
                                {steps.map((s, si) => (
                                  <span key={s} className={si <= curIdx && m.liveStatus !== 'CANCELLED' ? 'font-semibold text-[#4F46E5]' : ''}>
                                    {s === 'OUT_FOR_DELIVERY' ? 'OTW' : s.slice(0, 4)}
                                  </span>
                                ))}
                              </div>
                            </div>
                          );
                        })()}
                        <button
                          type="button"
                          onClick={() => {
                            setActiveOrderId(m.orderId!);
                            lastEventIdRef.current = null;
                            setActiveTab('orders');
                          }}
                          className="rounded-lg bg-[#4F46E5] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#3730A3]"
                        >
                          Show Order
                        </button>
                      </div>
                    )}
                  </div>
                  {m.traces && m.traces.length > 0 && (
                    <div className="mt-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {m.traces.map((t, ti) => (
                          <span
                            key={ti}
                            className="tabular-metric inline-flex items-center gap-1 rounded-full border border-[#E2E8F0] bg-white px-2 py-0.5 text-[10px] font-medium text-[#334155]"
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${t.status === 'error' ? 'bg-[#B91C1C]' : 'bg-[#4338CA]'}`}
                            />
                            <span>{t.name}</span>
                            <span className="text-[#64748B]">· {t.latency_ms}ms</span>
                          </span>
                        ))}
                        <button
                          onClick={() => setOpenTraceIdx((p) => ({ ...p, [idx]: !p[idx] }))}
                          className="inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] text-[#475569] hover:text-[#4F46E5]"
                        >
                          {openTraceIdx[idx] ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                          {openTraceIdx[idx] ? 'Hide' : 'Details'}
                        </button>
                      </div>
                      {openTraceIdx[idx] && (
                        <div className="mt-1 space-y-1 rounded-lg border border-[#E2E8F0] bg-white p-2 text-[11px]">
                          {m.traces.map((t, ti) => (
                            <div key={ti} className="tabular-metric flex items-center justify-between gap-4">
                              <span>{t.name}</span>
                              <span className={t.status === 'error' ? 'text-[#B91C1C]' : 'text-[#4338CA]'}>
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
                <div className="text-left text-xs text-[#475569]">Genie is thinking...</div>
              )}
            </div>

            {voiceCallActive && (
              <div className="border-t border-[#4F46E5]/30 bg-[#EEF2FF] px-4 py-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`h-2.5 w-2.5 rounded-full ${
                        liveStatus === 'listening'
                          ? 'animate-pulse bg-[#4338CA]'
                          : liveStatus === 'thinking'
                            ? 'animate-pulse bg-[#D97706]'
                            : 'animate-pulse bg-[#4F46E5]'
                      }`}
                    />
                    <span className="font-semibold text-[#0F172A]">
                      {liveStatus === 'listening'
                        ? 'Listening… speak now'
                        : liveStatus === 'thinking'
                          ? 'Genie is thinking…'
                          : 'Genie is speaking… (speak to auto-interrupt or tap Interrupt)'}
                    </span>
                    <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-[#475569] border border-[#E2E8F0]">
                      {voiceLang === 'hi-IN' ? 'HI' : 'EN'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {liveStatus === 'speaking' && (
                      <button
                        type="button"
                        onClick={interruptLiveSpeech}
                        className="rounded bg-[#4F46E5] px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-[#3730A3]"
                      >
                        Interrupt
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={stopLiveCall}
                      className="rounded bg-[#B91C1C] px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-[#991B1B]"
                    >
                      End Live
                    </button>
                  </div>
                </div>
                {liveTranscript && (
                  <div className="mt-1.5 rounded-lg bg-white px-3 py-1.5 text-[#0F172A] border border-[#E2E8F0]">
                    <span className="text-[10px] font-semibold uppercase text-[#475569]">You: </span>
                    {liveTranscript}
                  </div>
                )}
                {liveLastReply && liveStatus === 'speaking' && (
                  <div className="mt-1 text-[11px] text-[#475569] line-clamp-2">
                    <strong className="text-[#3730A3]">Genie:</strong> {liveLastReply.replace(/\*\*/g, '')}
                  </div>
                )}
              </div>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendChatMessage();
              }}
              className="flex items-center gap-2 border-t border-[#E2E8F0] p-3"
            >
              <button
                type="button"
                onClick={startVoiceInput}
                disabled={streaming}
                className={`rounded-lg border p-2.5 ${
                  listening
                    ? 'border-[#4F46E5] bg-[#EEF2FF] text-[#4F46E5]'
                    : voiceDraftReady && chatInput.trim()
                      ? 'border-[#DC2626] bg-[#FEF2F2] text-[#DC2626]'
                      : 'border-[#E2E8F0] text-[#475569] hover:border-[#4F46E5]'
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
                className="flex-1 rounded-lg border border-[#E2E8F0] px-3 py-2.5 text-sm outline-none focus:border-[#4F46E5]"
              />
              <button
                type="button"
                onClick={() => setVoiceLang((prev) => (prev === 'en-IN' ? 'hi-IN' : 'en-IN'))}
                title="Switch voice recognition language (English / Hindi)"
                className={`rounded-lg border px-2.5 py-2.5 text-[11px] font-semibold transition ${
                  voiceLang === 'hi-IN'
                    ? 'border-[#4F46E5] bg-[#EEF2FF] text-[#3730A3]'
                    : 'border-[#E2E8F0] bg-white text-[#475569] hover:border-[#4F46E5]'
                }`}
              >
                {voiceLang === 'hi-IN' ? 'HI' : 'EN'}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (voiceCallActive) stopLiveCall();
                  else startLiveCall();
                }}
                title={voiceCallActive ? 'End Live Voice Chat' : 'Start Live Two-Way Voice Chat'}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2.5 text-xs font-semibold transition ${
                  voiceCallActive
                    ? 'bg-[#B91C1C] text-white hover:bg-[#991B1B]'
                    : 'border border-[#4F46E5]/50 bg-[#EEF2FF] text-[#3730A3] hover:bg-[#4F46E5] hover:text-white'
                }`}
              >
                {voiceCallActive ? <PhoneOff className="h-4 w-4" /> : <Phone className="h-4 w-4" />}
                <span>{voiceCallActive ? 'End Live' : 'Live'}</span>
              </button>
              <button
                type="submit"
                disabled={streaming}
                className="rounded-lg bg-[#4F46E5] p-2.5 text-white hover:bg-[#3730A3] disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        )}

        {/* TAB 2: BROWSE MENU */}
        {activeTab === 'menu' && (() => {
          const BASE_ALLERGENS = ['peanuts', 'dairy', 'gluten', 'soy', 'sesame', 'nuts', 'eggs', 'shellfish'];
          const profileAllergens = [
            ...(user?.allergens || []),
            ...allergensInput.split(','),
          ]
            .map((a) => a.trim().toLowerCase())
            .filter(Boolean);
          const menuDiscoveredAllergens = menu
            .flatMap((d) => d.allergens || [])
            .map((a) => a.trim().toLowerCase())
            .filter(Boolean);
          const FILTER_ALLERGENS = Array.from(
            new Set([
              ...BASE_ALLERGENS,
              ...profileAllergens,
              ...menuExcludeAllergens.map((a) => a.trim().toLowerCase()).filter(Boolean),
              ...menuDiscoveredAllergens,
            ])
          );
          const uniqueCuisines = Array.from(new Set(restaurants.map((r) => r.cuisine).filter(Boolean))).sort();
          const filteredRestaurants = restaurants
            .filter((r) => {
              if (browseOpenOnly && !r.is_open) return false;
              if (browseCuisine && r.cuisine !== browseCuisine) return false;
              if (browseMaxEta > 0 && r.eta_mins > browseMaxEta) return false;
              if (browseMaxPrice > 0 && r.min_dish_price != null && r.min_dish_price > browseMaxPrice) return false;
              if (browseSearch.trim()) {
                const q = browseSearch.trim().toLowerCase();
                if (!r.name.toLowerCase().includes(q) && !r.cuisine.toLowerCase().includes(q)) return false;
              }
              return true;
            })
            .slice()
            .sort((a, b) => {
              if (browseSort === 'eta') return a.eta_mins - b.eta_mins;
              if (browseSort === 'price') return (a.min_dish_price ?? 9999) - (b.min_dish_price ?? 9999);
              if (browseSort === 'name') return a.name.localeCompare(b.name);
              return b.rating - a.rating;
            });

          const hasRestFilters = Boolean(browseSearch.trim() || browseOpenOnly || browseMaxPrice > 0 || browseCuisine || browseMaxEta > 0 || browseAllergen);

          const effectiveExclude = Array.from(
            new Set([
              ...menuExcludeAllergens,
              ...(browseAllergen ? [browseAllergen] : []),
            ].map((a) => a.toLowerCase()))
          );

          const filteredMenu = menu
            .filter((d) => {
              if (menuSafeOnly && !d.safe_for_user) return false;
              if (menuMaxPrice > 0 && d.price > menuMaxPrice) return false;
              if (menuDietFilter === 'jain' && !d.is_jain) return false;
              if (menuDietFilter !== 'all' && menuDietFilter !== 'jain' && d.diet !== menuDietFilter) return false;
              if (menuSpiceFilter === 'mild' && (d.spice_level ?? 0) > 1) return false;
              if (menuSpiceFilter === 'medium' && ((d.spice_level ?? 0) < 2 || (d.spice_level ?? 0) > 3)) return false;
              if (menuSpiceFilter === 'spicy' && (d.spice_level ?? 0) < 4) return false;
              if (effectiveExclude.length > 0) {
                const dAllergens = (d.allergens || []).map((a) => a.toLowerCase());
                if (effectiveExclude.some((ex) => dAllergens.some((da) => da.includes(ex) || ex.includes(da)))) {
                  return false;
                }
              }
              if (menuSearch.trim()) {
                const q = menuSearch.trim().toLowerCase();
                if (!d.name.toLowerCase().includes(q)) return false;
              }
              return true;
            })
            .slice()
            .sort((a, b) => {
              if (menuSort === 'price_asc') return a.price - b.price;
              if (menuSort === 'price_desc') return b.price - a.price;
              if (menuSort === 'rating') return (b.rating || 0) - (a.rating || 0);
              return Number(b.safe_for_user) - Number(a.safe_for_user) || (b.rating || 0) - (a.rating || 0);
            });

          const hasMenuFilters = Boolean(
            menuSearch.trim() || menuMaxPrice > 0 || menuDietFilter !== 'all' || menuSafeOnly || effectiveExclude.length > 0 || menuSpiceFilter !== 'all'
          );

          return (
          <div className="space-y-4">
            {!selectedRest ? (
              <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
                {sugData?.memory?.favorite_restaurant && (
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#4F46E5]/30 bg-[#EEF2FF] p-3.5">
                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-[#3730A3]">
                        ★ Your Most Ordered Favourite
                      </div>
                      <div className="text-sm font-semibold text-[#0F172A]">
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
                      className="rounded-lg bg-[#4F46E5] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#3730A3]"
                    >
                      Order Again
                    </button>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-serif text-xl text-[#0F172A]">Restaurants in {user.city}</h2>
                  <span className="text-xs text-[#475569]">
                    Showing <strong className="text-[#0F172A]">{filteredRestaurants.length}</strong> of {restaurants.length}
                  </span>
                </div>

                {/* Browse Search & Filter Bar */}
                <div className="mt-3 space-y-2.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={browseSearch}
                      onChange={(e) => setBrowseSearch(e.target.value)}
                      placeholder="Search restaurant or cuisine..."
                      className="min-w-[200px] flex-1 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#0F172A] outline-none focus:border-[#4F46E5]"
                    />
                    <button
                      type="button"
                      onClick={() => setBrowseOpenOnly((v) => !v)}
                      className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                        browseOpenOnly
                          ? 'border-[#4338CA] bg-[#E0E7FF] text-[#4338CA]'
                          : 'border-[#CBD5E1] bg-white text-[#475569] hover:border-[#4F46E5]'
                      }`}
                    >
                      {browseOpenOnly ? '✓ Open Only' : 'Open Only'}
                    </button>
                    <select
                      value={browseMaxPrice}
                      onChange={(e) => setBrowseMaxPrice(Number(e.target.value))}
                      className="rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-2 text-xs text-[#0F172A] outline-none focus:border-[#4F46E5]"
                      aria-label="Max price filter"
                    >
                      <option value={0}>Any Price</option>
                      <option value={200}>Dishes under ₹200</option>
                      <option value={300}>Dishes under ₹300</option>
                      <option value={500}>Dishes under ₹500</option>
                      <option value={800}>Dishes under ₹800</option>
                    </select>
                    <select
                      value={browseAllergen}
                      onChange={(e) => {
                        const val = e.target.value;
                        setBrowseAllergen(val);
                        if (val && !menuExcludeAllergens.includes(val)) {
                          setMenuExcludeAllergens((prev) => [...prev, val]);
                        }
                      }}
                      className="rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-2 text-xs text-[#0F172A] outline-none focus:border-[#4F46E5]"
                      aria-label="Allergen filter"
                    >
                      <option value="">Allergen Filter (menu)</option>
                      {FILTER_ALLERGENS.map((a) => (
                        <option key={a} value={a}>
                          No {a.charAt(0).toUpperCase() + a.slice(1)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={browseCuisine}
                      onChange={(e) => setBrowseCuisine(e.target.value)}
                      className="rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#4F46E5]"
                      aria-label="Cuisine filter"
                    >
                      <option value="">All Cuisines</option>
                      {uniqueCuisines.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                    <select
                      value={browseMaxEta}
                      onChange={(e) => setBrowseMaxEta(Number(e.target.value))}
                      className="rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#4F46E5]"
                      aria-label="ETA filter"
                    >
                      <option value={0}>Any ETA</option>
                      <option value={30}>Under 30m</option>
                      <option value={45}>Under 45m</option>
                      <option value={60}>Under 60m</option>
                    </select>
                    <select
                      value={browseSort}
                      onChange={(e) => setBrowseSort(e.target.value as 'rating' | 'eta' | 'price' | 'name')}
                      className="rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#4F46E5]"
                      aria-label="Sort restaurants"
                    >
                      <option value="rating">Sort: Rating</option>
                      <option value="eta">Sort: Fastest ETA</option>
                      <option value="price">Sort: Lowest Price</option>
                      <option value="name">Sort: A → Z</option>
                    </select>
                    <div className="flex items-center gap-1">
                      <input
                        type="text"
                        value={menuCustomAllergen}
                        onChange={(e) => setMenuCustomAllergen(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            const val = menuCustomAllergen.trim().toLowerCase();
                            if (val) {
                              setBrowseAllergen(val);
                              if (!menuExcludeAllergens.includes(val)) {
                                setMenuExcludeAllergens((prev) => [...prev, val]);
                              }
                            }
                            setMenuCustomAllergen('');
                          }
                        }}
                        placeholder="+ custom allergen"
                        className="w-32 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#4F46E5]"
                      />
                      {menuCustomAllergen.trim() && (
                        <button
                          type="button"
                          onClick={() => {
                            const val = menuCustomAllergen.trim().toLowerCase();
                            if (val) {
                              setBrowseAllergen(val);
                              if (!menuExcludeAllergens.includes(val)) {
                                setMenuExcludeAllergens((prev) => [...prev, val]);
                              }
                            }
                            setMenuCustomAllergen('');
                          }}
                          className="rounded-lg bg-[#4F46E5] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#3730A3]"
                        >
                          Add
                        </button>
                      )}
                    </div>
                    {browseAllergen && (
                      <span className="rounded-full bg-[#E0E7FF] px-2.5 py-1 text-[10px] font-semibold text-[#4F46E5]">
                        No {browseAllergen} applied inside menus
                      </span>
                    )}
                    {hasRestFilters && (
                      <button
                        type="button"
                        onClick={() => {
                          setBrowseSearch('');
                          setBrowseOpenOnly(false);
                          setBrowseMaxPrice(0);
                          setBrowseCuisine('');
                          setBrowseMaxEta(0);
                          setBrowseAllergen('');
                        }}
                        className="ml-auto rounded-lg px-2.5 py-1 text-xs font-semibold text-[#B91C1C] hover:bg-[#FEE2E2]"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </div>

                {filteredRestaurants.length === 0 ? (
                  <div className="mt-4 rounded-xl border border-dashed border-[#CBD5E1] p-6 text-center text-xs text-[#475569]">
                    No restaurants match those filters. Try turning off Open Only or widening your price/ETA filter.
                  </div>
                ) : (
                <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                  {filteredRestaurants.map((r) => (
                    <button
                      key={r.id}
                      onClick={() => {
                        setMenuSearch('');
                        setMenuMaxPrice(browseMaxPrice > 0 ? browseMaxPrice : 0);
                        handleSelectRestaurant(r);
                      }}
                      className="rounded-xl border border-[#E2E8F0] p-3.5 text-left transition hover:border-[#4F46E5]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#0F172A]">{r.name}</span>
                        <span className="tabular-metric text-xs text-[#475569]">{r.eta_mins}m</span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center justify-between gap-1 text-xs text-[#475569]">
                        <span>
                          {r.cuisine} · {r.city || user.city}
                          {r.min_dish_price != null ? ` · From ₹${r.min_dish_price}` : ''}
                        </span>
                        <span className={r.is_open ? 'font-medium text-[#4338CA]' : 'font-medium text-[#B91C1C]'}>
                          {r.is_open ? `Open · ★ ${r.rating}` : 'Closed'}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
                )}
              </div>
            ) : (
              <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#4F46E5]/25 bg-[#EEF2FF] p-4 text-[#0F172A]">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-block rounded bg-[#4F46E5] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                        Restaurant Menu
                      </span>
                      <span className="rounded-full border border-[#E2E8F0] bg-white px-2.5 py-0.5 text-[10px] font-semibold text-[#475569]">
                        {selectedRest.city || city}
                      </span>
                    </div>
                    <h2 className="mt-1.5 font-serif text-2xl leading-tight text-[#0F172A]">{selectedRest.name}</h2>
                    <p className="mt-1 text-xs text-[#475569]">
                      {selectedRest.cuisine} · ★ {selectedRest.rating} · {selectedRest.eta_mins}m ETA ·{' '}
                      <span className={selectedRest.is_open ? 'font-semibold text-[#4338CA]' : 'font-semibold text-[#B91C1C]'}>
                        {selectedRest.is_open ? 'Open Now' : 'Closed'}
                      </span>
                    </p>
                  </div>
                  <button
                    onClick={() => setSelectedRest(null)}
                    className="rounded-lg border border-[#4F46E5]/40 bg-white px-3.5 py-2 text-xs font-semibold text-[#3730A3] hover:bg-[#E0E7FF]"
                  >
                    ← All Restaurants
                  </button>
                </div>

                {/* Inside-Restaurant Menu Filters */}
                <div className="mb-3 space-y-2.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={menuSearch}
                      onChange={(e) => setMenuSearch(e.target.value)}
                      placeholder="Search dishes in this menu..."
                      className="min-w-[180px] flex-1 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#0F172A] outline-none focus:border-[#4F46E5]"
                    />
                    <select
                      value={menuMaxPrice}
                      onChange={(e) => setMenuMaxPrice(Number(e.target.value))}
                      className="rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-2 text-xs text-[#0F172A] outline-none focus:border-[#4F46E5]"
                      aria-label="Dish max price"
                    >
                      <option value={0}>Any Price</option>
                      <option value={150}>Under ₹150</option>
                      <option value={250}>Under ₹250</option>
                      <option value={350}>Under ₹350</option>
                      <option value={500}>Under ₹500</option>
                    </select>
                    <select
                      value={menuDietFilter}
                      onChange={(e) => setMenuDietFilter(e.target.value as 'all' | Diet)}
                      className="rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-2 text-xs text-[#0F172A] outline-none focus:border-[#4F46E5]"
                      aria-label="Dish diet filter"
                    >
                      <option value="all">All Diets</option>
                      <option value="veg">Veg</option>
                      <option value="jain">Jain</option>
                      <option value="eggetarian">Egg</option>
                      <option value="nonveg">Non-Veg</option>
                    </select>
                    <select
                      value={menuSpiceFilter}
                      onChange={(e) => setMenuSpiceFilter(e.target.value as 'all' | 'mild' | 'medium' | 'spicy')}
                      className="rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-2 text-xs text-[#0F172A] outline-none focus:border-[#4F46E5]"
                      aria-label="Spice level filter"
                    >
                      <option value="all">Any Spice</option>
                      <option value="mild">Mild</option>
                      <option value="medium">Medium</option>
                      <option value="spicy">Spicy</option>
                    </select>
                    <select
                      value={menuSort}
                      onChange={(e) => setMenuSort(e.target.value as 'recommended' | 'price_asc' | 'price_desc' | 'rating')}
                      className="rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-2 text-xs text-[#0F172A] outline-none focus:border-[#4F46E5]"
                      aria-label="Sort dishes"
                    >
                      <option value="recommended">Sort: Safe First</option>
                      <option value="price_asc">Price: Low → High</option>
                      <option value="price_desc">Price: High → Low</option>
                      <option value="rating">Sort: Rating</option>
                    </select>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setMenuSafeOnly((v) => !v)}
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                        menuSafeOnly
                          ? 'border-[#4338CA] bg-[#E0E7FF] text-[#4338CA]'
                          : 'border-[#CBD5E1] bg-white text-[#475569] hover:border-[#4F46E5]'
                      }`}
                    >
                      {menuSafeOnly ? '✓ Safe for me' : 'Safe for me'}
                    </button>
                    <span className="ml-1 text-[10px] font-semibold uppercase tracking-wide text-[#64748B]">
                      Exclude:
                    </span>
                    {FILTER_ALLERGENS.map((alg) => {
                      const active = effectiveExclude.includes(alg);
                      return (
                        <button
                          key={alg}
                          type="button"
                          onClick={() => {
                            if (active) {
                              setMenuExcludeAllergens((prev) => prev.filter((x) => x !== alg));
                              if (browseAllergen === alg) setBrowseAllergen('');
                            } else {
                              setMenuExcludeAllergens((prev) => [...prev, alg]);
                            }
                          }}
                          className={`rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize transition ${
                            active
                              ? 'border-[#B91C1C] bg-[#FEE2E2] text-[#B91C1C]'
                              : 'border-[#CBD5E1] bg-white text-[#475569] hover:border-[#4F46E5]'
                          }`}
                        >
                          {active ? `✕ ${alg}` : `No ${alg}`}
                        </button>
                      );
                    })}
                    <div className="flex items-center gap-1">
                      <input
                        type="text"
                        value={menuCustomAllergen}
                        onChange={(e) => setMenuCustomAllergen(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            const val = menuCustomAllergen.trim().toLowerCase();
                            if (val && !menuExcludeAllergens.includes(val)) {
                              setMenuExcludeAllergens((prev) => [...prev, val]);
                            }
                            setMenuCustomAllergen('');
                          }
                        }}
                        placeholder="+ custom allergen"
                        className="w-28 rounded-full border border-[#CBD5E1] bg-white px-2.5 py-0.5 text-[11px] text-[#0F172A] outline-none focus:border-[#4F46E5]"
                      />
                      {menuCustomAllergen.trim() && (
                        <button
                          type="button"
                          onClick={() => {
                            const val = menuCustomAllergen.trim().toLowerCase();
                            if (val && !menuExcludeAllergens.includes(val)) {
                              setMenuExcludeAllergens((prev) => [...prev, val]);
                            }
                            setMenuCustomAllergen('');
                          }}
                          className="rounded-full bg-[#4F46E5] px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-[#3730A3]"
                        >
                          Add
                        </button>
                      )}
                    </div>
                    <div className="ml-auto flex items-center gap-2">
                      <span className="text-[11px] text-[#475569]">
                        <strong className="text-[#0F172A]">{filteredMenu.length}</strong> / {menu.length} dishes
                      </span>
                      {hasMenuFilters && (
                        <button
                          type="button"
                          onClick={() => {
                            setMenuSearch('');
                            setMenuMaxPrice(0);
                            setMenuDietFilter('all');
                            setMenuSafeOnly(false);
                            setMenuExcludeAllergens([]);
                            setMenuCustomAllergen('');
                            setBrowseAllergen('');
                            setMenuSpiceFilter('all');
                          }}
                          className="rounded-lg px-2 py-0.5 text-[11px] font-semibold text-[#B91C1C] hover:bg-[#FEE2E2]"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {filteredMenu.length === 0 ? (
                  <div className="mt-3 rounded-xl border border-dashed border-[#CBD5E1] p-6 text-center text-xs text-[#475569]">
                    No dishes match your active filters. Try clearing an allergen or raising the price limit.
                  </div>
                ) : (
                <div className="mt-3 space-y-2.5">
                  {filteredMenu.map((d) => {
                    const qty = cartQtyMap.get(d.id) || 0;
                    const dietKey = d.is_jain ? 'jain' : d.diet;
                    const barColor =
                      dietKey === 'nonveg'
                        ? 'border-l-4 border-l-[#DC2626]'
                        : dietKey === 'eggetarian'
                          ? 'border-l-4 border-l-[#D97706]'
                          : dietKey === 'jain'
                            ? 'border-l-4 border-l-[#4F46E5]'
                            : 'border-l-4 border-l-[#4338CA]';
                    const badgeStyle =
                      dietKey === 'nonveg'
                        ? 'bg-[#FEE2E2] text-[#B91C1C]'
                        : dietKey === 'eggetarian'
                          ? 'bg-[#FEF3C7] text-[#B45309]'
                          : dietKey === 'jain'
                            ? 'bg-[#E0E7FF] text-[#4F46E5]'
                            : 'bg-[#E0E7FF] text-[#4338CA]';
                    return (
                      <div
                        key={d.id}
                        className={`flex items-center justify-between gap-2 rounded-xl border border-[#E2E8F0] ${barColor} p-3`}
                      >
                        <div>
                          <div className="text-sm font-medium text-[#0F172A]">{d.name}</div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[#475569]">
                            <span className="tabular-metric font-semibold text-[#0F172A]">₹{d.price}</span>
                            <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${badgeStyle}`}>
                              {dietKey === 'nonveg' ? 'Non-Veg' : dietKey === 'eggetarian' ? 'Egg' : dietKey === 'jain' ? 'Jain' : 'Veg'}
                            </span>
                            {d.rating > 0 && (
                              <span className="text-[11px] text-[#475569]">★ {d.rating}</span>
                            )}
                            {d.spice_level > 0 && (
                              <span className="text-[11px] text-[#475569]">
                                {'🌶'.repeat(Math.min(4, d.spice_level))}
                              </span>
                            )}
                            {d.allergens && d.allergens.length > 0 && (
                              <span className="rounded bg-[#F1F5F9] px-1.5 py-0.5 text-[10px] text-[#475569]">
                                Contains: {d.allergens.join(', ')}
                              </span>
                            )}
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
                            className="shrink-0 rounded-lg bg-[#4F46E5] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#3730A3] disabled:bg-[#E2E8F0] disabled:text-[#78716C]"
                          >
                            Add
                          </button>
                        ) : (
                          <div className="flex shrink-0 items-center gap-2 rounded-lg border border-[#4F46E5] bg-[#EEF2FF] px-1.5 py-1">
                            <button
                              onClick={() => handleUpdateQty(d.id, qty - 1)}
                              className="rounded p-1 text-[#4F46E5] hover:bg-white"
                              aria-label="Decrease quantity"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <span className="tabular-metric min-w-[20px] text-center text-xs font-semibold text-[#0F172A]">
                              {qty}
                            </span>
                            <button
                              onClick={() => handleUpdateQty(d.id, qty + 1)}
                              className="rounded p-1 text-[#4F46E5] hover:bg-white"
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
                )}
              </div>
            )}
          </div>
          );
        })()}

        {/* TAB 2B: WEATHER & PICKS */}
        {activeTab === 'picks' && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-[#4F46E5]/25 bg-gradient-to-br from-[#EEF2FF] via-white to-[#F8FAFC] p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#4F46E5] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                      {sugData?.suggestion?.slot ? sugData.suggestion.slot.replace(/_/g, ' ') : 'Live Picks'}
                    </span>
                    {sugData?.weather?.condition && (
                      <span className="rounded-full border border-[#E2E8F0] bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#0F172A]">
                        {sugData.weather.condition}
                        {sugData.weather.temperature_c != null ? ` · ${Math.round(sugData.weather.temperature_c)}°C` : ''}
                      </span>
                    )}
                    <span className="rounded-full border border-[#E2E8F0] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#475569]">
                      {sugData?.weather?.city || city}
                    </span>
                  </div>
                  <h2 className="mt-2 font-serif text-2xl font-semibold text-[#0F172A]">
                    {sugData?.suggestion?.headline || 'Fresh picks for right now'}
                  </h2>
                  <p className="mt-1 text-xs text-[#475569]">
                    {sugData?.suggestion?.prompt || 'Safe open dishes and top restaurants matched to the current time and live weather.'}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-2">
                  <div className="tabular-metric rounded-xl border border-[#4F46E5]/20 bg-white px-4 py-2 text-2xl font-bold tracking-tight text-[#0F172A] shadow-sm">
                    {nowClock.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                  </div>
                  <button
                    type="button"
                    disabled={picksRefreshing}
                    onClick={async () => {
                      setPicksRefreshing(true);
                      try {
                        const fresh = await fetchSuggestion(token, city, true);
                        setSugData(fresh);
                        setNotice({ kind: 'safe', text: `Refreshed live weather & picks for ${city}!` });
                      } catch {
                        setNotice({ kind: 'amber', text: 'Could not refresh picks right now. Please try again.' });
                      } finally {
                        setPicksRefreshing(false);
                      }
                    }}
                    className="rounded-lg border border-[#4F46E5]/40 bg-white px-3 py-1 text-[11px] font-semibold text-[#3730A3] hover:bg-[#E0E7FF] disabled:opacity-60"
                  >
                    {picksRefreshing ? 'Refreshing…' : '↻ Refresh Picks'}
                  </button>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#4F46E5]/20 bg-white/90 px-3.5 py-2.5 text-[11px] text-[#475569]">
                <div className="flex-1 min-w-[220px]">
                  <strong className="text-[#0F172A]">How these picks are selected right now: </strong>
                  {sugData?.criteria?.how_selected ||
                    `Matched dynamically to ${city}, live weather, current time slot, and your ${diet.toUpperCase()} safety firewall (open restaurants only).`}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('chat');
                    sendChatMessage(
                      `Suggest other ${sugData?.suggestion?.slot ? sugData.suggestion.slot.replace(/_/g, ' ') : 'safe'} options in ${city} for ${sugData?.weather?.condition || 'right now'}`
                    );
                  }}
                  className="shrink-0 rounded-lg bg-[#4F46E5] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#3730A3]"
                >
                  Want something else? Ask Genie →
                </button>
              </div>
            </div>

            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="font-serif text-lg text-[#0F172A]">Recommended Dishes Right Now</h3>
                <span className="text-xs text-[#475569]">{sugData?.dishes?.length || 0} safe picks</span>
              </div>
              {!sugData ? (
                <div className="rounded-xl border border-dashed border-[#CBD5E1] p-6 text-center text-xs text-[#475569]">
                  Loading live weather & time-of-day picks for {city}...
                </div>
              ) : (sugData.dishes || []).length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#CBD5E1] p-6 text-center text-xs text-[#475569]">
                  No matching safe dishes open right now in {city}. Try switching city or refreshing picks.
                </div>
              ) : (
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {(sugData.dishes || []).map((sd) => {
                    const qty = cartQtyMap.get(sd.dish_id) || 0;
                    const dietKey = sd.is_jain ? 'jain' : sd.diet;
                    const barColor =
                      dietKey === 'nonveg'
                        ? 'border-l-4 border-l-[#DC2626]'
                        : dietKey === 'eggetarian'
                          ? 'border-l-4 border-l-[#D97706]'
                          : dietKey === 'jain'
                            ? 'border-l-4 border-l-[#4F46E5]'
                            : 'border-l-4 border-l-[#4338CA]';
                    const badgeStyle =
                      dietKey === 'nonveg'
                        ? 'bg-[#FEE2E2] text-[#B91C1C]'
                        : dietKey === 'eggetarian'
                          ? 'bg-[#FEF3C7] text-[#B45309]'
                          : dietKey === 'jain'
                            ? 'bg-[#E0E7FF] text-[#4F46E5]'
                            : 'bg-[#E0E7FF] text-[#4338CA]';
                    return (
                      <div
                        key={`${sd.restaurant_id}-${sd.dish_id}`}
                        className={`flex items-center justify-between gap-2 rounded-xl border border-[#E2E8F0] ${barColor} p-3`}
                      >
                        <div>
                          <div className="text-sm font-medium text-[#0F172A]">{sd.name}</div>
                          <div className="text-[11px] text-[#475569]">
                            {sd.restaurant_name} · {sd.cuisine} · {city}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-[#475569]">
                            <span className="tabular-metric font-semibold text-[#0F172A]">₹{sd.price}</span>
                            <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${badgeStyle}`}>
                              {dietKey === 'nonveg' ? 'Non-Veg' : dietKey === 'eggetarian' ? 'Egg' : dietKey === 'jain' ? 'Jain' : 'Veg'}
                            </span>
                            {sd.rating > 0 && <span className="text-[11px]">★ {sd.rating}</span>}
                            {sd.prep_time_mins > 0 && <span className="text-[11px]">{sd.prep_time_mins}m</span>}
                          </div>
                        </div>
                        {qty === 0 ? (
                          <button
                            type="button"
                            onClick={() =>
                              handleAddDish({
                                id: sd.dish_id,
                                restaurant_id: sd.restaurant_id,
                                name: sd.name,
                                price: sd.price,
                                diet: sd.diet,
                                is_jain: sd.is_jain,
                                spice_level: 0,
                                allergens: [],
                                prep_time_mins: sd.prep_time_mins,
                                rating: sd.rating,
                                safe_for_user: true,
                                blocked_reason: null,
                              })
                            }
                            className="shrink-0 rounded-lg bg-[#4F46E5] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#3730A3]"
                          >
                            Add
                          </button>
                        ) : (
                          <div className="flex shrink-0 items-center gap-2 rounded-lg border border-[#4F46E5] bg-[#EEF2FF] px-1.5 py-1">
                            <button
                              type="button"
                              onClick={() => handleUpdateQty(sd.dish_id, qty - 1)}
                              className="rounded p-1 text-[#4F46E5] hover:bg-white"
                              aria-label="Decrease quantity"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <span className="tabular-metric min-w-[20px] text-center text-xs font-semibold text-[#0F172A]">
                              {qty}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleUpdateQty(sd.dish_id, qty + 1)}
                              className="rounded p-1 text-[#4F46E5] hover:bg-white"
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
              )}
            </div>

            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="font-serif text-lg text-[#0F172A]">Recommended Open Restaurants</h3>
                <span className="text-xs text-[#475569]">{sugData?.restaurants?.length || 0} open</span>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {(sugData?.restaurants || []).map((r) => (
                  <div
                    key={r.id}
                    className="flex flex-col justify-between rounded-xl border border-[#E2E8F0] p-3.5 transition hover:border-[#4F46E5]"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#0F172A]">{r.name}</span>
                        <span className="text-xs font-semibold text-[#4338CA]">★ {r.rating}</span>
                      </div>
                      <div className="mt-1 text-xs text-[#475569]">
                        {r.cuisine} · {city} ·{' '}
                        <span className="font-medium text-[#4338CA]">{r.is_open ? 'Open Now' : 'Closed'}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const match = restaurants.find((x) => x.id === r.id);
                        setActiveTab('menu');
                        if (match) {
                          handleSelectRestaurant(match);
                        } else {
                          handleSelectRestaurant({
                            id: r.id,
                            name: r.name,
                            city,
                            cuisine: r.cuisine,
                            rating: r.rating,
                            is_open: r.is_open,
                            open_hours: 'Open',
                            price_band: r.price_band || 2,
                            safe_summary: '',
                            injection_detected: false,
                            eta_mins: 30,
                            min_dish_price: null,
                          });
                        }
                      }}
                      className="mt-3 rounded-lg border border-[#4F46E5]/40 bg-[#EEF2FF] px-3 py-1.5 text-xs font-semibold text-[#3730A3] hover:bg-[#E0E7FF]"
                    >
                      View Menu
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: CART & LIVE TRACKER */}
        {activeTab === 'cart' && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
              <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
                <div>
                  <h2 className="font-serif text-xl">Your Cart</h2>
                  {cart && cart.items.length > 0 && (
                    <div className="mt-0.5 text-xs font-medium text-[#4F46E5]">
                      {selectedCartRestId
                        ? `From: ${cart.restaurants?.find((r) => r.restaurant_id === selectedCartRestId)?.restaurant_name || cart.restaurant?.name || ''}`
                        : cart.restaurants && cart.restaurants.length > 1
                          ? `From: ${cart.restaurants.length} restaurants (showing all)`
                          : `From: ${cart.restaurant?.name || ''}`}
                    </div>
                  )}
                </div>

              </div>

              {cart && cart.restaurants && cart.restaurants.length > 1 && (
                <div className="mt-3 space-y-1.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-[#475569]">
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
                            ? 'border-[#4F46E5] bg-[#4F46E5] text-white'
                            : 'border-[#E2E8F0] bg-white text-[#0F172A] hover:border-[#4F46E5]'
                        }`}
                      >
                        {rg.restaurant_name} ({rg.restaurant_city || city}) · ₹{rg.subtotal.toFixed(0)}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setSelectedCartRestId(null)}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
                        !selectedCartRestId
                          ? 'border-[#0F172A] bg-[#0F172A] text-white'
                          : 'border-[#E2E8F0] bg-white text-[#475569]'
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
                        <div className="text-sm font-medium text-[#0F172A]">{item.dish_name}</div>
                        <div className="text-[11px] text-[#4338CA]">
                          Verified safe · ₹{item.unit_price} each
                          {item.restaurant_name && !selectedCartRestId && (
                            <span className="ml-1.5 font-medium text-[#4F46E5]">· {item.restaurant_name}</span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="flex items-center gap-1.5 rounded-lg border border-[#4F46E5] bg-[#EEF2FF] px-1.5 py-1">
                          <button
                            onClick={() => handleUpdateQty(item.dish_id, item.quantity - 1)}
                            className="p-0.5 text-[#4F46E5]"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="tabular-metric min-w-[20px] text-center text-xs font-semibold">
                            {item.quantity}
                          </span>
                          <button
                            onClick={() => handleUpdateQty(item.dish_id, item.quantity + 1)}
                            className="p-0.5 text-[#4F46E5]"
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
                    <span className="text-sm text-[#475569]">
                      {selectedCartRestId ? 'Restaurant Total' : 'Total'}
                    </span>
                    <span className="tabular-metric text-2xl font-semibold">₹{visibleTotal.toFixed(0)}</span>
                  </div>

                  {visibleTotal > 2000 && (
                    <div className="rounded-lg border border-[#B45309]/40 bg-[#FFFBEB] p-3 text-xs text-[#B45309]">
                      <div className="flex items-center gap-1.5 font-medium">
                        <AlertTriangle className="h-4 w-4" /> High-value order (&gt; ₹2,000)
                      </div>
                      <label className="mt-2 flex items-center gap-2 text-[#0F172A]">
                        <input
                          type="checkbox"
                          checked={reconfirmed}
                          onChange={(e) => setReconfirmed(e.target.checked)}
                          className="accent-[#4F46E5]"
                        />
                        I explicitly reconfirm placing this order over ₹2,000
                      </label>
                    </div>
                  )}

                  {preview && (
                    <div className="rounded-lg border border-[#4338CA]/40 bg-[#EEF2FF] p-3 text-xs text-[#4338CA]">
                      <div className="tabular-metric font-semibold">{preview.confirmation_id}</div>
                      <div className="mt-0.5 text-[#475569]">Valid 5 min · ETA {preview.eta_mins}m</div>
                    </div>
                  )}

                  <div className="flex gap-2 pt-1">
                    {!selectedCartRestId && (cart.restaurants?.length || 0) > 1 ? (
                      <button
                        type="button"
                        onClick={handlePlaceAllCartOrders}
                        disabled={visibleTotal > 2000 && !reconfirmed}
                        className="flex-1 rounded-lg bg-[#4F46E5] py-2.5 text-sm font-semibold text-white hover:bg-[#3730A3] disabled:opacity-40"
                      >
                        Place All {cart.restaurants?.length} Orders (₹{visibleTotal.toFixed(0)})
                      </button>
                    ) : (
                      <button
                        onClick={preview ? handlePlaceOrder : handlePreview}
                        disabled={visibleTotal > 2000 && !reconfirmed}
                        className="flex-1 rounded-lg bg-[#4F46E5] py-2.5 text-sm font-semibold text-white hover:bg-[#3730A3] disabled:opacity-40"
                      >
                        {preview ? 'Confirm & Place Order' : 'Preview Order'}
                      </button>
                    )}
                    <button
                      onClick={async () => {
                        const ok = await askConfirm({
                          title: 'Clear your cart?',
                          message: 'All items from every restaurant in your cart will be removed.',
                          cancelLabel: 'Keep items',
                          confirmLabel: 'Clear cart',
                          tone: 'crimson',
                        });
                        if (!ok) return;
                        setCart(await clearCartApi(token));
                        setPreview(null);
                      }}
                      className="rounded-lg border border-[#E2E8F0] px-4 py-2.5 text-sm text-[#475569] hover:text-[#B91C1C]"
                    >
                      Clear
                    </button>
                  </div>
                </div>
                );
              })() : (
                <p className="mt-4 text-sm text-[#475569]">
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
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#4F46E5]/40 bg-[#EEF2FF] p-5">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-[#3730A3]">
                    ★ {sugData.memory.label || (sugData.memory.order_count === 1 ? 'Your Recent Order' : sugData.memory.order_count > 1 ? 'Most Frequently Ordered' : `Most Favourite in ${city}`)}{sugData.memory.order_count > 0 ? ` (${sugData.memory.order_count} orders)` : ''}
                  </div>
                  <div className="mt-0.5 font-serif text-xl text-[#0F172A]">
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
                  className="rounded-lg bg-[#4F46E5] px-4 py-2 text-xs font-semibold text-white hover:bg-[#3730A3]"
                >
                  Order Your Usual
                </button>
              </div>
            )}
            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
              <h2 className="font-serif text-xl">Current Orders</h2>
              {(() => {
                const current = orders.filter((o) =>
                  ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY'].includes(o.status)
                );
                if (current.length === 0) {
                  return (
                    <p className="mt-2 text-sm text-[#475569]">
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
                              ? 'border-[#4F46E5] bg-[#EEF2FF]'
                              : 'border-[#E2E8F0] bg-white hover:border-[#4F46E5]/60'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <div className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-[#0F172A]">
                                <span>{o.restaurant_name}</span>
                                {o.group_share_code && (
                                  <>
                                    <span className="inline-flex items-center gap-1 rounded-full bg-[#0F172A] px-2 py-0.5 text-[10px] font-semibold text-white">
                                      Group Order ID: {o.group_share_code}
                                      <button
                                        type="button"
                                        onClick={async (e) => {
                                          e.stopPropagation();
                                          try {
                                            await navigator.clipboard.writeText(o.group_share_code || '');
                                            setNotice({ kind: 'safe', text: `Copied group ID ${o.group_share_code}! Paste it in Group → Open Existing Group.` });
                                          } catch {
                                            setNotice({ kind: 'amber', text: `Group ID: ${o.group_share_code}` });
                                          }
                                        }}
                                        className="ml-0.5 rounded bg-white/20 px-1 py-0 text-[9px] hover:bg-white/30"
                                      >
                                        Copy
                                      </button>
                                    </span>
                                    <span className="rounded-full border border-[#4F46E5]/30 bg-[#E0E7FF] px-2 py-0.5 text-[10px] font-semibold text-[#4F46E5]">
                                      {o.group_mode === 'single' ? 'Single Order' : 'Multi Order'}
                                    </span>
                                  </>
                                )}
                              </div>
                              {o.group_share_code && o.group_participants && o.group_participants.length > 0 && (
                                <div className="mt-0.5 text-[11px] font-medium text-[#4F46E5]">
                                  People: {o.group_participants.join(', ')}
                                </div>
                              )}
                              <div className="text-[11px] text-[#475569]">
                                Order {o.id.slice(0, 8)} · {new Date(o.created_at).toLocaleTimeString()} · ETA {liveEta}m ·{' '}
                                <strong className="text-[#0F172A]">₹{Number(o.total_amount).toFixed(0)}</strong>
                              </div>
                            </div>
                            <span className="rounded-full bg-[#4F46E5] px-2.5 py-0.5 text-[11px] font-semibold text-white">
                              {liveStage}
                            </span>
                          </div>

                          <div className="mt-2 space-y-0.5 border-t border-[#E2E8F0]/60 pt-2 text-xs text-[#0F172A]">
                            {(o.items_snapshot || []).map((i, idx) => (
                              <div key={idx} className="flex items-center justify-between">
                                <span>
                                  {i.quantity}× {i.name || i.dish_name || 'Dish'}
                                  {(i as unknown as { ordered_by?: string[] }).ordered_by?.length
                                    ? ` (${(i as unknown as { ordered_by: string[] }).ordered_by.join(', ')})`
                                    : ''}
                                </span>
                                {i.line_total !== undefined && (
                                  <span className="tabular-metric text-[#475569]">₹{Number(i.line_total).toFixed(0)}</span>
                                )}
                              </div>
                            ))}
                          </div>

                          {isSelected && (
                            <div className="mt-3 rounded-lg border border-[#E2E8F0] bg-white p-3">
                              <div className="mb-2 flex items-center justify-between text-xs font-semibold text-[#0F172A]">
                                <span>Live Order Tracking (SSE)</span>
                                <span className="tabular-metric text-[#4F46E5]">{liveEta}m ETA</span>
                              </div>
                              <div className="grid gap-1.5 sm:grid-cols-5">
                                {STAGES.map((stage, i) => {
                                  const cur = STAGES.indexOf(liveStage);
                                  const done = i <= cur;
                                  return (
                                    <div key={stage} className="flex items-center gap-1.5 text-[10px]">
                                      <CheckCircle2
                                        className={`h-3.5 w-3.5 shrink-0 ${done ? 'text-[#4338CA]' : 'text-[#CBD5E1]'}`}
                                      />
                                      <span className={done ? 'font-semibold text-[#0F172A]' : 'text-[#78716C]'}>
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
                              className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] hover:border-[#4F46E5]"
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

            {(() => {
              const todayStr = new Date().toDateString();
              const deliveredToday = orders.filter(
                (o) => o.status === 'DELIVERED' && new Date(o.created_at).toDateString() === todayStr
              );
              const previous = orders.filter(
                (o) =>
                  o.status === 'CANCELLED' ||
                  (o.status === 'DELIVERED' && new Date(o.created_at).toDateString() !== todayStr)
              );
              const renderOrderCard = (o: OrderRecord) => (
                <div key={o.id} className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5 font-semibold text-[#0F172A]">
                        <span>{o.restaurant_name}</span>
                        {o.group_share_code && (
                          <>
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#0F172A] px-2 py-0.5 text-[10px] font-semibold text-white">
                              Group Order ID: {o.group_share_code}
                              <button
                                type="button"
                                onClick={async (e) => {
                                  e.stopPropagation();
                                  try {
                                    await navigator.clipboard.writeText(o.group_share_code || '');
                                    setNotice({ kind: 'safe', text: `Copied group ID ${o.group_share_code}! Paste it in Group → Open Existing Group.` });
                                  } catch {
                                    setNotice({ kind: 'amber', text: `Group ID: ${o.group_share_code}` });
                                  }
                                }}
                                className="ml-0.5 rounded bg-white/20 px-1 py-0 text-[9px] hover:bg-white/30"
                              >
                                Copy
                              </button>
                            </span>
                            <span className="rounded-full border border-[#4F46E5]/30 bg-[#E0E7FF] px-2 py-0.5 text-[10px] font-semibold text-[#4F46E5]">
                              {o.group_mode === 'single' ? 'Single Order' : 'Multi Order'}
                            </span>
                          </>
                        )}
                      </div>
                      {o.group_share_code && o.group_participants && o.group_participants.length > 0 && (
                        <div className="mt-0.5 text-[11px] font-medium text-[#4F46E5]">
                          People: {o.group_participants.join(', ')}
                        </div>
                      )}
                      <div className="text-[11px] text-[#475569]">
                        {new Date(o.created_at).toLocaleString()} · ₹{Number(o.total_amount).toFixed(0)}
                      </div>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        o.status === 'DELIVERED'
                          ? 'bg-[#4338CA]/10 text-[#4338CA]'
                          : 'bg-[#B91C1C]/10 text-[#B91C1C]'
                      }`}
                    >
                      {o.status}
                    </span>
                  </div>
                  <div className="mt-2 text-xs text-[#475569]">
                    {(o.items_snapshot || [])
                      .map((i) => {
                        const by = o.group_share_code ? (i as unknown as { ordered_by?: string[] }).ordered_by : undefined;
                        return `${i.quantity}× ${i.name || i.dish_name || 'Dish'}${by?.length ? ` (${by.join(', ')})` : ''}`;
                      })
                      .join(', ')}
                  </div>
                  {o.status === 'DELIVERED' && (
                    <button
                      type="button"
                      onClick={() => handleReorder(o)}
                      className="mt-3 rounded-lg bg-[#0F172A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#44403C]"
                    >
                      Reorder
                    </button>
                  )}
                </div>
              );
              return (
                <>
                  <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
                    <h2 className="font-serif text-xl">Recently Delivered Orders</h2>
                    <p className="mt-0.5 text-xs text-[#475569]">Orders delivered today</p>
                    {deliveredToday.length === 0 ? (
                      <p className="mt-2 text-sm text-[#475569]">
                        No orders delivered today yet.
                      </p>
                    ) : (
                      <div className="mt-3 space-y-3">{deliveredToday.map(renderOrderCard)}</div>
                    )}
                  </div>
                  <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
                    <h2 className="font-serif text-xl">Previous Orders</h2>
                    <p className="mt-0.5 text-xs text-[#475569]">Yesterday and earlier orders</p>
                    {previous.length === 0 ? (
                      <p className="mt-2 text-sm text-[#475569]">
                        No previous orders yet.
                      </p>
                    ) : (
                      <div className="mt-3 space-y-3">{previous.map(renderOrderCard)}</div>
                    )}
                  </div>
                </>
              );
            })()}
          </div>
        )}

        {/* TAB 4: GROUP ORDERS */}
        {activeTab === 'group' && (
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
            <h2 className="font-serif text-xl">Group Order</h2>
            <p className="mt-1 text-xs text-[#475569]">
              Share a link so friends can join with their diets and allergens — Twiggy Genie enforces the strictest diet and union of all allergens.
            </p>
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setGroupMode('single')}
                className={`rounded-xl border p-3 text-left transition ${
                  groupMode === 'single'
                    ? 'border-[#4F46E5] bg-[#EEF2FF]'
                    : 'border-[#E2E8F0] bg-[#F8FAFC] hover:border-[#4F46E5]/60'
                }`}
              >
                <div className="text-xs font-semibold text-[#0F172A]">Single Restaurant (Locked)</div>
                <div className="mt-0.5 text-[11px] text-[#475569]">
                  First dish locks the restaurant so everyone orders from the same place.
                </div>
              </button>
              <button
                type="button"
                onClick={() => setGroupMode('multi')}
                className={`rounded-xl border p-3 text-left transition ${
                  groupMode === 'multi'
                    ? 'border-[#4F46E5] bg-[#EEF2FF]'
                    : 'border-[#E2E8F0] bg-[#F8FAFC] hover:border-[#4F46E5]/60'
                }`}
              >
                <div className="text-xs font-semibold text-[#0F172A]">Multi-Restaurant (Open)</div>
                <div className="mt-0.5 text-[11px] text-[#475569]">
                  Anyone can add from any open restaurant; host orders all together.
                </div>
              </button>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                onClick={handleCreateGroup}
                className="rounded-lg bg-[#4F46E5] px-4 py-2 text-sm font-semibold text-white hover:bg-[#3730A3]"
              >
                Create Shareable Group Link ({groupMode === 'multi' ? 'Multi-Restaurant' : 'Single Restaurant'})
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const code = loadGroupInput.trim().replace(/^.*\/group\//i, '').toUpperCase();
                if (!code) return;
                try {
                  const g = await fetchGroupApi(code);
                  setGroup(g);
                  setGroupCode(g.share_code);
                  setGroupRestId(g.restaurant_id || '');
                  window.history.replaceState({}, '', `/group/${g.share_code}`);
                  setNotice({ kind: 'safe', text: `Loaded group ${g.share_code}.` });
                } catch (err) {
                  setNotice({ kind: 'crimson', text: err instanceof Error ? err.message : 'Group not found' });
                }
              }}
              className="mt-4 flex flex-wrap items-end gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3"
            >
              <div className="min-w-[200px] flex-1">
                <label className="text-xs font-semibold text-[#0F172A]">Open Existing Group</label>
                <input
                  value={loadGroupInput}
                  onChange={(e) => setLoadGroupInput(e.target.value)}
                  placeholder="Paste share code (e.g. GRP-40C5F3)"
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs"
                />
              </div>
              <button
                type="submit"
                className="rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E293B]"
              >
                Load
              </button>
            </form>

            {group && (
              <div className="mt-5 space-y-4 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium uppercase tracking-wide text-[#475569]">
                      <span>Shareable Group Link</span>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        group.mode === 'multi'
                          ? 'bg-[#E0E7FF] text-[#4338CA]'
                          : 'bg-[#EEF2FF] text-[#3730A3]'
                      }`}>
                        {group.mode === 'multi' ? 'Multi-Restaurant · Open' : 'Single Restaurant · Locked'}
                      </span>
                    </div>
                    <div className="tabular-metric font-semibold text-[#0F172A]">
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
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] hover:border-[#4F46E5] hover:text-[#4F46E5]"
                  >
                    <Copy className="h-3.5 w-3.5" /> Copy Share Link
                  </button>
                </div>

                <div className="rounded-lg border border-[#4338CA]/30 bg-[#EEF2FF] p-3">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#4338CA]">
                    <ShieldCheck className="h-4 w-4" /> Combined Group Safety Firewall
                  </div>
                  <div className="mt-2 grid gap-2 text-xs text-[#0F172A] sm:grid-cols-2">
                    <div>
                      Strictest diet:{' '}
                      <span className="rounded bg-[#4338CA]/10 px-2 py-0.5 font-semibold uppercase text-[#4338CA]">
                        {group.effective_diet}
                      </span>
                    </div>
                    <div>
                      Union allergens:{' '}
                      <strong className={group.union_allergens.length ? 'text-[#B91C1C]' : 'text-[#475569]'}>
                        {group.union_allergens.length ? group.union_allergens.join(', ') : 'none'}
                      </strong>
                    </div>
                  </div>
                </div>

                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold uppercase tracking-wide text-[#475569]">
                      Who Joined ({group.participants?.length || 0})
                    </div>
                    {activeParticipantId && (
                      <div className="text-xs text-[#475569]">
                        Ordering as:{' '}
                        <strong className="text-[#0F172A]">
                          {group.participants.find((pt) => pt.id === activeParticipantId)?.display_name || 'Participant'}
                        </strong>
                      </div>
                    )}
                  </div>
                  {group.participants && group.participants.length > 0 ? (
                    <div className="mt-2 space-y-1.5">
                      {group.participants.map((p) => (
                        <div
                          key={p.id}
                          className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                            activeParticipantId === p.id
                              ? 'border-[#4F46E5] bg-[#EEF2FF]'
                              : 'border-[#E2E8F0] bg-white'
                          }`}
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-[#0F172A]">{p.display_name}</span>
                            <span className="rounded bg-[#E0E7FF] px-2 py-0.5 text-[10px] font-semibold text-[#4338CA]">
                              Ordered ({(group.items || []).filter((gi) => gi.participant_id === p.id).reduce((s, gi) => s + Number(gi.quantity || 0), 0)})
                            </span>
                            <span className="rounded bg-[#EEF2FF] px-2 py-0.5 font-semibold uppercase text-[#4F46E5]">
                              {p.diet}
                            </span>
                            <span className="text-[#475569]">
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
                                ? 'bg-[#4F46E5] text-white'
                                : 'border border-[#E2E8F0] bg-white text-[#0F172A] hover:border-[#4F46E5]'
                            }`}
                          >
                            {activeParticipantId === p.id ? 'Picking now' : `Pick as ${p.display_name}`}
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-1 text-xs text-[#475569]">No participants yet. Add friends below.</p>
                  )}
                </div>

                <div className="border-t border-[#E2E8F0] pt-3">
                  <div className="text-xs font-semibold text-[#0F172A]">Add a Friend to This Group</div>
                  <form onSubmit={handleJoinGroup} className="mt-2 grid gap-2 sm:grid-cols-4">
                    <input
                      value={joinName}
                      onChange={(e) => setJoinName(e.target.value)}
                      placeholder="Friend name"
                      className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs"
                    />
                    <select
                      value={joinDiet}
                      onChange={(e) => setJoinDiet(e.target.value as Diet)}
                      className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs"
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
                      className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs"
                    />
                    <button className="rounded-lg bg-[#0F172A] px-3 py-2 text-xs font-semibold text-white hover:bg-[#44403C]">
                      Join Group
                    </button>
                  </form>
                </div>

                {/* Per-Person Menu Picker */}
                {activeParticipantId && (
                  <div className="space-y-2.5 border-t border-[#E2E8F0] pt-3">
                    {(() => {
                      const activeP = group.participants.find((pt) => pt.id === activeParticipantId);
                      const lockedRestId = group.restaurant_id || '';
                      return (
                        <>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="text-xs font-semibold text-[#0F172A]">
                              Add Dishes for{' '}
                              <span className="text-[#4F46E5]">{activeP?.display_name || 'Participant'}</span>{' '}
                              <span className="font-normal text-[#475569]">
                                (checked against {activeP?.diet?.toUpperCase()} · allergens:{' '}
                                {activeP?.allergens?.length ? activeP.allergens.join(', ') : 'none'})
                              </span>
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            {(() => {
                              const hostParticipantId = group.participants?.[0]?.id;
                              const isGroupHost =
                                Boolean(user?.id && group.host_user_id && String(group.host_user_id) === String(user.id)) &&
                                (!activeParticipantId || !hostParticipantId || activeParticipantId === hostParticipantId);
                              const singleLockedForNonHost = group.mode !== 'multi' && !isGroupHost;
                              return (
                                <>
                                  {singleLockedForNonHost && (
                                    <span className="rounded-full border border-[#B45309]/30 bg-[#FEF3C7] px-2.5 py-1 text-[10px] font-semibold text-[#B45309]">
                                      Host only — locked
                                    </span>
                                  )}
                            <select
                              value={group.mode === 'multi' ? groupRestId : (groupRestId || lockedRestId)}
                              disabled={singleLockedForNonHost}
                              title={singleLockedForNonHost ? 'Only the group host can select or change the restaurant in Single Order mode.' : undefined}
                              onChange={async (e) => {
                                if (singleLockedForNonHost) return;
                                const nextRest = e.target.value;
                                if (!nextRest) {
                                  setGroupRestId('');
                                  setGroupMenu([]);
                                  return;
                                }
                                const isHost = isGroupHost;
                                if (
                                  group.mode !== 'multi' &&
                                  lockedRestId &&
                                  nextRest !== lockedRestId &&
                                  (group.items?.length || 0) > 0
                                ) {
                                  if (!isHost) return;
                                  const nextName =
                                    (groupRestaurants.length > 0 ? groupRestaurants : restaurants).find((r) => r.id === nextRest)?.name ||
                                    nextRest;
                                  const removeExisting = await askConfirm({
                                    title: 'Change group restaurant?',
                                    message: `There are already ${group.items?.length ?? 0} item(s) from ${group.restaurant_name || lockedRestId}. Do you want to keep those existing items and add from ${nextName}, or remove them first?`,
                                    cancelLabel: 'Keep existing items',
                                    confirmLabel: 'Remove & switch',
                                    tone: 'orange',
                                  });
                                  if (token) {
                                    try {
                                      const updated = await updateGroupRestaurantApi(
                                        token,
                                        group.share_code,
                                        nextRest,
                                        removeExisting
                                      );
                                      setGroup(updated);
                                      setGroupRestId(nextRest);
                                      loadGroupMenuFor(group.share_code, activeParticipantId, nextRest);
                                      setNotice({
                                        kind: removeExisting ? 'amber' : 'safe',
                                        text: removeExisting
                                          ? `Cleared previous items and switched group to ${nextName}.`
                                          : `Kept existing items and switched group to ${nextName}.`,
                                      });
                                      return;
                                    } catch (err) {
                                      setNotice({ kind: 'crimson', text: err instanceof Error ? err.message : 'Could not change restaurant' });
                                      return;
                                    }
                                  }
                                }
                                setGroupRestId(nextRest);
                                loadGroupMenuFor(group.share_code, activeParticipantId, nextRest);
                              }}
                              className="flex-1 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs"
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
                                </>
                              );
                            })()}
                            <button
                              type="button"
                              onClick={() =>
                                loadGroupMenuFor(
                                  group.share_code,
                                  activeParticipantId,
                                  lockedRestId || groupRestId
                                )
                              }
                              className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium hover:border-[#4F46E5]"
                            >
                              Load Menu
                            </button>
                          </div>
                          {group.mode === 'multi' ? (
                            <div className="text-[11px] text-[#4338CA]">
                              Multi-restaurant mode: anyone can switch restaurants and add dishes to the shared bag.
                            </div>
                          ) : lockedRestId ? (
                            <div className="text-[11px] text-[#475569]">
                              Restaurant locked to <strong>{group.restaurant_name || lockedRestId}</strong> for this group order.
                            </div>
                          ) : null}
                          {groupMenu.length > 0 && (
                            <div className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
                              {groupMenu.map((d) => (
                                <div
                                  key={d.id}
                                  className="flex items-center justify-between gap-2 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs"
                                >
                                  <div>
                                    <div className="font-medium text-[#0F172A]">{d.name}</div>
                                    <div className="text-[11px] text-[#475569]">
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
                                          className="rounded-md bg-[#4F46E5] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#3730A3] disabled:bg-[#E2E8F0] disabled:text-[#78716C]"
                                        >
                                          Add
                                        </button>
                                      );
                                    }
                                    return (
                                      <div className="flex items-center gap-1.5 rounded-md border border-[#4F46E5] bg-[#EEF2FF] px-1 py-0.5">
                                        <button
                                          type="button"
                                          onClick={() => handleDecrementGroupDish(existing)}
                                          className="rounded p-0.5 text-[#4F46E5] hover:bg-white"
                                          aria-label="Decrease group dish quantity"
                                        >
                                          <Minus className="h-3 w-3" />
                                        </button>
                                        <span className="tabular-metric min-w-[16px] text-center text-[11px] font-semibold text-[#0F172A]">
                                          {existing.quantity}
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() => handleAddGroupDish(d)}
                                          className="rounded p-0.5 text-[#4F46E5] hover:bg-white"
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
                <div className="border-t border-[#E2E8F0] pt-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#0F172A]">
                      Tagged Group Bag{group.restaurant_name ? ` · ${group.restaurant_name}` : ''} ({group.items?.length || 0} item(s))
                    </span>
                    <span className="tabular-metric text-xs font-semibold text-[#0F172A]">
                      Total: ₹{(group.group_total ?? 0).toFixed(0)}
                    </span>
                  </div>
                  {group.items && group.items.length > 0 ? (
                    group.mode === 'multi' && group.restaurants && group.restaurants.length > 0 ? (
                      <div className="mt-2 space-y-2.5">
                        {group.restaurants.map((rg) => (
                          <div key={rg.restaurant_id} className="rounded-xl border border-[#E2E8F0] bg-white p-2.5">
                            <div className="mb-1.5 flex items-center justify-between border-b border-[#F5F5F4] pb-1 text-xs">
                              <span className="font-semibold text-[#0F172A]">{rg.restaurant_name}</span>
                              <span className="tabular-metric font-semibold text-[#4F46E5]">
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
                                    <span className="mr-1.5 rounded bg-[#EEF2FF] px-1.5 py-0.5 text-[10px] font-semibold text-[#4F46E5]">
                                      {item.participant_name} ({item.participant_diet})
                                    </span>
                                    <span className="font-medium text-[#0F172A]">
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
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs"
                          >
                            <div>
                              <span className="mr-1.5 rounded bg-[#EEF2FF] px-1.5 py-0.5 text-[10px] font-semibold text-[#4F46E5]">
                                {item.participant_name} ({item.participant_diet})
                              </span>
                              <span className="font-medium text-[#0F172A]">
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
                    <p className="mt-1 text-xs text-[#475569]">
                      Select a participant above and load a restaurant menu to add tagged dishes.
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-[#E2E8F0] pt-3">
                  {Boolean(user?.id && group.host_user_id && String(group.host_user_id) === String(user.id)) ? (
                    <button
                      type="button"
                      disabled={!group.items || group.items.length === 0}
                      onClick={handleCheckoutGroup}
                      className="rounded-lg bg-[#4F46E5] px-4 py-2 text-xs font-semibold text-white hover:bg-[#3730A3] disabled:opacity-40"
                    >
                      Host: Move Group Bag to Cart &amp; Checkout
                    </button>
                  ) : (
                    <p className="text-xs font-medium text-[#475569]">
                      Waiting for the host to review the group bag and place the order.
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 5: PROFILE */}
        {activeTab === 'profile' && (
          <div className="space-y-4">
          <form onSubmit={handleSaveProfile} className="space-y-4 rounded-2xl border border-[#E2E8F0] bg-white p-5">
            <h2 className="font-serif text-xl">Profile &amp; Safety Firewall</h2>
            <div>
              <label className="text-xs font-medium text-[#475569]">Delivery address</label>
              <input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Your delivery address"
                className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2.5 text-sm"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="text-xs font-medium text-[#475569]">City</label>
                <select
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2.5 text-sm"
                >
                  {CITIES.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-[#475569]">Diet</label>
                <select
                  value={diet}
                  onChange={(e) => setDiet(e.target.value as Diet)}
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2.5 text-sm"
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
                <label className="text-xs font-medium text-[#475569]">Allergens</label>
                <div className="mt-1">{renderAllergenSelector()}</div>
              </div>
              <div>
                <label className="text-xs font-medium text-[#475569]">Default budget (₹)</label>
                <input
                  type="number"
                  value={budget}
                  onChange={(e) => setBudget(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2.5 text-sm"
                />
              </div>
            </div>
            <button className="rounded-lg bg-[#4F46E5] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#3730A3]">
              Save Profile
            </button>
          </form>

          <div className="space-y-4 rounded-2xl border border-[#E2E8F0] bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-serif text-lg text-[#0F172A]">Account Security &amp; Password</h3>
              <button
                type="button"
                onClick={async () => {
                  const next = !showProfileReset;
                  setShowProfileReset(next);
                  if (next && user?.email) {
                    setForgotEmail(user.email);
                    await handleForgotRequest(undefined, user.email);
                  }
                }}
                className="rounded-lg border border-[#4F46E5]/40 bg-[#EEF2FF] px-3 py-1.5 text-xs font-semibold text-[#3730A3] hover:bg-[#E0E7FF]"
              >
                {showProfileReset ? 'Hide Reset Form' : 'Forgot / Reset Password'}
              </button>
            </div>

            {showProfileReset && resetTokenSent && (
              <form onSubmit={handleResetSubmit} className="space-y-3 rounded-xl border border-[#F59E0B]/40 bg-[#FFFBEB] p-4">
                <div className="text-[11px] font-medium text-[#92400E]">
                  Reset token generated for <strong>{forgotEmail}</strong> (valid 10 min; emailed in production).
                </div>
                <input
                  required
                  value={resetTokenInput}
                  onChange={(e) => setResetTokenInput(e.target.value)}
                  className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 font-mono text-xs"
                  placeholder="Reset token"
                />
                <div className="grid gap-2 sm:grid-cols-2">
                  <div className="relative">
                    <input
                      type={showResetNewPw ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={resetNewPassword}
                      onChange={(e) => setResetNewPassword(e.target.value)}
                      placeholder="New password"
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 pr-10 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => setShowResetNewPw((v) => !v)}
                      className="absolute right-2.5 top-2 text-[#78716C]"
                      aria-label="Toggle new password visibility"
                    >
                      {showResetNewPw ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type={showResetConfirmPw ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={resetConfirmPassword}
                      onChange={(e) => setResetConfirmPassword(e.target.value)}
                      placeholder="Confirm new password"
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 pr-10 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => setShowResetConfirmPw((v) => !v)}
                      className="absolute right-2.5 top-2 text-[#78716C]"
                      aria-label="Toggle confirm password visibility"
                    >
                      {showResetConfirmPw ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={authLoading}
                  className="rounded-lg bg-[#4F46E5] px-4 py-2 text-xs font-semibold text-white hover:bg-[#3730A3] disabled:opacity-50"
                >
                  {authLoading ? 'Resetting…' : 'Confirm Password Reset'}
                </button>
              </form>
            )}

            <form onSubmit={handleChangePasswordSubmit} className="space-y-3 border-t border-[#E2E8F0] pt-4">
              <div className="text-xs font-semibold text-[#0F172A]">Change Password</div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="relative">
                  <input
                    type={showCurrPw ? 'text' : 'password'}
                    required
                    value={currPw}
                    onChange={(e) => setCurrPw(e.target.value)}
                    placeholder="Current password"
                    className="w-full rounded-lg border border-[#E2E8F0] px-3 py-2 pr-10 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrPw((v) => !v)}
                    className="absolute right-2.5 top-2 text-[#78716C]"
                    aria-label="Toggle current password visibility"
                  >
                    {showCurrPw ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showNewPw ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={newPw}
                    onChange={(e) => setNewPw(e.target.value)}
                    placeholder="New password (6+ chars)"
                    className="w-full rounded-lg border border-[#E2E8F0] px-3 py-2 pr-10 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPw((v) => !v)}
                    className="absolute right-2.5 top-2 text-[#78716C]"
                    aria-label="Toggle new password visibility"
                  >
                    {showNewPw ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showConfirmNewPw ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={confirmNewPw}
                    onChange={(e) => setConfirmNewPw(e.target.value)}
                    placeholder="Confirm new password"
                    className="w-full rounded-lg border border-[#E2E8F0] px-3 py-2 pr-10 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmNewPw((v) => !v)}
                    className="absolute right-2.5 top-2 text-[#78716C]"
                    aria-label="Toggle confirm new password visibility"
                  >
                    {showConfirmNewPw ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>
              <button
                type="submit"
                disabled={pwBusy}
                className="rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#334155] disabled:opacity-50"
              >
                {pwBusy ? 'Updating…' : 'Update Password'}
              </button>
            </form>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#B91C1C]/30 bg-[#FEF2F2] p-4">
              <div>
                <div className="text-xs font-bold text-[#B91C1C]">Danger Zone — Delete Account</div>
                <div className="mt-0.5 text-[11px] text-[#7F1D1D]">
                  Permanently removes your profile, saved allergens, cart, and order history. This cannot be undone.
                </div>
              </div>
              <button
                type="button"
                onClick={handleDeleteAccount}
                className="shrink-0 rounded-lg bg-[#B91C1C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#991B1B]"
              >
                Delete Account
              </button>
            </div>
          </div>
          </div>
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
                  <div className="mb-2 space-y-1.5 rounded-2xl border border-[#E2E8F0] bg-white p-2 shadow-xl">
                    <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-[#475569]">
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
                        className="flex w-full items-center justify-between gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-left text-xs hover:border-[#4F46E5] hover:bg-[#EEF2FF]"
                      >
                        <div>
                          <div className="font-semibold text-[#0F172A]">{rg.restaurant_name}</div>
                          <div className="text-[11px] text-[#475569]">
                            {rg.items.reduce((a, b) => a + b.quantity, 0)} item(s)
                          </div>
                        </div>
                        <span className="tabular-metric font-semibold text-[#4F46E5]">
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
                  className="flex w-full items-center justify-between rounded-2xl bg-[#4F46E5] px-4 py-2.5 text-white shadow-lg hover:bg-[#3730A3]"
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
                  <div className="mb-2 space-y-1.5 rounded-2xl border border-[#E2E8F0] bg-white p-2 shadow-xl">
                    <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-[#475569]">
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
                        className="flex w-full items-center justify-between gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-left text-xs hover:border-[#4F46E5] hover:bg-[#EEF2FF]"
                      >
                        <div>
                          <div className="font-semibold text-[#0F172A]">{o.restaurant_name}</div>
                          <div className="text-[11px] text-[#475569]">
                            ₹{Number(o.total_amount).toFixed(0)} · ETA {o.eta_mins}m
                          </div>
                        </div>
                        <span className="rounded-full bg-[#4F46E5] px-2 py-0.5 text-[10px] font-semibold text-white">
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
                  className="flex w-full items-center justify-between rounded-2xl bg-[#0F172A] px-4 py-2.5 text-white shadow-lg hover:bg-[#1E293B]"
                >
                  <div className="flex items-center gap-2.5 text-left">
                    <span className="flex h-2.5 w-2.5 rounded-full bg-[#4ADE80] animate-pulse" />
                    <div>
                      <div className="text-xs font-semibold">
                        Current Orders ({liveOrders.length})
                      </div>
                      <div className="text-[11px] text-[#CBD5E1]">
                        {liveOrders.length === 1
                          ? `${liveOrders[0].restaurant_name} · ${liveOrders[0].status} · ${liveOrders[0].eta_mins}m ETA`
                          : `${liveOrders.map((o) => o.restaurant_name).slice(0, 2).join(', ')}${liveOrders.length > 2 ? '…' : ''}`}
                      </div>
                    </div>
                  </div>
                  <span className="rounded-full bg-[#4F46E5] px-2.5 py-1 text-[10px] font-semibold text-white">
                    {floatingOrdersOpen ? 'Hide' : liveOrders.length > 1 ? 'View All' : 'Track'}
                  </span>
                </button>
              </div>
            )}
          </div>
        );
      })()}
      {/* Centered In-App Warning / Confirmation Modal */}
      {confirmDialog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
          onClick={() => {
            confirmDialog.resolve(false);
            setConfirmDialog(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="tg-confirm-title"
            className="w-full max-w-md rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3.5">
              <div
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
                  confirmDialog.tone === 'crimson'
                    ? 'bg-[#FEE2E2] text-[#B91C1C]'
                    : 'bg-[#EEF2FF] text-[#4F46E5]'
                }`}
              >
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 id="tg-confirm-title" className="text-base font-semibold text-[#0F172A]">
                  {confirmDialog.title}
                </h3>
                <p className="mt-1 text-sm leading-relaxed text-[#475569]">
                  {confirmDialog.message}
                </p>
              </div>
            </div>
            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => {
                  confirmDialog.resolve(false);
                  setConfirmDialog(null);
                }}
                className="rounded-lg border border-[#E2E8F0] bg-white px-4 py-2 text-xs font-semibold text-[#0F172A] transition hover:bg-[#F8FAFC]"
              >
                {confirmDialog.cancelLabel || 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => {
                  confirmDialog.resolve(true);
                  setConfirmDialog(null);
                }}
                className={`rounded-lg px-4 py-2 text-xs font-semibold text-white transition ${
                  confirmDialog.tone === 'crimson'
                    ? 'bg-[#B91C1C] hover:bg-[#991B1B]'
                    : 'bg-[#4F46E5] hover:bg-[#3730A3]'
                }`}
              >
                {confirmDialog.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

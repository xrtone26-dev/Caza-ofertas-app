// Telemetría ligera y anónima. Cola en memoria + envío por lotes a POST /metrics/event.
// Nunca lanza errores ni bloquea la app; se desactiva en bots / navegadores automatizados.
const CHANNELS = [
  ['whatsapp', /(^|\.)(wa\.me|whatsapp\.com)$/],
  ['telegram', /(^|\.)(t\.me|telegram\.(org|me))$/],
  ['messenger', /(^|\.)(m\.me|messenger\.com)$/],
  ['facebook', /(^|\.)(facebook\.com|fb\.com|fb\.me|l\.facebook\.com)$/],
  ['x', /(^|\.)(x\.com|twitter\.com|t\.co)$/],
  ['instagram', /(^|\.)instagram\.com$/],
  ['tiktok', /(^|\.)tiktok\.com$/],
  ['youtube', /(^|\.)youtube\.com$/],
  ['google', /(^|\.)google\./],
];
const SRC_ALIASES = { wa: 'whatsapp', whatsapp: 'whatsapp', tg: 'telegram', telegram: 'telegram', messenger: 'messenger', fb: 'facebook', facebook: 'facebook', x: 'x', twitter: 'x', copy: 'enlace', link: 'enlace', copiar: 'enlace' };

const BOT_RE = /bot|crawl|spider|headless|phantom|lighthouse|prerender|slurp|facebookexternalhit|preview/i;
const FLUSH_MS = 4000;
const HEARTBEAT_S = 15;
const ACTIVE_WINDOW_MS = 60000;

const state = {
  api: '', enabled: false, queue: [], sid: '', vid: '', timer: null, hb: null,
  game: null, bot: false, lastInput: Date.now(), started: false, pre: [],
};

const rid = () => Math.random().toString(36).slice(2, 12) + Date.now().toString(36).slice(-4);

const safeGet = (store, key) => { try { return window[store].getItem(key); } catch (e) { return null; } };
const safeSet = (store, key, val) => { try { window[store].setItem(key, val); } catch (e) { /* sin almacenamiento */ }};

export function detectChannel(search = window.location.search, referrer = document.referrer) {
  try {
    const q = new URLSearchParams(search);
    const raw = (q.get('src') || q.get('utm_source') || '').toLowerCase().trim();
    if (raw) return SRC_ALIASES[raw] || raw.slice(0, 24);
    if (referrer) {
      const host = new URL(referrer).hostname.toLowerCase();
      if (host && host !== window.location.hostname) {
        const hit = CHANNELS.find(([, re]) => re.test(host));
        return hit ? hit[0] : 'otro sitio';
      }
    }
  } catch (e) { /* ignorar */ }
  return 'directo';
}

export function detectDeepLink(search = window.location.search) {
  try {
    const q = new URLSearchParams(search);
    for (const k of ['cupon', 'banco', 'oferta', 'video', 'reto']) if (q.get(k)) return k;
  } catch (e) { /* ignorar */ }
  return null;
}

function flush(useBeacon = false) {
  if (!state.enabled || state.queue.length === 0) return;
  const events = state.queue.splice(0, 60);
  const body = JSON.stringify({ sid: state.sid, vid: state.vid, events });
  const url = `${state.api}/metrics/event`;
  try {
    if (useBeacon && navigator.sendBeacon) {
      navigator.sendBeacon(url, new Blob([body], { type: 'text/plain' }));
    } else {
      fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body, keepalive: true }).catch(() => {});
    }
  } catch (e) { /* la telemetría nunca rompe la app */ }
  if (state.queue.length) setTimeout(() => flush(useBeacon), 50);
}

export function track(name, key, value) {
  try {
    const ev = { e: name };
    if (key !== undefined && key !== null && key !== '') ev.k = String(key).slice(0, 60);
    if (value !== undefined) ev.v = value;
    if (!state.started) { // los efectos de los hijos corren antes que el arranque: se guardan unos pocos y se envían al iniciar
      if (state.pre.length < 40) state.pre.push(ev);
      return;
    }
    if (!state.enabled) return;
    state.queue.push(ev);
    if (state.queue.length >= 20) flush();
  } catch (e) { /* ignorar */ }
}

export const setPlayingGame = (game) => { state.game = game || null; };
export const setBotActive = (on) => { state.bot = Boolean(on); };
export const isMetricsEnabled = () => state.enabled;

// Vistas de tarjetas: cualquier elemento con data-mview="metrica|clave" cuenta una vez cuando entra a pantalla (>=50%).
// El backend además deduplica por sesión + clave, así que reentradas o recargas no inflan.
function startViewObserver() {
  if (typeof IntersectionObserver === 'undefined' || typeof MutationObserver === 'undefined') return;
  const seen = new WeakSet();
  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      const raw = en.target.getAttribute('data-mview') || '';
      const i = raw.indexOf('|');
      if (i > 0) track(raw.slice(0, i), raw.slice(i + 1));
      io.unobserve(en.target);
    });
  }, { threshold: 0.5 });
  const scan = (root) => {
    if (!root || root.nodeType !== 1) return;
    const list = root.matches && root.matches('[data-mview]') ? [root] : [];
    root.querySelectorAll && root.querySelectorAll('[data-mview]').forEach((n) => list.push(n));
    list.forEach((n) => { if (!seen.has(n)) { seen.add(n); io.observe(n); } });
  };
  scan(document.body);
  new MutationObserver((muts) => muts.forEach((m) => m.addedNodes.forEach(scan))).observe(document.body, { childList: true, subtree: true });
}

export function initMetrics(api) {
  if (state.started) return;
  state.started = true;
  try {
    const ua = navigator.userAgent || '';
    if (!api || BOT_RE.test(ua) || navigator.webdriver) { state.pre = []; return; }
    state.api = api;
    state.sid = safeGet('sessionStorage', 'cz_sid') || rid();
    safeSet('sessionStorage', 'cz_sid', state.sid);
    state.vid = safeGet('localStorage', 'cz_vid') || rid();
    safeSet('localStorage', 'cz_vid', state.vid);
    state.enabled = true;

    // La sesión se cuenta una vez por pestaña aunque se recargue (el backend deduplica por sid + clave).
    track('session_start', detectChannel());
    const dl = detectDeepLink();
    if (dl) track('deep_link_open', dl);
    state.queue.push(...state.pre.splice(0));

    const touch = () => { state.lastInput = Date.now(); };
    ['pointerdown', 'keydown', 'touchstart', 'scroll', 'mousemove'].forEach((ev) => window.addEventListener(ev, touch, { passive: true }));
    startViewObserver();
    state.timer = setInterval(() => flush(), FLUSH_MS);
    state.hb = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - state.lastInput > ACTIVE_WINDOW_MS) return; // pestaña abierta pero sin uso
      track('active_seconds', null, HEARTBEAT_S);
      if (state.game) track('play_seconds', state.game, HEARTBEAT_S);
      if (state.bot) track('bot_seconds', null, HEARTBEAT_S);
    }, HEARTBEAT_S * 1000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(true); });
    window.addEventListener('pagehide', () => flush(true));
  } catch (e) { state.enabled = false; }
}

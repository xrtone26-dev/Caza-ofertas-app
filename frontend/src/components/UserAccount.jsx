// Cuentas de usuario de CapiBaraML (separadas del panel admin).
// - Navegar, ver ofertas/cupones y jugar como invitado NUNCA requiere cuenta.
// - Con cuenta: alias + avatar y sincronización de récords/progreso (siempre se conserva el valor MAYOR).
// - El token vive en localStorage (cz_user_token); el panel admin usa su propio token en memoria y no se mezcla.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { saveCollabToken, COLLAB_PORTAL_HASH } from './collabSession';
import { track } from '../metrics';

const TOKEN_KEY = 'cz_user_token';
const OWNER_KEY = 'caza_progress_owner';
const SCORE_KEY = 'caza_arcade_highscores';
export const PROGRESS_EVENT = 'caza:progress-merged';
const GAMES = ['2048', 'tetris', 'memory', 'ninja', 'clicker'];
const PHOTO_MAX_BYTES = 55000;

// ---------------------------------------------------------------------------
// Avatares predefinidos (capibaras en SVG, sin imágenes externas)
// ---------------------------------------------------------------------------
export const AVATAR_PRESETS = [
  { id: 'capi-clasico', label: 'Clásico', bg: '#FFE600' },
  { id: 'capi-gamer', label: 'Gamer', bg: '#7C3AED' },
  { id: 'capi-estrella', label: 'Estrella', bg: '#2968C8' },
  { id: 'capi-cazador', label: 'Cazador', bg: '#16A34A' },
  { id: 'capi-ninja', label: 'Ninja', bg: '#111827' },
  { id: 'capi-rey', label: 'Rey', bg: '#F97316' },
  { id: 'capi-espacial', label: 'Espacial', bg: '#0EA5E9' },
  { id: 'capi-fiesta', label: 'Fiesta', bg: '#EC4899' },
];

function Accessory({ id }) {
  switch (id) {
    case 'capi-gamer': // audífonos + control
      return (<g><path d="M22 44 Q22 18 50 18 Q78 18 78 44" fill="none" stroke="#1f2937" strokeWidth="5" /><rect x="17" y="40" width="9" height="16" rx="4" fill="#1f2937" /><rect x="74" y="40" width="9" height="16" rx="4" fill="#1f2937" /></g>);
    case 'capi-estrella':
      return (<polygon points="50,6 54,17 66,17 56,24 60,36 50,29 40,36 44,24 34,17 46,17" fill="#FFE600" stroke="#b45309" strokeWidth="1.5" />);
    case 'capi-cazador': // sombrero
      return (<g><ellipse cx="50" cy="26" rx="26" ry="5" fill="#92400e" /><path d="M36 26 Q38 8 50 8 Q62 8 64 26Z" fill="#b45309" /></g>);
    case 'capi-ninja':
      return (<g><rect x="24" y="30" width="52" height="8" fill="#dc2626" /><path d="M76 33 l10 -5 l-3 8 l8 2 l-12 2z" fill="#dc2626" /></g>);
    case 'capi-rey':
      return (<path d="M32 28 L34 10 L43 20 L50 8 L57 20 L66 10 L68 28Z" fill="#FACC15" stroke="#a16207" strokeWidth="1.5" />);
    case 'capi-espacial':
      return (<g><circle cx="50" cy="44" r="33" fill="rgba(186,230,253,.35)" stroke="#e0f2fe" strokeWidth="4" /></g>);
    case 'capi-fiesta':
      return (<g><polygon points="50,2 38,28 62,28" fill="#a855f7" stroke="#fff" strokeWidth="1.5" /><circle cx="50" cy="3" r="3.5" fill="#FFE600" /></g>);
    default:
      return null;
  }
}

export function CapiAvatarSvg({ id, size = 40 }) {
  const preset = AVATAR_PRESETS.find((p) => p.id === id) || AVATAR_PRESETS[0];
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} role="img" aria-label={`Avatar ${preset.label}`} style={{ display: 'block' }}>
      <rect width="100" height="100" fill={preset.bg} />
      <ellipse cx="50" cy="92" rx="34" ry="22" fill="#8b5a2b" />
      <ellipse cx="50" cy="52" rx="29" ry="26" fill="#a9713a" />
      <ellipse cx="25" cy="30" rx="7" ry="8" fill="#8b5a2b" />
      <ellipse cx="75" cy="30" rx="7" ry="8" fill="#8b5a2b" />
      <ellipse cx="50" cy="62" rx="19" ry="14" fill="#c99560" />
      <ellipse cx="50" cy="55" rx="9" ry="6" fill="#4a2c12" />
      <circle cx="37" cy="44" r="4" fill="#1f1308" />
      <circle cx="63" cy="44" r="4" fill="#1f1308" />
      <circle cx="38.3" cy="42.7" r="1.3" fill="#fff" />
      <circle cx="64.3" cy="42.7" r="1.3" fill="#fff" />
      <path d="M43 68 Q50 74 57 68" fill="none" stroke="#4a2c12" strokeWidth="2.2" strokeLinecap="round" />
      <Accessory id={id} />
    </svg>
  );
}

export function Avatar({ avatar, size = 36, className = '', ring = true }) {
  const isPhoto = avatar && avatar.type === 'photo' && typeof avatar.data === 'string';
  return (
    <span
      className={`inline-block overflow-hidden rounded-full shrink-0 ${ring ? 'ring-2 ring-white shadow' : ''} ${className}`}
      style={{ width: size, height: size }}
    >
      {isPhoto
        ? <img src={avatar.data} alt="Foto de perfil" width={size} height={size} style={{ width: size, height: size, objectFit: 'cover', display: 'block' }} />
        : <CapiAvatarSvg id={avatar && avatar.id} size={size} />}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Foto: validar, recortar al centro (cuadrada) y comprimir para no saturar MongoDB
// ---------------------------------------------------------------------------
export async function compressPhoto(file) {
  if (!file) throw new Error('Elige una imagen.');
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Usa una imagen JPG, PNG o WebP.');
  if (file.size > 8 * 1024 * 1024) throw new Error('La imagen es demasiado grande (máximo 8 MB).');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => reject(new Error('No pudimos leer esa imagen.'));
      im.src = url;
    });
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    if (!side) throw new Error('No pudimos leer esa imagen.');
    const sx = (img.naturalWidth - side) / 2;
    const sy = (img.naturalHeight - side) / 2;
    for (const px of [192, 160, 128, 96]) {
      const canvas = document.createElement('canvas');
      canvas.width = px; canvas.height = px;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, px, px);
      ctx.drawImage(img, sx, sy, side, side, 0, 0, px, px);
      for (const q of [0.85, 0.7, 0.55, 0.4]) {
        const data = canvas.toDataURL('image/jpeg', q);
        const bytes = Math.floor(((data.length - data.indexOf(',') - 1) * 3) / 4);
        if (bytes <= PHOTO_MAX_BYTES) return data;
      }
    }
    throw new Error('No pudimos comprimir esa imagen lo suficiente. Prueba con otra.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

// ---------------------------------------------------------------------------
// Progreso local <-> cuenta (siempre gana el valor MAYOR; nunca se baja un récord)
// ---------------------------------------------------------------------------
const num = (v) => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n > 0 ? n : 0; };
const readJSON = (k) => { try { return JSON.parse(localStorage.getItem(k) || '{}') || {}; } catch (e) { return {}; } };
const getItem = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const setItem = (k, v) => { try { localStorage.setItem(k, String(v)); } catch (e) { /* sin almacenamiento */ } };

export function readLocalProgress() {
  const hs = readJSON(SCORE_KEY);
  const highScores = {};
  GAMES.forEach((g) => { highScores[g] = num(hs[g]); });
  return {
    highScores,
    levels: { memory: num(getItem('caza_mem_best_level')), tetris: num(getItem('caza_tetris_best_level')) },
    player: { level: num(getItem('caza_player_level')) || 1, xp: num(getItem('caza_player_xp')), coins: num(getItem('caza_player_coins')) },
  };
}

export function mergeProgress(a, b) {
  const out = { highScores: {}, levels: {}, player: {} };
  GAMES.forEach((g) => { out.highScores[g] = Math.max(num(a?.highScores?.[g]), num(b?.highScores?.[g])); });
  ['memory', 'tetris'].forEach((k) => { out.levels[k] = Math.max(num(a?.levels?.[k]), num(b?.levels?.[k])); });
  const pa = { level: num(a?.player?.level), xp: num(a?.player?.xp), coins: num(a?.player?.coins) };
  const pb = { level: num(b?.player?.level), xp: num(b?.player?.xp), coins: num(b?.player?.coins) };
  const top = (pa.level > pb.level || (pa.level === pb.level && pa.xp >= pb.xp)) ? pa : pb;
  out.player = { level: top.level || 1, xp: top.xp, coins: Math.max(pa.coins, pb.coins) };
  return out;
}

const sameProgress = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function writeLocalProgress(p) {
  setItem(SCORE_KEY, JSON.stringify({ ...readJSON(SCORE_KEY), ...p.highScores }));
  setItem('caza_mem_best_level', p.levels.memory);
  setItem('caza_tetris_best_level', p.levels.tetris);
  setItem('caza_player_level', p.player.level);
  setItem('caza_player_xp', p.player.xp);
  setItem('caza_player_coins', p.player.coins);
}

function announce(progress, replace) {
  try { window.dispatchEvent(new CustomEvent(PROGRESS_EVENT, { detail: { progress, replace: !!replace } })); } catch (e) { /* noop */ }
}

function errorText(e, fallback) {
  const d = e && e.response && e.response.data && e.response.data.detail;
  if (typeof d === 'string') return d;
  if (Array.isArray(d)) return 'Revisa los datos que escribiste.';
  if (e && e.response && e.response.status === 429) return 'Demasiados intentos. Espera unos minutos.';
  if (e && !e.response) return 'No pudimos conectar con el servidor. Inténtalo de nuevo en unos segundos.';
  return fallback || 'Algo salió mal. Inténtalo de nuevo.';
}

// ---------------------------------------------------------------------------
// Hook principal
// ---------------------------------------------------------------------------
export function useUserAccount(api) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);
  const [modal, setModal] = useState({ open: false, mode: 'login' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const tokenRef = useRef(null);
  const userRef = useRef(null);
  const timerRef = useRef(null);
  const syncingRef = useRef(false);
  userRef.current = user;

  const call = useCallback(async (method, path, data) => {
    const headers = tokenRef.current ? { Authorization: `Bearer ${tokenRef.current}` } : {};
    const cfg = { headers, timeout: 60000 };
    const url = `${api}${path}`;
    const res = method === 'get' ? await axios.get(url, cfg) : await axios[method](url, data, cfg);
    return res.data;
  }, [api]);

  const applyServerProgress = useCallback((serverProgress, replace) => {
    const local = readLocalProgress();
    const next = replace ? mergeProgress(serverProgress, null) : mergeProgress(local, serverProgress);
    if (replace || !sameProgress(next, local)) {
      if (replace) {
        setItem(SCORE_KEY, JSON.stringify(next.highScores));
      }
      writeLocalProgress(next);
      announce(next, replace);
    }
    return next;
  }, []);

  const syncNow = useCallback(async () => {
    if (!tokenRef.current || !userRef.current || syncingRef.current) return false;
    syncingRef.current = true;
    try {
      const res = await call('post', '/users/progress', readLocalProgress());
      applyServerProgress(res.progress, false);
      return true;
    } catch (e) {
      if (e && e.response && e.response.status === 401) { tokenRef.current = null; try { localStorage.removeItem(TOKEN_KEY); } catch (er) { /* noop */ } setUser(null); }
      return false;
    } finally {
      syncingRef.current = false;
    }
  }, [call, applyServerProgress]);

  const scheduleSync = useCallback(() => {
    if (!tokenRef.current) return;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => { timerRef.current = null; syncNow(); }, 2000);
  }, [syncNow]);

  // Al entrar: si el dispositivo tenía el progreso de OTRA cuenta, se reemplaza por el de esta (no se mezclan datos
  // de personas distintas). Si era de invitado o de la misma cuenta, se combinan conservando el mayor.
  const adoptSession = useCallback(async (token, u) => {
    tokenRef.current = token;
    setItem(TOKEN_KEY, token);
    setUser(u);
    userRef.current = u;
    const owner = getItem(OWNER_KEY);
    if (owner && owner !== u.id) {
      applyServerProgress(u.progress, true);
    } else {
      applyServerProgress(u.progress, false);
    }
    setItem(OWNER_KEY, u.id);
    await syncNow();
  }, [applyServerProgress, syncNow]);

  // Restaurar la sesión al cargar la página.
  useEffect(() => {
    let alive = true;
    const t = getItem(TOKEN_KEY);
    if (!t) { setReady(true); return undefined; }
    tokenRef.current = t;
    call('get', '/users/me')
      .then(async (res) => {
        if (!alive) return;
        await adoptSession(t, res.user);
      })
      .catch((e) => {
        if (!alive) return;
        if (e && e.response && e.response.status === 401) {
          tokenRef.current = null;
          try { localStorage.removeItem(TOKEN_KEY); } catch (er) { /* noop */ }
        }
      })
      .finally(() => { if (alive) setReady(true); });
    return () => { alive = false; };
  }, [call, adoptSession]);

  // Enviar pendientes al salir de la pestaña.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden' && timerRef.current) {
        clearTimeout(timerRef.current); timerRef.current = null; syncNow();
      }
    };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, [syncNow]);

  const open = useCallback((mode) => { setError(''); setModal({ open: true, mode: mode || (userRef.current ? 'profile' : 'login') }); }, []);
  const close = useCallback(() => { setModal((m) => ({ ...m, open: false })); setError(''); }, []);
  const setMode = useCallback((mode) => { setError(''); setModal({ open: true, mode }); }, []);

  const register = useCallback(async ({ alias, email, password, avatar }) => {
    setBusy(true); setError('');
    try {
      const res = await call('post', '/users/register', { alias, email, password, avatar });
      await adoptSession(res.token, res.user);
      track('user_register');
      setModal({ open: false, mode: 'profile' });
      return true;
    } catch (e) { setError(errorText(e, 'No pudimos crear tu cuenta.')); return false; } finally { setBusy(false); }
  }, [call, adoptSession]);

  const login = useCallback(async ({ email, password }) => {
    setBusy(true); setError('');
    try {
      const res = await call('post', '/users/login', { email, password });
      await adoptSession(res.token, res.user);
      track('user_login');
      setModal({ open: false, mode: 'profile' });
      return true;
    } catch (e) { setError(errorText(e, 'No pudimos iniciar sesión.')); return false; } finally { setBusy(false); }
  }, [call, adoptSession]);

  // "Soy colaborador": usuario y contraseña que crea el admin. Sesión aparte (no toca la de usuario) y lleva al portal.
  const loginCollab = useCallback(async ({ username, password }) => {
    setBusy(true); setError('');
    try {
      const res = await axios.post(`${api}/collab/login`, { username: String(username || '').trim(), password }, { timeout: 60000 });
      const data = res && res.data;
      if (!data || !data.token) throw new Error('sin token');
      saveCollabToken(data.token);
      setModal({ open: false, mode: 'login' });
      window.location.hash = COLLAB_PORTAL_HASH;
      return true;
    } catch (e) { setError(errorText(e, 'No pudimos iniciar sesión como colaborador.')); return false; } finally { setBusy(false); }
  }, [api]);

  const logout = useCallback(async () => {
    if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null; }
    await syncNow(); // el progreso queda guardado en la cuenta antes de salir
    tokenRef.current = null;
    try { localStorage.removeItem(TOKEN_KEY); } catch (e) { /* noop */ }
    setUser(null); userRef.current = null;
    track('user_logout');
    setModal({ open: false, mode: 'login' });
  }, [syncNow]);

  const updateProfile = useCallback(async (changes) => {
    setBusy(true); setError('');
    try {
      const res = await call('put', '/users/me', changes);
      if (res.token) { tokenRef.current = res.token; setItem(TOKEN_KEY, res.token); }
      setUser(res.user); userRef.current = res.user;
      return true;
    } catch (e) { setError(errorText(e, 'No pudimos guardar los cambios.')); return false; } finally { setBusy(false); }
  }, [call]);

  return { user, ready, modal, busy, error, setError, open, close, setMode, register, login, loginCollab, logout, updateProfile, scheduleSync, alias: user ? user.alias : null };
}

// ---------------------------------------------------------------------------
// UI
// ---------------------------------------------------------------------------
export function AccountChip({ account, isLight = true, compact = false, className = '' }) {
  const u = account && account.user;
  const base = `h-10 rounded-full shadow-md flex items-center justify-center gap-2 transition-all hover:scale-105 border-2 shrink-0 font-black text-xs ${
    isLight ? 'bg-white text-[#2968C8] border-gray-200' : 'bg-neutral-900 text-yellow-400 border-neutral-700'
  } ${className}`;
  if (!account) return null;
  return (
    <button
      type="button"
      data-testid="account-open"
      onClick={() => account.open()}
      className={`${base} ${u ? 'pl-1 pr-1 xl:pr-3' : 'w-10 xl:w-auto xl:px-3'}`}
      aria-label={u ? `Mi cuenta: ${u.alias}` : 'Iniciar sesión o crear cuenta'}
      title={u ? 'Mi cuenta' : 'Iniciar sesión'}
    >
      {u ? (
        <>
          <Avatar avatar={u.avatar} size={30} ring={false} />
          {!compact && <span data-testid="account-chip-alias" className="hidden xl:inline max-w-[90px] truncate">{u.alias}</span>}
        </>
      ) : (
        <>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8" /></svg>
          {!compact && <span className="hidden xl:inline">Entrar</span>}
        </>
      )}
    </button>
  );
}

function AvatarPicker({ value, onChange, isLight }) {
  const [msg, setMsg] = useState('');
  const fileRef = useRef(null);
  const onFile = async (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try { setMsg('Procesando…'); const data = await compressPhoto(f); onChange({ type: 'photo', data }); setMsg(''); }
    catch (err) { setMsg(err.message || 'No pudimos usar esa imagen.'); }
  };
  const isPhoto = value && value.type === 'photo';
  return (
    <div>
      <p className={`text-xs font-bold mb-1.5 ${isLight ? 'text-gray-700' : 'text-neutral-300'}`}>Tu avatar</p>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Avatares CapiBaraML">
        {AVATAR_PRESETS.map((p) => {
          const sel = value && value.type === 'preset' && value.id === p.id;
          return (
            <button
              key={p.id} type="button" role="radio" aria-checked={!!sel} aria-label={`Avatar ${p.label}`}
              data-testid={`avatar-preset-${p.id}`}
              onClick={() => onChange({ type: 'preset', id: p.id })}
              className={`rounded-full p-0.5 border-2 ${sel ? 'border-[#2968C8] scale-110' : 'border-transparent'} transition-transform`}
            >
              <Avatar avatar={{ type: 'preset', id: p.id }} size={44} ring={false} />
            </button>
          );
        })}
      </div>
      <div className="flex items-center gap-3 mt-2.5">
        {isPhoto && <Avatar avatar={value} size={44} />}
        <button type="button" data-testid="avatar-upload" onClick={() => fileRef.current && fileRef.current.click()} className={`min-h-[40px] px-3 rounded-lg text-xs font-bold border ${isLight ? 'bg-gray-50 border-gray-300 text-gray-800' : 'bg-neutral-800 border-neutral-600 text-neutral-100'}`}>
          📷 Subir mi foto
        </button>
        <input ref={fileRef} data-testid="avatar-file" type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={onFile} />
      </div>
      {msg && <p data-testid="avatar-msg" className="text-xs text-red-500 mt-1">{msg}</p>}
      <p className={`text-[11px] mt-1 ${isLight ? 'text-gray-500' : 'text-neutral-400'}`}>La foto se recorta y comprime sola (JPG, PNG o WebP).</p>
    </div>
  );
}

export function AccountModal({ account, isLight = true }) {
  const { modal, user, busy, error } = account;
  const [alias, setAlias] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [avatar, setAvatar] = useState({ type: 'preset', id: 'capi-clasico' });
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [saved, setSaved] = useState(false);
  const [collUser, setCollUser] = useState('');
  const [collPass, setCollPass] = useState('');
  const closeRef = useRef(account.close);
  closeRef.current = account.close;
  const mode = modal.mode === 'collab' ? 'collab' : (user ? 'profile' : (modal.mode === 'register' ? 'register' : 'login'));

  useEffect(() => {
    if (!modal.open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') closeRef.current(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modal.open]);

  useEffect(() => {
    if (modal.open && user) { setAlias(user.alias); setAvatar(user.avatar); setSaved(false); setCurPw(''); setNewPw(''); }
    if (modal.open && !user) { setPassword(''); }
    if (!modal.open) { setCollPass(''); }
  }, [modal.open, user]);

  if (!modal.open) return null;
  const card = isLight ? 'bg-white text-gray-900' : 'bg-neutral-900 text-neutral-100';
  const input = `w-full min-h-[44px] px-3 rounded-lg border text-sm ${isLight ? 'bg-white border-gray-300 text-gray-900' : 'bg-neutral-800 border-neutral-600 text-neutral-100'}`;
  const label = `block text-xs font-bold mb-1 ${isLight ? 'text-gray-700' : 'text-neutral-300'}`;
  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    if (mode === 'register') await account.register({ alias, email, password, avatar });
    else if (mode === 'login') await account.login({ email, password });
  };
  const saveProfile = async (e) => {
    e.preventDefault();
    if (busy) return;
    const changes = { alias, avatar };
    if (newPw) { changes.current_password = curPw; changes.new_password = newPw; }
    const ok = await account.updateProfile(changes);
    if (ok) { setSaved(true); setCurPw(''); setNewPw(''); }
  };

  return (
    <div className="fixed inset-0 z-[300] flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) account.close(); }}>
      <div role="dialog" aria-modal="true" aria-label="Cuenta CapiBaraML" data-testid="account-modal" className={`w-full sm:max-w-md max-h-[92dvh] overflow-y-auto rounded-t-2xl sm:rounded-2xl shadow-2xl p-4 sm:p-5 ${card}`}>
        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="min-w-0">
            <h2 className="text-lg font-black leading-tight">{mode === 'profile' ? 'Mi cuenta' : mode === 'register' ? 'Crear cuenta' : mode === 'collab' ? 'Soy colaborador' : 'Iniciar sesión'}</h2>
            <p className={`text-xs ${isLight ? 'text-gray-600' : 'text-neutral-400'}`}>
              {mode === 'profile' ? 'Tus récords se guardan en tu cuenta.' : mode === 'collab' ? 'Entra con el usuario y la contraseña que te dio el administrador.' : 'Opcional: puedes navegar y jugar sin cuenta. Con ella guardas tus récords.'}
            </p>
          </div>
          <button type="button" data-testid="account-close" onClick={account.close} aria-label="Cerrar" className="min-h-[40px] min-w-[40px] rounded-full text-lg font-black hover:bg-black/10">✕</button>
        </div>

        {(mode === 'login' || mode === 'register') && (
          <form onSubmit={submit} className="space-y-3" noValidate>
            <div className="flex gap-1 p-1 rounded-lg bg-black/10" role="tablist">
              <button type="button" role="tab" aria-selected={mode === 'login'} data-testid="account-tab-login" onClick={() => account.setMode('login')} className={`flex-1 min-h-[38px] rounded-md text-xs font-black ${mode === 'login' ? 'bg-yellow-400 text-black' : ''}`}>Ya tengo cuenta</button>
              <button type="button" role="tab" aria-selected={mode === 'register'} data-testid="account-tab-register" onClick={() => account.setMode('register')} className={`flex-1 min-h-[38px] rounded-md text-xs font-black ${mode === 'register' ? 'bg-yellow-400 text-black' : ''}`}>Crear cuenta</button>
            </div>
            {mode === 'register' && (
              <div>
                <label className={label} htmlFor="acc-alias">Alias (3 a 20 caracteres)</label>
                <input id="acc-alias" data-testid="account-alias" className={input} value={alias} maxLength={20} autoComplete="nickname" onChange={(e) => setAlias(e.target.value)} />
              </div>
            )}
            <div>
              <label className={label} htmlFor="acc-email">Correo</label>
              <input id="acc-email" data-testid="account-email" type="email" inputMode="email" className={input} value={email} maxLength={254} autoComplete="email" onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div>
              <label className={label} htmlFor="acc-pass">Contraseña {mode === 'register' && '(mínimo 8)'}</label>
              <input id="acc-pass" data-testid="account-password" type="password" className={input} value={password} maxLength={72} autoComplete={mode === 'register' ? 'new-password' : 'current-password'} onChange={(e) => setPassword(e.target.value)} />
            </div>
            {mode === 'register' && <AvatarPicker value={avatar} onChange={setAvatar} isLight={isLight} />}
            {error && <p role="alert" data-testid="account-error" className="text-sm font-bold text-red-500">{error}</p>}
            <button type="submit" data-testid="account-submit" disabled={busy} className="w-full min-h-[46px] rounded-xl bg-yellow-400 hover:bg-yellow-300 disabled:opacity-60 text-black font-black text-sm">
              {busy ? 'Un momento…' : mode === 'register' ? 'Crear mi cuenta' : 'Entrar'}
            </button>
            <button type="button" data-testid="account-collab-open" onClick={() => account.setMode('collab')} className={`w-full min-h-[44px] rounded-xl border text-sm font-black ${isLight ? 'border-gray-300 text-gray-800 hover:bg-gray-50' : 'border-neutral-600 text-neutral-100 hover:bg-neutral-800'}`}>
              Soy colaborador
            </button>
          </form>
        )}

        {mode === 'collab' && (
          <form onSubmit={async (e) => { e.preventDefault(); if (busy) return; await account.loginCollab({ username: collUser, password: collPass }); }} className="space-y-3" noValidate data-testid="collab-login-form">
            <div>
              <label className={label} htmlFor="col-user">Usuario de colaborador</label>
              <input id="col-user" data-testid="collab-username" className={input} value={collUser} maxLength={24} autoComplete="username" autoCapitalize="none" onChange={(e) => setCollUser(e.target.value)} />
            </div>
            <div>
              <label className={label} htmlFor="col-pass">Contraseña</label>
              <input id="col-pass" data-testid="collab-password" type="password" className={input} value={collPass} maxLength={72} autoComplete="current-password" onChange={(e) => setCollPass(e.target.value)} />
            </div>
            {error && <p role="alert" data-testid="account-error" className="text-sm font-bold text-red-500">{error}</p>}
            <button type="submit" data-testid="collab-submit" disabled={busy || !collUser.trim() || !collPass} className="w-full min-h-[46px] rounded-xl bg-yellow-400 hover:bg-yellow-300 disabled:opacity-60 text-black font-black text-sm">
              {busy ? 'Un momento…' : 'Entrar al portal'}
            </button>
            <button type="button" data-testid="collab-back" onClick={() => account.setMode(user ? 'profile' : 'login')} className={`w-full min-h-[40px] rounded-xl text-xs font-bold underline ${isLight ? 'text-gray-700' : 'text-neutral-300'}`}>
              Volver
            </button>
          </form>
        )}

        {mode === 'profile' && user && (
          <form onSubmit={saveProfile} className="space-y-3" noValidate>
            <div className="flex items-center gap-3">
              <Avatar avatar={avatar} size={56} />
              <div className="min-w-0">
                <p data-testid="profile-alias-view" className="font-black truncate">{user.alias}</p>
                <p className={`text-xs truncate ${isLight ? 'text-gray-600' : 'text-neutral-400'}`}>{user.email}</p>
              </div>
            </div>
            <div>
              <label className={label} htmlFor="prof-alias">Alias</label>
              <input id="prof-alias" data-testid="profile-alias" className={input} value={alias} maxLength={20} onChange={(e) => { setAlias(e.target.value); setSaved(false); }} />
            </div>
            <AvatarPicker value={avatar} onChange={(a) => { setAvatar(a); setSaved(false); }} isLight={isLight} />
            <details className={`rounded-lg border p-2 ${isLight ? 'border-gray-200' : 'border-neutral-700'}`}>
              <summary className="text-xs font-bold cursor-pointer">Cambiar contraseña</summary>
              <div className="space-y-2 mt-2">
                <input type="password" data-testid="profile-current-password" placeholder="Contraseña actual" className={input} value={curPw} maxLength={72} autoComplete="current-password" onChange={(e) => setCurPw(e.target.value)} />
                <input type="password" data-testid="profile-new-password" placeholder="Nueva contraseña (mínimo 8)" className={input} value={newPw} maxLength={72} autoComplete="new-password" onChange={(e) => setNewPw(e.target.value)} />
              </div>
            </details>
            {error && <p role="alert" data-testid="account-error" className="text-sm font-bold text-red-500">{error}</p>}
            {saved && !error && <p data-testid="profile-saved" className="text-sm font-bold text-green-600">¡Listo! Cambios guardados.</p>}
            <div className="flex gap-2">
              <button type="submit" data-testid="profile-save" disabled={busy} className="flex-1 min-h-[46px] rounded-xl bg-yellow-400 hover:bg-yellow-300 disabled:opacity-60 text-black font-black text-sm">{busy ? 'Guardando…' : 'Guardar cambios'}</button>
              <button type="button" data-testid="account-logout" onClick={account.logout} className={`min-h-[46px] px-4 rounded-xl font-black text-sm border ${isLight ? 'border-gray-300 text-gray-800' : 'border-neutral-600 text-neutral-100'}`}>Cerrar sesión</button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

// Portal privado de colaboradores (#/colaboradores). Sesión propia (token "collab"), separada del admin y de las cuentas de usuario.
// Cada colaborador solo ve y modifica lo suyo; el backend lo garantiza (el dueño sale del token, nunca de un parámetro).
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import axios from 'axios';
import { readCollabToken as readToken, saveCollabToken as saveToken, saveBlobAs, openBlobInTab, fmtBytes } from './collabSession';
import MlPeriodMetrics from './MlPeriodMetrics';

const fmtN = (n) => Number(n || 0).toLocaleString('es-MX');
const fmtPct = (n) => `${Number(n || 0).toLocaleString('es-MX', { maximumFractionDigits: 2 })} %`;
const money = (n) => (n === null || n === undefined || n === '' || Number(n) <= 0 ? '—' : Number(n).toLocaleString('es-MX', { style: 'currency', currency: 'MXN' }));
const errText = (e, fallback) => {
  const st = e && e.response && e.response.status;
  const d = e && e.response && e.response.data && e.response.data.detail;
  if (st === 404) return 'El servidor aún no tiene esta función. Avisa al administrador.';
  if (st === 429) return 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.';
  if (typeof d === 'string') return d;
  if (Array.isArray(d) && d[0] && d[0].msg) return d[0].msg;
  return fallback;
};
const daysLeft = (iso) => {
  if (!iso) return null;
  const ms = new Date(iso).getTime() - Date.now();
  return Number.isNaN(ms) ? null : Math.max(0, Math.ceil(ms / 864e5));
};

const inp = 'w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white text-gray-900';
const btn = 'px-3 py-2 rounded-lg text-sm font-bold';

function Msg({ kind = 'error', children, testid }) {
  const cls = kind === 'ok' ? 'bg-green-50 border-green-300 text-green-800' : 'bg-red-50 border-red-300 text-red-700';
  return <div data-testid={testid} role={kind === 'ok' ? 'status' : 'alert'} className={`border rounded-lg px-3 py-2 text-sm font-semibold mb-3 ${cls}`}>{children}</div>;
}

function Field({ label, children, hint }) {
  return (
    <label className="block text-xs font-bold text-gray-600">{label}
      <div className="mt-1">{children}</div>
      {hint ? <span className="block text-[11px] font-normal text-gray-500 mt-0.5">{hint}</span> : null}
    </label>
  );
}

// Miniatura del producto con respaldo limpio si no hay imagen o no carga.
function Thumb({ src, alt }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [src]);
  const ok = src && /^https?:\/\//i.test(src) && !failed;
  return (
    <div data-testid="item-thumb" data-state={ok ? 'image' : 'fallback'} className="shrink-0 w-14 h-14 rounded-lg border border-gray-200 bg-gray-50 overflow-hidden flex items-center justify-center">
      {ok ? <img src={src} alt={alt || ''} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} className="w-full h-full object-contain" />
        : <svg aria-hidden="true" viewBox="0 0 24 24" width="24" height="24" className="text-gray-300" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="8.5" cy="8.5" r="1.5" /><path d="M21 15l-5-5L5 21" /></svg>}
    </div>
  );
}

// ---------- Productos y ofertas ----------
const EMPTY_PRODUCT = { nombre: '', original_price: '', discount_price: '', link: '', image_url: '' };
const EMPTY_OFFER = { title: '', description: '', descuento: '', precio: '', link: '', expires_at: '' };

function ItemsTab({ http, kind }) {
  const isProd = kind === 'products';
  const EMPTY = isProd ? EMPTY_PRODUCT : EMPTY_OFFER;
  const [items, setItems] = useState(null);
  const [meta, setMeta] = useState({ limit: null, lifetime_days: 7 });
  const [form, setForm] = useState(EMPTY);
  const [editId, setEditId] = useState('');
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState('');
  const base = `/collab/${kind}`;

  const load = useCallback(async () => {
    try {
      const res = await http.get(base, { timeout: 30000 });
      setItems(Array.isArray(res.data && res.data.items) ? res.data.items : []);
      setMeta({ limit: res.data && res.data.limit, lifetime_days: (res.data && res.data.lifetime_days) || 7 });
      setError('');
    } catch (e) { setItems([]); setError(errText(e, 'No se pudo cargar tu lista.')); }
  }, [http, base]);
  useEffect(() => { load(); }, [load]);

  const toBody = () => {
    if (isProd) {
      const orig = Number(form.original_price); const disc = Number(form.discount_price);
      const body = { nombre: form.nombre.trim(), link: form.link.trim(), image_url: form.image_url.trim() };
      if (form.original_price !== '' && Number.isFinite(orig)) body.original_price = orig;
      if (form.discount_price !== '' && Number.isFinite(disc)) body.discount_price = disc;
      if (orig > 0 && disc > 0 && disc < orig) body.discount_percentage = Math.round((1 - disc / orig) * 100);
      return body;
    }
    const t = form.title.trim();
    const body = { title: t, nombre: t, description: form.description.trim(), descuento: form.descuento.trim(), precio: form.precio.trim(), link: form.link.trim() };
    if (form.expires_at) { const d = new Date(form.expires_at); if (!Number.isNaN(d.getTime())) body.expires_at = d.toISOString(); }
    return body;
  };

  const save = async (ev) => {
    ev.preventDefault();
    if (busy) return;
    if (isProd && !form.nombre.trim()) { setError('Escribe el nombre del producto.'); return; }
    if (!isProd && !form.title.trim()) { setError('Escribe el título de la oferta.'); return; }
    if (!form.link.trim()) { setError('Pega tu enlace de afiliado de Mercado Libre.'); return; }
    setBusy(true); setError(''); setOk('');
    try {
      const body = toBody();
      if (editId) await http.patch(`${base}/${editId}`, body, { timeout: 30000 });
      else await http.post(base, body, { timeout: 30000 });
      setOk(editId ? 'Cambios guardados.' : 'Publicado. Ya aparece en el sitio.');
      setForm(EMPTY); setEditId('');
      await load();
    } catch (e) { setError(errText(e, 'No se pudo guardar.')); }
    setBusy(false);
  };

  const startEdit = (it) => {
    setEditId(it.id); setOk(''); setError('');
    if (isProd) setForm({ nombre: it.nombre || '', original_price: it.original_price ?? '', discount_price: it.discount_price ?? '', link: it.link || it.affiliate_link || '', image_url: it.image_url || '' });
    else setForm({ title: it.title || it.nombre || '', description: it.description || '', descuento: it.descuento || '', precio: it.precio || '', link: it.link || '', expires_at: it.expires_at ? String(it.expires_at).slice(0, 16) : '' });
  };
  const renew = async (it) => {
    setBusy(true); setError(''); setOk('');
    try { await http.post(`${base}/${it.id}/renew`, {}, { timeout: 30000 }); setOk(`Renovado: vence en ${meta.lifetime_days} días.`); await load(); } catch (e) { setError(errText(e, 'No se pudo renovar.')); }
    setBusy(false);
  };
  const remove = async (it) => {
    setBusy(true); setError(''); setOk(''); setConfirm('');
    try { await http.delete(`${base}/${it.id}`, { timeout: 30000 }); setOk('Eliminado.'); if (editId === it.id) { setEditId(''); setForm(EMPTY); } await load(); } catch (e) { setError(errText(e, 'No se pudo eliminar.')); }
    setBusy(false);
  };
  const noun = isProd ? 'producto' : 'oferta';
  return (
    <div data-testid={`collab-${kind}`}>
      <p className="text-xs text-gray-600 mb-3">
        Cada {noun} vence a los {meta.lifetime_days} días y puedes renovarlo. Editar precio, enlace o descuento también lo renueva.
        {meta.limit ? ` Límite: ${meta.limit} publicaciones.` : ''} Solo puedes usar enlaces https de Mercado Libre o afiliados (mercadolibre.com.mx, meli.la).
      </p>
      {error && <Msg testid={`${kind}-error`}>{error}</Msg>}
      {ok && <Msg kind="ok" testid={`${kind}-ok`}>{ok}</Msg>}
      <form onSubmit={save} data-testid={`${kind}-form`} className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-gray-50 border border-gray-200 rounded-xl p-3 mb-4">
        {isProd ? (
          <>
            <div className="sm:col-span-2"><Field label="Nombre del producto"><input data-testid="f-nombre" className={inp} value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} maxLength={200} /></Field></div>
            <Field label="Precio original (MXN)"><input data-testid="f-orig" className={inp} inputMode="decimal" value={form.original_price} onChange={(e) => setForm({ ...form, original_price: e.target.value })} /></Field>
            <Field label="Precio con descuento (MXN)" hint="El % de descuento se calcula solo."><input data-testid="f-disc" className={inp} inputMode="decimal" value={form.discount_price} onChange={(e) => setForm({ ...form, discount_price: e.target.value })} /></Field>
            <div className="sm:col-span-2"><Field label="Tu enlace de afiliado"><input data-testid="f-link" className={inp} value={form.link} onChange={(e) => setForm({ ...form, link: e.target.value })} placeholder="https://meli.la/..." /></Field></div>
            <div className="sm:col-span-2"><Field label="Imagen (enlace https)"><input data-testid="f-img" className={inp} value={form.image_url} onChange={(e) => setForm({ ...form, image_url: e.target.value })} placeholder="https://..." /></Field></div>
          </>
        ) : (
          <>
            <div className="sm:col-span-2"><Field label="Título de la oferta"><input data-testid="f-title" className={inp} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} maxLength={200} /></Field></div>
            <div className="sm:col-span-2"><Field label="Descripción"><textarea data-testid="f-desc" className={inp} rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field></div>
            <Field label="Descuento (texto)"><input data-testid="f-descuento" className={inp} value={form.descuento} onChange={(e) => setForm({ ...form, descuento: e.target.value })} placeholder="30% OFF" /></Field>
            <Field label="Precio (texto)"><input data-testid="f-precio" className={inp} value={form.precio} onChange={(e) => setForm({ ...form, precio: e.target.value })} placeholder="$499" /></Field>
            <div className="sm:col-span-2"><Field label="Tu enlace de afiliado"><input data-testid="f-link" className={inp} value={form.link} onChange={(e) => setForm({ ...form, link: e.target.value })} placeholder="https://meli.la/..." /></Field></div>
            <Field label="Fecha límite (opcional)" hint={`Como máximo ${meta.lifetime_days} días desde hoy.`}><input data-testid="f-exp" type="datetime-local" className={inp} value={form.expires_at} onChange={(e) => setForm({ ...form, expires_at: e.target.value })} /></Field>
          </>
        )}
        <div className="sm:col-span-2 flex gap-2">
          <button type="submit" disabled={busy} data-testid={`${kind}-save`} className={`${btn} bg-purple-600 text-white disabled:opacity-50`}>{editId ? 'Guardar cambios' : `Publicar ${noun}`}</button>
          {editId ? <button type="button" onClick={() => { setEditId(''); setForm(EMPTY); }} data-testid={`${kind}-cancel`} className={`${btn} bg-gray-200`}>Cancelar edición</button> : null}
        </div>
      </form>
      {items === null ? <p className="text-sm text-gray-500">Cargando…</p> : items.length === 0 ? <p className="text-sm text-gray-500" data-testid={`${kind}-empty`}>Aún no has publicado {isProd ? 'productos' : 'ofertas'}.</p> : (
        <ul className="space-y-2" data-testid={`${kind}-list`}>
          {items.map((it) => {
            const left = daysLeft(it.purge_at);
            const name = it.nombre || it.title || '(sin nombre)';
            return (
              <li key={it.id} data-testid={`${kind}-row`} className="bg-white border border-gray-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <Thumb src={it.image_url} alt={name} />
                  <div className="min-w-0">
                  <p className="font-bold text-gray-900 truncate">{name} {it.active === false ? <span className="ml-1 text-[11px] px-1.5 py-0.5 rounded-full bg-gray-200 text-gray-600 font-bold">Oculto</span> : null}</p>
                  <p className="text-xs text-gray-600">
                    {isProd ? `${money(it.discount_price)} (antes ${money(it.original_price)})` : [it.descuento, it.precio].filter(Boolean).join(' · ') || 'Oferta'}
                    {left !== null ? <span className={`ml-2 font-bold ${left <= 1 ? 'text-red-600' : 'text-gray-700'}`} data-testid={`${kind}-left`}>· vence en {left} {left === 1 ? 'día' : 'días'}</span> : null}
                  </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" disabled={busy} onClick={() => renew(it)} data-testid={`${kind}-renew`} className={`${btn} !py-1 !px-2 !text-xs bg-green-600 text-white`}>Renovar</button>
                  <button type="button" onClick={() => startEdit(it)} data-testid={`${kind}-edit`} className={`${btn} !py-1 !px-2 !text-xs bg-gray-100 border border-gray-300`}>Editar</button>
                  {confirm === it.id ? (
                    <>
                      <button type="button" disabled={busy} onClick={() => remove(it)} data-testid={`${kind}-del-yes`} className={`${btn} !py-1 !px-2 !text-xs bg-red-600 text-white`}>Confirmar eliminar</button>
                      <button type="button" onClick={() => setConfirm('')} className={`${btn} !py-1 !px-2 !text-xs bg-gray-200`}>No</button>
                    </>
                  ) : <button type="button" onClick={() => setConfirm(it.id)} data-testid={`${kind}-del`} className={`${btn} !py-1 !px-2 !text-xs bg-red-50 border border-red-300 text-red-700`}>Eliminar</button>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

// ---------- Videos ----------
const EMPTY_VIDEO = { title: '', url: '', buyUrl: '', imageUrl: '' };

function VideosTab({ http }) {
  const [videos, setVideos] = useState(null);
  const [limit, setLimit] = useState(null);
  const [form, setForm] = useState(EMPTY_VIDEO);
  const [editId, setEditId] = useState('');
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await http.get('/collab/videos', { timeout: 30000 });
      setVideos(Array.isArray(res.data && res.data.videos) ? res.data.videos : []);
      setLimit((res.data && res.data.limit) || null);
      setError('');
    } catch (e) { setVideos([]); setError(errText(e, 'No se pudieron cargar tus videos.')); }
  }, [http]);
  useEffect(() => { load(); }, [load]);

  const save = async (ev) => {
    ev.preventDefault();
    if (busy) return;
    if (!form.title.trim() || (!editId && !form.url.trim())) { setError('Escribe el título y el enlace del video.'); return; }
    setBusy(true); setError(''); setOk('');
    try {
      const body = { title: form.title.trim(), buyUrl: form.buyUrl.trim(), imageUrl: form.imageUrl.trim() };
      if (form.url.trim()) body.url = form.url.trim();
      if (editId) await http.patch(`/collab/videos/${editId}`, body, { timeout: 30000 });
      else await http.post('/collab/videos', body, { timeout: 30000 });
      setOk(editId ? 'Video actualizado.' : 'Video publicado. Ya aparece en la sección Videos del sitio.');
      setForm(EMPTY_VIDEO); setEditId('');
      await load();
    } catch (e) { setError(errText(e, 'No se pudo guardar el video.')); }
    setBusy(false);
  };
  const toggle = async (v) => {
    setBusy(true); setError(''); setOk('');
    try { await http.patch(`/collab/videos/${v.id}`, { active: !v.active }, { timeout: 30000 }); await load(); } catch (e) { setError(errText(e, 'No se pudo actualizar.')); }
    setBusy(false);
  };
  const remove = async (v) => {
    setBusy(true); setError(''); setOk(''); setConfirm('');
    try { await http.delete(`/collab/videos/${v.id}`, { timeout: 30000 }); setOk('Video eliminado.'); await load(); } catch (e) { setError(errText(e, 'No se pudo eliminar.')); }
    setBusy(false);
  };

  return (
    <div data-testid="collab-videos">
      <p className="text-xs text-gray-600 mb-3">Publica videos anunciando un producto con tu enlace de afiliado. Pega el enlace (https://…) de donde esté tu video: los de YouTube se reproducen dentro del sitio y los de otras plataformas (TikTok, Instagram, Facebook…) se abren en su sitio original. Los videos no vencen: solo tú (o el administrador) pueden quitarlos.{limit ? ` Límite: ${limit} videos.` : ''}</p>
      {error && <Msg testid="videos-error">{error}</Msg>}
      {ok && <Msg kind="ok" testid="videos-ok">{ok}</Msg>}
      <form onSubmit={save} data-testid="videos-form" className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-gray-50 border border-gray-200 rounded-xl p-3 mb-4">
        <div className="sm:col-span-2"><Field label="Título"><input data-testid="v-title" className={inp} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} maxLength={100} /></Field></div>
        <div className="sm:col-span-2"><Field label={editId ? 'Enlace del video (déjalo vacío para conservar el actual)' : 'Enlace del video'}><input data-testid="v-url" className={inp} value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://..." /></Field></div>
        <div className="sm:col-span-2"><Field label="Tu enlace de afiliado del producto (opcional)"><input data-testid="v-buy" className={inp} value={form.buyUrl} onChange={(e) => setForm({ ...form, buyUrl: e.target.value })} placeholder="https://meli.la/..." /></Field></div>
        <div className="sm:col-span-2"><Field label="Imagen del producto (opcional, https)"><input data-testid="v-img" className={inp} value={form.imageUrl} onChange={(e) => setForm({ ...form, imageUrl: e.target.value })} /></Field></div>
        <div className="sm:col-span-2 flex gap-2">
          <button type="submit" disabled={busy} data-testid="v-save" className={`${btn} bg-purple-600 text-white disabled:opacity-50`}>{editId ? 'Guardar cambios' : 'Publicar video'}</button>
          {editId ? <button type="button" onClick={() => { setEditId(''); setForm(EMPTY_VIDEO); }} data-testid="v-cancel" className={`${btn} bg-gray-200`}>Cancelar edición</button> : null}
        </div>
      </form>
      {videos === null ? <p className="text-sm text-gray-500">Cargando…</p> : videos.length === 0 ? <p className="text-sm text-gray-500" data-testid="videos-empty">Aún no has publicado videos.</p> : (
        <ul className="space-y-2">
          {videos.map((v) => (
            <li key={v.id} data-testid="video-row" className="bg-white border border-gray-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-bold text-gray-900 truncate">{v.title} <span className={`ml-1 text-[11px] px-1.5 py-0.5 rounded-full font-bold ${v.active ? 'bg-green-100 text-green-700' : 'bg-gray-200 text-gray-600'}`}>{v.active ? 'Visible' : 'Oculto'}</span></p>
                <p className="text-xs text-gray-600 break-all"><a className="underline" href={v.url} target="_blank" rel="noopener noreferrer">abrir video</a></p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" onClick={() => { setEditId(v.id); setForm({ title: v.title || '', url: '', buyUrl: v.buyUrl || '', imageUrl: v.imageUrl || '' }); setOk(''); setError(''); }} data-testid="video-edit" className={`${btn} !py-1 !px-2 !text-xs bg-gray-100 border border-gray-300`}>Editar</button>
                <button type="button" disabled={busy} onClick={() => toggle(v)} data-testid="video-toggle" className={`${btn} !py-1 !px-2 !text-xs bg-gray-100 border border-gray-300`}>{v.active ? 'Ocultar' : 'Mostrar'}</button>
                {confirm === v.id ? (
                  <>
                    <button type="button" disabled={busy} onClick={() => remove(v)} data-testid="video-del-yes" className={`${btn} !py-1 !px-2 !text-xs bg-red-600 text-white`}>Confirmar eliminar</button>
                    <button type="button" onClick={() => setConfirm('')} className={`${btn} !py-1 !px-2 !text-xs bg-gray-200`}>No</button>
                  </>
                ) : <button type="button" onClick={() => setConfirm(v.id)} data-testid="video-del" className={`${btn} !py-1 !px-2 !text-xs bg-red-50 border border-red-300 text-red-700`}>Eliminar</button>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---------- Métricas ----------
const SITE_LABELS = [
  ['visitors', 'Visitantes únicos'], ['session_start', 'Sesiones'], ['product_click', 'Clics a ofertas / productos'], ['coupon_copy', 'Cupones copiados'],
  ['coupon_go', 'Clics a Mercado Libre (cupones)'], ['bank_go', 'Clics a Mercado Libre (bancos)'], ['video_view', 'Videos vistos'], ['video_cta', 'Clics de compra en videos'],
  ['share_send', 'Enlaces compartidos'], ['game_start', 'Partidas iniciadas'],
];
const SITE_PERIODS = [['today', 'Hoy'], ['7d', '7 días'], ['30d', '30 días']];
const TAG_RANGES = [['day', 'Hoy'], ['week', '7 días'], ['15d', '15 días'], ['month', '30 días'], ['year', 'Año (365)']];

function SiteMetricsTab({ http }) {
  const [period, setPeriod] = useState('7d');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    setError('');
    http.get('/collab/site-metrics', { params: { period }, timeout: 30000 })
      .then((res) => { if (alive) setData(res.data || {}); })
      .catch((e) => { if (alive) { setData(null); setError(errText(e, 'No se pudieron cargar las métricas del sitio.')); } });
    return () => { alive = false; };
  }, [http, period]);
  const c = (data && data.summary && data.summary.c) || {};
  return (
    <div data-testid="collab-site">
      <p className="text-xs text-gray-600 mb-3">Tráfico general de CapiBaraML (todo el sitio, no solo tus publicaciones). Solo lectura.</p>
      <div className="flex gap-1 mb-3" role="group" aria-label="Periodo">
        {SITE_PERIODS.map(([id, label]) => <button key={id} type="button" onClick={() => setPeriod(id)} data-testid={`site-period-${id}`} className={`${btn} !py-1.5 !text-xs ${period === id ? 'bg-green-600 text-white' : 'bg-gray-200 text-gray-700'}`}>{label}</button>)}
      </div>
      {error && <Msg testid="site-error">{error}</Msg>}
      {data ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2" data-testid="site-cards">
          {SITE_LABELS.map(([k, label]) => (
            <div key={k} className="bg-white border border-gray-200 rounded-xl p-3 min-w-0">
              <p className="text-[11px] font-bold uppercase text-gray-500 truncate">{label}</p>
              <p className="text-2xl font-black text-gray-900">{fmtN(c[k])}</p>
            </div>
          ))}
        </div>
      ) : !error ? <p className="text-sm text-gray-500">Cargando…</p> : null}
    </div>
  );
}

function TagMetricsTab({ http, tag }) {
  const [range, setRange] = useState('week');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    setError('');
    http.get('/collab/ml-metrics', { params: { range }, timeout: 30000 })
      .then((res) => { if (alive) setData(res.data || {}); })
      .catch((e) => { if (alive) { setData(null); setError(errText(e, 'No se pudieron cargar tus métricas.')); } });
    return () => { alive = false; };
  }, [http, range]);
  const totals = (data && data.totals) || {};
  const days = (data && data.days) || [];
  return (
    <div data-testid="collab-tag">
      <p className="text-xs text-gray-600 mb-3">Resultados de Mercado Libre de tu etiqueta <b>{tag}</b>. Se actualizan una vez al día (corte de las 8:00 p.m., hora de México). Solo ves tu etiqueta.</p>
      <div className="flex flex-wrap gap-1 mb-3" role="group" aria-label="Rango">
        {TAG_RANGES.map(([id, label]) => <button key={id} type="button" onClick={() => setRange(id)} data-testid={`tag-range-${id}`} className={`${btn} !py-1.5 !text-xs ${range === id ? 'bg-green-600 text-white' : 'bg-gray-200 text-gray-700'}`}>{label}</button>)}
      </div>
      {error && <Msg testid="tag-error">{error}</Msg>}
      {data ? (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3" data-testid="tag-totals">
            {[['Clics', fmtN(totals.clics)], ['Unidades vendidas', fmtN(totals.unidades_vendidas)], ['Tasa de conversión', fmtPct(totals.tasa_conversion)], ['Aumento estimado (prom.)', Number(totals.aumento_estimado || 0).toLocaleString('es-MX', { maximumFractionDigits: 2 })]].map(([k, v]) => (
              <div key={k} className="bg-white border border-gray-200 rounded-xl p-3 min-w-0">
                <p className="text-[11px] font-bold uppercase text-gray-500 truncate">{k}</p>
                <p className="text-xl font-black text-gray-900 break-words">{v}</p>
              </div>
            ))}
          </div>
          {days.length === 0 ? <p className="text-sm text-gray-500" data-testid="tag-empty">Todavía no hay datos de tu etiqueta en este rango.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs bg-white border border-gray-200 rounded-xl" data-testid="tag-table">
                <thead><tr className="text-left text-gray-500"><th className="p-2">Fecha</th><th className="p-2 text-right">Clics</th><th className="p-2 text-right">Unidades</th><th className="p-2 text-right">Conversión</th><th className="p-2 text-right">Aumento est.</th></tr></thead>
                <tbody>{[...days].reverse().map((d) => (
                  <tr key={d.fecha} className="border-t border-gray-100"><td className="p-2 font-semibold">{d.fecha}</td><td className="p-2 text-right">{fmtN(d.clics)}</td><td className="p-2 text-right">{fmtN(d.unidades_vendidas)}</td><td className="p-2 text-right">{fmtPct(d.tasa_conversion)}</td><td className="p-2 text-right">{Number(d.aumento_estimado || 0).toLocaleString('es-MX', { maximumFractionDigits: 2 })}</td></tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </>
      ) : !error ? <p className="text-sm text-gray-500">Cargando…</p> : null}
      <div className="mt-4"><MlPeriodMetrics http={http} path="/collab/ml-metrics" testid="collab-ml-period" /></div>
    </div>
  );
}

// ---------- Mis pagos ----------
function PaymentsTab({ http }) {
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  const [busyKey, setBusyKey] = useState('');
  const load = useCallback(async () => {
    try {
      const res = await http.get('/collab/payments', { timeout: 30000 });
      setList(Array.isArray(res.data && res.data.payments) ? res.data.payments : []);
      setError('');
    } catch (e) { setList([]); setError(errText(e, 'No se pudieron cargar tus pagos.')); }
  }, [http]);
  useEffect(() => { load(); }, [load]);

  const fetchFile = async (p) => {
    const res = await http.get(`/collab/payments/${p.year}/${p.month}/file`, { responseType: 'blob', timeout: 60000 });
    return res.data;
  };
  const download = async (p) => {
    setBusyKey(`${p.year}-${p.month}`); setError('');
    try { saveBlobAs(await fetchFile(p), p.file_name); } catch (e) { setError(errText(e, 'No se pudo descargar el archivo.')); }
    setBusyKey('');
  };
  const view = async (p) => {
    setBusyKey(`${p.year}-${p.month}`); setError('');
    const w = window.open('about:blank', '_blank'); // se abre antes del fetch para que no lo bloquee el navegador
    try { openBlobInTab(await fetchFile(p), w); } catch (e) { if (w) w.close(); setError(errText(e, 'No se pudo abrir el archivo.')); }
    setBusyKey('');
  };

  const years = useMemo(() => {
    const by = {};
    (list || []).forEach((p) => { (by[p.year] = by[p.year] || []).push(p); });
    return Object.keys(by).sort((a, b) => b - a).map((y) => ({ year: y, items: by[y], total: by[y].reduce((t, p) => t + (Number(p.amount) || 0), 0) }));
  }, [list]);

  return (
    <div data-testid="collab-payments">
      <p className="text-xs text-gray-600 mb-3">Aquí aparecen los comprobantes o reportes de pago que sube el administrador, uno por mes. Solo tú puedes ver y descargar los tuyos.</p>
      {error && <Msg testid="pay-error">{error}</Msg>}
      {list === null ? <p className="text-sm text-gray-500">Cargando…</p> : years.length === 0 ? <p className="text-sm text-gray-500" data-testid="pay-empty">Todavía no hay pagos registrados.</p> : years.map((g) => (
        <section key={g.year} className="mb-5" data-testid="pay-year">
          <h3 className="text-sm font-black text-gray-900 mb-2">{g.year} <span className="font-semibold text-gray-600">· total {money(g.total)}</span></h3>
          <ul className="space-y-2">
            {g.items.map((p) => (
              <li key={`${p.year}-${p.month}`} data-testid="pay-row" className="bg-white border border-gray-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-bold text-gray-900 truncate" data-testid="pay-title">{p.title}</p>
                  <p className="text-xs text-gray-600"><span className="capitalize">{p.month_name}</span> {p.year} · <b data-testid="pay-amount">{money(p.amount)}</b>{p.has_file ? ` · ${p.file_name} (${fmtBytes(p.file_size)})` : ' · sin archivo'}</p>
                  {p.note ? <p className="text-xs text-gray-500 mt-0.5">{p.note}</p> : null}
                </div>
                {p.has_file ? (
                  <div className="flex gap-1.5">
                    {p.file_type === 'application/pdf' ? <button type="button" disabled={busyKey === `${p.year}-${p.month}`} onClick={() => view(p)} data-testid="pay-view" className={`${btn} !py-1 !px-2 !text-xs bg-gray-100 border border-gray-300`}>Ver</button> : null}
                    <button type="button" disabled={busyKey === `${p.year}-${p.month}`} onClick={() => download(p)} data-testid="pay-download" className={`${btn} !py-1 !px-2 !text-xs bg-green-600 text-white`}>Descargar</button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

// ---------- Contraseña ----------
function PasswordTab({ http, onNewToken }) {
  const [f, setF] = useState({ current: '', next: '', again: '' });
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (ev) => {
    ev.preventDefault();
    if (busy) return;
    setError(''); setOk('');
    if (f.next.length < 10) { setError('La nueva contraseña debe tener al menos 10 caracteres.'); return; }
    if (f.next !== f.again) { setError('Las contraseñas nuevas no coinciden.'); return; }
    setBusy(true);
    try {
      const res = await http.post('/collab/change-password', { current_password: f.current, new_password: f.next }, { timeout: 30000 });
      if (res.data && res.data.token) onNewToken(res.data.token);
      setF({ current: '', next: '', again: '' });
      setOk('Contraseña actualizada. Tus otras sesiones se cerraron.');
    } catch (e) { setError(errText(e, 'No se pudo cambiar la contraseña.')); }
    setBusy(false);
  };
  return (
    <form onSubmit={submit} data-testid="collab-password" className="max-w-md space-y-3">
      {error && <Msg testid="pw-error">{error}</Msg>}
      {ok && <Msg kind="ok" testid="pw-ok">{ok}</Msg>}
      <Field label="Contraseña actual"><input data-testid="pw-current" type="password" className={inp} value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} autoComplete="current-password" /></Field>
      <Field label="Contraseña nueva" hint="Mínimo 10 caracteres."><input data-testid="pw-new" type="password" className={inp} value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} autoComplete="new-password" /></Field>
      <Field label="Repite la contraseña nueva"><input data-testid="pw-again" type="password" className={inp} value={f.again} onChange={(e) => setF({ ...f, again: e.target.value })} autoComplete="new-password" /></Field>
      <button type="submit" disabled={busy} data-testid="pw-save" className={`${btn} bg-purple-600 text-white disabled:opacity-50`}>Cambiar contraseña</button>
    </form>
  );
}

// ---------- Portal ----------
const TABS = [['products', 'Productos'], ['videos', 'Videos'], ['site', 'Métricas del sitio'], ['tag', 'Mi etiqueta'], ['payments', 'Mis pagos'], ['password', 'Contraseña']];

export default function CollaboratorPortal({ API }) {
  const tokenRef = useRef(readToken());
  const [me, setMe] = useState(null);
  const [state, setState] = useState(tokenRef.current ? 'checking' : 'login');
  const [tab, setTab] = useState('products');
  const [login, setLogin] = useState({ username: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const logout = useCallback(() => { tokenRef.current = ''; saveToken(''); setMe(null); setState('login'); }, []);
  const http = useMemo(() => {
    const instance = axios.create({ baseURL: API });
    instance.interceptors.request.use((config) => {
      if (tokenRef.current) config.headers = { ...(config.headers || {}), Authorization: `Bearer ${tokenRef.current}` };
      return config;
    });
    instance.interceptors.response.use((r) => r, (err) => {
      const url = (err && err.config && err.config.url) || '';
      if (err && err.response && err.response.status === 401 && tokenRef.current && !url.includes('/collab/login') && !url.includes('/collab/change-password')) {
        logout();
        setError('Tu sesión expiró. Inicia sesión de nuevo.');
      }
      return Promise.reject(err);
    });
    return instance;
  }, [API, logout]);

  // El portal es privado: que no lo indexen los buscadores ni se ofrezca al compartir.
  useEffect(() => {
    const prevTitle = document.title;
    const meta = document.createElement('meta');
    meta.name = 'robots'; meta.content = 'noindex,nofollow';
    document.head.appendChild(meta);
    document.title = 'Portal de colaboradores · CapiBaraML';
    return () => { document.title = prevTitle; if (meta.parentNode) meta.parentNode.removeChild(meta); };
  }, []);

  useEffect(() => {
    if (!tokenRef.current) return undefined;
    let alive = true;
    http.get('/collab/me', { timeout: 30000 })
      .then((res) => { if (alive) { setMe(res.data && res.data.collaborator); setState('ready'); } })
      .catch((e) => { if (alive && !(e && e.response && e.response.status === 401)) { setError(errText(e, 'No se pudo verificar tu sesión.')); setState('login'); } });
    return () => { alive = false; };
  }, [http]);

  const doLogin = async (ev) => {
    ev.preventDefault();
    if (busy) return;
    setBusy(true); setError('');
    try {
      const res = await http.post('/collab/login', { username: login.username.trim(), password: login.password }, { timeout: 30000 });
      tokenRef.current = res.data.token; saveToken(res.data.token);
      setMe(res.data.collaborator); setLogin({ username: '', password: '' }); setTab('products'); setState('ready');
    } catch (e) { setError(errText(e, 'No se pudo iniciar sesión.')); }
    setBusy(false);
  };

  const shell = (children) => (
    <div data-testid="collab-portal" className="min-h-screen bg-gray-100 text-gray-900">
      <header className="bg-white border-b border-gray-200">
        <div className="max-w-4xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-lg font-black">Portal de colaboradores</h1>
            {me ? <p className="text-xs text-gray-600" data-testid="portal-me">{me.display_name} · etiqueta <b>{me.tracking_tag}</b></p> : null}
          </div>
          <div className="flex gap-2">
            <a href="#/" data-testid="portal-back" className={`${btn} bg-gray-100 border border-gray-300`}>Volver al sitio</a>
            {state === 'ready' ? <button type="button" onClick={logout} data-testid="portal-logout" className={`${btn} bg-gray-800 text-white`}>Cerrar sesión</button> : null}
          </div>
        </div>
      </header>
      <main className="max-w-4xl mx-auto px-4 py-4">{children}</main>
    </div>
  );

  if (state === 'checking') return shell(<p className="text-sm text-gray-600" data-testid="portal-checking">Verificando sesión…</p>);
  if (state !== 'ready') {
    return shell(
      <form onSubmit={doLogin} data-testid="portal-login" className="max-w-sm mx-auto bg-white border border-gray-200 rounded-2xl p-5 space-y-3 mt-6">
        <h2 className="text-base font-black">Iniciar sesión</h2>
        <p className="text-xs text-gray-600">Acceso solo para colaboradores. Tu cuenta la crea el administrador.</p>
        {error && <Msg testid="login-error">{error}</Msg>}
        <Field label="Usuario"><input data-testid="login-user" className={inp} value={login.username} onChange={(e) => setLogin({ ...login, username: e.target.value })} autoComplete="username" /></Field>
        <Field label="Contraseña"><input data-testid="login-pass" type="password" className={inp} value={login.password} onChange={(e) => setLogin({ ...login, password: e.target.value })} autoComplete="current-password" /></Field>
        <button type="submit" disabled={busy || !login.username.trim() || !login.password} data-testid="login-submit" className={`${btn} w-full bg-purple-600 text-white disabled:opacity-50`}>{busy ? 'Entrando…' : 'Entrar'}</button>
      </form>
    );
  }
  return shell(
    <>
      <nav className="flex flex-wrap gap-2 mb-4" aria-label="Secciones del portal">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" onClick={() => setTab(id)} data-testid={`portal-tab-${id}`} aria-current={tab === id ? 'page' : undefined} className={`${btn} ${tab === id ? 'bg-purple-600 text-white shadow' : 'bg-white border border-gray-300 text-gray-700'}`}>{label}</button>
        ))}
      </nav>
      <div className="bg-white border border-gray-200 rounded-2xl p-4">
        {tab === 'products' && <ItemsTab key="products" http={http} kind="products" />}
        {tab === 'videos' && <VideosTab http={http} />}
        {tab === 'site' && <SiteMetricsTab http={http} />}
        {tab === 'tag' && <TagMetricsTab http={http} tag={me && me.tracking_tag} />}
        {tab === 'payments' && <PaymentsTab http={http} />}
        {tab === 'password' && <PasswordTab http={http} onNewToken={(t) => { tokenRef.current = t; saveToken(t); }} />}
      </div>
    </>
  );
}

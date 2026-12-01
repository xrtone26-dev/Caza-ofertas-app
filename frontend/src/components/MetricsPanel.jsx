// Pestaña "Métricas" del panel de administración. Solo se monta dentro de AdminDashboard (sesión admin validada en el backend).
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';

const LABELS = {
  visitors: 'Visitantes únicos', session_start: 'Sesiones', deep_link_open: 'Aperturas por enlace directo', section_view: 'Secciones vistas',
  search: 'Búsquedas', filter_use: 'Filtros usados', card_view: 'Tarjetas vistas', product_modal_open: 'Detalles de producto abiertos',
  coupon_view: 'Cupones vistos', coupon_copy: 'Cupones copiados', coupon_go: 'Clics "Ir a Mercado Libre" (cupón)', coupon_reaction: 'Reacciones a cupones',
  bank_view: 'Promos bancarias vistas', bank_copy: 'Promos bancarias copiadas', bank_go: 'Clics "Ir a Mercado Libre" (banco)', bank_reaction: 'Reacciones a promos bancarias',
  product_click: 'Clics a ofertas / productos', terminal_click: 'Clics a terminales',
  video_view: 'Videos vistos', video_change: 'Cambios de video', video_reaction: 'Reacciones en videos', video_cta: 'Clics de compra en videos',
  share_open: 'Menús de compartir abiertos', share_send: 'Envíos / copias de enlace', share_network: 'Envíos por red',
  game_start: 'Partidas iniciadas', game_end: 'Partidas terminadas', challenge_share: 'Retos compartidos', challenge_accept: 'Retos aceptados', game_restart: 'Reinicios desde el principio', user_register: 'Cuentas creadas', user_login: 'Inicios de sesión', user_logout: 'Cierres de sesión', play_seconds: 'Tiempo de juego',
  bot_open: 'Aperturas del asistente', bot_message: 'Mensajes al asistente', bot_suggestion: 'Sugerencias rápidas usadas', bot_seconds: 'Tiempo con el asistente', active_seconds: 'Tiempo activo en el sitio',
};
const SECONDS = new Set(['play_seconds', 'bot_seconds', 'active_seconds']);
const CHANNEL_ORDER = ['whatsapp', 'telegram', 'messenger', 'facebook', 'x', 'enlace', 'directo'];

const fmtN = (n) => Number(n || 0).toLocaleString('es-MX');
export const fmtDuration = (s) => {
  const t = Math.round(Number(s) || 0);
  if (t < 60) return `${t} s`;
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  return h > 0 ? `${h} h ${m} min` : `${m} min`;
};
const fmtVal = (name, n) => (SECONDS.has(name) ? fmtDuration(n) : fmtN(n));
const monthLabel = (m) => {
  if (!m) return '';
  const [y, mo] = m.split('-');
  const names = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  return `${names[Number(mo) - 1] || mo} ${y}`;
};

const entriesOf = (k, name) => Object.entries((k && k[name]) || {}).sort((a, b) => b[1] - a[1]);

const PERIODS = [['today', 'Hoy'], ['7d', '7 días'], ['30d', '30 días'], ['all', 'Todo el historial']];

function Card({ label, value, sub }) {
  return (
    <div className="bg-white border border-gray-200 rounded-xl p-3 shadow-sm min-w-0">
      <p className="text-[11px] font-bold uppercase tracking-wide text-gray-500 truncate">{label}</p>
      <p className="text-2xl font-black text-gray-900 mt-0.5 break-words">{value}</p>
      {sub ? <p className="text-[11px] text-gray-500 mt-0.5">{sub}</p> : null}
    </div>
  );
}

function TopList({ title, entries, unit, max = 8, empty = 'Sin datos todavía' }) {
  const list = entries.slice(0, max);
  const top = list.length ? list[0][1] : 1;
  return (
    <div className="bg-white border border-gray-200 rounded-xl p-3 shadow-sm min-w-0">
      <p className="text-sm font-black text-gray-800 mb-2">{title}</p>
      {list.length === 0 ? <p className="text-xs text-gray-400">{empty}</p> : (
        <ul className="space-y-1.5">
          {list.map(([k, n]) => (
            <li key={k} className="text-xs">
              <div className="flex justify-between gap-2"><span className="truncate font-semibold text-gray-700" title={k}>{k}</span><span className="shrink-0 font-black text-gray-900">{unit === 's' ? fmtDuration(n) : fmtN(n)}</span></div>
              <div className="h-1.5 bg-gray-100 rounded-full mt-0.5"><div className="h-1.5 rounded-full bg-purple-500" style={{ width: `${Math.max(4, (n / top) * 100)}%` }} /></div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Block({ title, children, testid }) {
  return (
    <section data-testid={testid} className="mb-6">
      <h3 className="text-lg font-black text-gray-900 mb-2">{title}</h3>
      {children}
    </section>
  );
}

export default function MetricsPanel({ http }) {
  const [period, setPeriod] = useState('7d');
  const [month, setMonth] = useState('');
  const [compare, setCompare] = useState('');
  const [data, setData] = useState(null);
  const [status, setStatus] = useState('loading');

  const load = useCallback(async () => {
    setStatus('loading');
    try {
      const params = { period };
      if (month) params.month = month;
      if (month && compare) params.compare = compare;
      const res = await http.get('/admin/metrics', { params, timeout: 30000 });
      setData(res.data);
      setStatus('ready');
    } catch (e) {
      setStatus(e && e.response && e.response.status === 404 ? 'missing' : 'error');
    }
  }, [http, period, month, compare]);
  useEffect(() => { load(); }, [load]);

  const c = useMemo(() => (data && data.summary && data.summary.c) || {}, [data]);
  const k = useMemo(() => (data && data.summary && data.summary.k) || {}, [data]);
  const entries = (name) => entriesOf(k, name);
  const n = (name) => c[name] || 0;
  const months = (data && data.months) || [];
  const monthOptions = months.map((m) => m.month).reverse();

  const channels = useMemo(() => {
    const e = Object.fromEntries(entriesOf(k, 'session_start'));
    const known = CHANNEL_ORDER.filter((x) => e[x] !== undefined).map((x) => [x, e[x]]);
    const rest = Object.entries(e).filter(([x]) => !CHANNEL_ORDER.includes(x)).sort((a, b) => b[1] - a[1]);
    return [...known, ...rest].sort((a, b) => b[1] - a[1]);
  }, [k]);

  const prefixed = (name, prefix) => entries(name).filter(([x]) => x.startsWith(prefix));
  const bankTotals = useMemo(() => {
    const acc = {};
    ['bank_copy', 'bank_go', 'bank_view'].forEach((name) => entriesOf(k, name).forEach(([x, v]) => {
      const bank = x.split(' · ')[0];
      acc[bank] = (acc[bank] || 0) + v;
    }));
    return Object.entries(acc).sort((a, b) => b[1] - a[1]);
  }, [k]);

  const rows = useMemo(() => Object.keys(LABELS).map((name) => ({ name, label: LABELS[name], total: c[name] || 0 })), [c]);
  const lastMonths = months.slice(-6);
  const cmpA = data && data.month;
  const cmpB = data && data.compare;
  const daily = (data && data.daily) || [];
  const dailyMax = Math.max(1, ...daily.map((d) => (d.c && d.c.session_start) || 0));

  const rangeText = month ? monthLabel(month) : PERIODS.find((p) => p[0] === period)[1];

  return (
    <div data-testid="metrics-panel" className="text-gray-900">
      <div className="flex flex-wrap items-end gap-3 mb-4">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Periodo">
          {PERIODS.map(([id, label]) => (
            <button key={id} type="button" data-testid={`metrics-period-${id}`} onClick={() => { setMonth(''); setCompare(''); setPeriod(id); }}
              className={`px-3 py-2 rounded-lg text-sm font-bold ${!month && period === id ? 'bg-purple-500 text-white' : 'bg-gray-200 text-gray-700'}`}>{label}</button>
          ))}
        </div>
        <label className="text-xs font-bold text-gray-600 flex flex-col gap-0.5">Mes
          <select data-testid="metrics-month" value={month} onChange={(e) => { setMonth(e.target.value); if (!e.target.value) setCompare(''); }} className="min-h-[40px] px-2 rounded-lg border border-gray-300 bg-white text-sm text-gray-800">
            <option value="">— elegir —</option>
            {monthOptions.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
          </select>
        </label>
        <label className="text-xs font-bold text-gray-600 flex flex-col gap-0.5">Comparar con
          <select data-testid="metrics-compare" value={compare} disabled={!month} onChange={(e) => setCompare(e.target.value)} className="min-h-[40px] px-2 rounded-lg border border-gray-300 bg-white text-sm text-gray-800 disabled:opacity-50">
            <option value="">— ninguno —</option>
            {monthOptions.filter((m) => m !== month).map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
          </select>
        </label>
        <button type="button" data-testid="metrics-refresh" onClick={load} className="min-h-[40px] px-3 rounded-lg bg-gray-800 text-white text-sm font-bold flex items-center gap-1.5"><RefreshCw size={16} className={status === 'loading' ? 'animate-spin' : ''} /> Actualizar</button>
      </div>

      {status === 'error' && <p role="alert" className="mb-3 p-3 rounded-lg bg-red-50 text-red-700 text-sm font-bold">No se pudieron cargar las métricas. Revisa que el backend esté desplegado con los endpoints nuevos y vuelve a intentar.</p>}
      {status === 'missing' && <p role="alert" className="mb-3 p-3 rounded-lg bg-amber-50 text-amber-800 text-sm font-bold">El backend aún no tiene /admin/metrics. Haz un nuevo despliegue en Render.</p>}
      {data && (
        <p className="text-xs text-gray-500 mb-4" data-testid="metrics-retention">
          Periodo: <b>{rangeText}</b> · Datos desde {data.first_day || '—'} · {data.days_stored} días guardados · Retención mínima {data.min_retention_days} días (nunca se borran automáticamente).
        </p>
      )}

      {data && (
        <>
          <Block title="Resumen" testid="metrics-summary">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              <Card label="Visitantes únicos" value={fmtN(n('visitors'))} sub={period === 'all' || month ? 'suma de meses (único por mes)' : 'únicos por día'} />
              <Card label="Sesiones" value={fmtN(n('session_start'))} />
              <Card label="Tiempo activo" value={fmtDuration(n('active_seconds'))} />
              <Card label="Búsquedas" value={fmtN(n('search'))} />
            </div>
            {daily.length > 1 && (
              <div className="mt-3 bg-white border border-gray-200 rounded-xl p-3" data-testid="metrics-daily">
                <p className="text-sm font-black text-gray-800 mb-2">Sesiones por día</p>
                <div className="flex items-end gap-1 h-20 overflow-x-auto">
                  {daily.map((d) => {
                    const v = (d.c && d.c.session_start) || 0;
                    return <div key={d.day} title={`${d.day}: ${v}`} className="flex-1 min-w-[6px] bg-purple-500 rounded-t" style={{ height: `${Math.max(4, (v / dailyMax) * 100)}%` }} />;
                  })}
                </div>
              </div>
            )}
          </Block>

          <Block title="Tráfico y origen" testid="metrics-traffic">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
              <TopList title="Sesiones por canal" entries={channels} />
              <TopList title="Enlaces directos abiertos" entries={entries('deep_link_open')} />
              <TopList title="Secciones visitadas" entries={entries('section_view')} />
            </div>
          </Block>

          <Block title="Cupones y promociones bancarias" testid="metrics-coupons">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mb-2">
              <Card label="Cupones copiados" value={fmtN(n('coupon_copy'))} />
              <Card label="Clics a ML (cupones)" value={fmtN(n('coupon_go'))} />
              <Card label="Promos bancarias copiadas" value={fmtN(n('bank_copy'))} />
              <Card label="Clics a ML (bancos)" value={fmtN(n('bank_go'))} />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
              <TopList title="Top cupones copiados" entries={entries('coupon_copy')} />
              <TopList title="Top promos bancarias" entries={entries('bank_copy')} />
              <TopList title="Top bancos (vistas + copias + clics)" entries={bankTotals} />
              <TopList title="Cupones más vistos" entries={entries('coupon_view')} />
              <TopList title="Reacciones a cupones" entries={entries('coupon_reaction')} />
              <TopList title="Reacciones a promos bancarias" entries={entries('bank_reaction')} />
            </div>
          </Block>

          <Block title="Productos, ofertas y terminales" testid="metrics-products">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mb-2">
              <Card label="Clics a ofertas" value={fmtN(n('product_click'))} />
              <Card label="Clics a terminales" value={fmtN(n('terminal_click'))} />
              <Card label="Detalles abiertos" value={fmtN(n('product_modal_open'))} />
              <Card label="Tarjetas vistas" value={fmtN(n('card_view'))} />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
              <TopList title="Top ofertas (clics)" entries={entries('product_click')} />
              <TopList title="Top terminales (clics)" entries={entries('terminal_click')} />
              <TopList title="Más vistos en detalle" entries={entries('product_modal_open')} />
              <TopList title="Búsquedas más frecuentes" entries={entries('search')} />
              <TopList title="Filtros más usados" entries={entries('filter_use')} />
              <TopList title="Ofertas más vistas" entries={prefixed('card_view', 'oferta')} />
            </div>
          </Block>

          <Block title="Videos" testid="metrics-videos">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mb-2">
              <Card label="Videos vistos" value={fmtN(n('video_view'))} />
              <Card label="Cambios de video" value={fmtN(n('video_change'))} />
              <Card label="Reacciones" value={fmtN(n('video_reaction'))} />
              <Card label="Clics de compra" value={fmtN(n('video_cta'))} />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
              <TopList title="Videos más vistos" entries={entries('video_view')} />
              <TopList title="Reacciones (corazón / like / dislike)" entries={entries('video_reaction')} />
              <TopList title="Videos con más clics de compra" entries={entries('video_cta')} />
            </div>
          </Block>

          <Block title="Compartidos" testid="metrics-shares">
            <div className="grid grid-cols-2 md:grid-cols-3 gap-2 mb-2">
              <Card label="Menús abiertos" value={fmtN(n('share_open'))} />
              <Card label="Envíos / copias" value={fmtN(n('share_send'))} />
              <Card label="Retos compartidos" value={fmtN(n('challenge_share'))} />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
              <TopList title="Menús abiertos por tipo" entries={entries('share_open')} />
              <TopList title="Envíos por tipo (cupón, banco, oferta, video, reto)" entries={entries('share_send')} />
              <TopList title="Envíos por red" entries={entries('share_network')} />
            </div>
          </Block>

          <Block title="Juegos y tiempo de juego" testid="metrics-games">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mb-2">
              <Card label="Partidas iniciadas" value={fmtN(n('game_start'))} />
              <Card label="Partidas terminadas" value={fmtN(n('game_end'))} />
              <Card label="Retos aceptados" value={fmtN(n('challenge_accept'))} />
              <Card label="Tiempo de juego" value={fmtDuration(n('play_seconds'))} />
              <Card label="Reinicios desde el principio" value={fmtN(n('game_restart'))} />
              <Card label="Cuentas creadas" value={fmtN(n('user_register'))} />
              <Card label="Inicios de sesión" value={fmtN(n('user_login'))} />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
              <TopList title="Partidas por juego" entries={entries('game_start')} />
              <TopList title="Tiempo por juego" entries={entries('play_seconds')} unit="s" />
              <TopList title="Retos aceptados por juego" entries={entries('challenge_accept')} />
              <TopList title="Reinicios por juego" entries={entries('game_restart')} />
            </div>
          </Block>

          <Block title="Asistente y tiempo activo" testid="metrics-bot">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mb-2">
              <Card label="Aperturas del asistente" value={fmtN(n('bot_open'))} />
              <Card label="Mensajes" value={fmtN(n('bot_message'))} />
              <Card label="Tiempo con el asistente" value={fmtDuration(n('bot_seconds'))} />
              <Card label="Tiempo activo en el sitio" value={fmtDuration(n('active_seconds'))} />
            </div>
            <TopList title="Sugerencias rápidas usadas" entries={entries('bot_suggestion')} />
          </Block>

          {cmpA && (
            <Block title={`Comparación mensual${cmpB ? `: ${monthLabel(cmpA.month)} vs ${monthLabel(cmpB.month)}` : ''}`} testid="metrics-compare-table">
              {!cmpB ? <p className="text-xs text-gray-500">Elige un mes en "Comparar con".</p> : (
                <div className="overflow-x-auto bg-white border border-gray-200 rounded-xl">
                  <table className="w-full text-xs">
                    <thead><tr className="bg-gray-100 text-left"><th className="p-2">Indicador</th><th className="p-2">{monthLabel(cmpA.month)}</th><th className="p-2">{monthLabel(cmpB.month)}</th><th className="p-2">Cambio</th></tr></thead>
                    <tbody>
                      {Object.keys(LABELS).map((name) => {
                        const a = (cmpA.c || {})[name] || 0;
                        const b = (cmpB.c || {})[name] || 0;
                        if (!a && !b) return null;
                        const delta = b ? Math.round(((a - b) / b) * 100) : null;
                        return (
                          <tr key={name} className="border-t border-gray-100">
                            <td className="p-2 font-semibold">{LABELS[name]}</td><td className="p-2">{fmtVal(name, a)}</td><td className="p-2">{fmtVal(name, b)}</td>
                            <td className={`p-2 font-black ${delta == null ? 'text-gray-400' : delta >= 0 ? 'text-green-600' : 'text-red-600'}`}>{delta == null ? '—' : `${delta > 0 ? '+' : ''}${delta}%`}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Block>
          )}

          <Block title="Todos los indicadores" testid="metrics-table">
            <div className="overflow-x-auto bg-white border border-gray-200 rounded-xl">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-gray-100 text-left">
                    <th className="p-2">Indicador</th><th className="p-2">{rangeText}</th>
                    {lastMonths.map((m) => <th key={m.month} className="p-2 whitespace-nowrap">{monthLabel(m.month)}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {[{ name: 'visitors', label: LABELS.visitors, total: c.visitors || 0 }, ...rows].map((r) => (
                    <tr key={r.name} className="border-t border-gray-100">
                      <td className="p-2 font-semibold">{r.label}</td>
                      <td className="p-2 font-black">{fmtVal(r.name, r.total)}</td>
                      {lastMonths.map((m) => <td key={m.month} className="p-2">{fmtVal(r.name, (m.c || {})[r.name] || 0)}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Block>
        </>
      )}
      {status === 'loading' && !data && <p className="text-sm text-gray-500">Cargando métricas…</p>}
    </div>
  );
}

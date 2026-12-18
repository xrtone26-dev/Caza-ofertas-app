// Pestaña "Colaboradores" del panel de administración. Solo se monta dentro de AdminDashboard (sesión admin validada en el backend).
// Alta/gestión de colaboradores (contraseña mostrada una sola vez), moderación de videos de creadores,
// estado del ciclo de 7 días (la migración requiere confirmación escrita) y métricas de Mercado Libre por etiqueta.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, Copy, Trash2, Eye, EyeOff, KeyRound, Power } from 'lucide-react';
import MlPeriodMetrics from './MlPeriodMetrics';
import { saveBlobAs, openBlobInTab, MONTHS_ES, PAYMENT_MAX_MB, PAYMENT_EXTS, fmtBytes } from './collabSession';

const fmtN = (n) => Number(n || 0).toLocaleString('es-MX');
const fmtDate = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' });
};
const errText = (e, fallback) => {
  const d = e && e.response && e.response.data && e.response.data.detail;
  if (e && e.response && e.response.status === 404) return 'El servidor aún no tiene esta función. Redespliega el backend en Render.';
  if (typeof d === 'string') return d;
  if (Array.isArray(d) && d[0] && d[0].msg) return d[0].msg;
  return fallback;
};
const RANGES = [['day', 'Hoy'], ['week', '7 días'], ['15d', '15 días'], ['month', '30 días'], ['year', 'Año (365)']];

function Block({ title, subtitle, children, testid }) {
  return (
    <section data-testid={testid} className="mb-8">
      <h3 className="text-lg font-black text-gray-900">{title}</h3>
      {subtitle ? <p className="text-xs text-gray-500 mb-2">{subtitle}</p> : <div className="mb-2" />}
      {children}
    </section>
  );
}

function Msg({ kind = 'error', children, testid }) {
  const cls = kind === 'ok' ? 'bg-green-50 border-green-300 text-green-800' : 'bg-red-50 border-red-300 text-red-700';
  return <div data-testid={testid} role={kind === 'ok' ? 'status' : 'alert'} className={`border rounded-lg px-3 py-2 text-sm font-semibold mb-2 ${cls}`}>{children}</div>;
}

// Contraseña entregada una sola vez: vive solo en estado de React, nunca se guarda ni se vuelve a pedir al servidor.
function OneTimePassword({ info, onClose }) {
  const [shown, setShown] = useState(false);
  const [copied, setCopied] = useState(false);
  if (!info) return null;
  const copy = async () => {
    try { await navigator.clipboard.writeText(info.password); setCopied(true); } catch (e) { setShown(true); }
  };
  return (
    <div data-testid="collab-onetime" className="bg-yellow-50 border-2 border-yellow-400 rounded-xl p-3 mb-3">
      <p className="text-sm font-black text-yellow-900">Contraseña de «{info.username}» (se muestra una sola vez)</p>
      <p className="text-xs text-yellow-800 mb-2">Cópiala y compártela por un canal privado. Al cerrar este aviso no se podrá volver a ver; si se pierde, restablécela.</p>
      <div className="flex flex-wrap items-center gap-2">
        <code data-testid="collab-onetime-value" className="px-2 py-1 bg-white border border-yellow-300 rounded font-mono text-sm select-all">{shown ? info.password : '•'.repeat(Math.min(info.password.length, 16))}</code>
        <button type="button" onClick={() => setShown((v) => !v)} className="px-2 py-1 rounded bg-white border border-gray-300 text-xs font-bold flex items-center gap-1">{shown ? <EyeOff size={14} /> : <Eye size={14} />}{shown ? 'Ocultar' : 'Mostrar'}</button>
        <button type="button" onClick={copy} data-testid="collab-onetime-copy" className="px-2 py-1 rounded bg-yellow-500 text-black text-xs font-bold flex items-center gap-1"><Copy size={14} />{copied ? 'Copiada' : 'Copiar'}</button>
        <button type="button" onClick={onClose} data-testid="collab-onetime-close" className="px-2 py-1 rounded bg-gray-800 text-white text-xs font-bold">Ya la guardé, cerrar</button>
      </div>
    </div>
  );
}

const readAsBase64 = (file) => new Promise((resolve, reject) => {
  const fr = new FileReader();
  fr.onload = () => { const r = String(fr.result || ''); resolve(r.includes(',') ? r.split(',')[1] : r); };
  fr.onerror = () => reject(new Error('lectura'));
  fr.readAsDataURL(file);
});
const money = (n) => (n === null || n === undefined || n === '' ? '—' : Number(n).toLocaleString('es-MX', { style: 'currency', currency: 'MXN' }));

// Detalle del colaborador: resumen del perfil + cortes de pago mensuales (PDF/Excel) que verá en "Mis pagos".
function CollaboratorDetail({ http, collab }) {
  const thisYear = new Date().getFullYear();
  const blank = useMemo(() => ({ month: new Date().getMonth() + 1, year: thisYear, amount: '', title: '', note: '' }), [thisYear]);
  const [detail, setDetail] = useState(null);
  const [payments, setPayments] = useState([]);
  const [form, setForm] = useState(blank);
  const [file, setFile] = useState(null);
  const [fileKey, setFileKey] = useState(0);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState('');
  const base = `/admin/collaborators/${collab.id}`;

  const load = useCallback(async () => {
    try {
      const res = await http.get(`${base}/detail`, { timeout: 30000 });
      setDetail((res.data && res.data.collaborator) || null);
      setPayments(Array.isArray(res.data && res.data.payments) ? res.data.payments : []);
      setError('');
    } catch (e) { setError(errText(e, 'No se pudo cargar el detalle.')); }
  }, [http, base]);
  useEffect(() => { load(); }, [load]);

  const existing = useMemo(() => payments.find((p) => p.year === Number(form.year) && p.month === Number(form.month)), [payments, form.year, form.month]);
  const pick = (patch) => {
    const next = { ...form, ...patch };
    const hit = payments.find((p) => p.year === Number(next.year) && p.month === Number(next.month));
    setForm(hit ? { ...next, amount: String(hit.amount ?? ''), title: hit.title || '', note: hit.note || '' } : { ...next, amount: '', title: '', note: '' });
    setFile(null); setFileKey((k) => k + 1); setOk(''); setError('');
  };
  const years = useMemo(() => { const y = new Set([thisYear - 2, thisYear - 1, thisYear, thisYear + 1]); payments.forEach((p) => y.add(p.year)); return [...y].sort((a, b) => b - a); }, [payments, thisYear]);

  const onFile = (e) => {
    const f = e.target.files && e.target.files[0];
    setError(''); setOk('');
    if (!f) { setFile(null); return; }
    const ext = f.name.includes('.') ? `.${f.name.split('.').pop().toLowerCase()}` : '';
    if (!PAYMENT_EXTS.includes(ext)) { setError('Formato no permitido. Sube un PDF (o .xlsx, .xlsm, .csv).'); e.target.value = ''; setFile(null); return; }
    if (f.size > PAYMENT_MAX_MB * 1048576) { setError(`El archivo supera el máximo de ${PAYMENT_MAX_MB} MB.`); e.target.value = ''; setFile(null); return; }
    setFile(f);
  };

  const save = async (ev) => {
    ev.preventDefault();
    if (busy) return;
    const amount = Number(String(form.amount).replace(/,/g, ''));
    if (String(form.amount).trim() === '' || !Number.isFinite(amount) || amount < 0) { setError('Captura el monto total del corte (número mayor o igual a 0).'); return; }
    setBusy(true); setError(''); setOk('');
    try {
      const body = { amount, title: form.title.trim(), note: form.note.trim() };
      if (file) { body.file_name = file.name; body.file_b64 = await readAsBase64(file); }
      const res = await http.put(`${base}/payments/${form.year}/${form.month}`, body, { timeout: 120000 });
      setOk(res.data && res.data.replaced ? 'Corte reemplazado.' : 'Corte guardado.');
      setFile(null); setFileKey((k) => k + 1);
      await load();
    } catch (e) { setError(errText(e, 'No se pudo guardar el corte.')); }
    setBusy(false);
  };
  const remove = async (p) => {
    setBusy(true); setError(''); setOk(''); setConfirm('');
    try { await http.delete(`${base}/payments/${p.year}/${p.month}`, { timeout: 30000 }); setOk('Corte eliminado.'); await load(); } catch (e) { setError(errText(e, 'No se pudo eliminar el corte.')); }
    setBusy(false);
  };
  const fetchFile = async (p) => (await http.get(`${base}/payments/${p.year}/${p.month}/file`, { responseType: 'blob', timeout: 60000 })).data;
  const download = async (p) => { setError(''); try { saveBlobAs(await fetchFile(p), p.file_name); } catch (e) { setError(errText(e, 'No se pudo descargar.')); } };
  const view = async (p) => {
    setError('');
    const w = window.open('about:blank', '_blank');
    try { openBlobInTab(await fetchFile(p), w); } catch (e) { if (w) w.close(); setError(errText(e, 'No se pudo abrir.')); }
  };

  const inp = 'w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white';
  const counts = (detail && detail.counts) || {};
  return (
    <div data-testid="collab-detail" className="mt-3 pt-3 border-t border-gray-200">
      {error && <Msg testid="detail-error">{error}</Msg>}
      {ok && <Msg kind="ok" testid="detail-ok">{ok}</Msg>}
      {detail ? (
        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs mb-4" data-testid="detail-profile">
          {[['Usuario', `@${detail.username}`], ['Etiqueta', detail.tracking_tag], ['Estado', detail.active ? 'Activo' : 'Desactivado'], ['Creado', fmtDate(detail.created_at)], ['Último acceso', fmtDate(detail.last_login)],
            ['Productos', fmtN(counts.products)], ['Ofertas', fmtN(counts.offers)], ['Videos', fmtN(counts.videos)]].map(([k, v]) => (
            <div key={k} className="bg-gray-50 border border-gray-200 rounded-lg p-2 min-w-0"><dt className="font-bold uppercase text-gray-500 text-[10px]">{k}</dt><dd className="font-black text-gray-900 break-words">{v}</dd></div>
          ))}
        </dl>
      ) : null}

      <MlPeriodMetrics http={http} path={`${base}/ml-metrics`} testid="collab-mlp" />

      <h4 className="text-sm font-black text-gray-900">Pagos mensuales</h4>
      <p className="text-xs text-gray-500 mb-2">El colaborador ve el nombre del documento, el monto y el archivo en su sección «Mis pagos». Un corte por mes y año: guardar de nuevo lo reemplaza sin tocar otros meses.</p>
      <form onSubmit={save} data-testid="pay-form" className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-gray-50 border border-gray-200 rounded-xl p-3 mb-3">
        <label className="text-xs font-bold text-gray-600">Mes
          <select data-testid="pay-month" className={inp} value={form.month} onChange={(e) => pick({ month: Number(e.target.value) })}>
            {MONTHS_ES.map((m, i) => <option key={m} value={i + 1}>{m.charAt(0).toUpperCase() + m.slice(1)}</option>)}
          </select>
        </label>
        <label className="text-xs font-bold text-gray-600">Año
          <select data-testid="pay-year" className={inp} value={form.year} onChange={(e) => pick({ year: Number(e.target.value) })}>
            {years.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </label>
        <label className="text-xs font-bold text-gray-600">Monto total del corte (MXN)
          <input data-testid="pay-amount" className={inp} inputMode="decimal" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="12500.00" />
        </label>
        <label className="text-xs font-bold text-gray-600">Nombre del documento (lo verá el colaborador)
          <input data-testid="pay-title" className={inp} value={form.title} maxLength={80} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder={`Corte de ${MONTHS_ES[form.month - 1]} ${form.year}`} />
        </label>
        <label className="sm:col-span-2 text-xs font-bold text-gray-600">Nota (opcional)
          <textarea data-testid="pay-note" className={inp} rows={2} maxLength={500} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
        </label>
        <label className="sm:col-span-2 text-xs font-bold text-gray-600">Archivo: PDF (o .xlsx, .xlsm, .csv), máx. {PAYMENT_MAX_MB} MB
          <input key={fileKey} data-testid="pay-file" type="file" accept=".pdf,.xlsx,.xlsm,.csv,application/pdf" className={inp} onChange={onFile} />
          {existing && existing.has_file ? <span className="block font-normal text-[11px] text-gray-500 mt-0.5">Archivo actual: {existing.file_name}. Si no subes otro, se conserva.</span> : null}
        </label>
        <div className="sm:col-span-2 flex items-center gap-2">
          <button type="submit" disabled={busy} data-testid="pay-save" className="px-4 py-2 rounded-lg bg-purple-600 text-white font-bold text-sm disabled:opacity-50">{existing ? 'Reemplazar corte' : 'Guardar corte'}</button>
          {existing ? <span className="text-xs text-yellow-700 font-semibold" data-testid="pay-existing">Ya existe un corte de este mes: guardar lo reemplaza.</span> : null}
        </div>
      </form>

      {payments.length === 0 ? <p className="text-sm text-gray-500" data-testid="pay-list-empty">Aún no hay cortes de pago.</p> : (
        <ul className="space-y-2" data-testid="pay-list">
          {payments.map((p) => (
            <li key={`${p.year}-${p.month}`} data-testid="pay-item" className="bg-white border border-gray-200 rounded-xl p-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-bold text-sm text-gray-900 truncate">{p.title} <span className="font-normal text-gray-500">· <span className="capitalize">{p.month_name}</span> {p.year}</span></p>
                <p className="text-xs text-gray-600">{money(p.amount)}{p.has_file ? ` · ${p.file_name} (${fmtBytes(p.file_size)})` : ' · sin archivo'}</p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {p.has_file && p.file_type === 'application/pdf' ? <button type="button" onClick={() => view(p)} data-testid="pay-view" className="px-2 py-1 rounded bg-gray-100 border border-gray-300 text-xs font-bold">Ver</button> : null}
                {p.has_file ? <button type="button" onClick={() => download(p)} data-testid="pay-download" className="px-2 py-1 rounded bg-gray-100 border border-gray-300 text-xs font-bold">Descargar</button> : null}
                <button type="button" onClick={() => pick({ month: p.month, year: p.year })} data-testid="pay-edit" className="px-2 py-1 rounded bg-gray-100 border border-gray-300 text-xs font-bold">Editar</button>
                {confirm === `${p.year}-${p.month}` ? (
                  <>
                    <button type="button" disabled={busy} onClick={() => remove(p)} data-testid="pay-del-yes" className="px-2 py-1 rounded bg-red-600 text-white text-xs font-bold">Confirmar eliminar</button>
                    <button type="button" onClick={() => setConfirm('')} className="px-2 py-1 rounded bg-gray-200 text-xs font-bold">No</button>
                  </>
                ) : <button type="button" onClick={() => setConfirm(`${p.year}-${p.month}`)} data-testid="pay-del" className="px-2 py-1 rounded bg-red-50 border border-red-300 text-red-700 text-xs font-bold">Eliminar</button>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function CollaboratorsBlock({ http, onSecret }) {
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ username: '', display_name: '', tracking_tag: '', password: '' });
  const [editId, setEditId] = useState('');
  const [edit, setEdit] = useState({ display_name: '', tracking_tag: '' });
  const [confirm, setConfirm] = useState(''); // "tipo:id" de la acción destructiva pendiente
  const [openId, setOpenId] = useState(''); // colaborador con el detalle abierto

  const load = useCallback(async () => {
    try {
      const res = await http.get('/admin/collaborators', { timeout: 30000 });
      setList(Array.isArray(res.data && res.data.collaborators) ? res.data.collaborators : []);
      setError('');
    } catch (e) { setList([]); setError(errText(e, 'No se pudo cargar la lista de colaboradores.')); }
  }, [http]);
  useEffect(() => { load(); }, [load]);

  const create = async (ev) => {
    ev.preventDefault();
    if (busy) return;
    setBusy(true); setError(''); setOk('');
    try {
      const body = { username: form.username.trim(), display_name: form.display_name.trim(), tracking_tag: form.tracking_tag.trim() };
      if (form.password) body.password = form.password;
      const res = await http.post('/admin/collaborators', body, { timeout: 30000 });
      const c = res.data && res.data.collaborator;
      onSecret({ username: c ? c.username : body.username, password: (res.data && res.data.generated_password) || form.password });
      setForm({ username: '', display_name: '', tracking_tag: '', password: '' });
      setOk(`Colaborador «${c ? c.display_name : body.display_name}» creado.`);
      await load();
    } catch (e) { setError(errText(e, 'No se pudo crear el colaborador.')); }
    setBusy(false);
  };

  const patch = async (c, body, okMsg, secret) => {
    if (busy) return;
    setBusy(true); setError(''); setOk('');
    try {
      const res = await http.patch(`/admin/collaborators/${c.id}`, body, { timeout: 30000 });
      if (secret && res.data && res.data.generated_password) onSecret({ username: c.username, password: res.data.generated_password });
      setOk(okMsg);
      setEditId('');
      await load();
    } catch (e) { setError(errText(e, 'No se pudo actualizar.')); }
    setBusy(false);
  };

  const remove = async (c) => {
    if (busy) return;
    setBusy(true); setError(''); setOk(''); setConfirm('');
    try {
      await http.delete(`/admin/collaborators/${c.id}`, { timeout: 30000 });
      setOk(`Colaborador «${c.display_name}» eliminado. Sus comprobantes de pago se borraron; sus productos, ofertas y videos se conservan hasta que venzan o los modere el admin.`);
      await load();
    } catch (e) { setError(errText(e, 'No se pudo eliminar.')); }
    setBusy(false);
  };

  const inp = 'w-full px-3 py-2 border border-gray-300 rounded-lg text-sm';
  return (
    <Block title="Colaboradores" subtitle="Sin registro público: solo el admin crea cuentas. Cada colaborador tiene una etiqueta de seguimiento única." testid="collab-block">
      {error && <Msg testid="collab-error">{error}</Msg>}
      {ok && <Msg kind="ok" testid="collab-ok">{ok}</Msg>}
      <form onSubmit={create} data-testid="collab-form" className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-gray-50 border border-gray-200 rounded-xl p-3 mb-3">
        <label className="text-xs font-bold text-gray-600">Usuario
          <input data-testid="collab-f-username" className={inp} value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} placeholder="ana.lopez" autoComplete="off" required />
        </label>
        <label className="text-xs font-bold text-gray-600">Nombre visible
          <input data-testid="collab-f-name" className={inp} value={form.display_name} onChange={(e) => setForm({ ...form, display_name: e.target.value })} placeholder="Ana" required />
        </label>
        <label className="text-xs font-bold text-gray-600">Etiqueta de seguimiento (tracking_tag)
          <input data-testid="collab-f-tag" className={inp} value={form.tracking_tag} onChange={(e) => setForm({ ...form, tracking_tag: e.target.value })} placeholder="ana_ml" autoComplete="off" required />
        </label>
        <label className="text-xs font-bold text-gray-600">Contraseña (vacía = se genera una segura)
          <input data-testid="collab-f-pass" type="password" className={inp} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="mínimo 10 caracteres" autoComplete="new-password" />
        </label>
        <div className="sm:col-span-2"><button type="submit" disabled={busy} data-testid="collab-create" className="px-4 py-2 rounded-lg bg-purple-600 text-white font-bold text-sm disabled:opacity-50">Crear colaborador</button></div>
      </form>

      {list === null ? <p className="text-sm text-gray-500">Cargando…</p> : list.length === 0 ? <p className="text-sm text-gray-500" data-testid="collab-empty">Todavía no hay colaboradores.</p> : (
        <ul className="space-y-2" data-testid="collab-list">
          {list.map((c) => (
            <li key={c.id} data-testid="collab-row" className="bg-white border border-gray-200 rounded-xl p-3">
              {editId === c.id ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input data-testid="collab-e-name" className={inp} value={edit.display_name} onChange={(e) => setEdit({ ...edit, display_name: e.target.value })} aria-label="Nombre visible" />
                  <input data-testid="collab-e-tag" className={inp} value={edit.tracking_tag} onChange={(e) => setEdit({ ...edit, tracking_tag: e.target.value })} aria-label="Etiqueta de seguimiento" />
                  <div className="sm:col-span-2 flex gap-2">
                    <button type="button" disabled={busy} data-testid="collab-e-save" onClick={() => patch(c, { display_name: edit.display_name.trim(), tracking_tag: edit.tracking_tag.trim() }, 'Cambios guardados.')} className="px-3 py-1.5 rounded-lg bg-green-600 text-white text-xs font-bold">Guardar</button>
                    <button type="button" onClick={() => setEditId('')} className="px-3 py-1.5 rounded-lg bg-gray-200 text-xs font-bold">Cancelar</button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-black text-gray-900 truncate">{c.display_name} <span className={`ml-1 text-[11px] px-1.5 py-0.5 rounded-full font-bold ${c.active ? 'bg-green-100 text-green-700' : 'bg-gray-200 text-gray-600'}`}>{c.active ? 'Activo' : 'Desactivado'}</span></p>
                    <p className="text-xs text-gray-600 break-all">@{c.username} · etiqueta <b>{c.tracking_tag}</b> · último acceso {fmtDate(c.last_login)}</p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button type="button" onClick={() => setOpenId(openId === c.id ? '' : c.id)} aria-expanded={openId === c.id} data-testid="collab-detail-toggle" className="px-2 py-1 rounded bg-indigo-50 border border-indigo-300 text-indigo-800 text-xs font-bold">{openId === c.id ? 'Cerrar detalle' : 'Detalle y pagos'}</button>
                    <button type="button" onClick={() => { setEditId(c.id); setEdit({ display_name: c.display_name || '', tracking_tag: c.tracking_tag || '' }); }} data-testid="collab-edit" className="px-2 py-1 rounded bg-gray-100 border border-gray-300 text-xs font-bold">Editar</button>
                    <button type="button" disabled={busy} onClick={() => patch(c, { active: !c.active }, c.active ? 'Colaborador desactivado: sus sesiones se cerraron.' : 'Colaborador activado.')} data-testid="collab-toggle" className="px-2 py-1 rounded bg-gray-100 border border-gray-300 text-xs font-bold flex items-center gap-1"><Power size={12} />{c.active ? 'Desactivar' : 'Activar'}</button>
                    {confirm === `reset:${c.id}` ? (
                      <>
                        <button type="button" disabled={busy} onClick={() => { setConfirm(''); patch(c, { reset_password: true }, 'Contraseña restablecida: sus sesiones se cerraron.', true); }} data-testid="collab-reset-yes" className="px-2 py-1 rounded bg-yellow-500 text-xs font-bold">Confirmar restablecer</button>
                        <button type="button" onClick={() => setConfirm('')} className="px-2 py-1 rounded bg-gray-200 text-xs font-bold">No</button>
                      </>
                    ) : <button type="button" onClick={() => setConfirm(`reset:${c.id}`)} data-testid="collab-reset" className="px-2 py-1 rounded bg-gray-100 border border-gray-300 text-xs font-bold flex items-center gap-1"><KeyRound size={12} />Restablecer contraseña</button>}
                    {confirm === `del:${c.id}` ? (
                      <>
                        <span className="text-[11px] font-semibold text-red-700 self-center" data-testid="collab-del-warn">También se borran sus comprobantes de pago.</span>
                        <button type="button" disabled={busy} onClick={() => remove(c)} data-testid="collab-del-yes" className="px-2 py-1 rounded bg-red-600 text-white text-xs font-bold">Confirmar eliminar</button>
                        <button type="button" onClick={() => setConfirm('')} className="px-2 py-1 rounded bg-gray-200 text-xs font-bold">No</button>
                      </>
                    ) : <button type="button" onClick={() => setConfirm(`del:${c.id}`)} data-testid="collab-del" className="px-2 py-1 rounded bg-red-50 border border-red-300 text-red-700 text-xs font-bold flex items-center gap-1"><Trash2 size={12} />Eliminar</button>}
                  </div>
                </div>
              )}
              {openId === c.id ? <CollaboratorDetail http={http} collab={c} /> : null}
            </li>
          ))}
        </ul>
      )}
    </Block>
  );
}

function VideosBlock({ http }) {
  const [videos, setVideos] = useState(null);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [confirm, setConfirm] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await http.get('/admin/videos', { timeout: 30000 });
      setVideos(Array.isArray(res.data && res.data.videos) ? res.data.videos : []);
      setError('');
    } catch (e) { setVideos([]); setError(errText(e, 'No se pudieron cargar los videos.')); }
  }, [http]);
  useEffect(() => { load(); }, [load]);

  const toggle = async (v) => {
    setBusyId(v.id); setError('');
    try { await http.patch(`/admin/videos/${v.id}`, { active: !v.active }, { timeout: 30000 }); await load(); } catch (e) { setError(errText(e, 'No se pudo actualizar el video.')); }
    setBusyId('');
  };
  const remove = async (v) => {
    setBusyId(v.id); setError(''); setConfirm('');
    try { await http.delete(`/admin/videos/${v.id}`, { timeout: 30000 }); await load(); } catch (e) { setError(errText(e, 'No se pudo eliminar el video.')); }
    setBusyId('');
  };

  return (
    <Block title="Videos de creadores (moderación)" subtitle="Los videos no vencen a los 7 días. Ocultar los quita del sitio sin borrarlos; eliminar es definitivo. Los videos locales del admin no aparecen aquí." testid="collab-videos">
      {error && <Msg testid="collab-videos-error">{error}</Msg>}
      {videos === null ? <p className="text-sm text-gray-500">Cargando…</p> : videos.length === 0 ? <p className="text-sm text-gray-500" data-testid="collab-videos-empty">Aún no hay videos de creadores en el servidor.</p> : (
        <ul className="space-y-2">
          {videos.map((v) => (
            <li key={v.id} data-testid="collab-video-row" className="bg-white border border-gray-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-bold text-gray-900 truncate">{v.title} <span className={`ml-1 text-[11px] px-1.5 py-0.5 rounded-full font-bold ${v.active ? 'bg-green-100 text-green-700' : 'bg-gray-200 text-gray-600'}`}>{v.active ? 'Visible' : 'Oculto'}</span></p>
                <p className="text-xs text-gray-600 break-all">{v.author}{v.tracking_tag ? ` · etiqueta ${v.tracking_tag}` : ''} · <a className="underline" href={v.url} target="_blank" rel="noopener noreferrer">abrir video</a></p>
              </div>
              <div className="flex gap-1.5">
                <button type="button" disabled={busyId === v.id} onClick={() => toggle(v)} data-testid="collab-video-toggle" className="px-2 py-1 rounded bg-gray-100 border border-gray-300 text-xs font-bold">{v.active ? 'Ocultar' : 'Mostrar'}</button>
                {confirm === v.id ? (
                  <>
                    <button type="button" disabled={busyId === v.id} onClick={() => remove(v)} data-testid="collab-video-del-yes" className="px-2 py-1 rounded bg-red-600 text-white text-xs font-bold">Confirmar eliminar</button>
                    <button type="button" onClick={() => setConfirm('')} className="px-2 py-1 rounded bg-gray-200 text-xs font-bold">No</button>
                  </>
                ) : <button type="button" onClick={() => setConfirm(v.id)} data-testid="collab-video-del" className="px-2 py-1 rounded bg-red-50 border border-red-300 text-red-700 text-xs font-bold">Eliminar</button>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Block>
  );
}

const CONFIRM_WORD = 'MIGRAR';

function LifecycleBlock({ http }) {
  const [st, setSt] = useState(null);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { const res = await http.get('/admin/lifecycle/status', { timeout: 30000 }); setSt(res.data || {}); setError(''); } catch (e) { setSt({}); setError(errText(e, 'No se pudo leer el estado del ciclo.')); }
  }, [http]);
  useEffect(() => { load(); }, [load]);

  const migrate = async () => {
    if (busy || typed.trim().toUpperCase() !== CONFIRM_WORD) return;
    setBusy(true); setError(''); setOk('');
    try {
      const res = await http.post('/admin/lifecycle/migrate', { confirm: true }, { timeout: 120000 });
      const b = (res.data && res.data.backups) || [];
      setOk(`Migración ejecutada.${b.length ? ` Respaldos: ${b.map((x) => `${x.collection} (${x.documents})`).join(', ')}.` : ''}`);
      setOpen(false); setTyped('');
      await load();
    } catch (e) { setError(errText(e, 'No se pudo ejecutar la migración.')); }
    setBusy(false);
  };

  const migrated = !!(st && st.migrated);
  return (
    <Block title="Ciclo de 7 días" subtitle="Productos y ofertas (descuento/oferta) vencen a los 7 días sin renovación; exclusivos, cupones y bancarios no vencen." testid="collab-lifecycle">
      {error && <Msg testid="collab-lifecycle-error">{error}</Msg>}
      {ok && <Msg kind="ok" testid="collab-lifecycle-ok">{ok}</Msg>}
      {st === null ? <p className="text-sm text-gray-500">Cargando…</p> : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
            {[
              ['Estado', migrated ? 'Activo (7 días)' : 'Pendiente (30 días)'],
              ['Productos', fmtN(st.products_total)],
              ['Exentos (exclusivos)', fmtN(st.products_exclusive_exempt)],
              ['Con fecha de vencimiento', fmtN(st.products_with_purge_at)],
              ['Más viejos que el ciclo', fmtN(st.products_older_than_cycle)],
              ['Ofertas del ciclo', fmtN(st.offers_type_oferta)],
              ['Duración', `${st.lifetime_days ?? 7} días`],
              ['Gracia al migrar', `${st.grace_hours ?? 24} h`],
            ].map(([k, v]) => (
              <div key={k} className="bg-white border border-gray-200 rounded-xl p-2 min-w-0">
                <p className="text-[11px] font-bold uppercase text-gray-500 truncate">{k}</p>
                <p className="text-base font-black text-gray-900 break-words" data-testid={`lc-${k}`}>{v}</p>
              </div>
            ))}
          </div>
          {migrated ? <p className="text-sm font-semibold text-green-700" data-testid="lc-done">La migración ya se ejecutó{st.migrated_at ? ` (${fmtDate(st.migrated_at)})` : ''}.</p> : !open ? (
            <button type="button" onClick={() => setOpen(true)} data-testid="lc-open" className="px-4 py-2 rounded-lg bg-red-600 text-white font-bold text-sm">Migrar al ciclo de 7 días…</button>
          ) : (
            <div data-testid="lc-confirm" className="border-2 border-red-400 bg-red-50 rounded-xl p-3">
              <p className="text-sm font-black text-red-800">Esta acción cambia el vencimiento de productos y ofertas</p>
              <ul className="text-xs text-red-800 list-disc ml-5 my-1">
                <li>Primero se crea un respaldo completo de productos y ofertas.</li>
                <li>Los {fmtN(st.products_older_than_cycle)} productos con más de {st.lifetime_days ?? 7} días reciben {st.grace_hours ?? 24} h de gracia y luego se borran.</li>
                <li>Se elimina el vencimiento anterior de 30 días y no se puede ejecutar dos veces.</li>
              </ul>
              <label className="text-xs font-bold text-red-900">Escribe {CONFIRM_WORD} para habilitar el botón
                <input data-testid="lc-typed" value={typed} onChange={(e) => setTyped(e.target.value)} className="block mt-1 px-3 py-2 border border-red-300 rounded-lg text-sm w-48" autoComplete="off" />
              </label>
              <div className="flex gap-2 mt-2">
                <button type="button" onClick={migrate} disabled={busy || typed.trim().toUpperCase() !== CONFIRM_WORD} data-testid="lc-run" className="px-4 py-2 rounded-lg bg-red-600 text-white font-bold text-sm disabled:opacity-40">{busy ? 'Migrando…' : 'Ejecutar migración'}</button>
                <button type="button" onClick={() => { setOpen(false); setTyped(''); }} data-testid="lc-cancel" className="px-4 py-2 rounded-lg bg-gray-200 font-bold text-sm">Cancelar</button>
              </div>
            </div>
          )}
        </>
      )}
    </Block>
  );
}

function MlMetricsBlock({ http }) {
  const [tags, setTags] = useState(null);
  const [own, setOwn] = useState('');
  const [ownDraft, setOwnDraft] = useState('');
  const [tag, setTag] = useState('');
  const [range, setRange] = useState('week');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [loading, setLoading] = useState(false);

  const loadTags = useCallback(async () => {
    try {
      const res = await http.get('/admin/ml-metrics/tags', { timeout: 30000 });
      const t = (res.data && res.data.tags) || [];
      const a = (res.data && res.data.admin_tag) || '';
      setTags(t); setOwn(a); setOwnDraft(a); setTag((cur) => cur || a);
      setError('');
    } catch (e) { setTags([]); setError(errText(e, 'No se pudieron cargar las etiquetas.')); }
  }, [http]);
  useEffect(() => { loadTags(); }, [loadTags]);

  const loadData = useCallback(async () => {
    if (!tag) { setData(null); return; }
    setLoading(true);
    try {
      const res = await http.get('/admin/ml-metrics', { params: { tag, range }, timeout: 30000 });
      setData(res.data); setError('');
    } catch (e) { setData(null); setError(errText(e, 'No se pudieron cargar las métricas.')); }
    setLoading(false);
  }, [http, tag, range]);
  useEffect(() => { loadData(); }, [loadData]);

  const saveOwn = async () => {
    setError(''); setOk('');
    try {
      const res = await http.put('/admin/ml-tag', { tag: ownDraft.trim() }, { timeout: 30000 });
      const t = (res.data && res.data.tag) || '';
      setOwn(t); setTag(t); setOk(t ? `Tu etiqueta quedó como «${t}».` : 'Etiqueta propia eliminada.');
      await loadTags();
    } catch (e) { setError(errText(e, 'No se pudo guardar tu etiqueta.')); }
  };

  const totals = (data && data.totals) || {};
  const days = (data && data.days) || [];
  const owners = useMemo(() => ({ admin: 'Admin', collaborator: 'Colaborador', unassigned: 'Sin asignar' }), []);
  const inp = 'px-3 py-2 border border-gray-300 rounded-lg text-sm';
  return (
    <Block title="Métricas de Mercado Libre por etiqueta" subtitle="Datos diarios que envía el bot (corte de las 8:00 p.m.). Historial de 365 días." testid="collab-ml">
      {error && <Msg testid="collab-ml-error">{error}</Msg>}
      {ok && <Msg kind="ok" testid="collab-ml-ok">{ok}</Msg>}
      <div className="flex flex-wrap items-end gap-2 mb-3">
        <label className="text-xs font-bold text-gray-600">Mi etiqueta de seguimiento
          <input data-testid="ml-own" className={`block mt-1 ${inp}`} value={ownDraft} onChange={(e) => setOwnDraft(e.target.value)} placeholder="capibara_ml" autoComplete="off" />
        </label>
        <button type="button" onClick={saveOwn} data-testid="ml-own-save" className="px-3 py-2 rounded-lg bg-purple-600 text-white text-sm font-bold">Guardar</button>
        <label className="text-xs font-bold text-gray-600">Ver etiqueta
          <select data-testid="ml-tag" className={`block mt-1 ${inp}`} value={tag} onChange={(e) => setTag(e.target.value)}>
            {!tag && <option value="">— elige —</option>}
            {(tags || []).map((t) => <option key={t.tag} value={t.tag}>{t.tag} · {owners[t.owner] || t.owner}{t.display_name && t.owner === 'collaborator' ? ` (${t.display_name})` : ''}</option>)}
          </select>
        </label>
        <div className="flex gap-1" role="group" aria-label="Rango">
          {RANGES.map(([id, label]) => (
            <button key={id} type="button" onClick={() => setRange(id)} data-testid={`ml-range-${id}`} className={`px-2.5 py-2 rounded-lg text-xs font-bold ${range === id ? 'bg-green-600 text-white' : 'bg-gray-200 text-gray-700'}`}>{label}</button>
          ))}
        </div>
        <button type="button" onClick={() => { loadTags(); loadData(); }} aria-label="Actualizar" className="p-2 rounded-lg bg-gray-100 border border-gray-300"><RefreshCw size={16} /></button>
      </div>
      {!tag ? <p className="text-sm text-gray-500" data-testid="ml-need-tag">Define tu etiqueta (o elige una) para ver sus métricas.{own ? '' : ' Aún no configuraste la tuya.'}</p> : loading && !data ? <p className="text-sm text-gray-500">Cargando…</p> : data ? (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3" data-testid="ml-totals">
            {[['Clics', fmtN(totals.clics)], ['Unidades vendidas', fmtN(totals.unidades_vendidas)], ['Tasa de conversión', `${Number(totals.tasa_conversion || 0).toLocaleString('es-MX', { maximumFractionDigits: 2 })} %`], ['Aumento estimado (prom.)', Number(totals.aumento_estimado || 0).toLocaleString('es-MX', { maximumFractionDigits: 2 })]].map(([k, v]) => (
              <div key={k} className="bg-white border border-gray-200 rounded-xl p-2 min-w-0">
                <p className="text-[11px] font-bold uppercase text-gray-500 truncate">{k}</p>
                <p className="text-xl font-black text-gray-900 break-words">{v}</p>
              </div>
            ))}
          </div>
          {days.length === 0 ? <p className="text-sm text-gray-500" data-testid="ml-empty">Sin datos en este rango para «{tag}». Última actualización: {fmtDate(data.last_update)}.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs bg-white border border-gray-200 rounded-xl" data-testid="ml-table">
                <thead><tr className="text-left text-gray-500"><th className="p-2">Fecha</th><th className="p-2 text-right">Clics</th><th className="p-2 text-right">Unidades</th><th className="p-2 text-right">Conversión</th><th className="p-2 text-right">Aumento est.</th></tr></thead>
                <tbody>{[...days].reverse().map((d) => (
                  <tr key={d.fecha} className="border-t border-gray-100"><td className="p-2 font-semibold">{d.fecha}</td><td className="p-2 text-right">{fmtN(d.clics)}</td><td className="p-2 text-right">{fmtN(d.unidades_vendidas)}</td><td className="p-2 text-right">{Number(d.tasa_conversion || 0).toLocaleString('es-MX', { maximumFractionDigits: 2 })} %</td><td className="p-2 text-right">{Number(d.aumento_estimado || 0).toLocaleString('es-MX', { maximumFractionDigits: 2 })}</td></tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </>
      ) : null}
    </Block>
  );
}

export default function CollaboratorsAdmin({ http }) {
  const [secret, setSecret] = useState(null);
  return (
    <div data-testid="collab-admin">
      <OneTimePassword key={secret ? `${secret.username}:${secret.password}` : 'none'} info={secret} onClose={() => setSecret(null)} />
      <CollaboratorsBlock http={http} onSecret={setSecret} />
      <MlMetricsBlock http={http} />
      <VideosBlock http={http} />
      <LifecycleBlock http={http} />
    </div>
  );
}

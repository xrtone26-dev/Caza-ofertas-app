// Histórico de métricas de Mercado Libre por Día / Semana (lunes a domingo) / Mes / Año.
// Se usa tanto en el admin (Detalle y pagos de un colaborador) como en el portal del colaborador.
// El backend decide la etiqueta (la del colaborador o la del token): aquí nunca se envía ni se elige una.
import React, { useEffect, useState } from 'react';
import { MONTHS_ES } from './collabSession';

const GRANS = [['day', 'Día'], ['week', 'Semana'], ['month', 'Mes'], ['year', 'Año']];
const fmtN = (n) => Number(n || 0).toLocaleString('es-MX');
const fmtPct = (n) => `${Number(n || 0).toLocaleString('es-MX', { maximumFractionDigits: 2 })}%`;
const fmtMxn = (n) => Number(n || 0).toLocaleString('es-MX', { style: 'currency', currency: 'MXN' });
const errText = (e, fallback) => {
  const d = e && e.response && e.response.data && e.response.data.detail;
  if (e && e.response && e.response.status === 404) return 'El servidor aún no tiene esta función. Redespliega el backend en Render.';
  return typeof d === 'string' ? d : fallback;
};
const label = (b, gran) => {
  if (gran === 'week') return `${b.desde} a ${b.hasta}`;
  if (gran === 'month') {
    const [y, m] = String(b.periodo).split('-');
    const name = MONTHS_ES[Number(m) - 1] || m;
    return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${y}`;
  }
  return b.periodo;
};

export default function MlPeriodMetrics({ http, path, testid = 'ml-period', title = 'Métricas de Mercado Libre por periodo' }) {
  const [gran, setGran] = useState('day');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    setError('');
    http.get(path, { params: { granularity: gran }, timeout: 30000 })
      .then((res) => { if (alive) setData(res.data || {}); })
      .catch((e) => { if (alive) { setData(null); setError(errText(e, 'No se pudieron cargar las métricas por periodo.')); } });
    return () => { alive = false; };
  }, [http, path, gran]);
  const totals = (data && data.totals) || {};
  const buckets = (data && Array.isArray(data.buckets)) ? data.buckets : [];
  return (
    <section data-testid={testid} className="mb-4">
      <h4 className="text-sm font-black text-gray-900">{title}</h4>
      <p className="text-xs text-gray-500 mb-2">Solo datos de {data && data.etiqueta_seguimiento ? <b>{data.etiqueta_seguimiento}</b> : 'esta etiqueta'}. La semana va de lunes a domingo; el aumento estimado se suma en cada periodo y la conversión se recalcula (unidades ÷ clics).</p>
      <div className="flex flex-wrap gap-1 mb-2" role="group" aria-label="Periodo">
        {GRANS.map(([id, text]) => (
          <button key={id} type="button" onClick={() => setGran(id)} data-testid={`${testid}-gran-${id}`} aria-pressed={gran === id} className={`px-2.5 py-1.5 rounded-lg text-xs font-bold ${gran === id ? 'bg-green-600 text-white' : 'bg-gray-200 text-gray-700'}`}>{text}</button>
        ))}
      </div>
      {error && <p role="alert" data-testid={`${testid}-error`} className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg p-2 mb-2">{error}</p>}
      {data ? (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-2" data-testid={`${testid}-totals`}>
            {[['Clics', fmtN(totals.clics)], ['Unidades vendidas', fmtN(totals.unidades_vendidas)], ['Conversión', fmtPct(totals.tasa_conversion)], ['Aumento estimado', fmtMxn(totals.aumento_estimado)]].map(([k, v]) => (
              <div key={k} className="bg-white border border-gray-200 rounded-xl p-2.5 min-w-0">
                <p className="text-[11px] font-bold uppercase text-gray-500 truncate">{k}</p>
                <p className="text-lg font-black text-gray-900 break-words">{v}</p>
              </div>
            ))}
          </div>
          <p className="text-[11px] text-gray-500 mb-2">Total del {data.from} al {data.to}.</p>
          {buckets.length === 0 ? <p className="text-sm text-gray-500" data-testid={`${testid}-empty`}>Todavía no hay datos en este periodo.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs bg-white border border-gray-200 rounded-xl" data-testid={`${testid}-table`}>
                <thead><tr className="text-left text-gray-500"><th className="p-2">Periodo</th><th className="p-2 text-right">Clics</th><th className="p-2 text-right">Unidades</th><th className="p-2 text-right">Conversión</th><th className="p-2 text-right">Aumento est.</th></tr></thead>
                <tbody>{[...buckets].reverse().map((b) => (
                  <tr key={b.periodo} data-testid={`${testid}-row`} className="border-t border-gray-100"><td className="p-2 font-semibold whitespace-nowrap">{label(b, data.granularity || gran)}</td><td className="p-2 text-right">{fmtN(b.clics)}</td><td className="p-2 text-right">{fmtN(b.unidades_vendidas)}</td><td className="p-2 text-right">{fmtPct(b.tasa_conversion)}</td><td className="p-2 text-right">{fmtMxn(b.aumento_estimado)}</td></tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </>
      ) : !error ? <p className="text-sm text-gray-500">Cargando…</p> : null}
    </section>
  );
}

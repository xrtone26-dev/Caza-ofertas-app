// src/components/bankCatalog.js
// Catálogo de bancos para promociones bancarias: id, nombre, color de marca y logo.
// Los logos son insignias SVG embebidas (data URI): cargan siempre, sin depender de servidores externos.
// Si algún día quieres usar el logo oficial, pon su URL en `logoUrl`; si esa imagen falla, <BankLogo> usa la insignia.

const badge = (label, bg, fg = '#fff', size = 30) =>
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="80" viewBox="0 0 200 80"><rect width="200" height="80" rx="12" fill="${bg}"/><text x="100" y="41" dominant-baseline="middle" text-anchor="middle" fill="${fg}" font-family="Arial,Helvetica,sans-serif" font-weight="800" font-size="${size}">${label}</text></svg>`
  )}`;

export const BANKS = [
  { id: 'bbva', name: 'BBVA', color: '#004481', keys: ['bbva'], logo: badge('BBVA', '#004481', '#fff', 34) },
  { id: 'santander', name: 'Santander', color: '#EC0000', keys: ['santander'], logo: badge('Santander', '#EC0000', '#fff', 24) },
  { id: 'banorte', name: 'Banorte', color: '#EB0029', keys: ['banorte'], logo: badge('Banorte', '#EB0029', '#fff', 26) },
  { id: 'citibanamex', name: 'Citibanamex', color: '#0A2D6E', keys: ['citibanamex', 'banamex', 'citi'], logo: badge('Citibanamex', '#0A2D6E', '#fff', 20) },
  { id: 'hsbc', name: 'HSBC', color: '#DB0011', keys: ['hsbc'], logo: badge('HSBC', '#DB0011', '#fff', 34) },
  { id: 'nu', name: 'Nu', color: '#820AD1', keys: ['nu', 'nubank'], logo: badge('Nu', '#820AD1', '#fff', 40) },
  { id: 'amex', name: 'American Express', color: '#006FCF', keys: ['amex', 'american express'], logo: badge('AMEX', '#006FCF', '#fff', 32) },
  { id: 'scotiabank', name: 'Scotiabank', color: '#EC111A', keys: ['scotiabank', 'scotia'], logo: badge('Scotiabank', '#EC111A', '#fff', 22) },
  { id: 'inbursa', name: 'Inbursa', color: '#0B3C7D', keys: ['inbursa'], logo: badge('Inbursa', '#0B3C7D', '#fff', 26) },
  { id: 'mifel', name: 'Mifel', color: '#1D5FA8', keys: ['mifel'], logo: badge('Mifel', '#1D5FA8', '#fff', 30) },
  { id: 'afirme', name: 'Afirme', color: '#00853E', keys: ['afirme'], logo: badge('Afirme', '#00853E', '#fff', 28) },
  { id: 'bancoazteca', name: 'Banco Azteca', color: '#00A14B', keys: ['azteca'], logo: badge('Azteca', '#00A14B', '#fff', 28) },
  { id: 'mercadopago', name: 'Mercado Pago', color: '#009EE3', keys: ['mercado pago', 'mercadopago'], logo: badge('Mercado Pago', '#009EE3', '#fff', 20) },
  { id: 'otros', name: 'Otro banco / Genérico', color: '#2968C8', keys: [], logo: null },
];

const MARKER = /\s*\|\|bank:([a-z0-9_-]*)\|\|/i;

export const getBankById = (id) => BANKS.find((b) => b.id === id) || null;

// Quita del texto los marcadores internos (||exp:...|| y ||bank:...||) para mostrarlo al público.
export const cleanDescription = (text = '') =>
  String(text || '').replace(/\s*\|\|(?:exp|bank):.*?\|\|/g, '').trim();

export const readBankMarker = (description = '') => {
  const m = String(description || '').match(MARKER);
  return m ? m[1].toLowerCase() : '';
};

// Agrega/reemplaza el marcador de banco en la descripción (respaldo si el backend aún no guarda el campo `bank`).
export const withBankMarker = (description = '', bankId = '') => {
  const clean = String(description || '').replace(MARKER, '');
  return bankId ? `${clean} ||bank:${bankId}||` : clean;
};

const detectFromText = (text = '') => {
  const t = ` ${String(text || '').toLowerCase().replace(/[^a-záéíóúñ0-9 ]/g, ' ')} `;
  return BANKS.find((b) => b.keys.some((k) => t.includes(` ${k} `) || (k.length > 3 && t.includes(k)))) || null;
};

// Prioridad: campo `bank` → marcador en la descripción → detección por título → genérico (sin logo).
export const resolveBank = (offer = {}) => {
  const byField = getBankById(String(offer.bank || '').toLowerCase());
  if (byField && byField.id !== 'otros') return byField;
  const byMarker = getBankById(readBankMarker(offer.description));
  if (byMarker && byMarker.id !== 'otros') return byMarker;
  if (byField && byField.id === 'otros') return byField; // elegido a propósito como genérico
  if (byMarker && byMarker.id === 'otros') return byMarker;
  return detectFromText(offer.title) || getBankById('otros');
};

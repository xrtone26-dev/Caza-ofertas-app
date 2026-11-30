// Datos públicos del asistente (chat): allowlist de campos, reglas de vigencia iguales a las de la página
// y detección de consultas de promociones bancarias. Funciones puras: no hacen llamadas ni guardan estado.
import { BANKS, resolveBank, cleanDescription } from './bankCatalog';

// ---------------------------------------------------------------------------
// ALLOWLIST: solo estos campos llegan al contexto del bot. Todo lo demás se descarta.
// ---------------------------------------------------------------------------
export const PUBLIC_PRODUCT_FIELDS = [
  'id', '_id', 'title', 'nombre', 'description', 'original_price', 'discount_price', 'precio',
  'discount_percentage', 'descuento', 'coupon', 'affiliate_link', 'link', 'url', 'image_url',
  'active', 'is_exclusive', 'is_promo_card', 'installments_text', 'shipping_text', 'created_at', 'updated_at',
];

export const PUBLIC_COUPON_FIELDS = [
  'id', '_id', 'type', 'title', 'description', 'code', 'min_purchase', 'max_discount',
  'expires_at', 'link', 'bank', 'giro', 'active',
];

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
// Texto libre: se quitan marcadores internos (||exp:..||, ||bank:..||) y correos que pudieran venir en una nota.
const scrubText = (v) => (typeof v === 'string' ? cleanDescription(v).replace(EMAIL_RE, '').trim() : v);

const pick = (obj, fields) => {
  const out = {};
  if (!obj || typeof obj !== 'object') return out;
  fields.forEach((k) => {
    if (obj[k] === undefined || obj[k] === null) return;
    const v = obj[k];
    if (typeof v === 'object' && !(v instanceof Date) && !(v && v.$oid)) return; // sin objetos anidados
    out[k] = typeof v === 'string' && (k === 'description' || k === 'title' || k === 'nombre') ? scrubText(v) : v;
  });
  return out;
};

export const toPublicProduct = (p) => pick(p, PUBLIC_PRODUCT_FIELDS);

// Cupón / promoción bancaria: campos públicos + banco ya resuelto (id y nombre) para filtrar y mostrar.
export const toPublicCoupon = (c) => {
  const out = pick(c, PUBLIC_COUPON_FIELDS);
  if (c && typeof c.description === 'string') {
    const exp = c.description.match(/\|\|exp:(.*?)\|\|/);
    if (exp && !out.expires_at) out.expires_at = exp[1];
  }
  if (out.type === 'bancario' || out.bank) {
    const b = resolveBank(c || {});
    out.bankId = b ? b.id : 'otros';
    out.bankName = b ? b.name : 'Banco';
  }
  return out;
};

// ---------------------------------------------------------------------------
// Vigencia: misma regla que la página (30 días; si todo quedara vacío, los activos del servidor).
// ---------------------------------------------------------------------------
export const PRODUCT_VISIBLE_MS = 30 * 24 * 60 * 60 * 1000;

export const isProductFresh = (product) => {
  if (!product || product.active === false) return false;
  const times = [product.updated_at, product.updatedAt, product.created_at, product.createdAt, product.date, product.fecha]
    .map((v) => (v ? new Date(v).getTime() : NaN))
    .filter((t) => !isNaN(t));
  if (times.length === 0) return true;
  return Date.now() - Math.max(...times) <= PRODUCT_VISIBLE_MS;
};

export const pickVisibleProducts = (all) => {
  const list = Array.isArray(all) ? all : [];
  const visible = list.filter(isProductFresh);
  return visible.length > 0 ? visible : list.filter((p) => p && p.active !== false);
};

export const isCouponActive = (c) => {
  if (!c) return false;
  if (!c.expires_at) return true;
  const t = new Date(c.expires_at).getTime();
  return isNaN(t) || t > Date.now();
};

// ---------------------------------------------------------------------------
// Consultas de promociones bancarias
// ---------------------------------------------------------------------------
const norm = (s = '') => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const has = (text, words) => words.some((w) => new RegExp(`\\b${w}\\b`).test(text));

// Devuelve { isBank, bank } para textos como "cupones bancarios", "promociones bancarias", "ofertas con BBVA", "meses sin intereses".
export function detectBankQuery(userText) {
  const t = norm(userText);
  let bank = null;
  for (const b of BANKS) {
    if (b.id === 'otros' || b.id === 'mercadopago') continue;
    if ((b.keys || []).some((k) => new RegExp(`\\b${k}\\b`).test(t))) { bank = b; break; }
  }
  const promo = has(t, ['promo', 'promos', 'promocion', 'promociones', 'oferta', 'ofertas', 'cupon', 'cupones', 'descuento', 'descuentos', 'beneficio', 'beneficios']);
  const bankWord = has(t, ['bancaria', 'bancarias', 'bancario', 'bancarios', 'banco', 'bancos']) ||
    /\bmeses sin intereses\b/.test(t) || has(t, ['msi']) || (has(t, ['tarjeta', 'tarjetas']) && promo);
  return { isBank: Boolean(bankWord || (bank && promo) || (bank && t.split(/\s+/).length <= 3)), bank };
}

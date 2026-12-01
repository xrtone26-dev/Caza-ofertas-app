// Módulo único de "Compartir": enlaces directos al punto exacto de capibaraml.com,
// mensajes listos por tipo de contenido y menú con logos de redes (cupones, bancos,
// ofertas, videos y juegos). No toca datos ni lógica de afiliados: solo arma enlaces y textos.
import React, { useEffect, useRef, useState } from 'react';
import { track } from '../metrics';
import { createPortal } from 'react-dom';
import { FaWhatsapp, FaTelegramPlane, FaFacebookMessenger, FaFacebookF, FaLink } from 'react-icons/fa';
import { FaXTwitter } from 'react-icons/fa6';

export const SHARE_SITE_URL = 'https://capibaraml.com';

// Parámetros de enlace profundo (van en la query; la sección sigue en el hash: #/cupones, #/bancos…).
export const SHARE_PARAM = {
  coupon: 'cupon',
  bank: 'banco',
  product: 'oferta',
  video: 'video',
  game: 'reto',
};

const SECTION_HASH = {
  coupon: '#/cupones',
  bank: '#/bancos',
  product: '#/ofertas',
  exclusive: '#/terminales',
  video: '#/videos',
  game: '#/juegos',
};

// Construye el enlace directo. data: { id, query (producto), score (juego) }
export function buildShareUrl(type, data = {}) {
  const params = new URLSearchParams();
  if (type === 'game') {
    params.set(SHARE_PARAM.game, String(data.id || ''));
    if (data.score != null) params.set('puntos', String(Math.round(Number(data.score) || 0)));
  } else if (type === 'exclusive') {
    params.set(SHARE_PARAM.product, String(data.id || ''));
  } else {
    params.set(SHARE_PARAM[type] || 'ref', String(data.id || ''));
    if (type === 'product' && data.query) params.set('q', String(data.query).slice(0, 60));
  }
  return `${SHARE_SITE_URL}/?${params.toString()}${SECTION_HASH[type] || ''}`;
}

// Lee los parámetros de un enlace compartido (solo lectura).
export function parseShareParams(search) {
  let p;
  try { p = new URLSearchParams(search || ''); } catch { return {}; }
  const out = {};
  if (p.get('cupon')) out.coupon = p.get('cupon');
  if (p.get('banco')) out.bank = p.get('banco');
  if (p.get('oferta')) out.product = p.get('oferta');
  if (p.get('q')) out.query = p.get('q');
  if (p.get('video')) out.video = p.get('video');
  if (p.get('reto')) {
    out.game = p.get('reto');
    out.score = Math.max(0, Number(p.get('puntos')) || 0);
  }
  return out;
}

// Quita los parámetros de enlace profundo de la barra de direcciones (no recarga ni cambia el hash).
export function clearShareParams() {
  try {
    const url = new URL(window.location.href);
    ['cupon', 'banco', 'oferta', 'q', 'video', 'reto', 'puntos', 'src', 'utm_source'].forEach((k) => url.searchParams.delete(k));
    window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
  } catch { /* sin history */ }
}

const money = (n) => {
  const v = Number(n);
  return Number.isFinite(v) && v > 0 ? `$${v.toLocaleString('en-US', { maximumFractionDigits: 0 })}` : '';
};

// Mensajes listos por tipo. item: objeto original (cupón, producto, video…); extra: datos ya calculados.
export function buildShareMessage(type, item = {}, extra = {}) {
  const url = extra.url || buildShareUrl(type, extra);
  const title = String(item.title || item.nombre || extra.title || '').trim();
  let text = '';
  if (type === 'coupon') {
    const bits = [extra.benefit, money(item.min_purchase) ? `compra mínima ${money(item.min_purchase)}` : '', extra.expires ? `vence ${extra.expires}` : ''].filter(Boolean);
    text = `🎟️ ¡Cupón de Mercado Libre en CapiBaraML!${title ? ` ${title}` : ''}${bits.length ? ` (${bits.join(' · ')})` : ''}.\nCópialo y ve a comprar con un clic 👉 ${url}`;
  } else if (type === 'bank') {
    const bits = [extra.benefit, extra.bankName ? `con ${extra.bankName}` : '', extra.expires ? `vence ${extra.expires}` : ''].filter(Boolean);
    text = `💳 ¡Promoción bancaria en Mercado Libre!${title ? ` ${title}` : ''}${bits.length ? ` (${bits.join(' · ')})` : ''}.\nMírala y ve a comprar 👉 ${url}`;
  } else if (type === 'product' || type === 'exclusive') {
    const price = money(item.discount_price);
    text = `🔥 ¡Oferta en CapiBaraML! ${title}${price ? ` a ${price}` : ''}${extra.pct > 0 ? ` (-${extra.pct}%)` : ''}.\nVéla aquí 👉 ${url}`;
  } else if (type === 'video') {
    text = `📺 Mira este producto probado en CapiBaraML${title ? `: "${title}"` : ''}.\nÁbrelo aquí 👉 ${url}`;
  } else if (type === 'game') {
    const who = extra.alias ? `${extra.alias} hizo` : 'Hice';
    text = `🎮 ¡${who} ${extra.score} puntos en ${extra.gameTitle || 'CapiBaraML Games'}!${extra.detail || ''} 🏆 ¿Puedes superarme? Acepta el reto 👉 ${url}`;
  } else {
    text = `Mira esto en CapiBaraML 👉 ${url}`;
  }
  return { text, url };
}

// Etiqueta el enlace con la red de envío (?src=whatsapp) para medir el origen de las visitas. El hash (#/seccion) no cambia.
const SRC_OF_NETWORK = { copy: 'enlace' };
export function tagShareUrl(url, network) {
  if (!url || !network || String(url).includes('src=')) return url;
  const src = SRC_OF_NETWORK[network] || network;
  const i = String(url).indexOf('#');
  const base = i >= 0 ? url.slice(0, i) : url;
  const hash = i >= 0 ? url.slice(i) : '';
  return `${base}${base.includes('?') ? '&' : '?'}src=${src}${hash}`;
}
const METRIC_SHARE_TYPE = { coupon: 'cupon', bank: 'banco', product: 'oferta', exclusive: 'oferta', video: 'video', game: 'reto' };

const isMobileUA = () => /Android|iPhone|iPad|iPod/i.test((typeof navigator !== 'undefined' && navigator.userAgent) || '');

export async function copyToClipboard(value) {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = value;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch { return false; }
  }
}

// Abre la red elegida con el mensaje y el enlace directo. Devuelve un aviso si hubo que copiar.
export async function openShareNetwork(network, { text, url }) {
  const enc = encodeURIComponent;
  if (network === 'whatsapp') window.open(`https://api.whatsapp.com/send?text=${enc(text)}`, '_blank', 'noopener');
  else if (network === 'telegram') window.open(`https://t.me/share/url?url=${enc(url)}&text=${enc(text.replace(url, '').replace(/\s*👉\s*$/, '').trim())}`, '_blank', 'noopener');
  else if (network === 'facebook') window.open(`https://www.facebook.com/sharer/sharer.php?u=${enc(url)}&quote=${enc(text.replace(url, '').replace(/\s*👉\s*$/, '').trim())}`, '_blank', 'noopener');
  else if (network === 'x') window.open(`https://twitter.com/intent/tweet?text=${enc(text.replace(url, '').replace(/\s*👉\s*$/, '').trim())}&url=${enc(url)}`, '_blank', 'noopener');
  else if (network === 'messenger') {
    if (isMobileUA()) {
      window.location.href = `fb-messenger://share/?link=${enc(url)}`;
    } else {
      // En escritorio Messenger no tiene "compartir": se copia el mensaje listo y se abre Messenger.
      await copyToClipboard(text);
      window.open('https://www.messenger.com/', '_blank', 'noopener');
      return 'Mensaje copiado: pégalo en Messenger';
    }
  } else if (network === 'copy') {
    const ok = await copyToClipboard(text);
    return ok ? '¡Mensaje con enlace copiado!' : 'No se pudo copiar';
  } else if (network === 'copylink') {
    const ok = await copyToClipboard(url);
    return ok ? '¡Enlace copiado!' : 'No se pudo copiar';
  }
  return '';
}

// Marcas con sus glifos y colores oficiales (react-icons/fa: WhatsApp, Telegram, Messenger, Facebook; fa6: X).
const NETWORKS = [
  { id: 'whatsapp', label: 'WhatsApp', Icon: FaWhatsapp, bg: '#25D366' },
  { id: 'telegram', label: 'Telegram', Icon: FaTelegramPlane, bg: '#26A5E4' },
  { id: 'messenger', label: 'Messenger', Icon: FaFacebookMessenger, bg: 'linear-gradient(135deg,#00B2FF 0%,#006AFF 55%,#A334FA 100%)' },
  { id: 'facebook', label: 'Facebook', Icon: FaFacebookF, bg: '#0866FF' },
  { id: 'x', label: 'X', Icon: FaXTwitter, bg: '#000000' },
  { id: 'copylink', label: 'Copiar enlace', Icon: FaLink, bg: '#6B7280' },
];

// Menú compartido. share = { type, item, extra, heading } o null (cerrado).
export function ShareMenu({ share, onClose }) {
  const [notice, setNotice] = useState('');
  const closeRef = useRef(null);
  useEffect(() => { setNotice(''); }, [share]);
  useEffect(() => { if (share) track('share_open', METRIC_SHARE_TYPE[share.type] || share.type); }, [share]);
  useEffect(() => {
    if (!share) return undefined;
    // Esc cierra solo el menú de compartir (captura + stop) y no el modal o video que haya debajo.
    const onKey = (e) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); onClose(); } };
    window.addEventListener('keydown', onKey, true);
    if (closeRef.current) closeRef.current.focus();
    return () => window.removeEventListener('keydown', onKey, true);
  }, [share, onClose]);
  if (!share || typeof document === 'undefined') return null;

  const msg = buildShareMessage(share.type, share.item || {}, share.extra || {});
  const go = async (id) => {
    const mType = METRIC_SHARE_TYPE[share.type] || share.type;
    track('share_send', mType);
    track('share_network', id === 'copy' ? 'enlace' : id);
    if (share.type === 'game') track('challenge_share', share.extra && share.extra.id);
    const tagged = tagShareUrl(msg.url, id);
    const res = await openShareNetwork(id, { text: msg.text.split(msg.url).join(tagged), url: tagged });
    if (res) setNotice(res); else onClose();
  };
  const canNative = typeof navigator !== 'undefined' && typeof navigator.share === 'function' && isMobileUA();

  return createPortal(
    <div
      className="fixed inset-0 z-[300] flex items-end sm:items-center justify-center bg-black/70 p-0 sm:p-4"
      onClick={onClose}
      data-testid="share-menu-overlay"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={share.heading || 'Compartir'}
        data-testid="share-menu"
        data-share-type={share.type}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md bg-neutral-900 text-white rounded-t-2xl sm:rounded-2xl border border-neutral-700 shadow-2xl p-4 sm:p-5 max-h-[92dvh] overflow-y-auto"
      >
        <div className="flex items-center justify-between gap-3 mb-3">
          <h4 className="text-yellow-400 font-black text-sm uppercase tracking-wider">{share.heading || 'Compartir'}</h4>
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Cerrar" className="min-h-[40px] min-w-[40px] rounded-full bg-white/10 hover:bg-white/20 text-lg leading-none">×</button>
        </div>
        <p data-testid="share-preview" className="text-xs text-neutral-300 bg-black/40 border border-white/10 rounded-lg p-3 mb-4 whitespace-pre-line break-words max-h-32 overflow-y-auto">{msg.text}</p>
        <div className="grid grid-cols-3 gap-3">
          {NETWORKS.map(({ id, label, Icon, bg }) => (
            <button
              key={id}
              type="button"
              data-share-network={id}
              onClick={() => go(id)}
              aria-label={id === 'copylink' ? 'Copiar enlace' : `Compartir por ${label}`}
              className="flex flex-col items-center gap-1.5 min-h-[76px] rounded-xl p-2 hover:bg-white/10 active:scale-95 transition"
            >
              <span className="w-12 h-12 rounded-full flex items-center justify-center text-white shadow-md" style={{ background: bg }}>
                <Icon size={24} aria-hidden="true" />
              </span>
              <span className="text-[11px] font-bold text-neutral-100 text-center leading-tight">{label}</span>
            </button>
          ))}
        </div>
        <div className="mt-3 flex gap-2">
          <button type="button" data-share-network="copy" onClick={() => go('copy')} className="flex-1 min-h-[44px] rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold">Copiar mensaje completo</button>
          {canNative && (
            <button
              type="button"
              data-share-network="native"
              onClick={() => { track('share_send', METRIC_SHARE_TYPE[share.type] || share.type); track('share_network', 'nativo'); navigator.share({ title: 'CapiBaraML', text: msg.text.split(msg.url).join(tagShareUrl(msg.url, 'nativo')) }).catch(() => {}); onClose(); }}
              className="flex-1 min-h-[44px] rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold"
            >Más opciones…</button>
          )}
        </div>
        <p role="status" aria-live="polite" data-testid="share-notice" className="mt-3 min-h-[1.25rem] text-center text-xs font-bold text-green-400">{notice}</p>
      </div>
    </div>,
    document.body,
  );
}

// Botón compacto reutilizable (ícono de compartir con etiqueta opcional).
export function ShareButton({ onClick, label = 'Compartir', className = '', children, ariaLabel }) {
  return (
    <button type="button" onClick={onClick} aria-label={ariaLabel || label} data-testid="share-button" className={className}>
      {children}
    </button>
  );
}

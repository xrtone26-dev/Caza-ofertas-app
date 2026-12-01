// src/components/ui.jsx
// Piezas de interfaz compartidas (solo presentación: no consultan ni transforman datos).
import React, { useEffect, useRef, useState } from 'react';
import { track } from '../metrics';
import { cleanDescription } from './bankCatalog';
import {
  Building2,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  Heart,
  Search,
  Share2,
  ThumbsUp,
  X,
} from 'lucide-react';

const ML_LOGO = 'https://http2.mlstatic.com/frontend-assets/ui-navigation/5.19.1/mercadolibre/logo__large_plus.png';
const ML_LOGO_FALLBACK = 'https://http2.mlstatic.com/storage/mshops-client-resource/mshops/common/images/logo-ml.png';

export const formatMoney = (value) => {
  const n = Number(value);
  if (value === null || value === undefined || value === '' || Number.isNaN(n)) return null;
  return `$${n.toLocaleString('es-MX', { maximumFractionDigits: 2 })}`;
};

// Cierra con Escape y bloquea el scroll del fondo mientras el diálogo está abierto.
export function useDialogBehavior(open, onClose) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onCloseRef.current?.();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);
}

// ==========================================
// ENCABEZADO DE SECCIÓN
// ==========================================
export function SectionHeader({ id, icon, title, subtitle, isLight, action }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 mb-5 sm:mb-6 px-1 sm:px-2">
      <div className="min-w-0">
        <h2
          id={id}
          className={`text-xl sm:text-2xl md:text-3xl font-black tracking-tight flex items-center gap-2 ${
            isLight ? 'text-gray-900' : 'text-neutral-100'
          }`}
        >
          {icon && <span aria-hidden="true">{icon}</span>}
          <span>{title}</span>
        </h2>
        {subtitle && (
          <p className={`mt-1 text-sm leading-snug max-w-2xl ${isLight ? 'text-gray-600' : 'text-neutral-400'}`}>{subtitle}</p>
        )}
      </div>
      {action}
    </div>
  );
}

// ==========================================
// CAMPO DE MONTO (cupones por presupuesto)
// ==========================================
export function AmountSearchInput({ id, label, helper, value, onChange, onClear, isLight, placeholder = 'Ej. $1,500' }) {
  return (
    <div className="max-w-xl mx-auto mb-6 px-1 sm:px-2">
      <label htmlFor={id} className={`block text-sm font-black mb-1.5 ${isLight ? 'text-gray-800' : 'text-neutral-200'}`}>
        {label}
      </label>
      <div className="relative">
        <Search
          aria-hidden="true"
          className={`absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 ${isLight ? 'text-gray-400' : 'text-neutral-500'}`}
        />
        <input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          aria-describedby={helper ? `${id}-help` : undefined}
          className={`w-full min-h-[48px] pl-12 pr-12 py-3 rounded-2xl border-2 focus:outline-none focus:border-yellow-400 text-base font-semibold ${
            isLight ? 'bg-gray-50 border-gray-300 text-gray-800' : 'bg-neutral-950 border-neutral-700 text-neutral-100'
          }`}
        />
        {value && (
          <button
            type="button"
            onClick={onClear}
            aria-label="Borrar monto"
            className={`absolute right-1.5 top-1/2 -translate-y-1/2 w-10 h-10 rounded-xl flex items-center justify-center ${
              isLight ? 'text-gray-500 hover:bg-gray-200' : 'text-neutral-400 hover:bg-neutral-800'
            }`}
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>
      {helper && (
        <p id={`${id}-help`} className={`mt-1.5 text-xs ${isLight ? 'text-gray-500' : 'text-neutral-400'}`}>
          {helper}
        </p>
      )}
    </div>
  );
}

// ==========================================
// FLECHAS DE CARRUSEL
// ==========================================
export function CarouselArrows({ onPrev, onNext, label, topClass = 'top-1/2' }) {
  const base = `absolute ${topClass} -translate-y-1/2 z-20 w-11 h-11 rounded-full bg-white text-gray-700 border border-gray-200 shadow-lg flex items-center justify-center hover:text-[#3483FA] transition-colors`;
  return (
    <>
      <button type="button" onClick={onPrev} aria-label={`${label} anterior`} className={`${base} left-0 sm:-left-2`}>
        <ChevronLeft className="w-6 h-6" />
      </button>
      <button type="button" onClick={onNext} aria-label={`${label} siguiente`} className={`${base} right-0 sm:-right-2`}>
        <ChevronRight className="w-6 h-6" />
      </button>
    </>
  );
}

export function SwipeHint({ count, noun, isLight }) {
  if (!count || count < 2) return null;
  return (
    <p className={`text-center text-xs font-bold mt-1 ${isLight ? 'text-gray-500' : 'text-neutral-400'}`}>
      {count} {noun} · desliza o usa las flechas para ver más
    </p>
  );
}

// ==========================================
// TARJETA DE CUPÓN (Mercado Libre y bancarios)
// ==========================================
const maskCode = (code, fallback) => {
  if (!code) return fallback;
  const str = String(code);
  return str.length > 3 ? `${str.slice(0, 3)}••••` : str;
};

// Solo presentación: extrae del texto ya existente el beneficio principal (%, monto o MSI) para destacarlo.
export const getBenefit = (cupon) => {
  const text = `${cupon.title || ''} ${cleanDescription(cupon.description)}`;
  const msi = text.match(/(\d{1,2})\s*(?:MSI|meses sin intereses)/i);
  if (msi) return { big: msi[1], small: Number(msi[1]) === 1 ? 'mes sin intereses' : 'meses sin intereses' };
  const pct = text.match(/(\d{1,3})\s*%/);
  if (pct) return { big: `${pct[1]}%`, small: 'de descuento' };
  const amt = text.match(/\$\s?([\d.,]+)/);
  if (amt) return { big: `$${amt[1]}`, small: 'de descuento' };
  return null;
};

// Logo del banco con respaldo limpio: si la imagen falta o falla, se muestra un ícono de banco.
export function BankLogo({ bank, className = '' }) {
  const [failed, setFailed] = useState(false);
  const src = bank?.logoUrl || bank?.logo;
  if (!src || failed) {
    return (
      <span className={`inline-flex items-center justify-center ${className}`} data-testid="bank-logo-fallback">
        <Building2 className="w-7 h-7 text-[#2968C8]" aria-hidden="true" />
      </span>
    );
  }
  return (
    <img
      src={src}
      alt=""
      className={`object-contain ${className}`}
      loading="lazy"
      data-testid="bank-logo"
      onError={() => setFailed(true)}
    />
  );
}

export const formatLongDate = (value) => {
  if (!value) return '';
  const d = new Date(value);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' });
};

// ¿Vence el día de hoy (y aún no vence)?
const expiresToday = (value) => {
  if (!value) return false;
  const d = new Date(value);
  if (isNaN(d.getTime()) || d.getTime() <= Date.now()) return false;
  return d.toDateString() === new Date().toDateString();
};

// Segundos/etiquetas: SOLO datos reales. Primero el campo del cupón; si no existe, se busca de forma segura en la
// descripción ("Compra mínima: $1,000", "Descuento máximo: $150"). Si no hay dato válido, devuelve null (no se muestra nada).
const TERM_NUM = '([0-9][0-9,]*(?:\\.[0-9]{1,2})?)';
const MIN_RE = new RegExp(`m[ií]nima(?:\\s+de)?[:\\s]*\\$?\\s*${TERM_NUM}`, 'i');
const MAX_RE = new RegExp(`(?:descuento\\s+m[aá]x(?:imo|\\.)?|m[aá]ximo\\s+de\\s+descuento|tope(?:\\s+de\\s+descuento)?)(?:\\s+de)?[:\\s]*\\$?\\s*${TERM_NUM}`, 'i');
const positiveNumber = (v) => {
  if (v === null || v === undefined || v === '') return 0;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const fromText = (re, text) => {
  const m = String(text || '').match(re);
  if (!m) return 0;
  const n = Number(m[1].replace(/,/g, ''));
  return Number.isFinite(n) && n > 0 ? n : 0;
};
export const getCouponTerms = (cupon) => {
  const text = cleanDescription(cupon && cupon.description) || '';
  const min = positiveNumber(cupon && cupon.min_purchase) || fromText(MIN_RE, text);
  const max = positiveNumber(cupon && cupon.max_discount) || fromText(MAX_RE, text);
  return { min: min || null, max: max || null };
};

export function CouponCard({ cupon, variant = 'ml', bank, gradientClass, expiryBadge, reaction, counts, onReact, onCopy, onShare, anchorId, isLight = true }) {
  const isBank = variant === 'bank';
  const terms = getCouponTerms(cupon);
  const minPurchase = formatMoney(terms.min);
  const maxDiscount = formatMoney(terms.max);
  const hasMin = Boolean(minPurchase);
  const hasMax = Boolean(maxDiscount);

  const title = cupon.title || (isBank ? 'Promoción bancaria' : 'Cupón de descuento');
  const brandName = isBank ? bank?.name || 'Banco' : 'Mercado Libre';
  const benefit = getBenefit(cupon);
  const description = cleanDescription(cupon.description);
  const brandColor = isBank ? bank?.color || '#2968C8' : '#E6B800';
  // Estilo "cupón digital": tarjeta azul marino con ticket de color (igual en tema claro y oscuro).
  const blockColor = isBank ? brandColor : '#FFE600';
  const blockText = isBank ? '#FFFFFF' : '#1F1F1F';
  const dateText = formatLongDate(cupon.expires_at);
  const today = expiresToday(cupon.expires_at);
  const cardBg = '#16224F';

  const t = {
    card: 'bg-[#16224F] hover:shadow-[0_6px_20px_rgba(0,0,0,0.45)]',
    title: 'text-white',
    muted: 'text-[#B9C4E6]',
    line: 'border-white/15',
    rule: 'bg-white/20',
    code: 'bg-[#FFE600]/10 border-[#FFE600]/70',
    react: 'bg-white/5 border-white/15 text-neutral-100 hover:border-[#8dbdff]',
    like: 'bg-[#3483FA]/25 border-[#8dbdff] text-[#cfe3ff]',
    heart: 'bg-pink-500/15 border-pink-400 text-pink-200',
    urgent: 'text-[#FFB020]',
  };

  const notch = (pos) => (
    <span
      aria-hidden="true"
      className={`absolute -right-3 w-6 h-6 rounded-full ${pos === 't' ? '-top-3' : '-bottom-3'}`}
      style={{ backgroundColor: cardBg }}
    />
  );

  return (
    <article
      aria-label={`${title} — ${brandName}`}
      data-testid="coupon-card"
      data-variant={isBank ? 'bank' : 'ml'}
      id={anchorId ? `${isBank ? 'banco' : 'cupon'}-${anchorId}` : undefined}
      data-share-anchor={anchorId ? `${isBank ? 'bank' : 'coupon'}:${anchorId}` : undefined}
      className={`h-full rounded-2xl overflow-hidden border-2 flex flex-col transition-shadow ${t.card}`}
      style={{ borderColor: `${brandColor}AA` }}
    >
      <div className="px-4 pt-3.5 flex flex-col gap-2.5">
        {/* Fecha / vigencia superior */}
        <div className="flex items-center gap-2" data-testid="coupon-date">
          <span className={`text-xs font-bold whitespace-nowrap ${t.title}`}>{dateText || 'Vigencia limitada'}</span>
          <span className={`h-px flex-1 ${t.rule}`} aria-hidden="true" />
          {onShare && (
            <button
              type="button"
              onClick={onShare}
              data-testid="coupon-share"
              aria-label={`Compartir ${isBank ? 'promoción' : 'cupón'}: ${title}`}
              className="min-h-[36px] px-3 rounded-full bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Share2 className="w-3.5 h-3.5" aria-hidden="true" /> Compartir
            </button>
          )}
        </div>

        {/* Beneficio principal */}
        <p className={`text-right text-xl sm:text-2xl font-black uppercase leading-tight tracking-tight ${t.title}`} data-testid="coupon-benefit">
          {benefit ? `${benefit.big} ${benefit.small}` : isBank ? 'Beneficio con tarjeta' : 'Cupón de descuento'}
        </p>

        {/* Ticket: logo a la izquierda, marca y condición a la derecha */}
        <div className="flex items-stretch rounded-lg overflow-visible" data-testid="coupon-ticket">
          <div className="relative w-[38%] min-h-[104px] bg-white rounded-l-lg flex items-center justify-center p-3.5 border-r-2 border-dashed border-[#BFC6D6]">
            {notch('t')}
            {notch('b')}
            {isBank ? (
              <BankLogo bank={bank} className="w-full h-full max-h-16" />
            ) : (
              <img
                src={ML_LOGO}
                alt=""
                className="w-full h-full max-h-16 object-contain"
                loading="lazy"
                onError={(e) => {
                  e.currentTarget.onerror = null;
                  e.currentTarget.src = ML_LOGO_FALLBACK;
                }}
              />
            )}
          </div>
          <div
            className="flex-1 min-w-0 rounded-r-lg px-3 py-2.5 flex flex-col items-center justify-center text-center"
            style={{ backgroundImage: `linear-gradient(135deg, ${blockColor}, ${blockColor}D9)`, backgroundColor: blockColor, color: blockText }}
          >
            <span className="text-[11px] font-semibold uppercase tracking-[0.18em] opacity-90">{isBank ? 'Promoción con tarjeta' : 'Cupón de descuento'}</span>
            <span className="text-2xl sm:text-[1.75rem] font-black uppercase leading-tight tracking-tight break-words max-w-full mt-1">{brandName}</span>
            {hasMin && (
              <span className="text-xs font-bold uppercase tracking-wide mt-1.5" data-testid="coupon-min">
                Compra mínima {minPurchase}
              </span>
            )}
          </div>
        </div>

        {/* Pie: descuento máximo + urgencia */}
        <div className="flex items-center justify-between gap-2 flex-wrap" data-testid="coupon-terms">
          {hasMax && (
            <span className={`text-xs font-semibold uppercase ${t.muted}`} data-testid="coupon-max">
              Descuento máx: <b className={t.title}>{maxDiscount}</b>
            </span>
          )}
          {today ? (
            <span className={`text-xs font-black uppercase tracking-wide ml-auto ${t.urgent}`} data-testid="coupon-urgency">Vence hoy</span>
          ) : (
            <span className="ml-auto" data-testid="coupon-urgency">{expiryBadge}</span>
          )}
        </div>
      </div>

      {/* Detalle, código y acción */}
      <div className="flex-1 min-w-0 px-4 pt-3 pb-4 flex flex-col gap-3">
        <h3 className={`text-base font-semibold leading-snug line-clamp-2 ${t.title}`}>{title}</h3>
        {description && <p className={`text-sm leading-snug line-clamp-2 ${t.muted}`}>{description}</p>}

        {cupon.code && (
          <div className={`rounded-lg border-2 border-dashed px-3 py-2 flex items-center justify-between gap-2 ${t.code}`}>
            <div className="min-w-0">
              <span className={`block text-[11px] font-semibold uppercase tracking-wider ${t.muted}`}>Tu código</span>
              <span className={`block font-mono font-black text-xl tracking-widest truncate ${t.title}`}>{maskCode(cupon.code)}</span>
            </div>
            <span className={`text-[11px] text-right leading-tight ${t.muted}`}>Se muestra completo<br />al copiarlo</span>
          </div>
        )}

        <button
          type="button"
          onClick={onCopy}
          className="mt-auto w-full min-h-[46px] inline-flex items-center justify-center gap-2 bg-[#3483FA] hover:bg-[#2968C8] active:scale-[0.99] text-white font-bold text-sm py-2.5 px-4 rounded-md transition-colors"
        >
          {cupon.code ? <Copy className="w-4 h-4 shrink-0" aria-hidden="true" /> : <ExternalLink className="w-4 h-4 shrink-0" aria-hidden="true" />}
          <span>{cupon.code ? 'Copiar código e ir a comprar' : 'Ver promoción e ir a comprar'}</span>
        </button>
      </div>

      {/* Reacciones */}
      <div className={`flex items-center justify-between gap-2 px-4 py-2.5 border-t ${t.line}`}>
        <span className={`text-xs ${t.muted}`}>¿Te funcionó?</span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onReact('like')}
            aria-pressed={reaction === 'like'}
            aria-label={`Me funcionó (${counts.like})`}
            className={`min-h-[40px] min-w-[52px] px-3 rounded-md text-sm font-semibold flex items-center justify-center gap-1.5 border transition ${reaction === 'like' ? t.like : t.react}`}
          >
            <ThumbsUp className="w-4 h-4" aria-hidden="true" /> {counts.like}
          </button>
          <button
            type="button"
            onClick={() => onReact('heart')}
            aria-pressed={reaction === 'heart'}
            aria-label={`Me encanta (${counts.heart})`}
            className={`min-h-[40px] min-w-[52px] px-3 rounded-md text-sm font-semibold flex items-center justify-center gap-1.5 border transition ${reaction === 'heart' ? t.heart : t.react}`}
          >
            <Heart className={`w-4 h-4 ${reaction === 'heart' ? 'fill-current' : ''}`} aria-hidden="true" /> {counts.heart}
          </button>
        </div>
      </div>
    </article>
  );
}

// ==========================================
// BANNER "SUMA Y AHORRA" (combinar cupones)
// ==========================================
export function CombineBanner({ onSeeBank, channelsHref, isLight = true }) {
  return (
    <section
      aria-labelledby="sec-combina"
      data-testid="combine-banner"
      className="container mx-auto px-0 sm:px-4 mb-6 relative z-20"
    >
      <div className="rounded-2xl overflow-hidden border border-[#3B5BB5]/50 bg-gradient-to-br from-[#2B5C9E] via-[#1C2E6B] to-[#0F1A3C] text-white p-5 sm:p-8 grid gap-6 md:grid-cols-2 items-center">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#FFE600]">Cupones bancarios</p>
          <h2 id="sec-combina" className="text-3xl sm:text-4xl font-black tracking-tight mt-2">Suma y ahorra</h2>
          <p className="text-sm sm:text-base text-[#D5DEF5] leading-relaxed mt-3">
            ¡Puedes combinar cupones! Cuando aplique, suma un cupón general o relámpago con un cupón bancario para ahorrar todavía más.
            Cada cupón tiene sus propios términos y condiciones: revísalos antes de pagar.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={onSeeBank}
              className="min-h-[44px] px-5 rounded-lg bg-[#FFE600] hover:bg-[#FFD400] text-[#1F1F1F] font-bold text-sm transition-colors"
            >
              Ver cupones bancarios
            </button>
            <a
              href={channelsHref}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] inline-flex items-center px-5 rounded-lg border border-white/30 hover:border-white/60 text-white font-bold text-sm transition-colors"
            >
              Nuestros canales oficiales
              <span className="sr-only"> (se abre en otra pestaña)</span>
            </a>
          </div>
        </div>

        <div aria-hidden="true" className="rounded-xl border border-[#3B5BB5]/60 bg-[#0F1A3C]/70 p-4 sm:p-5">
          <p className="text-center text-[11px] font-bold uppercase tracking-wider text-[#FFB020]">Suma tu cupón relámpago + tu cupón bancario</p>
          <div className="mt-3 flex items-stretch rounded-lg overflow-hidden shadow-lg -rotate-1">
            <div className="w-[34%] bg-white flex items-center justify-center p-2 text-[#1F1F1F] text-sm font-black leading-tight text-center">mercado<br />libre</div>
            <div className="flex-1 bg-gradient-to-br from-[#FFE600] to-[#E6B800] text-[#1F1F1F] text-center py-3 px-2">
              <span className="block text-[10px] font-bold uppercase tracking-wide">★ Cupón top</span>
              <span className="block text-xl font-black uppercase">Relámpago</span>
              <span className="block text-[10px] font-bold uppercase">Copia y canjea</span>
            </div>
          </div>
          <div className="flex justify-center -my-2 relative z-10">
            <span className="w-8 h-8 rounded-full bg-[#22C55E] border-2 border-white text-white font-black flex items-center justify-center text-xl leading-none">+</span>
          </div>
          <div className="flex items-stretch rounded-lg overflow-hidden shadow-lg rotate-1 ml-4">
            <div className="w-[34%] bg-white flex items-center justify-center p-2 text-[#C41E3A]"><Building2 className="w-7 h-7" /></div>
            <div className="flex-1 bg-gradient-to-br from-[#E53935] to-[#B71C1C] text-white text-center py-3 px-2">
              <span className="block text-[10px] font-bold uppercase tracking-wide">Beneficio extra</span>
              <span className="block text-xl font-black uppercase">Bancario</span>
              <span className="block text-[10px] font-bold uppercase">Revisa los términos</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

// ==========================================
// DIÁLOGO "CÓDIGO COPIADO" + PASOS PARA USARLO
// ==========================================
// Segundos de la cuenta regresiva antes de abrir la oferta/promoción (fácil de ajustar).
export const COUPON_REDIRECT_SECONDS = 3;

// Copia con respaldo (execCommand) para navegadores/WebViews que bloquean la API moderna. Devuelve true/false.
async function copyTextSafe(text) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (e) { /* se intenta el respaldo */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return !!ok;
  } catch (e) {
    return false;
  }
}

// Mismo diálogo para cupones de Mercado Libre y bancarios.
export function CouponCopyDialog({ coupon, copyStatus, onClose, fallbackLink }) {
  const [phase, setPhase] = useState('idle'); // idle | counting | failed | blocked
  const [left, setLeft] = useState(COUPON_REDIRECT_SECONDS);
  const goRef = useRef(null);
  useDialogBehavior(Boolean(coupon), onClose);

  useEffect(() => { setPhase('idle'); setLeft(COUPON_REDIRECT_SECONDS); }, [coupon]);

  const link = coupon ? (coupon.link || fallbackLink) : '';
  const isBank = Boolean(coupon) && coupon.type === 'bancario';
  const dest = isBank ? 'la promoción bancaria' : 'Mercado Libre';

  goRef.current = () => {
    if (!coupon || !link) return;
    track(isBank ? 'bank_go' : 'coupon_go', coupon.code || coupon.title);
    const w = window.open(link, '_blank');
    if (w) {
      try { w.opener = null; } catch (e) { /* noop */ }
      onClose();
    } else {
      setPhase('blocked'); // el navegador bloqueó la apertura automática: queda el botón "Ir ahora"
    }
  };

  useEffect(() => {
    if (phase !== 'counting') return undefined;
    const id = setInterval(() => setLeft((l) => l - 1), 1000);
    return () => clearInterval(id);
  }, [phase]);

  useEffect(() => {
    if (phase === 'counting' && left <= 0) goRef.current();
  }, [phase, left]);

  if (!coupon) return null;
  const copied = copyStatus === 'copied' || phase === 'counting';

  const startUse = async () => {
    if (coupon.code) {
      const ok = await copyTextSafe(String(coupon.code));
      if (!ok) { setPhase('failed'); return; }
    }
    setLeft(COUPON_REDIRECT_SECONDS);
    setPhase('counting');
  };

  return (
    <div className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="copy-dialog-title"
        data-testid="coupon-dialog"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md bg-[#FFEA00] text-black border-4 border-black rounded-t-3xl sm:rounded-3xl shadow-[8px_8px_0px_0px_rgba(0,0,0,1)] p-5 sm:p-6 max-h-[92dvh] overflow-y-auto"
      >
        <div className="flex items-start justify-between gap-3 mb-3">
          <h3 id="copy-dialog-title" className="text-xl font-black leading-tight flex items-center gap-2">
            {coupon.code ? (
              copied ? (
                <>
                  <Check className="w-6 h-6" aria-hidden="true" /> ¡Código copiado!
                </>
              ) : (
                'Tu código del cupón'
              )
            ) : (
              'Cómo aprovechar esta promoción'
            )}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="w-10 h-10 shrink-0 rounded-full bg-white border-2 border-black flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {coupon.code && (
          <div className="bg-white border-2 border-dashed border-black rounded-2xl p-3 mb-4 flex flex-col gap-1">
            <span className="text-[11px] font-black uppercase tracking-wider text-black/60">Tu código</span>
            <span className="font-mono font-black text-2xl tracking-wider text-center break-all select-all">{coupon.code}</span>
          </div>
        )}
        {coupon.code && phase === 'failed' && (
          <p role="alert" className="text-sm font-bold mb-3">Tu navegador no permitió copiarlo automáticamente: mantén presionado el código para copiarlo y luego abre {dest}.</p>
        )}

        <ol className="space-y-2 text-sm font-bold mb-5">
          <li className="flex gap-2"><span className="w-6 h-6 shrink-0 rounded-full bg-black text-white flex items-center justify-center text-xs">1</span>{coupon.code ? `Toca “Copiar y usar cupón”: copiamos el código y te llevamos a ${dest}.` : `Toca “Usar promoción” y te llevamos a ${dest}.`}</li>
          {coupon.code ? (
            <li className="flex gap-2"><span className="w-6 h-6 shrink-0 rounded-full bg-black text-white flex items-center justify-center text-xs">2</span>Antes de pagar, busca “Agregar cupón” y pega el código.</li>
          ) : (
            <li className="flex gap-2"><span className="w-6 h-6 shrink-0 rounded-full bg-black text-white flex items-center justify-center text-xs">2</span>Paga con la tarjeta participante para recibir el beneficio.</li>
          )}
          <li className="flex gap-2"><span className="w-6 h-6 shrink-0 rounded-full bg-black text-white flex items-center justify-center text-xs">3</span>Revisa que el descuento aparezca en el total antes de confirmar.</li>
        </ol>

        {phase === 'counting' || phase === 'blocked' ? (
          <div role="status" aria-live="polite" data-testid="coupon-redirect-notice" className="rounded-2xl border-2 border-black bg-white p-3 text-center">
            <p className="text-sm font-black" data-testid="coupon-redirect-text">
              {phase === 'blocked'
                ? 'Tu navegador bloqueó la apertura automática. Toca “Ir ahora” para continuar.'
                : `${coupon.code ? 'Código copiado. ' : ''}Redirigiendo a ${dest} en ${Math.max(left, 0)} segundo${left === 1 ? '' : 's'}...`}
            </p>
            <div className="flex gap-2 mt-3">
              <button type="button" data-testid="coupon-go-now" onClick={() => goRef.current()} className="flex-1 min-h-[44px] rounded-xl bg-[#3483fa] hover:bg-[#2968c8] text-white font-black text-sm border-2 border-black">Ir ahora</button>
              <button type="button" data-testid="coupon-cancel" onClick={() => setPhase('idle')} className="min-h-[44px] px-4 rounded-xl bg-white text-black font-black text-sm border-2 border-black">Cancelar</button>
            </div>
          </div>
        ) : phase === 'failed' ? (
          <a
            href={link}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => { track(isBank ? 'bank_go' : 'coupon_go', coupon.code || coupon.title); onClose(); }}
            className="w-full min-h-[52px] inline-flex items-center justify-center gap-2 bg-[#3483fa] hover:bg-[#2968c8] text-white font-black text-base rounded-2xl border-2 border-black"
          >
            Ir a {isBank ? 'la promoción' : 'Mercado Libre'} <ExternalLink className="w-5 h-5" aria-hidden="true" />
          </a>
        ) : (
          <button
            type="button"
            data-testid="coupon-use-btn"
            onClick={startUse}
            className="w-full min-h-[52px] inline-flex items-center justify-center gap-2 bg-[#3483fa] hover:bg-[#2968c8] text-white font-black text-base rounded-2xl border-2 border-black"
          >
            {coupon.code ? <Copy className="w-5 h-5" aria-hidden="true" /> : <ExternalLink className="w-5 h-5" aria-hidden="true" />}
            {coupon.code ? 'Copiar y usar cupón' : 'Usar promoción'}
          </button>
        )}
        <p className="mt-3 text-xs font-semibold text-black/70 text-center">
          La vigencia y disponibilidad dependen de {isBank ? 'el banco y de Mercado Libre' : 'Mercado Libre'} y pueden agotarse.
        </p>
      </div>
    </div>
  );
}

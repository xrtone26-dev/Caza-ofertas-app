// Modal de detalle de producto / terminal. Solo presentación: recibe el producto ya cargado
// y usa el mismo enlace de afiliado que la tarjeta (no calcula ni transforma datos de catálogo).
import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ExternalLink, Share2, X } from 'lucide-react';
import { useDialogBehavior } from './ui';
import { track } from '../metrics';

const money = (n) => {
  const v = Number(n);
  return Number.isFinite(v) && v > 0 ? `$${v.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}` : '';
};

const getGallery = (p) => {
  const list = [p.image_url, ...(Array.isArray(p.images) ? p.images : []), ...(Array.isArray(p.gallery) ? p.gallery : []), ...(Array.isArray(p.image_urls) ? p.image_urls : [])]
    .map((x) => (typeof x === 'string' ? x : x && x.url))
    .filter(Boolean);
  return Array.from(new Set(list));
};

export default function ProductDetailModal({ product, kind = 'product', remainingDays, isLight = true, onClose, onShare }) {
  useDialogBehavior(Boolean(product), onClose);
  const [imgIdx, setImgIdx] = useState(0);
  useEffect(() => { setImgIdx(0); }, [product]);
  useEffect(() => { if (product) track('product_modal_open', product.title || product.nombre); }, [product]);
  if (!product || typeof document === 'undefined') return null;

  const title = product.title || product.nombre || 'Producto';
  const gallery = getGallery(product);
  const origRaw = Number(product.original_price || 0);
  const orig = origRaw > 0 && origRaw < 100 ? origRaw * 1000 : origRaw; // misma regla que la tarjeta
  const price = Number(product.discount_price || product.precio || 0);
  const pct = product.discount_percentage || (orig > price && price > 0 ? Math.round((1 - price / orig) * 100) : 0);
  const link = product.affiliate_link || product.link || product.url || '#';
  const dark = !isLight;

  return createPortal(
    <div
      className="fixed inset-0 z-[110] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
      data-testid="product-modal-overlay"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="product-modal-title"
        data-testid="product-modal"
        data-kind={kind}
        onClick={(e) => e.stopPropagation()}
        className={`relative w-full sm:max-w-2xl max-h-[94dvh] overflow-y-auto rounded-t-2xl sm:rounded-2xl shadow-2xl border ${dark ? 'bg-neutral-900 text-neutral-100 border-neutral-700' : 'bg-white text-gray-900 border-gray-200'}`}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar detalle"
          data-testid="product-modal-close"
          className={`sticky top-2 float-right mr-2 mt-2 z-10 min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center shadow ${dark ? 'bg-neutral-800 hover:bg-neutral-700 text-white' : 'bg-white hover:bg-gray-100 text-gray-800 border border-gray-300'}`}
        >
          <X className="w-5 h-5" aria-hidden="true" />
        </button>

        <div className="sm:flex sm:gap-5 p-4 sm:p-6">
          <div className="sm:w-1/2 shrink-0">
            <div className="bg-white rounded-xl flex items-center justify-center h-56 sm:h-72 overflow-hidden border border-gray-200">
              {gallery.length > 0 ? (
                <img src={gallery[imgIdx] || gallery[0]} alt={title} className="max-h-full max-w-full object-contain p-3" decoding="async" />
              ) : (
                <span className="text-5xl" aria-hidden="true">🛍️</span>
              )}
            </div>
            {gallery.length > 1 && (
              <div className="mt-2 flex gap-2 overflow-x-auto" role="list" aria-label="Galería">
                {gallery.map((src, i) => (
                  <button
                    key={src + i}
                    type="button"
                    role="listitem"
                    onClick={() => setImgIdx(i)}
                    aria-label={`Ver imagen ${i + 1}`}
                    aria-current={i === imgIdx ? 'true' : undefined}
                    className={`w-14 h-14 shrink-0 rounded-lg bg-white border-2 overflow-hidden ${i === imgIdx ? 'border-[#3483FA]' : 'border-gray-200'}`}
                  >
                    <img src={src} alt="" className="w-full h-full object-contain" loading="lazy" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="mt-4 sm:mt-0 flex-1 min-w-0 flex flex-col">
            {kind === 'exclusive' && <span className="self-start mb-1 text-[11px] font-black uppercase tracking-wider px-2 py-0.5 rounded bg-yellow-400 text-black">Terminal exclusiva</span>}
            <h2 id="product-modal-title" className="text-lg sm:text-xl font-bold leading-snug break-words">{title}</h2>

            <div className="mt-3">
              {orig > price && price > 0 && <span className={`block text-sm line-through ${dark ? 'text-neutral-400' : 'text-gray-500'}`}>{money(orig)}</span>}
              <div className="flex items-baseline flex-wrap gap-x-2">
                <span className="text-3xl font-black">{money(price) || 'Consulta el precio'}</span>
                {pct > 0 && <span className={`text-sm font-bold ${dark ? 'text-[#3ddc84]' : 'text-[#00863F]'}`}>{pct}% OFF</span>}
              </div>
              {orig > price && price > 0 && <p className={`text-sm font-medium ${dark ? 'text-[#3ddc84]' : 'text-[#00863F]'}`}>Ahorras {money(orig - price)}</p>}
              {product.installments_text && <p className={`text-sm font-medium ${dark ? 'text-[#3ddc84]' : 'text-[#00863F]'}`}>{product.installments_text}</p>}
              {product.shipping_text && <p className={`text-sm font-semibold ${dark ? 'text-[#3ddc84]' : 'text-[#00863F]'}`}>{product.shipping_text}</p>}
            </div>

            {product.coupon && (
              <div className={`mt-3 rounded-lg border border-dashed px-3 py-2 ${dark ? 'bg-[#00a650]/15 border-[#00a650]/50 text-[#5fd99a]' : 'bg-[#E8F5EE] border-[#00A650]/50 text-[#00663a]'}`}>
                <p className="text-xs">Cupón para este producto:</p>
                <p className="text-base font-bold break-all">{product.coupon}</p>
              </div>
            )}

            {remainingDays != null && (
              <p className={`mt-3 text-xs ${dark ? 'text-neutral-400' : 'text-gray-600'}`}>
                ⏳ Publicada aquí {remainingDays === 1 ? 'por 1 día más' : `por ${remainingDays} días más`}
              </p>
            )}

            {product.description && (
              <p className={`mt-3 text-sm leading-relaxed whitespace-pre-line break-words ${dark ? 'text-neutral-300' : 'text-gray-700'}`}>{product.description}</p>
            )}

            <div className="mt-5 flex flex-col sm:flex-row gap-2">
              <a
                href={link}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="product-modal-buy"
                onClick={() => track(kind === 'exclusive' ? 'terminal_click' : 'product_click', product.title || product.nombre)}
                className="flex-1 min-h-[48px] rounded-md bg-[#3483FA] hover:bg-[#2968C8] text-white font-bold text-sm flex items-center justify-center gap-2 px-4"
              >
                {kind === 'exclusive' ? 'Comprar ahora' : 'Ver en Mercado Libre'} <ExternalLink className="w-4 h-4" aria-hidden="true" />
                <span className="sr-only">(se abre en otra pestaña)</span>
              </a>
              <button
                type="button"
                onClick={onShare}
                data-testid="product-modal-share"
                className={`min-h-[48px] rounded-md font-bold text-sm flex items-center justify-center gap-2 px-4 border ${dark ? 'border-neutral-600 hover:bg-neutral-800 text-neutral-100' : 'border-[#3483FA] text-[#2968C8] hover:bg-[#e3edfb]'}`}
              >
                <Share2 className="w-4 h-4" aria-hidden="true" /> Compartir
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

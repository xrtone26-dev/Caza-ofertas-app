import React, { useState, useEffect, useCallback, useRef, useMemo, lazy, Suspense } from 'react';
import './App.css';
import {
  Sparkles,
  Tag,
  Search,
  X,
  ArrowLeft,
  Lock,
  ChevronLeft,
  SlidersHorizontal,
  ChevronRight,
  ExternalLink,
  Settings,
  User,
  HelpCircle,
  Volume2,
  VolumeX,
  Play,
  Pause,
  Heart,
  ThumbsUp,
  ThumbsDown,
  Share2,
  ChevronUp,
  ChevronDown,
  Package,
  ShoppingCart,
  ShieldCheck,
  Headphones,
  Award,
  TrendingDown,
  Star,
  Check,
  RefreshCw,
  Wifi,
  FileText,
  CreditCard,
  Battery,
  BatteryCharging,
  Maximize2,
  Scale,
  Bluetooth,
  Truck,
  DollarSign,
  Calendar,
  Smartphone,
  Users,
  Copy,
  Building2,
  Briefcase,
  ArrowRight,
  Sun,
  Moon
} from 'lucide-react';
import {
  FaWhatsapp,
  FaTelegram,
  FaFacebook,
  FaYoutube,
  FaInstagram,
  FaTiktok
} from "react-icons/fa";
import axios from 'axios';
import { createPortal } from 'react-dom';
import useEmblaCarousel from 'embla-carousel-react';
import { ML_CATEGORIES, classifyProduct, getCategoryById } from './utils/categories';
import { motion, AnimatePresence } from 'framer-motion';
import ChatbotWidget from './components/ChatbotWidget';
// import ProfileModal from './components/ProfileModal'; // COMENTADO: Módulo de perfil de usuario normal deshabilitado
import AdminDashboard, { decodeCoupon } from './components/AdminDashboard'; 
import {
  SectionHeader,
  AmountSearchInput,
  CarouselArrows,
  SwipeHint,
  CouponCard,
  CouponCopyDialog,
  CombineBanner,
  useDialogBehavior,
  formatMoney,
  getBenefit,
  formatLongDate,
} from './components/ui';
import { BANKS, resolveBank } from './components/bankCatalog';
import { ShareMenu, parseShareParams, clearShareParams } from './components/shareKit';
import ProductDetailModal from './components/ProductDetailModal';
import { SOCIAL_LINKS } from './siteConfig';

export const BACKEND_URL = 'https://caza-ofertas-backend.onrender.com';
import { initMetrics, track } from './metrics';
import { useUserAccount, AccountChip, AccountModal } from './components/UserAccount';

const API = BACKEND_URL;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
// El backend conserva los productos 30 días (índice TTL en created_at) y es quien decide qué se sirve.
// El catálogo usa la misma ventana; antes ocultaba todo lo mayor a 7 días y quedaba vacío
// mientras el chatbot (que pedía /products sin ese filtro) sí mostraba ofertas.
const PRODUCT_VISIBLE_MS = 30 * 24 * 60 * 60 * 1000;
// Cada cuánto se refresca el catálogo mientras la pestaña está visible.
// Antes eran 30 s (≈190 KB comprimidos por petición); el backend ya cachea 60 s.
const CATALOG_REFRESH_MS = 5 * 60 * 1000;
// Cuántos productos se pintan a la vez en el carrusel (antes se pintaban los ~1 900).
const WHATSAPP_GROUP_URL = 'https://chat.whatsapp.com/IRASJWGThXcLi0VcBLolUi?mode=hqrt1';

// ==========================================
// RUTAS (hash): cada apartado y cada categoría tienen su propia vista.
//   #/                  inicio        #/ofertas/celulares  ofertas de una categoría
//   #/cupones           cupones       #/bancos             promociones bancarias
//   #/ofertas           todas         #/terminales  #/videos  #/juegos  #/unete
// Se usa hash para que funcione sin configurar el servidor y el botón "atrás" del navegador funcione.
// ==========================================
// Bloques del inicio que se conservan en el código pero ya no se dibujan:
// las secciones se abren desde la barra amarilla y las categorías desde el menú "Categorías".
const SHOW_HOME_SECTION_TILES = false;
const SHOW_HOME_CATEGORY_GRID = false;
// Vista previa corta de 6 ofertas; en el inicio ahora se muestra la sección completa de Ofertas.
const SHOW_HOME_OFFERS_PREVIEW = false;
// Portada grande con logo 3D (diseño anterior). El inicio usa ahora un banner compacto estilo marketplace.
const SHOW_FULL_HERO = false;
// Accesos de WhatsApp redundantes (la barra verde superior ya los ofrece): ocultos tras banderas.
const SHOW_HEADER_WHATSAPP = false;
const SHOW_HERO_CTAS = false;

const PRODUCTS_PAGE_SIZE = 12;
const DISCOUNT_STEPS = [70, 60, 50, 40, 30, 25];
const BUDGET_RANGES = [
  { id: 'b1', label: 'Hasta $500', min: '', max: '500' },
  { id: 'b2', label: '$500 a $1,000', min: '500', max: '1000' },
  { id: 'b3', label: '$1,000 a $5,000', min: '1000', max: '5000' },
  { id: 'b4', label: 'Más de $5,000', min: '5000', max: '' },
];
const MSI_RE = /sin intereses|msi/i;

const SORT_OPTIONS = [
  { id: 'relevance', label: 'Más relevantes' },
  { id: 'price_asc', label: 'Menor precio' },
  { id: 'price_desc', label: 'Mayor precio' },
  { id: 'discount', label: 'Mayor descuento' },
];

const toNumber = (v) => {
  const n = Number(String(v == null ? '' : v).replace(/[^\d.]/g, ''));
  return Number.isFinite(n) ? n : 0;
};

// Mismo cálculo de descuento que usa la tarjeta (precio anterior < 100 se interpreta en miles).
const getProductDiscountPct = (p) => {
  const orig = Number(p && p.original_price) || 0;
  const origNum = orig < 100 && orig > 0 ? orig * 1000 : orig;
  const price = Number(p && p.discount_price) || 0;
  if (p && p.discount_percentage) return Number(p.discount_percentage) || 0;
  return origNum > price && price > 0 ? Math.round((1 - price / origNum) * 100) : 0;
};

const stripAccents = (v) => String(v == null ? '' : v).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

// Llegada por enlace compartido: centra la tarjeta y la resalta con un pulso sutil.
function highlightSharedElement(el) {
  if (!el) return;
  try {
    el.style.scrollMarginTop = '150px';
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.setAttribute('data-shared-highlight', 'true');
    if (typeof el.animate === 'function') {
      el.animate(
        [
          { boxShadow: '0 0 0 0 rgba(255,230,0,0)' },
          { boxShadow: '0 0 0 6px rgba(255,230,0,0.9)' },
          { boxShadow: '0 0 0 0 rgba(255,230,0,0)' },
        ],
        { duration: 1500, iterations: 3 },
      );
    }
    setTimeout(() => { try { el.removeAttribute('data-shared-highlight'); } catch (e) { /* nodo ya retirado */ } }, 5000);
  } catch (e) { /* sin scroll suave */ }
}

const SECTION_SLUGS = {
  inicio: '',
  cupones: 'cupones',
  bancarios: 'bancos',
  productos: 'ofertas',
  exclusivos: 'terminales',
  reels: 'videos',
  juegos: 'juegos',
  trabaja: 'unete',
};
const SLUG_TO_SECTION = Object.fromEntries(Object.entries(SECTION_SLUGS).map(([k, v]) => [v, k]));

function parseHash(hash) {
  const parts = String(hash || '').replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  const section = SLUG_TO_SECTION[parts[0] || ''] || 'inicio';
  const category = section === 'productos' && parts[1] && getCategoryById(parts[1]) ? parts[1] : null;
  return { section, category };
}

function buildHash(section, category) {
  const slug = SECTION_SLUGS[section] || '';
  if (!slug) return '#/';
  return category && section === 'productos' ? `#/${slug}/${category}` : `#/${slug}`;
}

// Navegación principal: etiqueta corta + qué encuentra el visitante en cada sección.
const MOBILE_TABS = [
  { id: 'inicio', icon: '🏠', label: 'Inicio' },
  { id: 'cupones', icon: '🎟️', label: 'Cupones' },
  { id: 'productos', icon: '🔥', label: 'Ofertas' },
  { id: 'bancarios', icon: '💳', label: 'Bancos' },
  { id: 'juegos', icon: '🎮', label: 'Juegos' },
  { id: 'exclusivos', icon: '⭐', label: 'Terminales' },
  { id: 'reels', icon: '📺', label: 'Videos' },
  { id: 'trabaja', icon: '💼', label: 'Únete' },
];

// La barra inferior del celular muestra estas 4 + "Más" (el resto va dentro de "Más").
const MOBILE_PRIMARY_TAB_IDS = ['inicio', 'productos', 'cupones', 'juegos'];
const MOBILE_MORE_TABS = [
  { id: 'bancarios', icon: '💳', label: 'Bancos', hint: 'Promociones y meses sin intereses con tu banco' },
  { id: 'exclusivos', icon: '⭐', label: 'Terminales', hint: 'Cobra con tarjeta y recibe tu dinero al instante' },
  { id: 'reels', icon: '📺', label: 'Videos', hint: 'Productos probados en video' },
  { id: 'trabaja', icon: '💼', label: 'Únete', hint: 'Trabaja con nosotros' },
];

// ==========================================
// JUEGOS: CARGA DIFERIDA (no pesan hasta que alguien llega a la sección)
// ==========================================
const loadGamesZone = () => import('./components/GamesZone');
let GamesZoneLazy = lazy(loadGamesZone);
// Si la descarga falla (mala conexión o versión nueva publicada) se crea un lazy nuevo para reintentar.
const resetGamesZone = () => { GamesZoneLazy = lazy(loadGamesZone); };

class GamesErrorBoundary extends React.Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  retry = () => { resetGamesZone(); this.setState({ failed: false }); };
  render() {
    if (this.state.failed) return this.props.renderFallback(this.retry);
    return this.props.children;
  }
}

// Monta a sus hijos solo cuando el bloque está cerca de la pantalla.
function LazyMount({ children, placeholder = null, rootMargin = '400px' }) {
  const ref = useRef(null);
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (show) return undefined;
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setShow(true);
      return undefined;
    }
    const io = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setShow(true);
        io.disconnect();
      }
    }, { rootMargin });
    io.observe(el);
    return () => io.disconnect();
  }, [show, rootMargin]);
  return <div ref={ref}>{show ? children : placeholder}</div>;
}

function GamesZoneLoader(props) {
  const Comp = GamesZoneLazy;
  return <Comp {...props} />;
}

function GamesPlaceholder({ isLight, status = 'loading', onRetry, fill = false }) {
  const isError = status === 'error';
  return (
    <div
      role={isError ? 'alert' : 'status'}
      aria-live="polite"
      className={`rounded-lg border px-5 py-12 text-center flex flex-col items-center gap-3 justify-center ${fill ? 'flex-1 min-h-0' : 'min-h-[320px]'} ${
        isLight ? 'bg-white border-gray-200 text-gray-700' : 'bg-neutral-900 border-neutral-800 text-neutral-200'
      }`}
    >
      <div className={`text-4xl ${isError ? '' : 'animate-pulse'}`} aria-hidden="true">{isError ? '⚠️' : '🎮'}</div>
      <p className="text-base font-bold">{isError ? 'No pudimos cargar los juegos' : 'Preparando los juegos…'}</p>
      <p className="text-sm max-w-sm opacity-80">
        {isError ? 'Revisa tu conexión e inténtalo de nuevo. Las ofertas siguen funcionando con normalidad.' : 'Solo tarda un momento.'}
      </p>
      {isError && onRetry && (
        <button type="button" onClick={onRetry} className="min-h-[44px] px-5 rounded-md bg-[#2968C8] hover:bg-[#1f55a8] text-white font-semibold text-sm">
          Reintentar
        </button>
      )}
    </div>
  );
}

// ==========================================
// FUNCIONES UTILITARIAS Y DE SEGURIDAD
// ==========================================
export const getSafeId = (item) => {
  if (!item) return null;
  if (typeof item === 'string' || typeof item === 'number')
    return String(item);
  const keysToTry = ['id','_id','offer_id','product_id','Id','ID','uuid','key'];
  for (let key of keysToTry) {
    if (item[key] !== undefined && item[key] !== null) {
      const val = item[key];
      if (typeof val === 'string' || typeof val === 'number')
        return String(val);
      if (typeof val === 'object' && val.$oid) return String(val.$oid);
      if (typeof val === 'object' && typeof val.toString === 'function') {
        const res = val.toString();
        if (res !== '[object Object]') return res;
      }
    }
  }
  const anyIdKey = Object.keys(item).find((k) => k.toLowerCase().includes('id'));
  if (anyIdKey && item[anyIdKey] !== undefined && item[anyIdKey] !== null) {
    const val = item[anyIdKey];
    if (typeof val === 'string' || typeof val === 'number')
      return String(val);
    if (typeof val === 'object' && val.$oid) return String(val.$oid);
  }
  return null;
};

const isProductFresh = (product) => {
  if (!product) return false;
  if (product.active === false) return false;

  // Se toma la fecha MÁS RECIENTE disponible (un producto que el bot actualiza hoy sigue vigente).
  const times = [
    product.updated_at, product.updatedAt, product.created_at, product.createdAt, product.date, product.fecha,
  ]
    .map((v) => (v ? new Date(v).getTime() : NaN))
    .filter((t) => !isNaN(t));

  if (times.length === 0) return true;

  return Date.now() - Math.max(...times) <= PRODUCT_VISIBLE_MS;
};

const getRemainingDays = (product) => {
  const rawDate =
    product?.created_at ||
    product?.createdAt ||
    product?.updated_at ||
    product?.updatedAt ||
    product?.date ||
    product?.fecha;

  if (!rawDate) return 7;

  const publishedTime = new Date(rawDate).getTime();
  if (isNaN(publishedTime)) return 7;

  const elapsedMs = Date.now() - publishedTime;
  const remainingMs = SEVEN_DAYS_MS - elapsedMs;
  const daysLeft = Math.ceil(remainingMs / (24 * 60 * 60 * 1000));

  return Math.min(7, Math.max(1, daysLeft));
};

export const getBankInfo = (title = '') => {
  const t = (title || '').toLowerCase();
  if (t.includes('bbva')) {
    return { name: 'BBVA', logo: 'https://upload.wikimedia.org/wikipedia/commons/2/2b/BBVA_2019.svg' };
  } else if (t.includes('santander')) {
    return { name: 'SANTANDER', logo: 'https://upload.wikimedia.org/wikipedia/commons/b/b8/Banco_Santander_Logotipo.svg' };
  } else if (t.includes('banorte')) {
    return { name: 'BANORTE', logo: 'https://upload.wikimedia.org/wikipedia/commons/5/5a/Banorte_logo.svg' };
  } else if (t.includes('citibanamex') || t.includes('banamex')) {
    return { name: 'CITIBANAMEX', logo: 'https://upload.wikimedia.org/wikipedia/commons/1/1a/Citibanamex_logo.svg' };
  } else if (t.includes('hsbc')) {
    return { name: 'HSBC', logo: 'https://upload.wikimedia.org/wikipedia/commons/a/aa/HSBC_logo_%282018%29.svg' };
  } else if (t.includes('nu')) {
    return { name: 'NU', logo: 'https://upload.wikimedia.org/wikipedia/commons/f/f7/Nu_logo.svg' };
  } else if (t.includes('amex') || t.includes('american express')) {
    return { name: 'AMEX', logo: 'https://upload.wikimedia.org/wikipedia/commons/3/30/American_Express_logo_%282018%29.svg' };
  }
  return { name: 'BANCO', logo: null };
};

// ==========================================
// CONTADOR CIRCULAR
// ==========================================
function VisitorCounter({ isLight, compact = false }) {
  const [count, setCount] = useState(() => {
    try {
      const visited = sessionStorage.getItem('cazaSessionVisited');
      const saved = localStorage.getItem('cazaRealVisitorCount');
      if (!visited) {
        sessionStorage.setItem('cazaSessionVisited', 'true');
        const newCount = saved ? Number(saved) + 1 : 1;
        localStorage.setItem('cazaRealVisitorCount', newCount);
        return newCount;
      }
      return saved ? Number(saved) : 1;
    } catch {
      return 1;
    }
  });

  return (
    <div 
      className={`${compact ? 'w-10 h-10' : 'w-10 h-10 sm:w-11 sm:h-11 md:w-12 md:h-12'} rounded-full ${compact ? 'shadow-md' : 'shadow-2xl'} flex flex-col items-center justify-center border-2 transition-all hover:scale-110 cursor-default select-none shrink-0 ${
        isLight 
          ? 'bg-white text-[#2968C8] border-gray-200' 
          : 'bg-neutral-900 text-yellow-400 border-yellow-400/50'
      }`}
      title={`Visitantes: ${count.toLocaleString()}`}
    >
      <Users className="w-3 h-3 sm:w-3.5 sm:h-3.5 mb-0.5 animate-pulse" />
      <span className="text-[9px] sm:text-[10px] font-black leading-none">{count}</span>
    </div>
  );
}

// ==========================================
// CUBO 3D
// ==========================================
function FeatureCube({ isLight, isMobileDevice }) {
  const [rotation, setRotation] = useState({ x: 0, y: 0, z: 0 });
  const requestRef = useRef();
  const startTimeRef = useRef(performance.now());

  const animate = useCallback((time) => {
    const elapsed = (time - startTimeRef.current) * 0.001;
    setRotation({
      x: Math.sin(elapsed * 0.6) * 55, 
      y: elapsed * 35,                                     
      z: Math.sin(elapsed * 0.4) * 20, 
    });
    requestRef.current = requestAnimationFrame(animate);
  }, []);

  useEffect(() => {
    requestRef.current = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(requestRef.current);
  }, [animate]);

  const neonShadow = `0 0 15px rgba(0,229,255,0.5), inset 0 0 15px rgba(0,229,255,0.3)`;
  const cubeSize = isMobileDevice ? 200 : 280;
  const tz = cubeSize / 2;

  const baseFaceClasses = `absolute p-4 md:p-6 flex flex-col justify-between backdrop-blur-xl transition-colors border-[4px] border-dotted border-[#00e5ff] ${
    isLight 
      ? 'bg-white/90 text-gray-800' 
      : 'bg-neutral-900/90 text-neutral-100'
  }`;

  const iconContainerClasses = `w-11 h-11 md:w-14 md:h-14 rounded-2xl flex-shrink-0 flex items-center justify-center mb-2 md:mb-4 border-2 shadow-[0_0_10px_rgba(0,229,255,0.4)] ${
    isLight 
      ? 'bg-[#e0ffff] text-[#00b3cc] border-[#00e5ff]' 
      : 'bg-[#00e5ff]/10 text-[#00e5ff] border-[#00e5ff]/50'
  }`;

  const badgeClasses = `text-[8px] md:text-[9px] font-black uppercase tracking-wider px-2 py-1 rounded-full border self-start shadow-[0_0_8px_rgba(0,229,255,0.3)] ${
    isLight 
      ? 'bg-[#e0ffff] text-[#00606b] border-[#00a9b8]' 
      : 'bg-[#00e5ff]/10 text-[#00e5ff] border-[#00e5ff]/30'
  }`;

  const faces = [
    {
      id: 'front',
      transform: `translateZ(${tz}px)`,
      icon: Tag,
      title: 'Cupones Exclusivos',
      desc: 'Códigos de descuento únicos y de alto valor que no encontrarás en ningún otro lugar.',
      badge: 'Ahorro Garantizado'
    },
    {
      id: 'back',
      transform: `rotateY(180deg) translateZ(${tz}px)`,
      icon: ShieldCheck,
      title: 'Productos Verificados',
      desc: 'Analizamos reseñas, calidad y reputación para recomendarte solo lo mejor.',
      badge: '100% Confiable'
    },
    {
      id: 'right',
      transform: `rotateY(90deg) translateZ(${tz}px)`,
      icon: Headphones,
      title: 'Atención Personalizada',
      desc: '¿Buscas algo muy específico? Nuestro equipo te ayuda a rastrearlo al mejor precio.',
      badge: 'Soporte Directo'
    },
    {
      id: 'left',
      transform: `rotateY(-90deg) translateZ(${tz}px)`,
      icon: Award,
      title: 'Alertas en Comunidad',
      desc: 'Entérate antes que nadie de cupones relámpago, remates y errores de precio activos.',
      badge: 'Comunidad Activa'
    },
    {
      id: 'top',
      transform: `rotateX(90deg) translateZ(${tz}px)`,
      icon: TrendingDown,
      title: 'Precios Bajos',
      desc: 'Monitoreamos el mercado para asegurarnos de que siempre obtengas la mejor oferta.',
      badge: 'Monitoreo 24/7'
    },
    {
      id: 'bottom',
      transform: `rotateX(-90deg) translateZ(${tz}px)`,
      icon: Lock,
      title: 'Compras Seguras',
      desc: 'Enlaces directos a plataformas oficiales como Mercado Libre para tu tranquilidad.',
      badge: 'Sin Riesgos'
    }
  ];

  return (
    <div 
      className="relative mx-auto pointer-events-none"
      style={{ perspective: '1000px', width: `${cubeSize}px`, height: `${cubeSize}px` }}
    >
      <div 
        className="w-full h-full relative"
        style={{ 
          transformStyle: 'preserve-3d', 
          transform: `rotateX(${rotation.x}deg) rotateY(${rotation.y}deg) rotateZ(${rotation.z}deg)` 
        }}
      >
        {faces.map((face) => {
          const Icon = face.icon;
          return (
            <div 
              key={face.id} 
              className={baseFaceClasses}
              style={{ 
                transform: face.transform, 
                backfaceVisibility: 'hidden',
                boxShadow: neonShadow,
                boxSizing: 'border-box',
                width: `${cubeSize}px`,
                height: `${cubeSize}px`,
              }}
            >
              <div className="flex justify-between items-start">
                <div className={iconContainerClasses}>
                  <Icon className="w-5 h-5 md:w-7 md:h-7" />
                </div>
                <span className={badgeClasses}>{face.badge}</span>
              </div>
              <div className="flex-1">
                <h3 className="text-base md:text-xl font-black tracking-tight mb-1 md:mb-2 leading-tight">{face.title}</h3>
                <p className={`text-[10px] md:text-xs leading-relaxed opacity-80 font-medium ${isLight ? 'text-gray-600' : 'text-neutral-300'}`}>
                  {face.desc}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ==========================================
// REELS PLAYER
// ==========================================
function YoutubeReelsPlayer({ videos, setTiktokVideos, setToastMessage, setShowToast, isLight, immersive = false, onExit }) {
  const getInitialIndex = () => {
    try {
      const wanted = new URLSearchParams(window.location.search).get('video');
      const idx = wanted ? (videos || []).findIndex((v) => String(v.id) === wanted) : -1;
      return idx >= 0 ? idx : 0;
    } catch {
      return 0;
    }
  };
  const [currentIndex, setCurrentIndex] = useState(getInitialIndex);
  const [userReactions, setUserReactions] = useState(() => {
    try { return JSON.parse(localStorage.getItem('CapiBaraVideoReactions') || '{}'); } catch { return {}; }
  });
  const [showShareMenu, setShowShareMenu] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const [isPlaying, setIsPlaying] = useState(true);
  const feedRef = useRef(null);
  const iframeRef = useRef(null);

  useEffect(() => {
    setIsPlaying(true);
    setShowShareMenu(false);
  }, [currentIndex]);

  // Al abrir con ?video=ID, posiciona el feed en ese video.
  useEffect(() => {
    const el = feedRef.current;
    if (el && currentIndex > 0) el.scrollTop = currentIndex * el.clientHeight;
  }, []); // solo al montar
  // Si los videos llegan después de abrir el enlace compartido, se enfoca el video pedido en cuanto aparece.
  const sharedVideoAppliedRef = useRef(currentIndex > 0);
  useEffect(() => {
    if (sharedVideoAppliedRef.current) return;
    let wanted = null;
    try { wanted = new URLSearchParams(window.location.search).get('video'); } catch { /* sin query */ }
    if (!wanted) { sharedVideoAppliedRef.current = true; return; }
    const idx = (videos || []).findIndex((v) => String(v.id) === wanted);
    if (idx < 0) return;
    sharedVideoAppliedRef.current = true;
    setCurrentIndex(idx);
    const el = feedRef.current;
    if (el) el.scrollTop = idx * el.clientHeight;
  }, [videos]);

  // Métricas: video visto (una vez por sesión y video, lo deduplica el servidor) y cambios de video.
  const metricPrevVideoRef = useRef(null);
  useEffect(() => {
    const v = (videos || [])[currentIndex];
    if (!v) return;
    const label = v.title || v.id;
    track('video_view', label);
    if (metricPrevVideoRef.current !== null && metricPrevVideoRef.current !== label) track('video_change', label);
    metricPrevVideoRef.current = label;
  }, [currentIndex, videos]);

  useEffect(() => {
    if (!immersive || !onExit) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onExit(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [immersive, onExit]);

  if (!videos || videos.length === 0) {
    return (
      <div className="text-center py-12 text-neutral-400 font-bold">
        No hay videos disponibles en este momento. Agrega algunos desde el panel de administración. 🎬
      </div>
    );
  }

  const total = videos.length;
  const safeIndex = currentIndex >= total ? 0 : currentIndex;

  const getYouTubeId = (url) => {
    if (!url) return '';
    if (url.includes('shorts/')) return url.split('shorts/')[1]?.split('?')[0];
    if (url.includes('youtu.be/')) return url.split('youtu.be/')[1]?.split('?')[0];
    if (url.includes('watch?v=')) return url.split('watch?v=')[1]?.split('&')[0];
    return url;
  };

  const getYouTubeEmbedUrl = (url) => {
    const ytId = getYouTubeId(url);
    return `https://www.youtube.com/embed/${ytId}?enablejsapi=1&autoplay=1&mute=${isMuted ? 1 : 0}&loop=1&playlist=${ytId}&controls=0&modestbranding=1&rel=0&showinfo=0&disablekb=1&iv_load_policy=3&playsinline=1&fs=0`;
  };

  const postToPlayer = (func) => {
    const win = iframeRef.current && iframeRef.current.contentWindow;
    if (win) win.postMessage(JSON.stringify({ event: 'command', func, args: '' }), '*');
  };

  const togglePlay = () => {
    const nextState = !isPlaying;
    setIsPlaying(nextState);
    postToPlayer(nextState ? 'playVideo' : 'pauseVideo');
  };

  const toggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    postToPlayer(next ? 'mute' : 'unMute');
  };

  const goTo = (index) => {
    const el = feedRef.current;
    const target = ((index % total) + total) % total;
    if (el) el.scrollTo({ top: target * el.clientHeight, behavior: 'smooth' });
    setCurrentIndex(target);
  };

  // Mientras se desliza, calcula qué video ocupa la pantalla (cuenta trivial; se hace en cada evento de scroll).
  const handleScroll = () => {
    const el = feedRef.current;
    if (!el || !el.clientHeight) return;
    const idx = Math.min(total - 1, Math.max(0, Math.round(el.scrollTop / el.clientHeight)));
    setCurrentIndex((prev) => (prev === idx ? prev : idx));
  };

  const handleKeyDown = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); goTo(safeIndex + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); goTo(safeIndex - 1); }
    else if (e.key === ' ' || e.key === 'k') { e.preventDefault(); togglePlay(); }
    else if (e.key === 'm') { e.preventDefault(); toggleMute(); }
  };

  const baseCount = (video, type) => {
    const field = type === 'like' ? 'likes' : type === 'dislike' ? 'dislikes' : 'hearts';
    return Number(video[field]) || 0;
  };
  const countOf = (video, type) => baseCount(video, type) + (userReactions[video.id] === type ? 1 : 0);

  const handleReaction = (video, type) => {
    // Se guarda solo al reaccionar (nunca al montar), para no pisar datos ya guardados.
    const next = { ...userReactions };
    if (userReactions[video.id] === type) delete next[video.id];
    else { next[video.id] = type; track('video_reaction', type); }
    setUserReactions(next);
    try { localStorage.setItem('CapiBaraVideoReactions', JSON.stringify(next)); } catch { /* sin almacenamiento */ }
  };

  const railBtn = (active, activeCls) =>
    `w-12 h-12 sm:w-14 sm:h-14 [@media(max-height:520px)]:w-10 [@media(max-height:520px)]:h-10 rounded-full border-2 flex items-center justify-center transition-all shadow-lg active:scale-90 ${
      active ? `${activeCls} border-white scale-110` : 'bg-black/60 text-white border-white/30 hover:bg-black/80'
    }`;

  const content = (
    <div
      className={immersive ? 'fixed inset-0 z-[90] bg-neutral-950 flex items-center justify-center overflow-hidden box-border p-1.5 sm:p-2 [@media(min-width:768px)_and_(min-height:600px)]:gap-6' : 'flex items-center justify-center gap-4 w-full'}
      data-testid={immersive ? 'video-fullscreen' : 'video-feed-wrap'}
      role={immersive ? 'dialog' : undefined}
      aria-label={immersive ? 'Videos' : undefined}
    >
      <div
        className={immersive
          ? 'relative box-border h-full w-full max-w-full max-h-[100dvh] rounded-2xl [@media(min-width:768px)_and_(min-height:600px)]:w-auto [@media(min-width:768px)_and_(min-height:600px)]:aspect-[9/16] bg-black overflow-hidden [@media(min-width:768px)_and_(min-height:600px)]:shadow-[0_0_60px_rgba(0,0,0,0.8)]'
          : 'relative w-full max-w-[420px] h-[min(calc(100dvh-230px),760px)] min-h-[440px] rounded-3xl overflow-hidden border-4 border-black bg-black shadow-[8px_8px_0px_0px_rgba(0,0,0,1)]'}
      >
        <div
          ref={feedRef}
          onScroll={handleScroll}
          onKeyDown={handleKeyDown}
          tabIndex={0}
          role="region"
          aria-roledescription="carrusel vertical"
          aria-label={`Videos, ${safeIndex + 1} de ${total}. Desliza hacia arriba o abajo para cambiar.`}
          data-testid="video-feed"
          className="h-full w-full overflow-y-scroll overflow-x-hidden snap-y snap-mandatory overscroll-contain focus:outline-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          style={{ scrollSnapType: 'y mandatory', WebkitOverflowScrolling: 'touch' }}
        >
          {videos.map((video, i) => {
            const isActive = i === safeIndex;
            const rx = userReactions[video.id];
            const isYt = /(?:youtube\.com|youtu\.be)\//i.test(String(video.url || ''));
            const isExternalVideo = /^https:\/\//i.test(String(video.url || '')) && !isYt;
            const ytId = isExternalVideo ? '' : getYouTubeId(video.url);
            const poster = video.imageUrl || video.image_url || (ytId ? `https://img.youtube.com/vi/${ytId}/hqdefault.jpg` : '');
            const buyImg = video.imageUrl || video.image_url;
            return (
              <section
                key={video.id || i}
                data-testid="video-slide"
                data-active={isActive ? 'true' : 'false'}
                aria-label={video.title}
                className="relative h-full w-full snap-start snap-always overflow-hidden bg-black select-none"
                style={{ scrollSnapAlign: 'start', scrollSnapStop: 'always' }}
              >
                {/* Video (solo el activo carga el reproductor) */}
                <div className="absolute inset-0 overflow-hidden bg-black">
                  {poster && <img src={poster} alt="" className="absolute inset-0 w-full h-full object-cover opacity-70" loading="lazy" />}
                  {isActive && isExternalVideo && (
                    <div className="absolute inset-0 z-20 flex items-center justify-center p-6 pointer-events-none">
                      <a
                        href={video.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid="video-external-link"
                        className="pointer-events-auto inline-flex items-center gap-2 bg-white text-black font-black text-sm px-5 py-3 rounded-full shadow-lg"
                      >
                        <Play size={18} /> Ver video
                      </a>
                    </div>
                  )}
                  {isActive && !isExternalVideo && (
                    <iframe
                      ref={iframeRef}
                      src={getYouTubeEmbedUrl(video.url)}
                      data-testid="video-iframe"
                      className="absolute left-1/2 -translate-x-1/2 max-w-none border-0 pointer-events-none"
                      style={{ top: '-9%', height: '112%', aspectRatio: '16 / 9', width: 'auto', minWidth: '100%' }}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      title={video.title}
                    />
                  )}
                </div>

                {/* Toque en el video = pausar / reproducir */}
                <button
                  type="button"
                  onClick={isActive ? togglePlay : () => goTo(i)}
                  aria-label={isActive ? (isPlaying ? 'Pausar video' : 'Reproducir video') : 'Ver este video'}
                  data-testid="video-tap"
                  className="absolute inset-0 z-10 w-full h-full cursor-pointer"
                >
                  {isActive && !isPlaying && (
                    <span className="absolute inset-0 flex items-center justify-center bg-black/30">
                      <span className="w-20 h-20 rounded-full bg-black/60 border-2 border-white/60 flex items-center justify-center">
                        <Play size={36} className="text-white ml-1" />
                      </span>
                    </span>
                  )}
                </button>

                {/* Degradado inferior + info */}
                <div className="absolute inset-x-0 bottom-0 z-20 pointer-events-none min-w-0 overflow-hidden bg-gradient-to-t from-black/90 via-black/55 to-transparent pt-24 pb-[calc(1rem+env(safe-area-inset-bottom))] pl-4 pr-[4.5rem]">
                  <div className="flex items-center gap-2 mb-1">
                    <div className="w-7 h-7 rounded-full bg-yellow-400 text-black font-black flex items-center justify-center text-xs border-2 border-white">
                      {video.author ? video.author.charAt(0) : 'C'}
                    </div>
                    <span className="text-xs font-bold text-white">@{video.author || 'CapiBara'}</span>
                  </div>
                  <p className="text-sm font-bold text-white line-clamp-2 break-words [overflow-wrap:anywhere] mb-2 min-w-0" data-testid="video-title">{video.title}</p>
                  {video.buyUrl ? (
                    <a
                      href={video.buyUrl}
                      onClick={() => track('video_cta', video.title || video.id)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="pointer-events-auto inline-flex max-w-full items-center gap-2 bg-[#FFEA00] hover:bg-yellow-300 text-black border-2 border-black rounded-full py-2 pl-3 pr-2 font-black text-xs uppercase tracking-tight min-h-[44px]"
                    >
                      <ShoppingCart size={16} className="shrink-0" />
                      <span className="truncate">Comprar producto</span>
                      <span className="w-8 h-8 bg-white rounded-full border border-black overflow-hidden flex items-center justify-center shrink-0">
                        {buyImg ? <img src={buyImg} alt="" className="w-full h-full object-cover" /> : <Package size={16} />}
                      </span>
                    </a>
                  ) : (
                    <span className="inline-block text-[11px] font-bold uppercase tracking-wider text-neutral-300 bg-black/50 px-3 py-1.5 rounded-full">
                      Sin enlace de compra
                    </span>
                  )}
                </div>

                {/* Controles de la derecha (estilo TikTok) */}
                <div className="absolute right-2 sm:right-3 top-1/2 -translate-y-1/2 z-30 flex flex-col items-center gap-2.5 sm:gap-3 [@media(max-height:520px)]:gap-1 [@media(max-height:520px)]:top-auto [@media(max-height:520px)]:bottom-2 [@media(max-height:520px)]:translate-y-0">
                  <button
                    type="button"
                    onClick={() => handleReaction(video, 'heart')}
                    aria-pressed={rx === 'heart'}
                    aria-label={`Me encanta (${countOf(video, 'heart')})`}
                    data-testid="video-heart"
                    className="flex flex-col items-center gap-0.5"
                  >
                    <span className={railBtn(rx === 'heart', 'bg-pink-500 text-white')}>
                      <Heart size={22} className={rx === 'heart' ? 'fill-current' : ''} />
                    </span>
                    <span className="text-[11px] font-black text-white drop-shadow" aria-live="polite" data-testid="video-heart-count">{countOf(video, 'heart')}</span>
                    <span className="sr-only">Me encanta</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleReaction(video, 'like')}
                    aria-pressed={rx === 'like'}
                    aria-label={`Me gusta (${countOf(video, 'like')})`}
                    data-testid="video-like"
                    className="flex flex-col items-center gap-0.5"
                  >
                    <span className={railBtn(rx === 'like', 'bg-blue-500 text-white')}>
                      <ThumbsUp size={22} className={rx === 'like' ? 'fill-current' : ''} />
                    </span>
                    <span className="text-[11px] font-black text-white drop-shadow" aria-live="polite" data-testid="video-like-count">{countOf(video, 'like')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleReaction(video, 'dislike')}
                    aria-pressed={rx === 'dislike'}
                    aria-label={`No me gusta (${countOf(video, 'dislike')})`}
                    data-testid="video-dislike"
                    className="flex flex-col items-center gap-0.5"
                  >
                    <span className={railBtn(rx === 'dislike', 'bg-red-500 text-white')}>
                      <ThumbsDown size={22} className={rx === 'dislike' ? 'fill-current' : ''} />
                    </span>
                    <span className="text-[11px] font-black text-white drop-shadow" aria-live="polite" data-testid="video-dislike-count">{countOf(video, 'dislike')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowShareMenu((v) => !v)}
                    aria-label="Compartir"
                    className="flex flex-col items-center gap-0.5"
                  >
                    <span className={railBtn(false, '')}><Share2 size={22} /></span>
                    <span className="text-[11px] font-black text-white drop-shadow">Compartir</span>
                  </button>
                </div>
              </section>
            );
          })}
        </div>

        {/* Barra superior: degradado de contraste + dos grupos que nunca se encimen */}
        <div className="absolute inset-x-0 top-0 z-40 pointer-events-none bg-gradient-to-b from-black/70 via-black/30 to-transparent pb-8" style={{ paddingTop: immersive ? 'max(0.75rem, env(safe-area-inset-top))' : '0.75rem' }}>
          <div className="flex items-center justify-between gap-2 px-3" data-testid="video-topbar">
            <div className="flex items-center gap-2 min-w-0 pointer-events-auto">
              {immersive && onExit && (
                <button
                  type="button"
                  onClick={onExit}
                  aria-label="Salir de videos"
                  data-testid="video-exit"
                  className="shrink-0 h-11 pl-2.5 pr-3.5 rounded-full bg-black/70 text-white border-2 border-white/40 hover:bg-black flex items-center gap-1.5 text-xs font-black"
                >
                  <ArrowLeft size={18} /> Salir
                </button>
              )}
              <span className="shrink-0 px-2.5 py-1 rounded-full bg-black/60 text-white text-xs font-bold border border-white/20" data-testid="video-counter">
                {safeIndex + 1} / {total}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0 pointer-events-auto">
              <button
                type="button"
                onClick={toggleMute}
                aria-pressed={!isMuted}
                data-testid="video-mute"
                className={`h-11 min-w-[44px] px-3 rounded-full border-2 text-xs font-black flex items-center justify-center gap-1.5 transition-all ${!isMuted ? 'bg-yellow-400 text-black border-black' : 'bg-black/70 text-white border-white/40 hover:bg-black'}`}
              >
                {isMuted ? <VolumeX size={18} /> : <Volume2 size={18} />}
                <span className="sr-only min-[440px]:not-sr-only">{isMuted ? 'Activar sonido' : 'Sonido activo'}</span>
              </button>
              <button
                type="button"
                onClick={togglePlay}
                aria-label={isPlaying ? 'Pausar' : 'Reproducir'}
                data-testid="video-playpause"
                className={`w-11 h-11 rounded-full border-2 flex items-center justify-center transition-all ${!isPlaying ? 'bg-yellow-400 text-black border-black' : 'bg-black/70 text-white border-white/40 hover:bg-black'}`}
              >
                {isPlaying ? <Pause size={18} /> : <Play size={18} />}
              </button>
            </div>
          </div>
        </div>

        <ShareMenu
          share={showShareMenu && videos[safeIndex] ? { type: 'video', item: videos[safeIndex], extra: { id: videos[safeIndex].id }, heading: 'Compartir este video' } : null}
          onClose={() => setShowShareMenu(false)}
        />
      </div>

      {/* Flechas (escritorio) */}
      <div className="hidden [@media(min-width:768px)_and_(min-height:600px)]:flex flex-col gap-4">
        <button
          type="button"
          onClick={() => goTo(safeIndex - 1)}
          className="w-14 h-14 rounded-full bg-yellow-400 text-black border-4 border-black flex items-center justify-center hover:scale-110 transition-all shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]"
          title="Video anterior"
          aria-label="Video anterior"
        >
          <ChevronUp size={28} />
        </button>
        <button
          type="button"
          onClick={() => goTo(safeIndex + 1)}
          className="w-14 h-14 rounded-full bg-yellow-400 text-black border-4 border-black flex items-center justify-center hover:scale-110 transition-all shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]"
          title="Siguiente video"
          aria-label="Siguiente video"
        >
          <ChevronDown size={28} />
        </button>
      </div>
    </div>
  );

  // Pantalla completa: se monta en <body> para quedar por encima del encabezado y la barra inferior.
  return immersive && typeof document !== 'undefined' ? createPortal(content, document.body) : content;
}

// ==========================================
// COUNTDOWN TIMER
// ==========================================
function CountdownTimer({ expiresAt }) {
  const [timeLeft, setTimeLeft] = useState('');

  useEffect(() => {
    if (!expiresAt) {
      setTimeLeft('Vigente');
      return;
    }

    const updateTimer = () => {
      const targetTime = new Date(expiresAt).getTime();
      const currentTime = new Date().getTime();
      const diff = targetTime - currentTime;

      if (diff <= 0) {
        setTimeLeft('Expirado');
        return;
      }

      const days = Math.floor(diff / (1000 * 60 * 60 * 24));
      const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
      const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));

      if (days > 0) {
        setTimeLeft(`Vence en ${days} ${days === 1 ? 'día' : 'días'}`);
      } else if (hours > 0) {
        setTimeLeft(`Vence en ${hours} h`);
      } else {
        setTimeLeft(`Vence en ${Math.max(1, minutes)} min`);
      }
    };

    updateTimer();
    const interval = setInterval(updateTimer, 60000);
    return () => clearInterval(interval);
  }, [expiresAt]);

  return (
    <span className="inline-flex items-center gap-1 text-xs font-black text-amber-200 bg-black/70 px-2.5 py-1 rounded-full border border-amber-400/40 whitespace-nowrap">
      <span aria-hidden="true">⏱</span> {timeLeft || 'Vigente'}
    </span>
  );
}

// ==========================================
// SECCIÓN TRABAJA CON NOSOTROS
// ==========================================
const TEAM_STEPS = [
  {
    title: 'Qué hace un colaborador',
    body: 'Un colaborador busca y elige por su cuenta las mejores ofertas de los productos que quiere publicar. Tú decides tu enfoque: puedes especializarte en un nicho (tecnología, hogar, moda, bebés, deportes…) o promocionar todo el catálogo de la plataforma. Tú pones el criterio y la confianza de tu comunidad: grupos de WhatsApp o Telegram, redes sociales, familia y amigos.',
  },
  {
    title: 'Qué puedes y qué no puedes promocionar',
    body: 'Puedes publicar cualquier producto nuevo de Mercado Libre, siempre que no sea usado, reacondicionado ni bebida alcohólica: esas categorías no generan comisión en Mercado Libre. Comparte solo información real y vigente (precio, cupón, condiciones), con tu propio enlace y tu propio estilo. Con 20 a 30 minutos al día puedes mantener tu canal activo.',
  },
  {
    title: 'Comisiones y resultados, con transparencia',
    body: 'Las comisiones vienen del programa de afiliados de Mercado Libre y se generan cuando una compra se concreta desde tu enlace. No existe un ingreso fijo ni garantizado: tus resultados dependen del tamaño y la confianza de tu comunidad, de las ofertas que elijas, de la temporada y de los términos vigentes del programa. Te explicamos todo con detalle por WhatsApp antes de empezar.',
  },
];

function WorkWithUsTutorial({ isLight, whatsappUrl }) {
  const [step, setStep] = useState(0);
  const last = step === TEAM_STEPS.length - 1;
  const cur = TEAM_STEPS[step];
  const btnGhost = `min-h-[44px] px-4 rounded-md border text-sm font-semibold ${
    isLight ? 'bg-white border-gray-300 text-gray-800 hover:border-gray-400' : 'bg-neutral-900 border-neutral-700 text-neutral-100'
  }`;
  return (
    <div
      role="group"
      aria-label="Guía para unirte al equipo"
      className={`w-full rounded-lg border p-4 sm:p-5 ${isLight ? 'bg-white border-[#E6E6E6]' : 'bg-neutral-950 border-neutral-800'}`}
    >
      <ol className="flex items-center gap-2 mb-4" aria-label="Progreso de la guía">
        {TEAM_STEPS.map((t, i) => (
          <li key={t.title} className="flex-1">
            <button
              type="button"
              onClick={() => setStep(i)}
              aria-current={i === step ? 'step' : undefined}
              aria-label={`Paso ${i + 1}: ${t.title}`}
              className={`w-full h-2 rounded-full ${i <= step ? 'bg-[#3483FA]' : isLight ? 'bg-gray-200' : 'bg-neutral-700'}`}
            />
          </li>
        ))}
      </ol>

      <div aria-live="polite">
        <p className={`text-xs font-semibold uppercase tracking-wide ${isLight ? 'text-[#2968C8]' : 'text-[#8dbdff]'}`}>
          Paso {step + 1} de {TEAM_STEPS.length}
        </p>
        <h3 className={`text-lg sm:text-xl font-semibold mt-1 ${isLight ? 'text-[#333333]' : 'text-neutral-50'}`}>{cur.title}</h3>
        <p className={`text-sm sm:text-base leading-relaxed mt-2 ${isLight ? 'text-[#666666]' : 'text-neutral-300'}`}>{cur.body}</p>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        {step > 0 && (
          <button type="button" onClick={() => setStep(step - 1)} className={btnGhost}>Anterior</button>
        )}
        {!last ? (
          <button
            type="button"
            onClick={() => setStep(step + 1)}
            className="min-h-[44px] px-5 rounded-md bg-[#2968C8] hover:bg-[#1f55a8] text-white text-sm font-semibold transition-colors"
          >
            Siguiente
          </button>
        ) : (
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] inline-flex items-center gap-2 px-5 rounded-md bg-[#16803f] hover:bg-[#126a35] text-white text-sm font-semibold transition-colors"
          >
            <FaWhatsapp size={18} /> Postularme por WhatsApp
            <span className="sr-only">(se abre en otra pestaña)</span>
          </a>
        )}
      </div>
    </div>
  );
}

function renderWorkWithUsSection(isLight) {
  return (
    <div id="unete" className="container mx-auto px-4 mt-6 mb-12 relative z-20 scroll-mt-44">
      <div className={`rounded-lg shadow-sm p-5 sm:p-8 border relative overflow-hidden ${
        isLight ? 'bg-white border-[#E6E6E6]' : 'bg-neutral-900 border-neutral-800'
      }`}>
        <div className="absolute top-1/2 right-1/4 -translate-y-1/2 w-80 h-80 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="flex flex-col lg:flex-row items-center justify-between gap-10 relative z-10">
          
          <div className="flex flex-col items-start text-left max-w-xl">
            <span className="inline-flex items-center gap-2 px-3 py-1 bg-[#FFE600] text-[#333333] font-semibold text-xs uppercase rounded-full mb-4">
              🚀 OPORTUNIDAD DE COLABORACIÓN
            </span>

            <h2 className={`text-2xl sm:text-3xl md:text-4xl font-black tracking-tight mb-4 leading-tight ${
              isLight ? 'text-[#333333]' : 'text-white'
            }`}>
              ¿Quieres ganar dinero con nosotros y unirte al equipo?
            </h2>

            <p className={`text-xs sm:text-sm font-medium leading-relaxed mb-6 ${
              isLight ? 'text-gray-600' : 'text-neutral-300'
            }`}>
              Únete como colaborador de CapiBaraML: tú buscas y eliges las mejores ofertas de los productos que quieras publicar, ya sea en un nicho o con todo el catálogo de la plataforma (excepto artículos usados, reacondicionados o bebidas alcohólicas, que no generan comisión). Cuando una compra se concreta desde tu enlace, puedes ganar una comisión. Sin ingresos garantizados: aquí te explicamos cómo funciona antes de que decidas.
            </p>

            <WorkWithUsTutorial isLight={isLight} whatsappUrl="https://wa.me/523312229710?text=Hola,%20quiero%20postularme%20para%20unirme%20al%20equipo%20y%20ganar%20dinero%20con%20CapiBaraML" />
          </div>

          <div className="flex items-center justify-center gap-2 sm:gap-6 shrink-0 py-4 max-w-full">
            
            <motion.div
              animate={{ y: [0, -5, 0] }}
              transition={{ repeat: Infinity, duration: 4, ease: 'easeInOut' }}
              className="relative group"
            >
              <div className="absolute inset-0 bg-cyan-400/30 rounded-full blur-xl group-hover:bg-cyan-400/50 transition-all" />
              <div className="relative w-20 h-20 sm:w-28 sm:h-28 rounded-full bg-cyan-400 border-4 border-black flex flex-col items-center justify-center text-black shadow-[6px_6px_0px_0px_rgba(0,0,0,1)] shrink-0">
                <Users className="w-8 h-8 sm:w-11 sm:h-11 stroke-[2.5]" />
                <span className="text-[9px] sm:text-[10px] font-black uppercase tracking-wider mt-1">EQUIPO</span>
              </div>
            </motion.div>

            <div className="relative flex items-center justify-center w-20 sm:w-32 h-20">
              <svg
                className="w-full h-full drop-shadow-[0_0_12px_rgba(6,182,212,0.8)]"
                viewBox="0 0 140 60"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                <defs>
                  <linearGradient id="neonCyanGrad" x1="0%" y1="50%" x2="100%" y2="50%">
                    <stop offset="0%" stopColor="#06b6d4" stopOpacity="0.2" />
                    <stop offset="40%" stopColor="#22d3ee" stopOpacity="0.8" />
                    <stop offset="100%" stopColor="#38bdf8" stopOpacity="1" />
                  </linearGradient>

                  <linearGradient id="sparkleGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#a5f3fc" />
                    <stop offset="100%" stopColor="#38bdf8" />
                  </linearGradient>
                </defs>

                <path d="M 15 12 L 17 15 L 20 15 L 17 17 L 18 20 L 15 18 L 12 20 L 13 17 L 10 15 L 13 15 Z" fill="url(#sparkleGrad)" opacity="0.6" />
                <path d="M 115 42 L 116.5 44 L 119 44 L 117 45.5 L 118 48 L 115 46.5 L 112 48 L 113 45.5 L 111 44 L 113.5 44 Z" fill="url(#sparkleGrad)" opacity="0.8" />

                <path
                  d="M 25 38 L 65 38 A 6 6 0 0 0 71 32 L 71 30"
                  stroke="url(#neonCyanGrad)"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  opacity="0.5"
                />
                <path
                  d="M 66 28 L 71 21 L 76 28 Z"
                  fill="#22d3ee"
                  opacity="0.6"
                />

                <path
                  d="M 10 32 C 40 32, 60 30, 98 30"
                  stroke="url(#neonCyanGrad)"
                  strokeWidth="5"
                  strokeLinecap="round"
                />

                <path
                  d="M 94 18 L 122 30 L 94 42 L 100 30 Z"
                  fill="#38bdf8"
                  stroke="#ffffff"
                  strokeWidth="1.5"
                  strokeLinejoin="miter"
                />

                <motion.circle
                  r="3"
                  fill="#FFFFFF"
                  className="drop-shadow-[0_0_8px_#FFFFFF]"
                  animate={{
                    cx: [10, 105],
                    opacity: [0, 1, 1, 0]
                  }}
                  transition={{
                    duration: 1.4,
                    repeat: Infinity,
                    ease: "easeInOut"
                  }}
                  cy="30"
                />
              </svg>
            </div>

            <motion.div
              animate={{ y: [0, -5, 0] }}
              transition={{ repeat: Infinity, duration: 4, ease: 'easeInOut', delay: 0.5 }}
              className="relative group"
            >
              <div className="absolute inset-0 bg-cyan-400/30 rounded-full blur-xl group-hover:bg-cyan-400/50 transition-all" />
              <div className="relative w-20 h-20 sm:w-28 sm:h-28 rounded-full bg-neutral-950 border-4 border-cyan-400 flex items-center justify-center overflow-hidden shadow-[6px_6px_0px_0px_rgba(0,0,0,1)] shrink-0 p-1">
                <img
                  src="./logo.png"
                  alt="Logo CapiBaraML"
                  className="w-full h-full object-contain"
                />
              </div>
            </motion.div>

          </div>

        </div>
      </div>
    </div>
  );
}

// ==========================================
// RENDER NEW SECTION
// ==========================================
function renderNewSection(products = []) {
  const promoProducts = products.filter(p => p.is_promo_card && isProductFresh(p));

  if (promoProducts.length === 0) return null; 

  return (
    <div className="container mx-auto px-4 mb-16 relative z-10 flex flex-col items-center">
      {promoProducts.map((promo) => {
        const origPrice = Number(promo.original_price || 0).toLocaleString('en-US');
        const finalPrice = Number(promo.discount_price || 0).toLocaleString('en-US');
        const pId = getSafeId(promo) || promo.title;

        return (
          <div key={pId} className="max-w-[420px] w-full bg-white rounded-[2rem] shadow-2xl overflow-hidden border border-gray-100 mb-8 font-sans">
            
            <div className="bg-[#594d6e] relative pt-8 pb-4 px-6 text-center text-white min-h-[260px] flex flex-col items-center overflow-hidden">
              <h3 className="text-2xl font-bold tracking-tight mb-0.5">{promo.title}</h3>
              <p className="text-sm font-semibold text-blue-200 mb-6 flex items-center gap-1 justify-center">
                {promo.promo_subtitle}
              </p>
              {promo.image_url && (
                <img 
                  src={promo.image_url} 
                  alt={promo.title} 
                  loading="lazy"
                  decoding="async"
                  className="w-full max-w-[280px] object-contain drop-shadow-2xl z-10 relative scale-110 mt-2" 
                />
              )}
              <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-64 h-64 bg-white/10 rounded-full blur-3xl pointer-events-none"></div>
            </div>

            <div className="p-6 sm:p-8 text-center bg-white">
              <h4 className="text-xl font-black text-black mb-4 tracking-tight">{promo.model_capacity}</h4>

              <div className="flex items-center justify-center gap-3 mb-6">
                <span className="text-gray-600 font-medium text-sm">Precio inicial</span>
                <div className="relative inline-block ml-1">
                  <span className="text-blue-600 font-black text-2xl">${origPrice}</span>
                  <div className="absolute top-1/2 left-[-10%] w-[120%] h-[3px] bg-red-500 rotate-[-12deg] transform -translate-y-1/2 shadow-sm"></div>
                </div>
              </div>

              <div className="flex items-center justify-center gap-2 mb-6">
                <div className="flex-1 border-2 border-dashed border-blue-400 rounded-xl py-2.5 px-1 flex flex-col items-center justify-center bg-blue-50/30">
                  <span className="text-[10px] font-bold text-blue-600 mb-1 text-center leading-none">{promo.coupon1_desc}</span>
                  <span className="text-blue-600 font-black tracking-widest text-sm leading-none">{promo.coupon1_code}</span>
                </div>
                
                <div className="w-7 h-7 rounded-full bg-blue-50 text-blue-500 flex items-center justify-center font-black flex-shrink-0 text-sm border-2 border-blue-200 shadow-sm">
                  +
                </div>
                
                <div className="flex-1 border-2 border-dashed border-blue-400 rounded-xl py-2.5 px-1 flex flex-col items-center justify-center bg-blue-50/30">
                  <span className="text-[10px] font-bold text-blue-600 mb-1 text-center leading-none">{promo.coupon2_desc}</span>
                  <span className="text-blue-600 font-black tracking-widest text-sm leading-none">{promo.coupon2_code}</span>
                </div>
              </div>

              <div className="mb-6">
                <p className="text-black font-black text-xs mb-1">Precio final con descuentos aplicados</p>
                <div className="text-[#5578F4] font-black text-4xl sm:text-5xl tracking-tight py-1">${finalPrice}</div>
              </div>

              <div className="flex items-center justify-center gap-4 sm:gap-8 py-5 border-t border-b border-gray-300 mt-2 mb-5">
                <div className="flex items-center gap-2 sm:gap-3">
                  <CreditCard size={28} className="text-[#5578F4] flex-shrink-0" strokeWidth={1.5} />
                  <div className="flex flex-col text-left">
                    <span className="text-[10px] text-gray-500 font-black uppercase leading-none tracking-wider mb-0.5">Hasta</span>
                    <span className="text-black font-black text-xs sm:text-[15px] leading-none">{promo.msi_text}</span>
                  </div>
                </div>
                <div className="w-[1px] h-10 bg-gray-300"></div>
                <div className="flex items-center gap-2 sm:gap-3">
                  <Truck size={28} className="text-[#5578F4] flex-shrink-0" strokeWidth={1.5} />
                  <div className="flex flex-col text-left">
                    <span className="text-black font-black text-xs sm:text-[15px] leading-none">{promo.shipping_text}</span>
                  </div>
                </div>
              </div>

              <div className="mb-6 flex flex-col gap-0.5">
                <p className="text-[#5578F4] font-black text-[13px]">{promo.affiliate_earning}</p>
                <p className="text-[#5578F4] text-[11px] font-bold opacity-80">{promo.affiliate_desc}</p>
              </div>

              <div className="mt-2">
                <a
                  href={promo.affiliate_link || promo.link || '#'}
                  onClick={() => track('product_click', promo.title || 'promo')}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full flex items-center justify-center gap-2 bg-[#5578F4] hover:bg-blue-700 text-white font-black py-4 px-6 rounded-2xl text-sm uppercase tracking-wider transition-all shadow-[0_8px_20px_rgba(85,120,244,0.4)] hover:shadow-[0_8px_25px_rgba(85,120,244,0.6)] hover:-translate-y-1"
                >
                  <ShoppingCart size={18} /> Comprar Ahora
                </a>
              </div>

            </div>
          </div>
        );
      })}
    </div>
  );
}

// ==========================================
// ESTADO VACÍO / CARGANDO / ERROR
// ==========================================
function EmptyState({ isLight, status = 'empty', icon = '🐹', title, message, actions = [], onRetry }) {
  const isLoading = status === 'loading';
  const isError = status === 'error';
  const heading = isLoading ? 'Cargando ofertas…' : isError ? 'No pudimos cargar las ofertas' : title;
  const body = isLoading
    ? 'Estamos despertando al servidor; la primera carga puede tardar hasta 30 segundos.'
    : isError
    ? 'Revisa tu conexión o vuelve a intentarlo en unos segundos.'
    : message;

  return (
    <div
      role={isError ? 'alert' : 'status'}
      aria-live="polite"
      className={`rounded-3xl border-2 border-dashed px-5 py-10 sm:py-12 text-center flex flex-col items-center gap-3 ${
        isLight ? 'bg-white border-gray-200 text-gray-700' : 'bg-neutral-900/85 border-yellow-400/40 text-neutral-200'
      }`}
    >
      <div className={`text-4xl ${isLoading ? 'animate-pulse' : ''}`} aria-hidden="true">
        {isLoading ? '⏳' : isError ? '⚠️' : icon}
      </div>
      <p className={`text-base sm:text-lg font-black ${isLight ? 'text-gray-900' : 'text-yellow-400'}`}>{heading}</p>
      {body && <p className="text-sm max-w-md leading-relaxed opacity-90">{body}</p>}
      {isLoading && (
        <div className="w-40 h-1.5 rounded-full bg-neutral-700/40 overflow-hidden mt-1">
          <div className="h-full w-1/2 bg-yellow-400 rounded-full animate-pulse" />
        </div>
      )}
      <div className="flex flex-col sm:flex-row flex-wrap justify-center gap-2.5 mt-2 w-full sm:w-auto">
        {isError && onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="min-h-[44px] px-5 py-3 rounded-xl bg-yellow-400 hover:bg-yellow-300 text-black font-black text-xs uppercase border-2 border-black"
          >
            Reintentar
          </button>
        )}
        {!isLoading && actions.map((action) =>
          action.href ? (
            <a
              key={action.label}
              href={action.href}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#16803f] hover:bg-[#126a35] text-white font-black text-xs uppercase border-2 border-black"
            >
              {action.label}
            </a>
          ) : (
            <button
              key={action.label}
              type="button"
              onClick={action.onClick}
              className="min-h-[44px] px-5 py-3 rounded-xl bg-yellow-400 hover:bg-yellow-300 text-black font-black text-xs uppercase border-2 border-black"
            >
              {action.label}
            </button>
          )
        )}
      </div>
    </div>
  );
}

// ==========================================
// COMPONENTE PRINCIPAL APP
// ==========================================
function App() {
  const logoUrl = './logo.png';

  const logoContainerRef = useRef(null);
  const logoCardRef = useRef(null);
  const logoGlareRef = useRef(null);

  const [isMobileDevice, setIsMobileDevice] = useState(false);
  const [showCategoriesMenu, setShowCategoriesMenu] = useState(false);
  const categoriesMenuRef = useRef(null);
  const categoriesHoverAtRef = useRef(0);
  const [route, setRoute] = useState(() => parseHash(window.location.hash));
  // Métricas: arranque del tracker (se desactiva solo en bots) y sección / categoría visitada.
  useEffect(() => { initMetrics(API); }, []);
  useEffect(() => { track('section_view', route.section || 'inicio'); }, [route.section]);
  useEffect(() => { if (route.category) track('filter_use', `categoría · ${route.category}`); }, [route.category]);
  const mobileTab = route.section;
  const navigate = (section, category = null) => {
    setShowMoreSheet(false);
    setShowCategoriesMenu(false);
    const target = buildHash(section, category);
    if (window.location.hash === target || (target === '#/' && !window.location.hash)) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    window.location.hash = target; // dispara hashchange (ver efecto de abajo)
  };
  const setMobileTab = (tab) => navigate(tab);
  // El menú de categorías se cierra con clic fuera o con Escape.
  useEffect(() => {
    if (!showCategoriesMenu) return undefined;
    const onDown = (e) => {
      if (categoriesMenuRef.current && !categoriesMenuRef.current.contains(e.target)) setShowCategoriesMenu(false);
    };
    const onKey = (e) => { if (e.key === 'Escape') setShowCategoriesMenu(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown, { passive: true });
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [showCategoriesMenu]);
  useEffect(() => {
    const onHash = () => {
      setRoute(parseHash(window.location.hash));
      window.scrollTo({ top: 0, behavior: 'auto' });
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const [showPrivacyModal, setShowPrivacyModal] = useState(false);
  const [showTermsModal, setShowTermsModal] = useState(false);

  const [manualExclusives, setManualExclusives] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('cazaManualExclusives') || '[]');
    } catch {
      return [];
    }
  });

  const toggleManualExclusive = (productId) => {
    const updated = manualExclusives.includes(productId)
      ? manualExclusives.filter(id => id !== productId)
      : [...manualExclusives, productId];
    setManualExclusives(updated);
    localStorage.setItem('cazaManualExclusives', JSON.stringify(updated));
  };

  useEffect(() => {
    const checkDevice = () => {
      const isTouch = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
      const isSmallScreen = window.innerWidth < 768;
      setIsMobileDevice(isTouch || isSmallScreen);
    };
    checkDevice();
    window.addEventListener('resize', checkDevice);
    return () => window.removeEventListener('resize', checkDevice);
  }, []);

  const handleLogoMouseMove = (e) => {
    const container = logoContainerRef.current;
    const card = logoCardRef.current;
    const glare = logoGlareRef.current;
    if (!container || !card || !glare) return;

    const rect = container.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const centerX = rect.width / 2;
    const centerY = rect.height / 2;

    const rotateX = -((y - centerY) / centerY) * 25;
    const rotateY = ((x - centerX) / centerX) * 25;

    card.style.transform = `rotateX(${rotateX}deg) rotateY(${rotateY}deg) scale3d(1.08, 1.08, 1.08)`;
    glare.style.setProperty('--x', `${x}px`);
    glare.style.setProperty('--y', `${y}px`);
    glare.style.opacity = '1';
  };

  const handleLogoMouseLeave = () => {
    const card = logoCardRef.current;
    const glare = logoGlareRef.current;
    if (!card || !glare) return;
    card.style.transform = `rotateX(0deg) rotateY(0deg) scale3d(1, 1, 1)`;
    card.style.transition = 'transform 0.5s cubic-bezier(0.25, 1, 0.5, 1)';
    glare.style.opacity = '0';
  };

  const handleLogoMouseEnter = () => {
    const card = logoCardRef.current;
    if (!card) return;
    card.style.transition = 'transform 0.08s ease-out';
  };

  const [showAdminLogin, setShowAdminLogin] = useState(false);
  const [showAdminPanel, setShowAdminPanel] = useState(false);
  const [showThemeModal, setShowThemeModal] = useState(false);
  const [showTutorialModal, setShowTutorialModal] = useState(false);
  const [showMoreSheet, setShowMoreSheet] = useState(false);
  useDialogBehavior(showMoreSheet, () => setShowMoreSheet(false));
  useDialogBehavior(showTutorialModal, () => setShowTutorialModal(false));
  useDialogBehavior(showPrivacyModal, () => setShowPrivacyModal(false));
  useDialogBehavior(showTermsModal, () => setShowTermsModal(false));
  
  const [tiktokVideos, setTiktokVideos] = useState(() => {
    try {
      const saved = localStorage.getItem('CapiBaraVideos');
      if (saved) return JSON.parse(saved);
    } catch (e) {}
    return [
      {
        id: 'video-1',
        title: '¡Cazando ofertas en directo! 🛒🔥',
        author: 'CapiBara Oficial',
        url: 'https://www.youtube.com/shorts/dQw4w9WgXcQ',
        buyUrl: 'https://www.mercadolibre.com.mx',
        imageUrl: '',
        likes: 342,
        dislikes: 12,
        hearts: 1205
      }
    ];
  });

  useEffect(() => {
    localStorage.setItem('CapiBaraVideos', JSON.stringify(tiktokVideos));
  }, [tiktokVideos]);

  // Videos de creadores (colaboradores) publicados en el servidor. Se SUMAN a los videos locales del admin, nunca los reemplazan.
  const [serverVideos, setServerVideos] = useState([]);
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await axios.get(`${API}/videos`, { timeout: 60000 });
        if (alive && Array.isArray(res.data)) setServerVideos(res.data);
      } catch (e) { /* sin videos de creadores: se muestran solo los locales */ }
    })();
    return () => { alive = false; };
  }, []);
  const allVideos = useMemo(() => {
    const ids = new Set(tiktokVideos.map((v) => String(v.id)));
    return [...tiktokVideos, ...serverVideos.filter((v) => v && v.id && !ids.has(String(v.id)))];
  }, [tiktokVideos, serverVideos]);

  const [themeMode, setThemeMode] = useState(() => {
    try { return localStorage.getItem('capibara_theme') || 'light'; } catch (e) { return 'light'; }
  });
  useEffect(() => {
    try { localStorage.setItem('capibara_theme', themeMode); } catch (e) { /* sin almacenamiento */ }
    document.body.style.backgroundColor = themeMode === 'light' ? '#EBEBEB' : '#0a0a0a';
  }, [themeMode]);
  const [adminPassword, setAdminPassword] = useState('');
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  // Modo mantenimiento: lo activa el admin y se lee del backend al cargar (y cada minuto).
  const [maintenanceOn, setMaintenanceOn] = useState(() => {
    try { return localStorage.getItem('capibara_maintenance') === '1'; } catch (e) { return false; }
  });
  useEffect(() => {
    try { localStorage.setItem('capibara_maintenance', maintenanceOn ? '1' : '0'); } catch (e) { /* sin almacenamiento */ }
  }, [maintenanceOn]);
  useEffect(() => {
    let alive = true;
    const check = () => {
      fetch(`${API}/maintenance`, { cache: 'no-store' })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => { if (alive && data && typeof data.maintenance === 'boolean') setMaintenanceOn(data.maintenance); })
        .catch(() => { /* sin conexión: se conserva el último valor conocido */ });
    };
    check();
    const id = setInterval(check, 60000);
    return () => { alive = false; clearInterval(id); };
  }, []);
  const showMaintenanceCover = maintenanceOn && !isAuthenticated;
  const [descuentos, setDescuentos] = useState([]);
  const [cupones, setCupones] = useState([]);
  const [cuponesBancarios, setCuponesBancarios] = useState([]);
  
  const [userReactions, setUserReactions] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('couponReactions') || '{}');
    } catch {
      return {};
    }
  });

  const [couponCounts, setCouponCounts] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('couponReactionCounts') || '{}');
    } catch {
      return {};
    }
  });

  const handleReaction = (cuponId, reactionType) => {
    const updatedUserReactions = { ...userReactions };
    const updatedCounts = { ...couponCounts };

    if (!updatedCounts[cuponId]) {
      updatedCounts[cuponId] = { like: 0, dislike: 0, heart: 0 };
    }

    const previousReaction = updatedUserReactions[cuponId];

    if (previousReaction === reactionType) {
      delete updatedUserReactions[cuponId];
      updatedCounts[cuponId][reactionType] = Math.max(0, updatedCounts[cuponId][reactionType] - 1);
    } else {
      if (previousReaction) {
        updatedCounts[cuponId][previousReaction] = Math.max(0, updatedCounts[cuponId][previousReaction] - 1);
      }
      updatedUserReactions[cuponId] = reactionType;
      updatedCounts[cuponId][reactionType] = (updatedCounts[cuponId][reactionType] || 0) + 1;
    }

    setUserReactions(updatedUserReactions);
    setCouponCounts(updatedCounts);
    localStorage.setItem('couponReactions', JSON.stringify(updatedUserReactions));
    localStorage.setItem('couponReactionCounts', JSON.stringify(updatedCounts));
  };

  const [products, setProducts] = useState([]);
  // 'loading' | 'ready' | 'error' — evita pantallas en blanco mientras Render despierta
  const [offersStatus, setOffersStatus] = useState('loading');
  const [productsStatus, setProductsStatus] = useState('loading');
  const [searchTerm, setSearchTerm] = useState('');
  const [productSearchInput, setProductSearchInput] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [sortMode, setSortMode] = useState('relevance');
  const [onlyDiscount, setOnlyDiscount] = useState(false);
  const [onlyCoupon, setOnlyCoupon] = useState(false);
  const [priceMin, setPriceMin] = useState('');
  const [priceMax, setPriceMax] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [discountMin, setDiscountMin] = useState(0);
  const [payFilter, setPayFilter] = useState('');
  const [visibleCount, setVisibleCount] = useState(PRODUCTS_PAGE_SIZE);
  const [showAllCats, setShowAllCats] = useState(false);
  const hasExtraFilters = onlyDiscount || onlyCoupon || priceMin !== '' || priceMax !== '' || discountMin > 0 || payFilter !== '';
  // La categoría activa vive en la URL (#/ofertas/<categoria>), así cada categoría es su propia vista.
  const selectedQuickFilter = route.section === 'productos' && route.category ? route.category : 'all';
  const setSelectedQuickFilter = (id) => navigate('productos', id === 'all' ? null : id);
  const [couponSearchTerm, setCouponSearchTerm] = useState(''); 
  const [bancarioSearchTerm, setBancarioSearchTerm] = useState('');
  // Métricas: búsquedas en cupones/bancos (con pausa al escribir) y uso de filtros del catálogo.
  useEffect(() => {
    const t = couponSearchTerm.trim();
    if (t.length < 2) return undefined;
    const id = setTimeout(() => track('search', `cupones · ${t}`), 1200);
    return () => clearTimeout(id);
  }, [couponSearchTerm]);
  useEffect(() => {
    const t = bancarioSearchTerm.trim();
    if (t.length < 2) return undefined;
    const id = setTimeout(() => track('search', `bancos · ${t}`), 1200);
    return () => clearTimeout(id);
  }, [bancarioSearchTerm]);
  useEffect(() => { if (payFilter) track('filter_use', `pago · ${payFilter}`); }, [payFilter]);
  useEffect(() => { if (discountMin > 0) track('filter_use', `descuento mínimo · ${discountMin}`); }, [discountMin]);
  useEffect(() => { if (onlyDiscount) track('filter_use', 'solo con descuento'); }, [onlyDiscount]);
  useEffect(() => { if (onlyCoupon) track('filter_use', 'solo con cupón'); }, [onlyCoupon]);
  const [showToast, setShowToast] = useState(false);
  const [toastMessage, setToastMessage] = useState('');
  const [shareData, setShareData] = useState(null);
  const [detail, setDetail] = useState(null); // { kind: 'product' | 'exclusive', id } → modal de detalle

  const formatCurrencyInput = (value) => {
    const rawDigits = value.replace(/\D/g, '');
    if (!rawDigits) return '';
    return '$' + Number(rawDigits).toLocaleString('en-US');
  };

  const handleCouponSearchChange = (e) => {
    const formatted = formatCurrencyInput(e.target.value);
    setCouponSearchTerm(formatted);
  };

  const handleBancarioSearchChange = (e) => {
    const formatted = formatCurrencyInput(e.target.value);
    setBancarioSearchTerm(formatted);
  };

  const [isAdminVisible, setIsAdminVisible] = useState(false);
  const [typedCode, setTypedCode] = useState('');

  useEffect(() => {
    const handleKeyDown = async (e) => {
      if (/^[0-9]$/.test(e.key)) {
        setTypedCode((prev) => {
          const next = (prev + e.key).slice(-6);
          if (next === '060891') {
            fetch('https://api.ipify.org?format=json')
              .then((res) => res.json())
              .then((data) => {
                sessionStorage.setItem('adminAuthorizedIp', data.ip);
                setIsAdminVisible(true);
                setToastMessage(`🔓 ¡Código correcto! Panel vinculado a tu IP (${data.ip}).`);
                setShowToast(true);
              })
              .catch(() => {
                setIsAdminVisible(true);
                setToastMessage('🔓 ¡Código correcto! Panel desbloqueado.');
                setShowToast(true);
              });
          }
          return next;
        });
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleCloseAdminLogin = (val) => {
    setShowAdminLogin(val);
    if (!val && !showAdminPanel) {
      setIsAdminVisible(false);
      sessionStorage.removeItem('adminAuthorizedIp');
    }
  };

  const handleCloseAdminPanel = (val) => {
    setShowAdminPanel(val);
    if (!val && !showAdminLogin) {
      setIsAdminVisible(false);
      sessionStorage.removeItem('adminAuthorizedIp');
    }
  };

  const [cuponesRef, cuponesApi] = useEmblaCarousel({ loop: true, align: 'start' });
  const [bancariosRef, bancariosApi] = useEmblaCarousel({ loop: true, align: 'start' });
  const [exclusiveEmblaRef, exclusiveEmblaApi] = useEmblaCarousel({ loop: true, align: 'start' });

  useEffect(() => {
    if (!cuponesApi) return;
    const autoplay = setInterval(() => {
      cuponesApi.scrollNext();
    }, 4000);
    return () => clearInterval(autoplay);
  }, [cuponesApi]);

  useEffect(() => {
    if (!bancariosApi) return;
    const autoplay = setInterval(() => {
      bancariosApi.scrollNext();
    }, 4000);
    return () => clearInterval(autoplay);
  }, [bancariosApi]);

  useEffect(() => {
    if (!exclusiveEmblaApi) return;
    const autoplay = setInterval(() => {
      exclusiveEmblaApi.scrollNext();
    }, 5000);
    return () => clearInterval(autoplay);
  }, [exclusiveEmblaApi]);

  const scrollPrevCupones = useCallback(() => {
    if (cuponesApi) cuponesApi.scrollPrev();
  }, [cuponesApi]);

  const scrollNextCupones = useCallback(() => {
    if (cuponesApi) cuponesApi.scrollNext();
  }, [cuponesApi]);

  const scrollPrevBancarios = useCallback(() => {
    if (bancariosApi) bancariosApi.scrollPrev();
  }, [bancariosApi]);

  const scrollNextBancarios = useCallback(() => {
    if (bancariosApi) bancariosApi.scrollNext();
  }, [bancariosApi]);

  const scrollPrevExclusive = useCallback(() => {
    if (exclusiveEmblaApi) exclusiveEmblaApi.scrollPrev();
  }, [exclusiveEmblaApi]);

  const scrollNextExclusive = useCallback(() => {
    if (exclusiveEmblaApi) exclusiveEmblaApi.scrollNext();
  }, [exclusiveEmblaApi]);

  // Redes oficiales: se editan en src/siteConfig.js (solo se muestran las que tienen URL).
  const SOCIAL_ICONS = { whatsapp: FaWhatsapp, telegram: FaTelegram, facebook: FaFacebook, youtube: FaYoutube, instagram: FaInstagram, tiktok: FaTiktok };
  const socialLinks = SOCIAL_LINKS
    .filter((l) => l.url)
    .map((l) => ({ name: l.name, icon: SOCIAL_ICONS[l.id] || FaWhatsapp, url: l.url, color: l.color }));

  useEffect(() => {
    loadPublicOffers();
    loadPublicProducts();

    // Refresco periódico solo con la pestaña visible, y al volver a ella.
    const refreshIfVisible = () => {
      if (document.visibilityState === 'visible') {
        loadPublicOffers();
        loadPublicProducts();
      }
    };
    const botSyncInterval = setInterval(refreshIfVisible, CATALOG_REFRESH_MS);
    let lastVisibleRefresh = Date.now();
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastVisibleRefresh > 60000) {
        lastVisibleRefresh = Date.now();
        refreshIfVisible();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      clearInterval(botSyncInterval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  // fresh=true salta la caché de 60 s del backend (se usa tras editar en el panel admin).
  const loadPublicProducts = async (fresh = false) => {
    try {
      const response = await axios.get(`${API}/products`, {
        params: fresh ? { t: Date.now() } : undefined,
        timeout: 60000,
      });
      const allProducts = Array.isArray(response.data) ? response.data : [];
      const visible = allProducts.filter(isProductFresh);
      // Red de seguridad: si el filtro de fechas deja todo vacío pero el servidor sí envió productos activos,
      // se muestran esos (el servidor ya aplica su propia vigencia) en lugar de "Estamos cazando nuevas ofertas".
      setProducts(visible.length > 0 ? visible : allProducts.filter((p) => p && p.active !== false));
      setProductsStatus('ready');
    } catch (error) {
      // Si ya había datos, se conservan; solo se marca error si no hay nada que mostrar.
      setProductsStatus((prev) => (prev === 'ready' ? 'ready' : 'error'));
    }
  };

  const loadPublicOffers = async (fresh = false) => {
    const params = fresh ? { t: Date.now() } : undefined;
    try {
      const [descResponse, cupResponse, bancarioResponse] = await Promise.all([
        axios.get(`${API}/offers`, { params: { type: 'descuento', ...params }, timeout: 60000 }),
        axios.get(`${API}/offers`, { params: { type: 'cupon', ...params }, timeout: 60000 }),
        axios.get(`${API}/offers`, { params: { type: 'bancario', ...params }, timeout: 60000 }).catch(() => ({ data: [] })),
      ]);
      setDescuentos(descResponse.data.map(decodeCoupon));
      setCupones(cupResponse.data.map(decodeCoupon));
      setCuponesBancarios(bancarioResponse.data.map(decodeCoupon));
      setOffersStatus('ready');
    } catch (error) {
      setOffersStatus((prev) => (prev === 'ready' ? 'ready' : 'error'));
    }
  };

  const handleSearchOnMercadoLibre = () => {
    window.open('https://mercadolibre.com/sec/1XFPeWr', '_blank');
  };

  const playSniperSound = () => {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      const now = ctx.currentTime;
      const osc1 = ctx.createOscillator();
      const gain1 = ctx.createGain();
      osc1.type = 'square';
      osc1.frequency.setValueAtTime(1800, now);
      osc1.frequency.exponentialRampToValueAtTime(120, now + 0.08);
      gain1.gain.setValueAtTime(0.35, now);
      gain1.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
      osc1.connect(gain1).connect(ctx.destination);
      osc1.start(now);
      osc1.stop(now + 0.15);
      setTimeout(() => ctx.close().catch(() => {}), 500);
    } catch (e) {}
  };

  // Copiar cupón: se copia el código y se muestra un diálogo con los pasos y el
  // botón para abrir Mercado Libre en otra pestaña (antes se redirigía la página
  // completa a los 5 s, sin que el usuario pudiera leer ni decidir).
  const [copyDialogCoupon, setCopyDialogCoupon] = useState(null);
  const [copyStatus, setCopyStatus] = useState('idle');

  const copyCouponCode = (code) => {
    if (!code) return;
    try {
      navigator.clipboard
        .writeText(String(code))
        .then(() => setCopyStatus('copied'))
        .catch(() => setCopyStatus('failed'));
    } catch (e) {
      setCopyStatus('failed');
    }
  };

  const handleCopiarIrMercadoLibre = (cupon) => {
    setCopyStatus('idle');
    copyCouponCode(cupon.code);
    playSniperSound();
    setCopyDialogCoupon(cupon);
  };

  const activeCupones = useMemo(() => {
    const now = Date.now();
    return cupones.filter((cupon) => {
      if (!cupon.expires_at) return true;
      return new Date(cupon.expires_at).getTime() > now;
    });
  }, [cupones]);

  const activeCuponesBancarios = useMemo(() => {
    const now = Date.now();
    return cuponesBancarios.filter((cupon) => {
      if (!cupon.expires_at) return true;
      return new Date(cupon.expires_at).getTime() > now;
    });
  }, [cuponesBancarios]);

  const filteredCupones = useMemo(() => {
    const term = couponSearchTerm.trim();
    if (!term) return activeCupones;

    const numericBudget = Number(term.replace(/\D/g, ''));
    return activeCupones.filter((cupon) => {
      if (!isNaN(numericBudget) && numericBudget > 0) {
        let minPurchase = cupon.min_purchase !== undefined && cupon.min_purchase !== null && cupon.min_purchase !== ''
          ? Number(cupon.min_purchase)
          : NaN;

        if (isNaN(minPurchase) && cupon.description) {
          const match = cupon.description.match(/minima[:\s]*\$?([\d,.]+)/i);
          if (match) {
            minPurchase = Number(match[1].replace(/\D/g, ''));
          }
        }

        if (!isNaN(minPurchase) && minPurchase > 0) {
          return numericBudget >= minPurchase;
        }
      }

      const lowerTerm = term.toLowerCase();
      const titleMatch = cupon.title ? cupon.title.toLowerCase().includes(lowerTerm) : false;
      const descMatch = cupon.description ? cupon.description.toLowerCase().includes(lowerTerm) : false;
      const codeMatch = cupon.code ? cupon.code.toLowerCase().includes(lowerTerm) : false;

      return titleMatch || descMatch || codeMatch;
    });
  }, [activeCupones, couponSearchTerm]);

  const filteredCuponesBancariosByAmount = useMemo(() => {
    const term = bancarioSearchTerm.trim();
    if (!term) return activeCuponesBancarios;

    const numericBudget = Number(term.replace(/\D/g, ''));
    return activeCuponesBancarios.filter((cupon) => {
      if (!isNaN(numericBudget) && numericBudget > 0) {
        let minPurchase = cupon.min_purchase !== undefined && cupon.min_purchase !== null && cupon.min_purchase !== ''
          ? Number(cupon.min_purchase)
          : NaN;

        if (isNaN(minPurchase) && cupon.description) {
          const match = cupon.description.match(/minima[:\s]*\$?([\d,.]+)/i);
          if (match) {
            minPurchase = Number(match[1].replace(/\D/g, ''));
          }
        }

        if (!isNaN(minPurchase) && minPurchase > 0) {
          return numericBudget >= minPurchase;
        }
      }

      const lowerTerm = term.toLowerCase();
      const titleMatch = cupon.title ? cupon.title.toLowerCase().includes(lowerTerm) : false;
      const descMatch = cupon.description ? cupon.description.toLowerCase().includes(lowerTerm) : false;
      const codeMatch = cupon.code ? cupon.code.toLowerCase().includes(lowerTerm) : false;

      return titleMatch || descMatch || codeMatch;
    });
  }, [activeCuponesBancarios, bancarioSearchTerm]);

  // Filtro por banco (select). Solo ofrece los bancos que tienen promociones activas.
  const [bankFilter, setBankFilter] = useState('');
  const banksWithPromos = useMemo(() => {
    const ids = new Set(activeCuponesBancarios.map((c) => resolveBank(c).id));
    return BANKS.filter((b) => ids.has(b.id));
  }, [activeCuponesBancarios]);
  const filteredCuponesBancarios = useMemo(
    () => (bankFilter ? filteredCuponesBancariosByAmount.filter((c) => resolveBank(c).id === bankFilter) : filteredCuponesBancariosByAmount),
    [filteredCuponesBancariosByAmount, bankFilter]
  );

  const isLight = themeMode === 'light';
  // Cuenta de usuario (opcional): alias, avatar y sincronización de récords. Independiente del panel admin.
  const account = useUserAccount(API);

  const exclusiveProducts = useMemo(() => {
    return products.filter(p => {
      if (!p || p.active === false) return false; // la vigencia ya se aplicó al cargar (loadPublicProducts)
      const pId = getSafeId(p) || p.title;
      const isManual = manualExclusives.includes(pId);
      if (isManual) return true;

      return (
        p.is_exclusive === true || 
        p.is_exclusive === 'true' || 
        p.is_exclusive === 1 || 
        p.is_exclusive === '1' || 
        p.is_exclusive === 'yes' || 
        p.is_exclusive === 'on' ||
        p.exclusive === true ||
        p.exclusive === 'true'
      );
    });
  }, [products, manualExclusives]);

  const regularProducts = useMemo(() => {
    const exclusiveIds = new Set(exclusiveProducts.map(p => getSafeId(p) || p.title));
    return products.filter(p => {
      if (!p || p.active === false) return false; // la vigencia ya se aplicó al cargar (loadPublicProducts)
      const pId = getSafeId(p) || p.title;
      return !exclusiveIds.has(pId) && !p.is_promo_card;
    });
  }, [products, exclusiveProducts]);

  // Clasificación automática (categorías de Mercado Libre): se calcula una vez por producto.
  const categoryById = useMemo(() => {
    const map = new Map();
    regularProducts.forEach((p) => map.set(getSafeId(p) || p.title, classifyProduct(p)));
    return map;
  }, [regularProducts]);

  const categoryCounts = useMemo(() => {
    const counts = {};
    categoryById.forEach((cat) => { counts[cat] = (counts[cat] || 0) + 1; });
    return counts;
  }, [categoryById]);

  const filteredProducts = useMemo(() => {
    const lowerSearch = searchTerm.trim().toLowerCase();

    return regularProducts.filter((p) => {
      if (selectedQuickFilter !== 'all' && categoryById.get(getSafeId(p) || p.title) !== selectedQuickFilter) return false;
      const price = Number(p.discount_price) || 0;
      if (priceMin !== '' && price < toNumber(priceMin)) return false;
      if (priceMax !== '' && toNumber(priceMax) > 0 && price > toNumber(priceMax)) return false;
      if (onlyDiscount && getProductDiscountPct(p) <= 0) return false;
      if (onlyCoupon && !p.coupon) return false;
      if (discountMin > 0 && getProductDiscountPct(p) < discountMin) return false;
      if (payFilter === 'msi' && !MSI_RE.test(p.installments_text || '')) return false;
      if (payFilter === 'cuotas' && !p.installments_text) return false;
      if (!lowerSearch) return true;
      const titleLower = p.title ? String(p.title).toLowerCase() : '';
      const descLower = p.description ? String(p.description).toLowerCase() : '';
      return titleLower.includes(lowerSearch) || descLower.includes(lowerSearch);
    });
  }, [regularProducts, searchTerm, selectedQuickFilter, categoryById, priceMin, priceMax, onlyDiscount, onlyCoupon, discountMin, payFilter]);

  // Orden estilo marketplace (el orden original del catálogo es "Más relevantes").
  const sortedProducts = useMemo(() => {
    if (sortMode === 'relevance') return filteredProducts;
    const list = [...filteredProducts];
    if (sortMode === 'price_asc') list.sort((a, b) => (Number(a.discount_price) || 0) - (Number(b.discount_price) || 0));
    if (sortMode === 'price_desc') list.sort((a, b) => (Number(b.discount_price) || 0) - (Number(a.discount_price) || 0));
    if (sortMode === 'discount') list.sort((a, b) => getProductDiscountPct(b) - getProductDiscountPct(a));
    return list;
  }, [filteredProducts, sortMode]);

  // Carga progresiva: solo se renderiza un lote; "Mostrar más productos" agrega el siguiente.
  useEffect(() => {
    setVisibleCount(PRODUCTS_PAGE_SIZE);
  }, [searchTerm, selectedQuickFilter, sortMode, priceMin, priceMax, onlyDiscount, onlyCoupon, discountMin, payFilter]);
  const shownProducts = useMemo(() => sortedProducts.slice(0, visibleCount), [sortedProducts, visibleCount]);

  // Conteos de las opciones laterales (Pago y Descuentos).
  const filterCounts = useMemo(() => {
    const discount = {};
    DISCOUNT_STEPS.forEach((d) => { discount[d] = 0; });
    let msi = 0;
    let cuotas = 0;
    regularProducts.forEach((p) => {
      const pct = getProductDiscountPct(p);
      DISCOUNT_STEPS.forEach((d) => { if (pct >= d) discount[d] += 1; });
      if (p.installments_text) { cuotas += 1; if (MSI_RE.test(p.installments_text)) msi += 1; }
    });
    return { discount, msi, cuotas };
  }, [regularProducts]);

  const clearAllFilters = () => {
    setSearchTerm('');
    setProductSearchInput('');
    setSelectedQuickFilter('all');
    setPriceMin('');
    setPriceMax('');
    setOnlyDiscount(false);
    setOnlyCoupon(false);
    setDiscountMin(0);
    setPayFilter('');
  };

  const isGamesView = route.section === 'juegos';
  const isVideosView = route.section === 'reels';
  const mainBgClass = `${isLight
    ? 'min-h-screen bg-[#EBEBEB] text-gray-800 relative overflow-x-clip font-sans'
    : 'min-h-screen bg-neutral-950 text-neutral-100 relative overflow-x-clip font-sans'}${isMobileDevice ? ' pb-[72px]' : ''}${isGamesView ? ' h-[100dvh] max-h-[100dvh] !min-h-0 overflow-hidden flex flex-col' : ''}`;

  // Vista Juegos exclusiva (y pantalla de mantenimiento): la página no hace scroll.
  useEffect(() => {
    if (!isGamesView && !isVideosView && !showMaintenanceCover) return undefined;
    const html = document.documentElement;
    const body = document.body;
    const prev = { h: html.style.overflow, b: body.style.overflow };
    html.style.overflow = 'hidden';
    body.style.overflow = 'hidden';
    if (isGamesView) window.scrollTo(0, 0);
    return () => { html.style.overflow = prev.h; body.style.overflow = prev.b; };
  }, [isGamesView, isVideosView, showMaintenanceCover]);

  // ENLACES COMPARTIDOS: ?cupon=ID, ?banco=ID, ?oferta=ID[&q=...], ?video=ID, ?reto=JUEGO&puntos=N
  // (la sección va en el hash). Lleva a la sección, centra la tarjeta exacta y la resalta.
  const pendingShareRef = useRef(parseShareParams(typeof window !== 'undefined' ? window.location.search : ''));
  useEffect(() => {
    const sh = pendingShareRef.current;
    const wanted = sh.coupon ? 'cupones' : sh.bank ? 'bancarios' : sh.video ? 'reels' : sh.game ? 'juegos' : sh.product ? (parseHash(window.location.hash).section === 'exclusivos' ? 'exclusivos' : 'productos') : null;
    if (wanted && parseHash(window.location.hash).section !== wanted) navigate(wanted);
  }, []);
  // Abre un elemento de la página desde el asistente: sección, cupón, promoción bancaria o detalle de producto/terminal.
  const [shareTick, setShareTick] = useState(0);
  const openSharedTarget = (type, id) => {
    const SECTION_OF = { cupones: 'cupones', bancarios: 'bancarios', productos: 'productos', exclusivos: 'exclusivos' };
    if (type === 'section') { navigate(SECTION_OF[id] || 'inicio'); return; }
    if (type === 'coupon') pendingShareRef.current = { coupon: String(id) };
    else if (type === 'bank') pendingShareRef.current = { bank: String(id) };
    else if (type === 'product' || type === 'exclusive') pendingShareRef.current = { product: String(id) };
    else return;
    const section = type === 'coupon' ? 'cupones' : type === 'bank' ? 'bancarios' : type === 'exclusive' ? 'exclusivos' : 'productos';
    if (parseHash(window.location.hash).section !== section) navigate(section);
    setShareTick((t) => t + 1);
  };
  useEffect(() => {
    const sh = pendingShareRef.current;
    if (!(sh.coupon || sh.bank || sh.product)) return undefined;
    const kind = sh.coupon ? 'coupon' : sh.bank ? 'bank' : route.section === 'exclusivos' ? 'exclusive' : 'product';
    const sectionOk = { coupon: 'cupones', bank: 'bancarios', product: 'productos', exclusive: 'exclusivos' }[kind] === route.section;
    if (!sectionOk) return undefined;
    const wantedId = String(sh.coupon || sh.bank || sh.product);
    const idOf = (x) => String(getSafeId(x) || x.title);
    if (kind === 'product' || kind === 'exclusive') {
      // Producto u oferta/terminal: se busca en ambos listados (aunque esté fuera del primer lote o filtrado) y se abre su detalle.
      const inRegular = regularProducts.some((x) => idOf(x) === wantedId);
      const inExclusive = exclusiveProducts.some((x) => idOf(x) === wantedId);
      if (!inRegular && !inExclusive) return undefined;
      if (inRegular && !sortedProducts.some((x) => idOf(x) === wantedId)) clearAllFilters();
      pendingShareRef.current = {};
      clearShareParams();
      setDetail({ kind: inExclusive && !inRegular ? 'exclusive' : 'product', id: wantedId });
      return undefined;
    }
    let list = [];
    let api = null;
    if (kind === 'coupon') { list = filteredCupones; api = cuponesApi; }
    else if (kind === 'bank') { list = filteredCuponesBancarios; api = bancariosApi; }
    else if (kind === 'exclusive') { list = exclusiveProducts; api = exclusiveEmblaApi; }
    else list = sortedProducts;
    const idx = list.findIndex((x) => idOf(x) === wantedId);
    if (idx < 0) {
      // El producto existe pero un filtro lo oculta: se limpian los filtros para mostrarlo.
      if (kind === 'product' && regularProducts.some((x) => idOf(x) === wantedId)) clearAllFilters();
      return undefined;
    }
    if (kind === 'product' && idx >= visibleCount) { setVisibleCount(idx + PRODUCTS_PAGE_SIZE); return undefined; }
    if (api && typeof api.scrollTo === 'function') { try { api.scrollTo(idx, true); } catch (e) { /* carrusel no listo */ } }
    const t = setTimeout(() => {
      const el = Array.from(document.querySelectorAll('[data-share-anchor]')).find((n) => n.getAttribute('data-share-anchor') === `${kind}:${wantedId}`);
      if (!el) return;
      pendingShareRef.current = {};
      clearShareParams();
      highlightSharedElement(el);
    }, 250);
    return () => clearTimeout(t);
  }, [route.section, filteredCupones, filteredCuponesBancarios, sortedProducts, regularProducts, exclusiveProducts, visibleCount, cuponesApi, bancariosApi, exclusiveEmblaApi, shareTick]);
  // Si el elemento compartido ya no existe (cupón vencido, oferta retirada) se avisa y se muestra una búsqueda parecida.
  useEffect(() => {
    const sh = pendingShareRef.current;
    if (!(sh.coupon || sh.bank || sh.product)) return undefined;
    const t = setTimeout(() => {
      const still = pendingShareRef.current;
      if (!(still.coupon || still.bank || still.product)) return;
      pendingShareRef.current = {};
      clearShareParams();
      if (still.product && still.query) setSearchTerm(still.query);
      setToastMessage(still.product ? '🔎 Esa oferta ya no está disponible. Te mostramos resultados parecidos.' : '⌛ Ese cupón ya no está disponible. Aquí tienes los vigentes.');
      setShowToast(true);
    }, 9000);
    return () => clearTimeout(t);
  }, []);

  // Bloque "Suma y ahorra": explica que se pueden combinar cupones (general/relámpago + bancario).
  const renderCombineBanner = () => (
    <CombineBanner
      isLight={isLight}
      channelsHref={WHATSAPP_GROUP_URL}
      onSeeBank={() => document.getElementById('sec-bancos')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
    />
  );

  const renderCuponesSection = () => {
    if (activeCupones.length === 0) {
      return (
        <EmptyState
          isLight={isLight}
          status={offersStatus === 'ready' ? 'empty' : offersStatus}
          onRetry={() => loadPublicOffers(true)}
          icon="🎟️"
          title="Hoy no hay cupones activos"
          message="Los cupones de Mercado Libre se agotan rápido. Mientras tanto, revisa los productos en oferta o recibe los nuevos cupones al instante por WhatsApp."
          actions={[
            { label: '🔥 Ver productos en oferta', onClick: () => setMobileTab('productos') },
            { label: 'Avisarme por WhatsApp', href: WHATSAPP_GROUP_URL },
          ]}
        />
      );
    }
    return renderCuponesContent();
  };

  const renderCouponCarousel = ({ list, emblaRefFn, onPrev, onNext, variant, gradients, noun }) => (
    <div className="relative sm:px-10 lg:px-12">
      <div className="overflow-hidden py-2" ref={emblaRefFn}>
        <div className="flex gap-3 sm:gap-4 lg:gap-6 items-stretch">
          {list.map((cupon, idx) => {
            const cuponId = getSafeId(cupon) || cupon.title;
            const counts = couponCounts[cuponId] || { like: 0, dislike: 0, heart: 0 };
            return (
              <div
                key={cuponId}
                data-mview={variant === 'bank' ? `bank_view|${resolveBank(cupon).name} · ${cupon.title}` : `coupon_view|${cupon.code || cupon.title}`}
                className={`${list.length > 1 ? 'flex-[0_0_88%] sm:flex-[0_0_80%]' : 'flex-[0_0_100%]'} lg:flex-[0_0_calc(50%-12px)] xl:flex-[0_0_calc(33.333%-16px)] min-w-0`}
              >
                <CouponCard
                  cupon={cupon}
                  variant={variant}
                  bank={variant === 'bank' ? resolveBank(cupon) : undefined}
                  gradientClass={gradients[idx % gradients.length]}
                  isLight={isLight}
                  expiryBadge={<CountdownTimer expiresAt={cupon.expires_at} />}
                  reaction={userReactions[cuponId]}
                  counts={counts}
                  onReact={(type) => { if (userReactions[cuponId] !== type) track(variant === 'bank' ? 'bank_reaction' : 'coupon_reaction', type); handleReaction(cuponId, type); }}
                  onCopy={() => { track(variant === 'bank' ? 'bank_copy' : 'coupon_copy', variant === 'bank' ? `${resolveBank(cupon).name} · ${cupon.title}` : (cupon.code || cupon.title)); handleCopiarIrMercadoLibre(cupon); }}
                  anchorId={cuponId}
                  onShare={() => {
                    const isBank = variant === 'bank';
                    const b = isBank ? resolveBank(cupon) : null;
                    const ben = getBenefit(cupon);
                    setShareData({
                      type: isBank ? 'bank' : 'coupon',
                      item: cupon,
                      extra: {
                        id: cuponId,
                        benefit: ben ? `${ben.big} ${ben.small}` : '',
                        expires: formatLongDate(cupon.expires_at),
                        bankName: b && b.name,
                      },
                      heading: isBank ? 'Compartir esta promoción' : 'Compartir este cupón',
                    });
                  }}
                />
              </div>
            );
          })}
        </div>
      </div>
      {list.length > 1 && <CarouselArrows onPrev={onPrev} onNext={onNext} label={noun === 'cupones' ? 'Cupón' : 'Promoción'} />}
      <SwipeHint count={list.length} noun={noun} isLight={isLight} />
    </div>
  );

  const renderNoMatch = (amount, onClear) => (
    <div className="text-center py-10 px-3" role="status">
      <p className={`text-base font-black mb-1 ${isLight ? 'text-gray-800' : 'text-neutral-100'}`}>
        Ningún cupón aplica para {amount}
      </p>
      <p className={`text-sm mb-4 ${isLight ? 'text-gray-600' : 'text-neutral-400'}`}>
        Prueba con un monto mayor o quita el filtro para ver todos.
      </p>
      <button
        type="button"
        onClick={onClear}
        className="min-h-[44px] px-5 py-3 rounded-xl bg-yellow-400 hover:bg-yellow-300 text-black font-black text-sm border-2 border-black"
      >
        Ver todos
      </button>
    </div>
  );

  const renderCuponesContent = () => (
    <section aria-labelledby="sec-cupones" id="cupones" className="container mx-auto px-0 sm:px-4 mb-12 relative z-20 scroll-mt-44">
      <div className={`rounded-lg shadow-sm p-3.5 sm:p-6 border ${
        isLight ? 'bg-white border-gray-200' : 'bg-neutral-900 border-neutral-800'
      }`}>
        <SectionHeader
          id="sec-cupones"
          icon="🎟️"
          title="Cupones de Mercado Libre"
          subtitle="Copia el código y pégalo en “Agregar cupón” antes de pagar. Cada cupón tiene un límite de usos."
          isLight={isLight}
          action={
            <button
              type="button"
              onClick={() => setShowTutorialModal(true)}
              className={`self-start sm:self-auto min-h-[44px] inline-flex items-center gap-2 px-4 rounded-xl border-2 font-black text-sm transition ${
                isLight
                  ? 'text-[#2968C8] border-[#3483FA]/40 hover:bg-[#3483FA]/10'
                  : 'text-yellow-400 border-yellow-400/50 hover:bg-yellow-400/10'
              }`}
            >
              <HelpCircle className="w-5 h-5" aria-hidden="true" /> ¿Cómo se usan?
            </button>
          }
        />

        <AmountSearchInput
          id="coupon-budget"
          label="¿Cuánto vas a gastar?"
          helper="Escribe el total de tu compra y te mostramos los cupones que aplican."
          value={couponSearchTerm}
          onChange={handleCouponSearchChange}
          onClear={() => setCouponSearchTerm('')}
          isLight={isLight}
        />

        {filteredCupones.length === 0
          ? renderNoMatch(couponSearchTerm, () => setCouponSearchTerm(''))
          : renderCouponCarousel({
              list: filteredCupones,
              emblaRefFn: cuponesRef,
              onPrev: scrollPrevCupones,
              onNext: scrollNextCupones,
              variant: 'ml',
              noun: 'cupones',
              gradients: [
                'from-amber-300 via-yellow-300 to-amber-400',
                'from-emerald-300 via-teal-300 to-emerald-400',
                'from-pink-300 via-rose-300 to-pink-400',
                'from-sky-300 via-blue-300 to-indigo-300',
              ],
            })}

        <p className={`mt-6 pt-4 border-t text-center text-xs sm:text-sm ${
          isLight ? 'border-gray-200 text-gray-600' : 'border-neutral-800 text-neutral-400'
        }`}>
          ℹ️ La vigencia y el número de usos de cada cupón los define Mercado Libre y pueden terminar antes de lo indicado.
        </p>
      </div>
    </section>
  );

  const renderCuponesBancariosSection = () => (
    <section aria-labelledby="sec-bancos" id="bancos" className="container mx-auto px-0 sm:px-4 mb-12 relative z-20 scroll-mt-44">
      <div className={`rounded-lg shadow-sm p-3.5 sm:p-6 border ${
        isLight ? 'bg-white border-gray-200' : 'bg-neutral-900 border-neutral-800'
      }`}>
        <SectionHeader
          id="sec-bancos"
          icon="💳"
          title="Promociones con tarjeta"
          subtitle="Descuentos y meses sin intereses al pagar con tarjetas de bancos participantes."
          isLight={isLight}
        />

        {activeCuponesBancarios.length > 0 && (
          <AmountSearchInput
            id="bank-budget"
            label="¿De cuánto es tu compra?"
            helper="Te mostramos las promociones bancarias que aplican a ese monto."
            value={bancarioSearchTerm}
            onChange={handleBancarioSearchChange}
            onClear={() => setBancarioSearchTerm('')}
            isLight={isLight}
          />
        )}

        {banksWithPromos.length > 1 && (
          <div className="mb-4 flex flex-col sm:flex-row sm:items-center gap-2">
            <label htmlFor="bank-filter" className={`text-sm font-semibold ${isLight ? 'text-[#333333]' : 'text-neutral-100'}`}>Banco</label>
            <select
              id="bank-filter"
              data-testid="bank-filter"
              value={bankFilter}
              onChange={(e) => { if (e.target.value) track('filter_use', `banco · ${e.target.value}`); setBankFilter(e.target.value); }}
              className={`min-h-[44px] w-full sm:w-72 px-3 rounded-md border text-sm ${isLight ? 'bg-white border-gray-300 text-gray-800' : 'bg-neutral-900 border-neutral-700 text-neutral-100'}`}
            >
              <option value="">Todos los bancos</option>
              {banksWithPromos.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          </div>
        )}

        {filteredCuponesBancarios.length === 0 ? (
          activeCuponesBancarios.length === 0 ? (
            <EmptyState
              isLight={isLight}
              status={offersStatus === 'ready' ? 'empty' : offersStatus}
              onRetry={() => loadPublicOffers(true)}
              icon="🏦"
              title="Sin promociones bancarias por ahora"
              message="Cuando haya meses sin intereses o descuentos con tarjeta los verás aquí. Únete al grupo para enterarte primero."
              actions={[
                ...(isMobileDevice ? [{ label: '🔥 Ver ofertas', onClick: () => setMobileTab('productos') }] : []),
                { label: 'Avisarme por WhatsApp', href: WHATSAPP_GROUP_URL },
              ]}
            />
          ) : (
            renderNoMatch(bancarioSearchTerm, () => setBancarioSearchTerm(''))
          )
        ) : (
          renderCouponCarousel({
            list: filteredCuponesBancarios,
            emblaRefFn: bancariosRef,
            onPrev: scrollPrevBancarios,
            onNext: scrollNextBancarios,
            variant: 'bank',
            noun: 'promociones',
            gradients: [
              'from-blue-600 via-indigo-600 to-sky-700',
              'from-cyan-800 via-blue-800 to-indigo-900',
              'from-violet-600 via-purple-600 to-indigo-700',
            ],
          })
        )}

        <p className={`mt-6 pt-4 border-t text-center text-xs sm:text-sm ${
          isLight ? 'border-blue-200 text-gray-600' : 'border-neutral-800 text-neutral-400'
        }`}>
          ℹ️ Los beneficios bancarios y meses sin intereses dependen de los términos de cada banco.
        </p>
      </div>
    </section>
  );

  const renderProductosSection = () => {
    if (regularProducts.length === 0) {
      return (
        <div className="container mx-auto px-0 sm:px-4 mb-16 relative z-10">
          <EmptyState
            isLight={isLight}
            status={productsStatus === 'ready' ? 'empty' : productsStatus}
            onRetry={() => loadPublicProducts(true)}
            icon="🛒"
            title="Estamos cazando nuevas ofertas"
            message="En este momento no hay productos destacados. Puedes buscar directamente en Mercado Libre o recibir las ofertas por WhatsApp."
            actions={[
              { label: 'Buscar en Mercado Libre 🚀', onClick: handleSearchOnMercadoLibre },
              { label: 'Avisarme por WhatsApp', href: WHATSAPP_GROUP_URL },
            ]}
          />
        </div>
      );
    }
    return renderProductosContent();
  };

  const renderFiltersPanel = () => {
    const cats = ML_CATEGORIES.filter((c) => (categoryCounts[c.id] || 0) > 0 || c.id === selectedQuickFilter);
    const catsShown = showAllCats ? cats : cats.slice(0, 8);
    const heading = `text-sm font-semibold mb-1.5 ${isLight ? 'text-[#333333]' : 'text-neutral-100'}`;
    const opt = (active) => `w-full text-left min-h-[36px] px-2 py-1.5 rounded text-sm flex items-center justify-between gap-2 transition-colors ${
      active
        ? (isLight ? 'font-semibold text-[#2968C8] bg-[#e3edfb]' : 'font-semibold text-[#8dbdff] bg-[#3483FA]/20')
        : (isLight ? 'text-[#666666] hover:text-[#2968C8]' : 'text-neutral-300 hover:text-[#8dbdff]')
    }`;
    const count = (n) => <span className={`text-xs ${isLight ? 'text-[#666666]' : 'text-neutral-400'}`}>({n})</span>;
    const divider = `border-t ${isLight ? 'border-[#E6E6E6]' : 'border-neutral-800'}`;
    return (
      <div className="flex flex-col gap-4">
        {(searchTerm || selectedQuickFilter !== 'all' || hasExtraFilters) && (
          <button
            type="button"
            onClick={clearAllFilters}
            className={`self-start min-h-[36px] inline-flex items-center gap-1 px-2 rounded font-semibold text-sm ${isLight ? 'text-[#2968C8]' : 'text-[#8dbdff]'} hover:bg-[#3483FA]/10`}
          >
            <X className="w-4 h-4" aria-hidden="true" /> Quitar filtros
          </button>
        )}

        <div>
          <h3 className={heading}>Categorías</h3>
          <ul>
            <li>
              <button type="button" aria-pressed={selectedQuickFilter === 'all'} onClick={() => setSelectedQuickFilter('all')} className={opt(selectedQuickFilter === 'all')}>
                <span>Ver todas</span>{count(regularProducts.length)}
              </button>
            </li>
            {catsShown.map((c) => (
              <li key={c.id}>
                <button type="button" aria-pressed={selectedQuickFilter === c.id} onClick={() => setSelectedQuickFilter(c.id)} className={opt(selectedQuickFilter === c.id)}>
                  <span>{c.short}</span>{count(categoryCounts[c.id] || 0)}
                </button>
              </li>
            ))}
          </ul>
          {cats.length > 8 && (
            <button
              type="button"
              onClick={() => setShowAllCats((v) => !v)}
              aria-expanded={showAllCats}
              className={`mt-1 min-h-[36px] px-2 text-sm font-semibold ${isLight ? 'text-[#2968C8]' : 'text-[#8dbdff]'} hover:underline`}
            >
              {showAllCats ? 'Mostrar menos' : 'Mostrar más'}
            </button>
          )}
        </div>

        {(filterCounts.msi > 0 || filterCounts.cuotas > 0 || payFilter) && (
          <div className={`pt-3 ${divider}`}>
            <h3 className={heading}>Pago</h3>
            <ul>
              {[{ id: 'msi', label: 'Meses sin intereses', n: filterCounts.msi }, { id: 'cuotas', label: 'En cuotas', n: filterCounts.cuotas }]
                .filter((o) => o.n > 0 || payFilter === o.id)
                .map((o) => (
                  <li key={o.id}>
                    <button type="button" aria-pressed={payFilter === o.id} onClick={() => setPayFilter(payFilter === o.id ? '' : o.id)} className={opt(payFilter === o.id)}>
                      <span>{o.label}</span>{count(o.n)}
                    </button>
                  </li>
                ))}
            </ul>
          </div>
        )}

        <div className={`pt-3 ${divider}`}>
          <h3 className={heading}>Descuentos</h3>
          <ul>
            {DISCOUNT_STEPS.filter((d) => filterCounts.discount[d] > 0 || discountMin === d).map((d) => (
              <li key={d}>
                <button type="button" aria-pressed={discountMin === d} onClick={() => setDiscountMin(discountMin === d ? 0 : d)} className={opt(discountMin === d)}>
                  <span>Desde {d}% OFF</span>{count(filterCounts.discount[d])}
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div className={`pt-3 ${divider}`}>
          <h3 className={heading}>Precio</h3>
          <ul>
            {BUDGET_RANGES.map((b) => {
              const active = priceMin === b.min && priceMax === b.max;
              return (
                <li key={b.id}>
                  <button
                    type="button"
                    aria-pressed={active}
                    onClick={() => { setPriceMin(active ? '' : b.min); setPriceMax(active ? '' : b.max); }}
                    className={opt(active)}
                  >
                    <span>{b.label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          <fieldset className="mt-2 flex items-center gap-1.5">
            <legend className="sr-only">Rango de precio personalizado</legend>
            <input
              type="text"
              inputMode="numeric"
              aria-label="Precio mínimo"
              placeholder="Mínimo"
              value={priceMin}
              onChange={(e) => setPriceMin(e.target.value.replace(/[^\d]/g, ''))}
              className="w-full min-w-0 min-h-[36px] rounded-md border border-gray-300 px-2 text-sm text-gray-900 bg-white placeholder:text-gray-500"
            />
            <span aria-hidden="true">–</span>
            <input
              type="text"
              inputMode="numeric"
              aria-label="Precio máximo"
              placeholder="Máximo"
              value={priceMax}
              onChange={(e) => setPriceMax(e.target.value.replace(/[^\d]/g, ''))}
              className="w-full min-w-0 min-h-[36px] rounded-md border border-gray-300 px-2 text-sm text-gray-900 bg-white placeholder:text-gray-500"
            />
          </fieldset>
        </div>

        <div className={`pt-3 ${divider} ${isLight ? 'text-gray-800' : 'text-neutral-200'}`}>
          <label className="flex items-center gap-2 min-h-[36px] text-sm cursor-pointer">
            <input type="checkbox" checked={onlyDiscount} onChange={(e) => setOnlyDiscount(e.target.checked)} className="w-4 h-4 accent-[#3483FA]" />
            Solo con descuento
          </label>
          <label className="flex items-center gap-2 min-h-[36px] text-sm cursor-pointer">
            <input type="checkbox" checked={onlyCoupon} onChange={(e) => setOnlyCoupon(e.target.checked)} className="w-4 h-4 accent-[#3483FA]" />
            Con cupón
          </label>
        </div>
      </div>
    );
  };

  const renderProductosContent = () => (
    (
      <section aria-labelledby="sec-ofertas" id="ofertas" className="container mx-auto px-0 sm:px-4 mb-16 relative z-10 scroll-mt-44">
        <div className={`rounded-lg shadow-sm p-3.5 sm:p-6 border ${
          isLight ? 'bg-white border-gray-200' : 'bg-neutral-900 border-neutral-800'
        }`}>
          <SectionHeader
            id="sec-ofertas"
            icon="🔥"
            title={selectedQuickFilter !== 'all' ? (getCategoryById(selectedQuickFilter)?.label || 'Ofertas destacadas') : 'Ofertas destacadas'}
            subtitle="Precios rebajados en Mercado Libre. Elige una categoría o busca un producto."
            isLight={isLight}
          />

          <div className="lg:grid lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-6 lg:items-start">
          <aside aria-label="Filtros de ofertas" className={`hidden lg:block rounded-lg border p-4 sticky top-44 max-h-[calc(100vh-12rem)] overflow-y-auto ${isLight ? 'bg-white border-[#E6E6E6]' : 'bg-neutral-950 border-neutral-800'}`}>
            {renderFiltersPanel()}
          </aside>
          <div className="min-w-0">
          <div className="mb-5 flex flex-col gap-3">
            <div
              role="group"
              aria-label="Filtrar ofertas"
              className="flex sm:flex-wrap gap-2 overflow-x-auto no-scrollbar -mx-3.5 px-3.5 sm:mx-0 sm:px-0 pb-1"
            >
              {[{ id: 'all', short: 'Todas', icon: '🛒', count: regularProducts.length },
                ...ML_CATEGORIES.filter((c) => (categoryCounts[c.id] || 0) > 0 || c.id === selectedQuickFilter).map((c) => ({ ...c, count: categoryCounts[c.id] || 0 })),
              ].map((chip) => {
                const isSelected = selectedQuickFilter === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setSelectedQuickFilter(chip.id)}
                    className={`shrink-0 min-h-[40px] px-4 rounded-full text-sm font-semibold transition-colors cursor-pointer border ${
                      isSelected
                        ? isLight
                          ? 'bg-[#e3edfb] text-[#2968C8] border-[#3483FA]'
                          : 'bg-[#3483FA]/20 text-[#8dbdff] border-[#3483FA]'
                        : isLight
                        ? 'bg-white text-gray-700 border-gray-300 hover:border-gray-400'
                        : 'bg-neutral-900 text-neutral-300 border-neutral-700 hover:border-neutral-500'
                    }`}
                  >
                    <span aria-hidden="true" className="mr-1">{chip.icon}</span>{chip.short} <span className="font-medium">({chip.count})</span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2">
              <button
                type="button"
                aria-expanded={showFilters}
                aria-controls="filtros-ofertas"
                onClick={() => setShowFilters((v) => !v)}
                className={`lg:hidden min-h-[40px] inline-flex items-center gap-2 px-3 rounded-md border text-sm font-semibold ${
                  isLight ? 'bg-white border-gray-300 text-gray-800 hover:border-gray-400' : 'bg-neutral-900 border-neutral-700 text-neutral-200'
                }`}
              >
                <SlidersHorizontal className="w-4 h-4" aria-hidden="true" /> Filtros{hasExtraFilters ? ' •' : ''}
              </button>
              <label className={`inline-flex items-center gap-2 text-sm ${isLight ? 'text-gray-700' : 'text-neutral-300'}`}>
                <span className="font-medium">Ordenar por</span>
                <select
                  value={sortMode}
                  onChange={(e) => setSortMode(e.target.value)}
                  className={`min-h-[40px] rounded-md border px-2 text-sm font-semibold ${
                    isLight ? 'bg-white border-gray-300 text-gray-900' : 'bg-neutral-900 border-neutral-700 text-neutral-100'
                  }`}
                >
                  {SORT_OPTIONS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                </select>
              </label>
            </div>

            {showFilters && (
              <div
                id="filtros-ofertas"
                className={`lg:hidden rounded-lg border p-3 ${isLight ? 'bg-white border-[#E6E6E6]' : 'bg-neutral-950 border-neutral-800'}`}
              >
                {renderFiltersPanel()}
              </div>
            )}

            {(searchTerm || selectedQuickFilter !== 'all' || hasExtraFilters) && (
              <div className={`flex flex-wrap items-center justify-between gap-2 text-sm ${isLight ? 'text-gray-700' : 'text-neutral-300'}`} role="status">
                <span>
                  <strong>{filteredProducts.length}</strong> {filteredProducts.length === 1 ? 'resultado' : 'resultados'}
                  {searchTerm && <> para “<strong>{searchTerm}</strong>”</>}
                </span>
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className={`min-h-[40px] inline-flex items-center gap-1 px-3 rounded-md font-semibold text-sm ${isLight ? 'text-[#2968C8]' : 'text-[#8dbdff]'} hover:bg-[#3483FA]/10`}
                >
                  <X className="w-4 h-4" aria-hidden="true" /> Quitar filtros
                </button>
              </div>
            )}
          </div>

          {filteredProducts.length === 0 ? (
            <div className="text-center py-10 px-2" role="status">
              <p className={`text-base font-black mb-1 ${isLight ? 'text-gray-800' : 'text-neutral-100'}`}>
                No encontramos ofertas con ese filtro
              </p>
              <p className={`text-sm mb-4 ${isLight ? 'text-gray-600' : 'text-neutral-400'}`}>
                Prueba con otra palabra, quita los filtros o búscalo directamente en Mercado Libre.
              </p>
              <button onClick={handleSearchOnMercadoLibre} className="min-h-[48px] bg-[#2968C8] hover:bg-[#1f55a8] text-white px-6 py-3 rounded-md font-semibold text-sm">
                Buscar en Mercado Libre 🚀
              </button>
            </div>
          ) : (
            <div className="relative">
              <div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-3 xl:grid-cols-4 gap-2.5 sm:gap-4">
                  {shownProducts.map((product) => {
                    const pId = getSafeId(product) || product.title;
                    const remainingDays = getRemainingDays(product);
                    const origPriceNum = Number(product.original_price || 0);
                    const formattedOriginalPrice = origPriceNum < 100 && origPriceNum > 0 
                      ? (origPriceNum * 1000).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })
                      : origPriceNum.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
                    // Solo presentación: el ahorro se muestra cuando el precio anterior es mayor al actual.
                    const origDisplayNum = origPriceNum < 100 && origPriceNum > 0 ? origPriceNum * 1000 : origPriceNum;
                    const priceNum = Number(product.discount_price);
                    const showsSaving = origDisplayNum > 0 && priceNum > 0 && origDisplayNum > priceNum;
                    const savingPct = product.discount_percentage || (showsSaving ? Math.round((1 - priceNum / origDisplayNum) * 100) : null);

                    return (
                      <div key={pId} className="min-w-0" style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 380px' }}>
                        <article id={`oferta-${pId}`} data-mview={`card_view|oferta · ${product.title}`} data-share-anchor={`product:${pId}`} className={`h-full flex flex-col relative rounded-lg overflow-hidden border transition-shadow ${
                          isLight ? 'bg-white border-[#E6E6E6] hover:shadow-[0_2px_8px_rgba(0,0,0,0.15)]' : 'bg-neutral-900 border-neutral-800 hover:shadow-lg'
                        }`}>
                          {isAuthenticated && (
                            <button
                              onClick={() => {
                                toggleManualExclusive(pId);
                                setToastMessage('⭐ Producto cambiado a Exclusivos con éxito.');
                                setShowToast(true);
                              }}
                              className="absolute top-3 left-3 z-20 bg-yellow-400 hover:bg-yellow-300 text-black font-black text-[10px] px-2.5 py-1 rounded-lg border-2 border-black shadow-md flex items-center gap-1 transition-transform hover:scale-105"
                              title="Si este producto debe ser exclusivo, haz clic aquí"
                            >
                              <Star size={12} className="fill-black" /> Mover a Exclusivos
                            </button>
                          )}

                          <div className="relative bg-white">
                            <button type="button" onClick={() => setDetail({ kind: 'product', id: pId })} aria-label={`Ver detalle de ${product.title || 'producto'}`} className="block w-full cursor-pointer">
                              <img src={product.image_url} alt={product.title} loading="lazy" decoding="async" width="400" height="256" className="w-full h-36 sm:h-48 object-contain p-3 sm:p-4" />
                            </button>
                            <button
                              type="button"
                              data-testid="product-share"
                              onClick={() => setShareData({ type: 'product', item: product, extra: { id: pId, pct: getProductDiscountPct(product), query: product.title }, heading: 'Compartir esta oferta' })}
                              aria-label={`Compartir ${product.title || 'producto'}`}
                              className="absolute top-2 right-2 z-10 min-h-[36px] min-w-[36px] px-2.5 rounded-full bg-white/95 hover:bg-white border border-gray-300 text-[#2968C8] text-xs font-bold shadow-sm inline-flex items-center justify-center gap-1"
                            >
                              <Share2 size={14} aria-hidden="true" /><span className="hidden sm:inline">Compartir</span>
                            </button>
                          </div>

                          <div className="p-3 sm:p-4 flex flex-col flex-1">
                            <h3 className={`text-sm leading-snug line-clamp-2 min-h-[2.5rem] mb-2 ${isLight ? 'text-[#333333]' : 'text-neutral-100'}`}>
                              {product.title}
                            </h3>

                            {showsSaving && (
                              <span className={`text-xs line-through ${isLight ? 'text-[#999999]' : 'text-neutral-400'}`}>
                                <span className="sr-only">Precio anterior </span>${formattedOriginalPrice}
                              </span>
                            )}
                            <div className="flex items-baseline flex-wrap gap-x-2">
                              <span className={`text-xl sm:text-2xl font-normal leading-tight ${isLight ? 'text-[#333333]' : 'text-neutral-50'}`}>
                                ${Number(product.discount_price).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
                              </span>
                              {savingPct > 0 && (
                                <span className={`text-xs sm:text-sm font-semibold ${isLight ? 'text-[#00863F]' : 'text-[#3ddc84]'}`}>
                                  {savingPct}% OFF
                                </span>
                              )}
                            </div>
                            {showsSaving && (
                              <p className={`text-xs font-medium ${isLight ? 'text-[#00863F]' : 'text-[#3ddc84]'}`}>
                                Ahorras {formatMoney(origDisplayNum - priceNum)}
                              </p>
                            )}
                            {product.installments_text && (
                              <p className={`mt-0.5 text-xs font-medium ${isLight ? 'text-[#00863F]' : 'text-[#3ddc84]'}`}>
                                {product.installments_text}
                              </p>
                            )}
                            {product.shipping_text && (
                              <p className={`mt-0.5 text-xs font-semibold ${isLight ? 'text-[#00863F]' : 'text-[#3ddc84]'}`}>
                                {product.shipping_text}
                              </p>
                            )}

                            {product.coupon && (
                              <div className={`mt-2 rounded px-2 py-1.5 border border-dashed ${
                                isLight ? 'bg-[#E8F5EE] border-[#00A650]/50 text-[#00663a]' : 'bg-[#00a650]/15 border-[#00a650]/50 text-[#5fd99a]'
                              }`}>
                                <p className="text-[11px] leading-tight">Cupón para este producto:</p>
                                <p className="text-sm font-bold break-all">{product.coupon}</p>
                              </div>
                            )}

                            <p className={`mt-2 text-[11px] ${isLight ? 'text-gray-600' : 'text-neutral-400'}`}>
                              ⏳ Publicada aquí {remainingDays === 1 ? 'por 1 día más' : `por ${remainingDays} días más`}
                            </p>
                            {product.description && (
                              <p className={`mt-1 text-xs line-clamp-2 ${isLight ? 'text-gray-500' : 'text-neutral-400'}`}>
                                {product.description}
                              </p>
                            )}

                            <div className="mt-auto pt-3 flex flex-col gap-2">
                              <button
                                type="button"
                                data-testid="product-detail-open"
                                onClick={() => setDetail({ kind: 'product', id: pId })}
                                className={`w-full min-h-[40px] rounded-md border text-sm font-semibold ${isLight ? 'border-[#3483FA] text-[#2968C8] hover:bg-[#e3edfb]' : 'border-[#3483FA] text-[#8dbdff] hover:bg-[#3483FA]/20'}`}
                              >
                                Ver detalle
                              </button>
                              <a
                                href={product.affiliate_link || product.link || product.url || '#'}
                                onClick={() => track('product_click', product.title)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="w-full min-h-[44px] rounded-md bg-[#3483FA] hover:bg-[#2968C8] text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
                              >
                                Ver en Mercado Libre <ExternalLink className="w-4 h-4" aria-hidden="true" />
                                <span className="sr-only">(se abre en otra pestaña)</span>
                              </a>
                            </div>
                          </div>
                        </article>
                      </div>
                    );
                  })}
                </div>
              </div>

            </div>
          )}
          {sortedProducts.length > shownProducts.length && (
            <div className="mt-6 flex justify-center">
              <button
                type="button"
                onClick={() => setVisibleCount((c) => c + PRODUCTS_PAGE_SIZE)}
                className={`min-h-[48px] px-8 rounded-md border font-semibold text-sm transition-colors ${
                  isLight ? 'bg-white border-[#3483FA] text-[#2968C8] hover:bg-[#e3edfb]' : 'bg-neutral-900 border-[#8dbdff] text-[#8dbdff] hover:bg-[#3483FA]/20'
                }`}
              >
                Mostrar más productos
              </button>
            </div>
          )}
          </div>
          </div>
          {filteredProducts.length > 0 && (
            <p className={`mt-5 text-center text-xs font-bold ${isLight ? 'text-gray-600' : 'text-neutral-400'}`} role="status">
              Mostrando {shownProducts.length} de {filteredProducts.length} {filteredProducts.length === 1 ? 'oferta' : 'ofertas'}
              {selectedQuickFilter !== 'all' && ` en ${getCategoryById(selectedQuickFilter)?.short || 'esta categoría'}`}
            </p>
          )}
          <div className={`mt-6 pt-4 border-t text-center text-xs md:text-sm font-medium ${
            isLight ? 'border-gray-200 text-gray-600' : 'border-neutral-800 text-neutral-400'
          }`}>
            ℹ️ Precios y disponibilidad los define cada vendedor y pueden cambiar sin aviso. Confirma el precio final en Mercado Libre.
          </div>
        </div>
      </section>
    )
  );

  const renderExclusiveProductsSection = () => (
    <section aria-labelledby="sec-terminales" id="terminales" className="container mx-auto px-0 sm:px-4 mb-16 relative z-10 scroll-mt-44">
      <div className="bg-[#FFE600] rounded-3xl p-6 sm:p-10 mb-8 text-black shadow-xl relative overflow-hidden grid grid-cols-1 md:grid-cols-2 items-center gap-8 border-4 border-black">
        <div className="flex flex-col items-start text-left max-w-xl z-10">
          <h2 className="text-2xl sm:text-4xl md:text-5xl font-black tracking-tight mb-4 leading-tight">
            Vende con terminal Point, recibe tu dinero al instante
          </h2>
          <p className="font-bold text-sm sm:text-base mb-6 text-black/90">
            Lleva gratis una Tarjeta Debit Mastercard® para usar tu dinero.
          </p>
          <div className="flex flex-wrap gap-3 sm:gap-4 items-center">
            <a 
              href="https://www.mercadopago.com.mx/herramientas-para-vender/lectores-point?code=7XYVCUKISD" 
              target="_blank" 
              rel="noopener noreferrer" 
              className="bg-[#2968C8] hover:bg-[#1f55a8] text-white font-black px-5 sm:px-6 py-3.5 rounded-2xl shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] border-2 border-black text-xs sm:text-sm uppercase transition-transform hover:scale-105"
            >
              Elegir terminal
            </a>
            <div className="flex items-center gap-2 font-black text-xs sm:text-sm bg-white px-4 py-3.5 rounded-2xl border-2 border-black shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]">
              <Truck size={18} /> Llega gratis hoy (*)
            </div>
          </div>
        </div>

        <div className="z-10 flex justify-center">
          <img 
            src="https://http2.mlstatic.com/storage/pog-cm-admin/calm-assets/multi-mlm-hero--b6703c46.png" 
            alt="Terminales Point Mercado Pago" 
            className="max-w-[240px] sm:max-w-[340px] lg:max-w-[420px] h-auto object-contain drop-shadow-xl"
          />
        </div>

        <div className="grid grid-cols-1 min-[400px]:grid-cols-2 sm:grid-cols-4 gap-4 w-full pt-6 border-t-2 border-black/20 z-10 md:col-span-2">
          <div className="flex items-center gap-2 text-xs font-black">
            <DollarSign size={20} className="text-black flex-shrink-0" />
            <span>Crédito inmediato y a tu medida²</span>
          </div>
          <div className="flex items-center gap-2 text-xs font-black">
            <Calendar size={20} className="text-black flex-shrink-0" />
            <span>Sin renta mensual ni RFC.</span>
          </div>
          <div className="flex items-center gap-2 text-xs font-black">
            <CreditCard size={20} className="text-black flex-shrink-0" />
            <span>Cuenta digital y tarjeta gratuita.</span>
          </div>
          <div className="flex items-center gap-2 text-xs font-black">
            <ShoppingCart size={20} className="text-black flex-shrink-0" />
            <span>Acepta débito, crédito y vales.</span>
          </div>
        </div>
      </div>

      <div className={`rounded-lg shadow-sm p-3.5 sm:p-6 border ${
        isLight ? 'bg-white border-gray-200' : 'bg-neutral-900 border-neutral-800'
      }`}>
        <div className="relative flex items-center justify-center mb-6 px-2">
          <h2 id="sec-terminales" className={`text-2xl sm:text-3xl font-black text-center flex items-center gap-2 ${isLight ? 'text-yellow-700' : 'text-yellow-400'}`}>
              ⭐ Terminales y productos exclusivos
          </h2>
        </div>
        <p className={`text-center text-xs sm:text-sm mb-8 ${isLight ? 'text-gray-600' : 'text-neutral-400'}`}>
          Dispositivos oficiales con beneficios directos, meses sin intereses y envío gratis.
        </p>

        {exclusiveProducts.length === 0 ? (
          <EmptyState
            isLight={isLight}
            status={productsStatus === 'ready' ? 'empty' : productsStatus}
            onRetry={() => loadPublicProducts(true)}
            icon="⭐"
            title="Pronto llegan nuevas terminales exclusivas"
            message="Mientras tanto puedes elegir tu terminal Point directamente en Mercado Pago."
            actions={[
              { label: 'Elegir terminal Point', href: 'https://www.mercadopago.com.mx/herramientas-para-vender/lectores-point?code=7XYVCUKISD' },
              ...(isMobileDevice ? [{ label: '🔥 Ver productos en oferta', onClick: () => setMobileTab('productos') }] : []),
            ]}
          />
        ) : (
          <div className="relative px-2 sm:px-0">
            <div className="overflow-hidden" ref={exclusiveEmblaRef}>
              <div className="flex gap-6 items-stretch">
                {exclusiveProducts.map((product) => {
                  const pId = getSafeId(product) || product.title;
                  const remainingDays = getRemainingDays(product);
                  const origPriceNum = Number(product.original_price || 0);
                  const formattedOriginalPrice = origPriceNum < 100 && origPriceNum > 0 
                    ? (origPriceNum * 1000).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })
                    : origPriceNum.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

                  const handleShareProduct = () => {
                    const title = product.title || product.nombre || 'Terminal Exclusiva';
                    setShareData({
                      type: 'exclusive',
                      item: product,
                      extra: { id: pId, pct: getProductDiscountPct(product), query: title },
                      heading: 'Compartir esta oferta',
                    });
                  };

                  return (
                    <div key={pId} className="flex-[0_0_100%] md:flex-[0_0_calc(50%-12px)] lg:flex-[0_0_calc(33.333%-16px)] min-w-0 flex">
                      <div id={`oferta-${pId}`} data-mview={`card_view|terminal · ${product.title || product.nombre}`} data-share-anchor={`exclusive:${pId}`} className="w-full rounded-3xl shadow-xl transition-all duration-300 overflow-hidden flex flex-col border bg-white text-gray-900 border-gray-200 relative p-5 sm:p-6">
                        
                        <button
                          onClick={handleShareProduct}
                          className="absolute top-3 left-3 z-20 min-h-[40px] bg-blue-600 hover:bg-blue-700 text-white font-black text-xs px-3 rounded-xl border-2 border-white shadow-md flex items-center gap-1.5"
                          aria-label={`Compartir ${product.title || 'producto'}`}
                        >
                          <Share2 size={14} aria-hidden="true" /> Compartir
                        </button>

                        <span className="absolute top-3 right-3 z-20 px-2 py-1 rounded-full bg-gray-100 text-gray-600 border border-gray-300 text-[11px] font-bold select-none">
                          ⏳ {remainingDays} {remainingDays === 1 ? 'día' : 'días'}
                        </span>

                        <button type="button" onClick={() => setDetail({ kind: 'exclusive', id: pId })} aria-label={`Ver detalle de ${product.title || product.nombre || 'terminal'}`} className="relative pt-6 px-4 pb-2 text-center bg-white flex justify-center items-center h-48 w-full cursor-pointer">
                          <img src={product.image_url} alt={product.title} loading="lazy" decoding="async" className="max-h-full max-w-full object-contain drop-shadow-md" />
                        </button>

                        <div className="pb-3 text-center">
                          <h3 className="text-xl font-black text-gray-900 mb-1 tracking-tight">{product.title || product.nombre}</h3>
                          <p className="text-xs text-gray-600 font-medium line-clamp-2 px-1">
                            {product.description}
                          </p>
                        </div>

                        <div className="text-center mb-4">
                          <div className="flex items-center justify-center gap-2 mb-1">
                            {origPriceNum > 0 && (
                              <span className="text-sm font-bold text-gray-400 line-through">
                                ${formattedOriginalPrice}
                              </span>
                            )}
                            {(product.discount_percentage || product.descuento) && (
                              <span className="bg-[#00783a] text-white px-2 py-0.5 rounded-md font-bold text-[11px] tracking-wide">
                                {product.discount_percentage ? `${product.discount_percentage}% OFF` : product.descuento}
                              </span>
                            )}
                          </div>
                          <div className="text-3xl font-black text-gray-900 tracking-tight">
                            ${Number(product.discount_price || product.precio || 0).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
                          </div>
                          {product.installments_text && (
                            <div className="text-xs text-gray-600 mt-1 font-medium">
                              {product.installments_text}
                            </div>
                          )}
                        </div>

                        <div className="mb-4 flex flex-col gap-2">
                          <button
                            type="button"
                            data-testid="product-detail-open"
                            onClick={() => setDetail({ kind: 'exclusive', id: pId })}
                            className="w-full min-h-[44px] rounded-xl border-2 border-[#2968C8] text-[#2968C8] hover:bg-blue-50 font-bold text-sm"
                          >
                            Ver detalle
                          </button>
                          <a 
                            href={product.affiliate_link || product.link || product.url || '#'} 
                            onClick={() => track('terminal_click', product.title || product.nombre)}
                            target="_blank" 
                            rel="noopener noreferrer" 
                            className="w-full bg-[#2968C8] hover:bg-[#1f55a8] text-white py-3 rounded-xl font-bold text-center block transition-all shadow-md text-sm uppercase tracking-wide"
                          >
                            Comprar ahora
                          </a>
                        </div>

                        <div className="w-full border-t border-gray-200 pt-4 pb-3 bg-white text-left flex flex-col gap-2.5">
                          <div className="flex items-center gap-2.5 text-xs font-medium text-gray-700">
                            <span className="text-[#2968C8] text-base flex-shrink-0">✔</span>
                            <span className="leading-tight">Acepta débito, crédito y vales.</span>
                          </div>
                          <div className="flex items-center gap-2.5 text-xs font-medium text-gray-700">
                            <span className="text-[#2968C8] text-base flex-shrink-0">✔</span>
                            <span className="leading-tight">Incluye cuenta digital y tarjeta gratuita.</span>
                          </div>
                          <div className="flex items-center gap-2.5 text-xs font-medium text-gray-700">
                            <span className="text-[#2968C8] text-base flex-shrink-0">✔</span>
                            <span className="leading-tight">1 año de garantía.</span>
                          </div>
                          <div className="flex items-center gap-2.5 text-xs font-medium text-gray-700">
                            <span className="text-[#2968C8] text-base flex-shrink-0">✔</span>
                            <span className="leading-tight">Envío gratis en 2 hs.</span>
                          </div>
                        </div>

                        <div className="w-full border-t border-dashed border-gray-200 pt-4 pb-3 bg-white text-left flex flex-col gap-2.5">
                          <div className="flex items-center gap-2.5 text-xs text-gray-600 font-medium">
                            <Wifi size={16} className="text-blue-500 flex-shrink-0" />
                            <span className="truncate">Plan de datos 4G gratis y Wi-Fi.</span>
                          </div>
                          <div className="flex items-center gap-2.5 text-xs text-gray-600 font-medium">
                            <FileText size={16} className="text-blue-500 flex-shrink-0" />
                            <span className="truncate">Recibos impresos, por e-mail y SMS. Rollos gratis.</span>
                          </div>
                          <div className="flex items-center gap-2.5 text-xs text-gray-600 font-medium">
                            <CreditCard size={16} className="text-blue-500 flex-shrink-0" />
                            <span className="truncate">Tarjetas con chip, banda y sin contacto.</span>
                          </div>
                          <div className="flex items-center gap-2.5 text-xs text-gray-600 font-medium">
                            <BatteryCharging size={16} className="text-blue-500 flex-shrink-0" />
                            <span className="truncate">72 horas de batería.</span>
                          </div>
                          <div className="flex items-center gap-2.5 text-xs text-gray-600 font-medium">
                            <Maximize2 size={16} className="text-blue-500 flex-shrink-0" />
                            <span className="truncate">175x82x62 mm.</span>
                          </div>
                          <div className="flex items-center gap-2.5 text-xs text-gray-600 font-medium">
                            <Scale size={16} className="text-blue-500 flex-shrink-0" />
                            <span className="truncate">410 g.</span>
                          </div>
                        </div>

                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {exclusiveProducts.length > 1 && (
              <CarouselArrows onPrev={scrollPrevExclusive} onNext={scrollNextExclusive} label="Producto exclusivo" topClass="top-[120px]" />
            )}
          </div>
        )}
      </div>

    </section>
  );

  // Vista de videos a pantalla completa (estilo TikTok). La introducción anterior queda tras la bandera.
  const SHOW_VIDEOS_INTRO = false;
  const renderReelsSection = () => {
    if (!SHOW_VIDEOS_INTRO) {
      return (
        <YoutubeReelsPlayer
          videos={allVideos}
          setTiktokVideos={setTiktokVideos}
          setToastMessage={setToastMessage}
          setShowToast={setShowToast}
          isLight={isLight}
          immersive
          onExit={() => navigate('inicio')}
        />
      );
    }
    return renderReelsIntroSection();
  };

  const renderReelsIntroSection = () => (
    <div id="videos" className="container mx-auto px-0 sm:px-4 mb-16 relative z-10 scroll-mt-44">
      <div className={`rounded-3xl shadow-xl p-5 sm:p-8 backdrop-blur-xl border ${
        isLight ? 'bg-white border-gray-200' : 'bg-neutral-900 border-neutral-800'
      }`}>
        <div className="text-center mb-8">
          <h2 className={`text-2xl sm:text-3xl md:text-4xl font-black mb-3 flex items-center justify-center gap-3 ${
            isLight ? 'text-gray-900' : 'text-neutral-100'
          }`}>
            <Sparkles className="w-7 h-7 sm:w-8 sm:h-8 text-yellow-400 shrink-0" aria-hidden="true" /> Productos probados en video
          </h2>
          <p className={`text-sm md:text-base max-w-xl mx-auto font-medium ${
            isLight ? 'text-gray-600' : 'text-neutral-400'
          }`}>
            Desliza hacia arriba o abajo para ver el siguiente video, toca para pausar y activa el sonido cuando quieras. Compra el producto con el botón amarillo.
          </p>
        </div>
        <YoutubeReelsPlayer 
          videos={allVideos} 
          setTiktokVideos={setTiktokVideos}
          setToastMessage={setToastMessage} 
          setShowToast={setShowToast} 
          isLight={isLight}
        />
      </div>
    </div>
  );

  // ==========================================
  // BUSCADOR GLOBAL Y ENCABEZADO (inspirado en Mercado Libre)
  // ==========================================
  const goToOffers = () => navigate('productos');

  const handleHeaderSearch = (e) => {
    e.preventDefault();
    if (productSearchInput.trim()) track('search', productSearchInput);
    setSearchTerm(productSearchInput);
    goToOffers();
  };

  const clearHeaderSearch = () => {
    setProductSearchInput('');
    setSearchTerm('');
  };

  const renderHeaderSearch = () => {
    const term = stripAccents(productSearchInput).trim();
    const showSuggest = searchFocused && term.length >= 2;
    const catSuggest = showSuggest
      ? ML_CATEGORIES.filter((c) => (categoryCounts[c.id] || 0) > 0 && (stripAccents(c.label).includes(term) || stripAccents(c.short).includes(term))).slice(0, 3)
      : [];
    const prodSuggest = showSuggest
      ? regularProducts.filter((p) => stripAccents(p.title).includes(term)).slice(0, 5)
      : [];
    const pickSearch = (text) => {
      setProductSearchInput(text);
      setSearchTerm(text);
      if (String(text).trim()) track('search', text);
      setSearchFocused(false);
      navigate('productos');
    };
    return (
    <form role="search" onSubmit={(e) => { setSearchFocused(false); handleHeaderSearch(e); }} className="flex-1 min-w-0 max-w-3xl mx-auto relative">
      <label htmlFor="product-search" className="sr-only">Buscar productos</label>
      <div className="relative flex items-center bg-white rounded-md shadow-[0_1px_2px_rgba(0,0,0,0.25)] focus-within:ring-2 focus-within:ring-[#3483FA]">
        <input
          id="product-search"
          type="text"
          enterKeyHint="search"
          autoComplete="off"
          value={productSearchInput}
          onChange={(e) => setProductSearchInput(e.target.value)}
          onFocus={() => setSearchFocused(true)}
          onBlur={() => setTimeout(() => setSearchFocused(false), 150)}
          onKeyDown={(e) => { if (e.key === 'Escape') setSearchFocused(false); }}
          placeholder="Buscar productos, marcas y más…"
          className="w-full min-h-[44px] pl-4 pr-2 bg-transparent rounded-l-md text-base text-gray-900 placeholder:text-gray-500 focus:outline-none"
        />
        {productSearchInput && (
          <button
            type="button"
            aria-label="Borrar búsqueda"
            onClick={clearHeaderSearch}
            className="shrink-0 w-10 h-10 flex items-center justify-center text-gray-500 hover:text-gray-800"
          >
            <X className="w-5 h-5" />
          </button>
        )}
        <button
          type="submit"
          aria-label="Buscar"
          className="shrink-0 w-12 min-h-[44px] flex items-center justify-center border-l border-gray-200 text-gray-600 hover:text-[#2968C8] rounded-r-md"
        >
          <Search className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>

      {showSuggest && (catSuggest.length > 0 || prodSuggest.length > 0) && (
        <ul
          id="sugerencias-busqueda"
          aria-label="Sugerencias de búsqueda"
          className="absolute left-0 right-0 top-full mt-1 z-[80] bg-white text-gray-800 rounded-md shadow-xl border border-gray-200 overflow-hidden"
        >
          {catSuggest.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => { setSearchFocused(false); navigate('productos', c.id); }}
                className="w-full min-h-[44px] px-4 py-2 text-left text-sm hover:bg-gray-100 flex items-center gap-2"
              >
                <span aria-hidden="true">{c.icon}</span> {c.short} <span className="text-gray-400">en Categorías</span>
              </button>
            </li>
          ))}
          {prodSuggest.map((p) => (
            <li key={getSafeId(p) || p.title}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pickSearch(p.title)}
                className="w-full min-h-[44px] px-4 py-2 text-left text-sm hover:bg-gray-100 flex items-center gap-2"
              >
                <Search className="w-4 h-4 text-gray-400 shrink-0" aria-hidden="true" />
                <span className="line-clamp-1">{p.title}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </form>
    );
  };

  const desktopNavLinks = [
    { id: 'inicio', label: 'Inicio' },
    ...(activeCupones.length > 0 ? [{ id: 'cupones', label: 'Cupones' }] : []),
    { id: 'bancarios', label: 'Promociones bancarias' },
    { id: 'productos', label: 'Ofertas' },
    { id: 'exclusivos', label: 'Terminales' },
    { id: 'reels', label: 'Videos' },
    { id: 'juegos', label: 'Juegos' },
    { id: 'trabaja', label: 'Únete al equipo' },
  ];

  // ==========================================
  // INICIO LIMPIO + MIGAS DE PAN
  // ==========================================
  const SECTION_TILES = [
    { id: 'cupones', icon: '🎟️', title: 'Cupones', desc: 'Códigos de descuento activos', count: activeCupones.length, noun: 'activos' },
    { id: 'bancarios', icon: '💳', title: 'Promociones bancarias', desc: 'Meses sin intereses y bonificaciones', count: activeCuponesBancarios.length, noun: 'promos' },
    { id: 'productos', icon: '🔥', title: 'Ofertas destacadas', desc: 'Todas las ofertas, por categoría', count: regularProducts.length, noun: 'ofertas' },
    { id: 'exclusivos', icon: '⭐', title: 'Terminales', desc: 'Cobra con tarjeta al instante' },
    { id: 'reels', icon: '📺', title: 'Videos', desc: 'Productos probados en video' },
    { id: 'juegos', icon: '🎮', title: 'Zona de juegos', desc: 'Cinco juegos gratis' },
    { id: 'trabaja', icon: '💼', title: 'Únete al equipo', desc: 'Trabaja con nosotros' },
  ];

  const tileClass = `group text-left rounded-lg border p-3.5 min-h-[88px] flex flex-col justify-between transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3483FA] ${
    isLight ? 'bg-white border-gray-200' : 'bg-neutral-900 border-neutral-800'
  }`;

  const renderHome = () => (
    <div className="container mx-auto px-3 sm:px-4 mb-16 relative z-10 space-y-8">
      {SHOW_HOME_SECTION_TILES && (
      <section aria-labelledby="home-secciones">
        <h2 id="home-secciones" className={`text-lg sm:text-xl font-bold mb-3 ${isLight ? 'text-gray-900' : 'text-neutral-100'}`}>¿Qué quieres hacer hoy?</h2>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
          {SECTION_TILES.map((t) => (
            <button key={t.id} type="button" onClick={() => navigate(t.id)} className={tileClass}>
              <span className="text-2xl" aria-hidden="true">{t.icon}</span>
              <span>
                <span className={`block font-bold text-sm sm:text-base leading-tight ${isLight ? 'text-gray-900' : 'text-neutral-100'}`}>{t.title}</span>
                <span className={`block text-xs mt-0.5 ${isLight ? 'text-gray-500' : 'text-neutral-400'}`}>
                  {typeof t.count === 'number' ? (t.count > 0 ? `${t.count} ${t.noun}` : 'Sin novedades hoy') : t.desc}
                </span>
              </span>
            </button>
          ))}
        </div>
      </section>
      )}

      {SHOW_HOME_OFFERS_PREVIEW && (
      <section aria-labelledby="home-destacadas">
        <div className="flex items-end justify-between gap-2 mb-3">
          <h2 id="home-destacadas" className={`text-lg sm:text-xl font-bold ${isLight ? 'text-gray-900' : 'text-neutral-100'}`}>Ofertas destacadas</h2>
          <button type="button" onClick={() => navigate('productos')} className={`min-h-[40px] px-2 text-sm font-semibold ${isLight ? 'text-[#2968C8]' : 'text-[#8dbdff]'} hover:underline`}>Ver todas las ofertas</button>
        </div>
        {regularProducts.length === 0 ? (
          <p className={`text-sm ${isLight ? 'text-gray-600' : 'text-neutral-400'}`} role="status">
            {productsStatus === 'loading' ? 'Cargando ofertas…' : 'Aún no hay ofertas. Vuelve en unos minutos o revisa los cupones.'}
          </p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-2.5 sm:gap-3">
            {regularProducts.slice(0, 6).map((p) => (
              <a
                key={getSafeId(p) || p.title}
                href={p.affiliate_link || p.link || p.url || '#'}
                onClick={() => track('product_click', p.title)}
                target="_blank"
                rel="noopener noreferrer"
                className={`${tileClass} !min-h-0 gap-2`}
              >
                <img src={p.image_url} alt="" loading="lazy" decoding="async" className="w-full h-28 object-contain bg-white rounded" />
                <span className={`block text-xs leading-snug line-clamp-2 ${isLight ? 'text-gray-800' : 'text-neutral-100'}`}>{p.title}</span>
                <span className={`block text-base font-semibold ${isLight ? 'text-gray-900' : 'text-neutral-50'}`}>
                  ${Number(p.discount_price).toLocaleString('en-US', { maximumFractionDigits: 2 })}
                </span>
              </a>
            ))}
          </div>
        )}
      </section>
      )}

      {SHOW_HOME_CATEGORY_GRID && (
      <section aria-labelledby="home-categorias">
        <div className="flex items-end justify-between gap-2 mb-3">
          <h2 id="home-categorias" className={`text-lg sm:text-xl font-bold ${isLight ? 'text-gray-900' : 'text-neutral-100'}`}>Categorías</h2>
          <button type="button" onClick={() => navigate('productos')} className={`min-h-[40px] px-2 text-sm font-semibold ${isLight ? 'text-[#2968C8]' : 'text-[#8dbdff]'} hover:underline`}>Ver todas las ofertas</button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-2.5 sm:gap-3">
          {ML_CATEGORIES.filter((c) => (categoryCounts[c.id] || 0) > 0).map((c) => (
            <button key={c.id} type="button" onClick={() => navigate('productos', c.id)} className={`${tileClass} min-h-[80px]`}>
              <span className="text-2xl" aria-hidden="true">{c.icon}</span>
              <span>
                <span className={`block font-semibold text-sm leading-tight ${isLight ? 'text-gray-900' : 'text-neutral-100'}`}>{c.short}</span>
                <span className={`block text-xs ${isLight ? 'text-gray-500' : 'text-neutral-400'}`}>{categoryCounts[c.id]} {categoryCounts[c.id] === 1 ? 'oferta' : 'ofertas'}</span>
              </span>
            </button>
          ))}
        </div>
        {regularProducts.length === 0 && (
          <p className={`text-sm mt-2 ${isLight ? 'text-gray-600' : 'text-neutral-400'}`} role="status">
            {productsStatus === 'loading' ? 'Cargando ofertas…' : 'Aún no hay ofertas por categoría. Vuelve en unos minutos o revisa los cupones.'}
          </p>
        )}
      </section>
      )}
    </div>
  );

  // Inicio: cupones, promociones bancarias y ofertas son el gancho principal (misma lógica y componentes de sus vistas).
  const renderHomeFeatured = () => (
    <>
      {(activeCupones.length > 0 || offersStatus !== 'ready') && renderCuponesSection()}
      {activeCuponesBancarios.length > 0 && renderCuponesBancariosSection()}
      {renderProductosSection()}
    </>
  );

  const renderCompactHero = () => (
    <section aria-label="CapiBaraML" className="container mx-auto px-3 sm:px-4 pt-4 pb-4">
      <div className={`relative rounded-lg border shadow-sm p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center gap-4 ${
        isLight ? 'bg-white border-gray-200' : 'bg-neutral-900 border-neutral-800'
      }`}>
        {SHOW_FLOATING_CONTROLS && isMobileDevice && (
          <button
            type="button"
            onClick={() => setThemeMode(isLight ? 'dark' : 'light')}
            aria-label={isLight ? 'Cambiar a tema oscuro' : 'Cambiar a tema claro'}
            className={`absolute top-2 right-2 w-11 h-11 rounded-full flex items-center justify-center border ${
              isLight ? 'bg-white text-[#2968C8] border-gray-200' : 'bg-neutral-900 text-yellow-400 border-neutral-700'
            }`}
          >
            {isLight ? <Moon className="w-5 h-5" /> : <Sun className="w-5 h-5" />}
          </button>
        )}
        <img src={logoUrl} alt="CapiBaraML Logo" className="w-16 h-16 sm:w-20 sm:h-20 rounded-full object-cover border-2 border-[#FFE600] shrink-0" />
        <div className="min-w-0 flex-1 pr-10 sm:pr-0">
          <h1 className={`text-2xl sm:text-3xl font-bold leading-tight ${isLight ? 'text-gray-900' : 'text-neutral-50'}`}>CapiBaraML</h1>
          <p className={`text-sm sm:text-base ${isLight ? 'text-gray-700' : 'text-neutral-300'}`}>
            Cupones, ofertas y promociones bancarias de Mercado Libre en un solo lugar.
          </p>
          <p className={`text-xs sm:text-sm font-semibold mt-0.5 ${isLight ? 'text-gray-500' : 'text-neutral-400'}`}>
            "No compres caro, Nosotros ya hicimos la busqueda por ti"
          </p>
          <ul className="flex flex-wrap gap-2 mt-3">
            {[
              { id: 'cupones', n: activeCupones.length, label: 'cupones activos' },
              { id: 'bancarios', n: activeCuponesBancarios.length, label: 'promos bancarias' },
              { id: 'productos', n: regularProducts.length, label: 'ofertas' },
            ].filter((c) => c.n > 0).map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => navigate(c.id)}
                  className={`min-h-[36px] px-3 rounded-full text-xs sm:text-sm font-semibold border ${
                    isLight ? 'bg-[#e3edfb] text-[#2968C8] border-transparent hover:border-[#3483FA]' : 'bg-[#3483FA]/20 text-[#8dbdff] border-transparent'
                  }`}
                >
                  {c.n} {c.label}
                </button>
              </li>
            ))}
          </ul>
        </div>
        {SHOW_HERO_CTAS && (
        <div className="flex flex-wrap gap-2 sm:flex-col sm:w-52 shrink-0">
          <a
            href={WHATSAPP_GROUP_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1 min-h-[44px] px-4 rounded-md bg-[#16803f] hover:bg-[#126a35] text-white font-semibold text-sm flex items-center justify-center gap-2"
          >
            <span aria-hidden="true">📲</span> Unirme al WhatsApp
          </a>
          {activeCupones.length > 0 && (
            <button
              type="button"
              onClick={() => navigate('cupones')}
              className="flex-1 min-h-[44px] px-4 rounded-md bg-[#2968C8] hover:bg-[#1f55a8] text-white font-semibold text-sm"
            >
              Ver cupones
            </button>
          )}
        </div>
        )}
      </div>
    </section>
  );

  const renderBreadcrumb = () => {
    const sectionTitle = (MOBILE_TABS.find((t) => t.id === route.section) || {}).label;
    const cat = route.category ? getCategoryById(route.category) : null;
    const linkCls = `inline-flex items-center min-h-[40px] px-1 font-semibold ${isLight ? 'text-[#2968C8]' : 'text-[#8dbdff]'} hover:underline`;
    return (
      <nav aria-label="Ruta de navegación" className="container mx-auto px-3 sm:px-4 pt-3 pb-3 text-sm">
        <ol className="flex flex-wrap items-center gap-x-1.5">
          <li>
            <button type="button" onClick={() => navigate('inicio')} className={linkCls}>
              <ChevronLeft className="w-4 h-4" aria-hidden="true" /> Inicio
            </button>
          </li>
          <li aria-hidden="true" className={isLight ? 'text-gray-600' : 'text-neutral-400'}>›</li>
          <li>
            {cat ? (
              <button type="button" onClick={() => navigate('productos')} className={linkCls}>Ofertas</button>
            ) : (
              <span aria-current="page" className={`font-semibold ${isLight ? 'text-gray-800' : 'text-neutral-200'}`}>{sectionTitle}</span>
            )}
          </li>
          {cat && (
            <>
              <li aria-hidden="true" className={isLight ? 'text-gray-600' : 'text-neutral-400'}>›</li>
              <li><span aria-current="page" className={`font-semibold ${isLight ? 'text-gray-800' : 'text-neutral-200'}`}>{cat.short}</span></li>
            </>
          )}
        </ol>
      </nav>
    );
  };

  // ==========================================
  // MENÚ "CATEGORÍAS" (desplegable de la barra amarilla)
  // ==========================================
  const renderCategoriesMenu = (compact = false) => {
    const listed = ML_CATEGORIES.filter((c) => (categoryCounts[c.id] || 0) > 0);
    const activeCat = route.section === 'productos' && route.category;
    const itemCls = 'w-full min-h-[44px] flex items-center justify-between gap-3 px-3 py-2 text-left text-sm rounded-md text-white/90 hover:bg-white/10 focus-visible:bg-white/10 focus-visible:outline-none';
    return (
      <div
        ref={categoriesMenuRef}
        className={compact ? 'relative' : 'relative self-stretch flex'}
        onMouseEnter={compact ? undefined : () => { categoriesHoverAtRef.current = Date.now(); setShowCategoriesMenu(true); }}
        onMouseLeave={compact ? undefined : () => setShowCategoriesMenu(false)}
      >
        <button
          type="button"
          aria-haspopup="true"
          aria-expanded={showCategoriesMenu}
          aria-controls="categorias-menu"
          onClick={() => {
            if (!compact && Date.now() - categoriesHoverAtRef.current < 400) { setShowCategoriesMenu(true); return; }
            setShowCategoriesMenu((v) => !v);
          }}
          className={`inline-flex items-center gap-1 min-h-[40px] px-3 text-sm font-semibold text-[#333333] hover:text-black ${
            activeCat ? 'border-b-2 border-black' : 'border-b-2 border-transparent'
          }`}
        >
          Categorías
          <ChevronDown className={`w-4 h-4 transition-transform ${showCategoriesMenu ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>

        {showCategoriesMenu && (
          <div
            id="categorias-menu"
            role="menu"
            aria-label="Categorías de ofertas"
            className={`absolute z-[75] bg-neutral-900 text-white shadow-2xl border border-white/10 overflow-y-auto ${
              compact
                ? 'left-0 top-full mt-1 w-[min(92vw,360px)] max-h-[60vh] rounded-lg p-2'
                : 'left-0 top-full w-[min(720px,90vw)] max-h-[70vh] rounded-b-lg p-3'
            }`}
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => navigate('productos')}
              className={`${itemCls} font-semibold text-[#FFE600] ${compact ? '' : 'mb-1'}`}
            >
              <span>Ver todas las ofertas</span>
              <span className="text-xs text-white/60">({regularProducts.length})</span>
            </button>
            <div className={compact ? 'grid grid-cols-1' : 'grid grid-cols-2 lg:grid-cols-3 gap-x-2'}>
              {listed.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  role="menuitem"
                  onClick={() => navigate('productos', c.id)}
                  className={`${itemCls} ${activeCat === c.id ? 'bg-white/10 font-semibold' : ''}`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span aria-hidden="true">{c.icon}</span>
                    <span className="truncate">{c.short}</span>
                  </span>
                  <span className="text-xs text-white/60 shrink-0">({categoryCounts[c.id]})</span>
                </button>
              ))}
            </div>
            {listed.length === 0 && (
              <p className="px-3 py-2 text-sm text-white/60" role="status">
                {productsStatus === 'loading' ? 'Cargando categorías…' : 'Aún no hay ofertas por categoría.'}
              </p>
            )}
          </div>
        )}
      </div>
    );
  };

  // Contador de visitantes + tema: ahora viven dentro de la barra amarilla (que es fija al hacer scroll).
  // Los botones flotantes anteriores quedan tras esta bandera por si se quieren recuperar.
  const SHOW_FLOATING_CONTROLS = false;
  const renderHeaderControls = () => (
    !isGamesView && (
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0" data-testid="header-controls">
        <VisitorCounter isLight={isLight} compact />
        <AccountChip account={account} isLight={isLight} compact={isMobileDevice} />
        <button
          type="button"
          onClick={() => setThemeMode(isLight ? 'dark' : 'light')}
          data-testid="theme-toggle"
          className={`w-10 h-10 rounded-full shadow-md flex items-center justify-center transition-all hover:scale-110 border-2 shrink-0 ${
            isLight ? 'bg-white text-[#2968C8] border-gray-200' : 'bg-neutral-900 text-yellow-400 border-neutral-700'
          }`}
          aria-label={isLight ? 'Cambiar a tema oscuro' : 'Cambiar a tema claro'}
          title={isLight ? 'Tema oscuro' : 'Tema claro'}
        >
          {isLight ? <Moon className="w-5 h-5" /> : <Sun className="w-5 h-5" />}
        </button>
      </div>
    )
  );

  const renderTopBar = () => (
    isMobileDevice ? (
      <header className={`sticky ${isGamesView ? 'top-0' : 'top-[60px]'} z-[65] bg-[#FFE600] shadow-sm shrink-0`}>
        <div className="flex items-center gap-2 px-3 pt-2 pb-1">
          <button type="button" onClick={() => navigate('inicio')} aria-label="CapiBaraML, ir al inicio" className="shrink-0">
            <img src={logoUrl} alt="" className="w-9 h-9 rounded-full object-cover border border-black/20" />
          </button>
          {renderHeaderSearch()}
          {renderHeaderControls()}
        </div>
        <div className={`px-2 pb-1 flex items-center justify-between ${isGamesView ? '[@media(max-height:700px)]:hidden' : ''}`}>
          {renderCategoriesMenu(true)}
          <span className="text-xs font-medium text-[#333333]/80 pr-1 truncate">
            {(MOBILE_TABS.find((t) => t.id === route.section) || {}).label}
          </span>
        </div>
      </header>
    ) : (
      <header className={`sticky ${isGamesView ? 'top-0' : 'top-[64px]'} z-[65] bg-[#FFE600] shadow-sm shrink-0`}>
        {/* Esquina superior derecha del encabezado (fija junto con la barra). El buscador reserva este espacio. */}
        {!isGamesView && (
          <div className="absolute top-2 right-3 lg:right-5 z-10" data-testid="header-controls-corner">{renderHeaderControls()}</div>
        )}
        <div className={`container mx-auto px-4 pt-2.5 pb-1.5 flex items-center gap-6 ${isGamesView ? '' : 'pr-[120px]'}`}>
          <button
            type="button"
            onClick={() => navigate('inicio')}
            aria-label="CapiBaraML, ir al inicio"
            className="flex items-center gap-2 shrink-0"
          >
            <img src={logoUrl} alt="" className="w-10 h-10 rounded-full object-cover border border-black/20" />
            <span className="text-lg font-black text-[#333333] tracking-tight">CapiBaraML</span>
          </button>
          {renderHeaderSearch()}
          {SHOW_HEADER_WHATSAPP && (
          <a
            href={WHATSAPP_GROUP_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="hidden lg:flex shrink-0 items-center gap-2 min-h-[40px] px-3 rounded-md text-sm font-semibold text-[#333333] hover:bg-black/5"
          >
            <span aria-hidden="true">📲</span> Ofertas por WhatsApp
          </a>
          )}
        </div>
        <nav aria-label="Secciones" className={isGamesView ? '[@media(max-height:560px)]:hidden' : undefined}>
          <ul className="container mx-auto px-4 flex flex-wrap items-stretch gap-x-1">
            <li className="flex">{renderCategoriesMenu(false)}</li>
            {desktopNavLinks.map((item) => (
              <li key={item.id} className="flex">
                <a
                  href={buildHash(item.id)}
                  aria-current={route.section === item.id && !route.category ? 'page' : undefined}
                  className={`inline-flex items-center min-h-[40px] px-3 text-sm text-[#333333] hover:text-black border-b-2 ${
                    route.section === item.id && !route.category ? 'font-semibold border-black' : 'font-medium border-transparent'
                  }`}
                >
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </header>
    )
  );

  // ==========================================
  // NAVEGACIÓN INFERIOR EN CELULAR (al alcance del pulgar)
  // ==========================================
  const renderMobileBottomNav = () => {
    const primary = MOBILE_TABS.filter((t) => MOBILE_PRIMARY_TAB_IDS.includes(t.id));
    const moreActive = MOBILE_MORE_TABS.some((t) => t.id === mobileTab);
    const itemBase = 'relative w-full min-h-[56px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors';
    const itemColor = (active) => (active ? (isLight ? 'text-[#2968C8]' : 'text-[#8dbdff]') : isLight ? 'text-gray-600' : 'text-neutral-400');
    const indicator = <span aria-hidden="true" className="absolute top-0 inset-x-4 h-0.5 rounded-b bg-[#2968C8]" />;
    return (
      <>
        <nav
          aria-label="Navegación principal"
          className={`fixed bottom-0 inset-x-0 z-[70] border-t pb-[env(safe-area-inset-bottom)] shadow-[0_-2px_8px_rgba(0,0,0,0.12)] ${
            isLight ? 'bg-white border-gray-200' : 'bg-neutral-950 border-neutral-800'
          }`}
        >
          <ul className="grid grid-cols-5">
            {primary.map((tab) => {
              const selected = mobileTab === tab.id;
              return (
                <li key={tab.id}>
                  <button
                    type="button"
                    aria-current={selected ? 'page' : undefined}
                    onClick={() => setMobileTab(tab.id)}
                    className={`${itemBase} ${itemColor(selected)}`}
                  >
                    {selected && indicator}
                    <span className={`text-xl leading-none ${selected ? '' : 'grayscale opacity-70'}`} aria-hidden="true">{tab.icon}</span>
                    {tab.label}
                  </button>
                </li>
              );
            })}
            <li>
              <button
                type="button"
                aria-haspopup="dialog"
                aria-expanded={showMoreSheet}
                onClick={() => setShowMoreSheet(true)}
                className={`${itemBase} ${itemColor(moreActive)}`}
              >
                {moreActive && indicator}
                <span className={`text-xl leading-none ${moreActive ? '' : 'grayscale opacity-70'}`} aria-hidden="true">☰</span>
                Más
              </button>
            </li>
          </ul>
        </nav>

        {showMoreSheet && (
          <div className="fixed inset-0 z-[80] bg-black/60 flex items-end" onClick={() => setShowMoreSheet(false)}>
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="more-sheet-title"
              onClick={(e) => e.stopPropagation()}
              className={`w-full rounded-t-2xl p-4 pb-[calc(env(safe-area-inset-bottom)+16px)] shadow-2xl ${
                isLight ? 'bg-white text-gray-900' : 'bg-neutral-900 text-neutral-100'
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <h3 id="more-sheet-title" className="text-lg font-bold">Más secciones</h3>
                <button
                  type="button"
                  aria-label="Cerrar"
                  onClick={() => setShowMoreSheet(false)}
                  className={`w-11 h-11 rounded-full flex items-center justify-center ${isLight ? 'hover:bg-gray-100' : 'hover:bg-neutral-800'}`}
                >
                  <X className="w-6 h-6" />
                </button>
              </div>
              <ul className={`divide-y ${isLight ? 'divide-gray-100' : 'divide-neutral-800'}`}>
                {MOBILE_MORE_TABS.map((tab) => (
                  <li key={tab.id}>
                    <button
                      type="button"
                      onClick={() => setMobileTab(tab.id)}
                      className="w-full min-h-[56px] py-2 flex items-center gap-3 text-left"
                    >
                      <span className="text-2xl w-9 text-center" aria-hidden="true">{tab.icon}</span>
                      <span className="flex-1 min-w-0">
                        <span className="block font-semibold">{tab.label}</span>
                        <span className={`block text-xs ${isLight ? 'text-gray-500' : 'text-neutral-400'}`}>{tab.hint}</span>
                      </span>
                      <ChevronRight className={`w-5 h-5 shrink-0 ${isLight ? 'text-gray-400' : 'text-neutral-500'}`} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </>
    );
  };

  // ==========================================
  // ZONA DE JUEGOS (se descarga solo al llegar a la sección)
  // ==========================================
  const renderGamesSection = () => (
    <section aria-label="Zona de juegos" id="juegos" className="flex-1 min-h-0 flex flex-col w-full">
      <GamesErrorBoundary renderFallback={(retry) => <GamesPlaceholder isLight={isLight} status="error" onRetry={retry} />}>
        <Suspense fallback={<GamesPlaceholder isLight={isLight} fill />}>
          <GamesZoneLoader isLight={isLight} exclusive account={account} />
        </Suspense>
      </GamesErrorBoundary>
    </section>
  );

  return (
    <div className={mainBgClass}>
      
      {/* ========================================== */}
      {/* BARRA SUPERIOR DE WHATSAPP (BLINDADA ADS)  */}
      {/* ========================================== */}
      <div className={`${isGamesView ? 'hidden' : 'sticky'} top-0 z-[75] w-full bg-[#25D366] border-b-4 border-black shadow-xl`}>
        <div className="container mx-auto px-2.5 sm:px-4 py-2 sm:py-2.5 flex items-center justify-between sm:justify-center gap-2 sm:gap-5">
          <div className="flex items-center gap-1.5 sm:gap-2 text-black min-w-0">
            <span className="relative flex h-2.5 w-2.5 sm:h-3 sm:w-3 shrink-0">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-black opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 sm:h-3 sm:w-3 bg-black"></span>
            </span>
            <p className="text-[11px] sm:text-sm font-black tracking-tight truncate">
              <span className="sm:hidden">🔥 Cupones flash al instante</span>
              <span className="hidden sm:inline">🔥 ¡Recibe las mejores ofertas, cupones  y errores de precio al instante!</span>
            </p>
          </div>
          <a
            href="https://chat.whatsapp.com/IRASJWGThXcLi0VcBLolUi?mode=hqrt1"
            target="_blank"
            rel="noopener noreferrer"
            className="shrink-0 min-h-[40px] inline-flex items-center gap-1.5 bg-black hover:bg-neutral-800 text-white font-black text-[11px] sm:text-xs uppercase px-3 sm:px-3.5 py-1.5 sm:py-2 rounded-full border-2 border-white shadow-[3px_3px_0px_0px_rgba(0,0,0,0.4)] transition-transform hover:scale-105 whitespace-nowrap"
          >
            <FaWhatsapp className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#25D366] shrink-0" />
            <span>Unirme al WhatsApp</span>
            <ArrowRight className="w-3.5 h-3.5 hidden sm:inline shrink-0" />
          </a>
        </div>
      </div>

      <style>{`
        .no-scrollbar::-webkit-scrollbar { display: none; }
        .no-scrollbar { scrollbar-width: none; }
        html { scroll-behavior: smooth; }
        @media (prefers-reduced-motion: reduce) { html { scroll-behavior: auto; } }
        @media (max-width: 768px) {
          [class*="chat-window"], [class*="bot-container"] {
            width: 100vw !important;
            height: 100vh !important;
            bottom: 0 !important;
            right: 0 !important;
            border-radius: 0 !important;
            position: fixed !important;
            max-height: 100vh !important;
            z-index: 99999 !important;
          }
        }
      `}</style>

      {!isLight && (
        <>
          <div className="fixed inset-0 bg-grid opacity-20 pointer-events-none" />
          <div className="fixed top-0 left-1/2 -translate-x-1/2 w-[800px] h-[800px] bg-yellow-400/5 rounded-full blur-[150px] pointer-events-none" />
        </>
      )}

      {/* Controles flotantes: en celular solo el chat, para no tapar contenido */}
      {SHOW_FLOATING_CONTROLS && !isMobileDevice && !isGamesView && (
        <div className="fixed top-[190px] right-4 lg:right-6 z-[60] flex flex-col items-center gap-2.5">
          <VisitorCounter isLight={isLight} />
          <button
            type="button"
            onClick={() => setThemeMode(isLight ? 'dark' : 'light')}
            className={`w-12 h-12 rounded-full shadow-2xl flex items-center justify-center transition-all hover:scale-110 border-2 ${
              isLight ? 'bg-white text-[#2968C8] border-gray-200' : 'bg-neutral-900 text-yellow-400 border-neutral-700'
            }`}
            aria-label={isLight ? 'Cambiar a tema oscuro' : 'Cambiar a tema claro'}
            title={isLight ? 'Tema oscuro' : 'Tema claro'}
          >
            {isLight ? <Moon className="w-5 h-5" /> : <Sun className="w-5 h-5" />}
          </button>
        </div>
      )}

      {isMobileDevice && (
        // En la vista de videos (pantalla completa) el chat se oculta con CSS, sin desmontarlo (conserva la conversación).
        <div className={isVideosView ? 'hidden' : 'contents'}>
          <ChatbotWidget isLight={isLight} cupones={activeCupones} bankCupones={activeCuponesBancarios} products={products} exclusiveProducts={exclusiveProducts} onOpenTarget={openSharedTarget} isMobileDevice={isMobileDevice} hasBottomNav compact={isGamesView} />
        </div>
      )}

      {(() => {
        if (!detail) return null;
        const src = detail.kind === 'exclusive' ? exclusiveProducts : regularProducts;
        const prod = src.find((x) => String(getSafeId(x) || x.title) === String(detail.id));
        if (!prod) return null;
        return (
          <ProductDetailModal
            product={prod}
            kind={detail.kind}
            remainingDays={getRemainingDays(prod)}
            isLight={isLight}
            onClose={() => setDetail(null)}
            onShare={() => setShareData({
              type: detail.kind === 'exclusive' ? 'exclusive' : 'product',
              item: prod,
              extra: { id: detail.id, pct: getProductDiscountPct(prod), query: prod.title || prod.nombre },
              heading: 'Compartir esta oferta',
            })}
          />
        );
      })()}
      <ShareMenu share={shareData} onClose={() => setShareData(null)} />
      <AccountModal account={account} isLight={isLight} />

      <AnimatePresence>
        {showToast && (
          <motion.div
            initial={{ opacity: 0, x: "-50%", y: "-40%", scale: 0.85 }}
            animate={{ opacity: 1, x: "-50%", y: "-50%", scale: 1 }}
            exit={{ opacity: 0, x: "-50%", y: "-40%", scale: 0.9 }}
            transition={{ type: 'spring', damping: 18, stiffness: 260 }}
            className="fixed top-1/2 left-1/2 z-[100] w-[92%] max-w-lg"
          >
            <div className="relative overflow-hidden rounded-3xl border-4 border-black p-6 shadow-[8px_8px_0px_0px_rgba(0,0,0,1)] bg-[#FFEA00] text-black">
              <div className="flex flex-col items-center text-center gap-4">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-white border-4 border-black shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] animate-bounce">
                  <Sparkles className="h-8 w-8 text-black" />
                </div>
                <div>
                  <p className="text-base sm:text-lg font-black leading-tight uppercase">{toastMessage}</p>
                </div>
                <button
                  onClick={() => setShowToast(false)}
                  aria-label="Cerrar aviso"
                  className="absolute top-3 right-3 w-10 h-10 flex items-center justify-center text-black hover:text-gray-700 transition-colors bg-white rounded-full border-2 border-black"
                >
                  <X className="h-5 w-5 font-black" />
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {renderTopBar()}

      {route.section === 'inicio' && !SHOW_FULL_HERO && renderCompactHero()}
      {route.section === 'inicio' && SHOW_FULL_HERO && (
      <div
        className={`relative overflow-hidden border-b pb-8 ${
          isLight
            ? 'bg-gradient-to-r from-pink-500 via-purple-500 to-indigo-500 border-transparent'
            : 'bg-gradient-to-b from-neutral-900 to-neutral-950 border-neutral-800'
        }`}
      >
        {!isLight && <div className="absolute inset-0 bg-black opacity-10" />}
        <div className="relative container mx-auto px-4 pt-6 sm:pt-12 pb-2 sm:pb-4">
          {SHOW_FLOATING_CONTROLS && isMobileDevice && (
            <button
              type="button"
              onClick={() => setThemeMode(isLight ? 'dark' : 'light')}
              aria-label={isLight ? 'Cambiar a tema oscuro' : 'Cambiar a tema claro'}
              className={`absolute top-3 right-3 w-11 h-11 rounded-full flex items-center justify-center border-2 z-10 ${
                isLight ? 'bg-white/90 text-purple-600 border-white' : 'bg-neutral-900 text-yellow-400 border-neutral-700'
              }`}
            >
              {isLight ? <Moon className="w-5 h-5" /> : <Sun className="w-5 h-5" />}
            </button>
          )}
          <div className="flex flex-col items-center text-center">
            
            <div
              ref={logoContainerRef}
              onMouseMove={handleLogoMouseMove}
              onMouseLeave={handleLogoMouseLeave}
              onMouseEnter={handleLogoMouseEnter}
              className="mb-4 sm:mb-6 cursor-pointer w-28 h-28 sm:w-48 sm:h-48 md:w-56 md:h-56 mx-auto"
              style={{ perspective: '800px' }}
            >
              <div
                ref={logoCardRef}
                className={`w-full h-full relative rounded-full shadow-2xl ${
                  isLight
                    ? 'ring-8 ring-white/50'
                    : 'shadow-yellow-400/25 ring-4 ring-neutral-800'
                }`}
                style={{
                  transformStyle: 'preserve-3d',
                  willChange: 'transform',
                  transition: 'transform 0.08s ease-out'
                }}
              >
                <img
                  src={logoUrl}
                  alt="CapiBaraML Logo"
                  className="w-full h-full rounded-full object-cover block pointer-events-none"
                  style={{ transform: 'translateZ(40px)' }}
                />
                <div
                  ref={logoGlareRef}
                  className="absolute inset-0 rounded-full pointer-events-none opacity-0 transition-opacity duration-300"
                  style={{
                    mixBlendMode: 'overlay',
                    background: 'radial-gradient(circle at var(--x, 50%) var(--y, 50%), rgba(255, 255, 255, 0.9) 0%, rgba(255, 215, 0, 0.4) 35%, transparent 70%)',
                    zIndex: 10
                  }}
                />
              </div>
            </div>

            <h1 className="text-3xl sm:text-4xl md:text-6xl font-bold text-white mb-2 drop-shadow-lg">
              CapiBaraML
            </h1>
            <p className="text-white/95 font-bold text-sm md:text-base mb-3 sm:mb-4 max-w-xl">
              Cupones, ofertas y promociones bancarias de Mercado Libre en un solo lugar. Elige una sección y ahorra en tu próxima compra.
            </p>

            {!isMobileDevice && (
              <div className={`inline-block backdrop-blur-sm px-6 py-3 rounded-full mb-2 ${
                isLight ? 'bg-white/20' : 'bg-yellow-400/10 border border-yellow-400/30'
              }`}>
                <p className="text-white font-semibold text-base lg:text-lg">
                "No compres caro, Nosotros ya hicimos la busqueda por ti"
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
      )}

      {route.section === 'inicio' && SHOW_FULL_HERO && <div className="h-4" />}
      {route.section === 'inicio' ? (
        <>
          {(SHOW_HOME_SECTION_TILES || SHOW_HOME_CATEGORY_GRID || SHOW_HOME_OFFERS_PREVIEW) && renderHome()}
          {renderHomeFeatured()}
        </>
      ) : (
        <>
          {!isGamesView && renderBreadcrumb()}
          <main id="vista" className={isGamesView ? 'flex-1 min-h-0 flex flex-col pt-1 pb-1' : 'relative z-20 pt-1'}>
            {route.section === 'cupones' && (
              <>
                {renderCombineBanner()}
                {renderCuponesSection()}
                {renderCuponesBancariosSection()}
              </>
            )}
            {route.section === 'bancarios' && (
              <>
                {renderCombineBanner()}
                {renderCuponesBancariosSection()}
              </>
            )}
            {route.section === 'productos' && renderProductosSection()}
            {route.section === 'juegos' && renderGamesSection()}
            {route.section === 'exclusivos' && renderExclusiveProductsSection()}
            {route.section === 'trabaja' && renderWorkWithUsSection(isLight)}
            {route.section === 'reels' && (
              <>
                {renderReelsSection()}
                {SHOW_VIDEOS_INTRO && renderNewSection(products)}
              </>
            )}
          </main>
        </>
      )}

      {isMobileDevice && renderMobileBottomNav()}

      {showTutorialModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center z-[80] p-0 sm:p-4" onClick={() => setShowTutorialModal(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="tutorial-title"
            onClick={(e) => e.stopPropagation()}
            className={`relative rounded-t-3xl sm:rounded-3xl p-5 sm:p-7 w-full max-w-lg shadow-2xl border max-h-[92dvh] overflow-y-auto ${
              isLight ? 'bg-white border-gray-200 text-gray-800' : 'bg-neutral-900 border-neutral-800 text-neutral-100'
            }`}
          >
            <button
              onClick={() => setShowTutorialModal(false)}
              aria-label="Cerrar"
              className={`absolute top-3 right-3 w-10 h-10 rounded-full flex items-center justify-center ${
                isLight ? 'hover:bg-gray-200 text-gray-600' : 'hover:bg-neutral-800 text-neutral-400'
              }`}
            >
              <X className="w-6 h-6" />
            </button>
            <h3 id="tutorial-title" className="text-xl sm:text-2xl font-black mb-4 pr-10">
              🎓 ¿Cómo usar un cupón?
            </h3>
            <ol className="space-y-3">
              {[
                ['Copia el código', 'Toca “Copiar código y usarlo” en el cupón que quieras.'],
                ['Abre Mercado Libre', 'Usa el botón “Ir a Mercado Libre” y agrega tu producto al carrito.'],
                ['Pega el cupón al pagar', 'Antes de confirmar, busca “Agregar cupón” y pega el código.'],
                ['Revisa el total', 'El descuento debe aparecer antes de pagar. Si no aplica, puede que se haya agotado o que tu compra no llegue al mínimo.'],
              ].map(([t, d], i) => (
                <li key={t} className="flex gap-3">
                  <span className="w-8 h-8 shrink-0 rounded-full bg-yellow-400 text-black font-black flex items-center justify-center">{i + 1}</span>
                  <div>
                    <p className="font-black">{t}</p>
                    <p className={`text-sm ${isLight ? 'text-gray-600' : 'text-neutral-400'}`}>{d}</p>
                  </div>
                </li>
              ))}
            </ol>
            <button
              type="button"
              onClick={() => setShowTutorialModal(false)}
              className="mt-6 w-full min-h-[48px] rounded-xl bg-yellow-400 hover:bg-yellow-300 text-black font-black border-2 border-black"
            >
              Entendido
            </button>
          </div>
        </div>
      )}

      {showPrivacyModal && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-md flex items-center justify-center z-[90] p-4">
          <motion.div 
            role="dialog"
            aria-modal="true"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className={`relative rounded-3xl p-6 sm:p-8 max-w-2xl w-full max-h-[85vh] overflow-y-auto border-2 shadow-2xl ${
              isLight ? 'bg-white text-gray-800 border-purple-300' : 'bg-neutral-900 text-neutral-100 border-yellow-400/60'
            }`}
          >
            <button 
              onClick={() => setShowPrivacyModal(false)} 
              aria-label="Cerrar"
              className="absolute top-3 right-3 w-10 h-10 flex items-center justify-center text-gray-400 hover:text-red-500 transition-colors"
            >
              <X className="w-6 h-6" />
            </button>

            <h3 className="text-xl sm:text-2xl font-black mb-4 flex items-center gap-2 pr-6">
              🔒 Política de Privacidad de CapiBaraML
            </h3>
            
            <div className="space-y-4 text-xs sm:text-sm leading-relaxed opacity-90">
              <p>
                En <strong>CapiBaraML</strong> valoramos tu privacidad y nos comprometemos a proteger la información personal que compartas con nosotros. Este aviso detalla cómo recopilamos, usamos y resguardamos tus datos.
              </p>
              <h4 className="font-black text-sm sm:text-base text-yellow-400 mt-2">1. Información que recopilamos</h4>
              <p>
                Podemos recopilar datos básicos proporcionados voluntariamente por ti (como nombre, apodo, correo electrónico y número de teléfono de WhatsApp) exclusivamente para fines de participación en nuestra comunidad y torneos mensuales de gamificación.
              </p>
              <h4 className="font-black text-sm sm:text-base text-yellow-400 mt-2">2. Enlaces de afiliados y cookies</h4>
              <p>
                Este sitio web contiene enlaces de afiliados hacia Mercado Libre y plataformas asociadas. Al hacer clic en ellos, es posible que dichas plataformas utilicen cookies técnicas para registrar que fuiste recomendado por CapiBaraML, sin que esto comprometa tu información bancaria o personal sensible.
              </p>
              <h4 className="font-black text-sm sm:text-base text-yellow-400 mt-2">3. Seguridad de los datos</h4>
              <p>
                Implementamos medidas de seguridad estándar en la industria para proteger tus datos contra accesos no autorizados, alteración o divulgación. Jamás vendemos ni compartimos tu información con terceros con fines publicitarios ajenos a nuestro servicio.
              </p>
            </div>

            <div className="mt-8 text-center">
              <button 
                onClick={() => setShowPrivacyModal(false)}
                className="bg-yellow-400 hover:bg-yellow-300 text-black font-black px-6 py-3 rounded-xl uppercase tracking-wider text-xs shadow-md transition-transform hover:scale-105"
              >
                Entendido
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {showTermsModal && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-md flex items-center justify-center z-[90] p-4">
          <motion.div 
            role="dialog"
            aria-modal="true"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className={`relative rounded-3xl p-6 sm:p-8 max-w-2xl w-full max-h-[85vh] overflow-y-auto border-2 shadow-2xl ${
              isLight ? 'bg-white text-gray-800 border-purple-300' : 'bg-neutral-900 text-neutral-100 border-yellow-400/60'
            }`}
          >
            <button 
              onClick={() => setShowTermsModal(false)} 
              aria-label="Cerrar"
              className="absolute top-3 right-3 w-10 h-10 flex items-center justify-center text-gray-400 hover:text-red-500 transition-colors"
            >
              <X className="w-6 h-6" />
            </button>

            <h3 className="text-xl sm:text-2xl font-black mb-4 flex items-center gap-2 pr-6">
              📄 Términos y Condiciones de Uso
            </h3>
            
            <div className="space-y-4 text-xs sm:text-sm leading-relaxed opacity-90">
              <p>
                Bienvenido a <strong>CapiBaraML</strong>. Al acceder y utilizar nuestro sitio web, aceptas cumplir con los siguientes términos y condiciones de uso.
              </p>
              <h4 className="font-black text-sm sm:text-base text-yellow-400 mt-2">1. Carácter informativo y de afiliación</h4>
              <p>
                CapiBaraML es un sitio web independiente dedicado a la recopilación de ofertas, cupones y recomendaciones de productos disponibles en Mercado Libre y otros comercios. Actuamos como canal de difusión y afiliados; por lo tanto, no procesamos pagos directos ni somos responsables de la entrega, garantías o stock gestionados por los vendedores de dichas plataformas.
              </p>
              <h4 className="font-black text-sm sm:text-base text-yellow-400 mt-2">2. Vigencia de precios y cupones</h4>
              <p>
                Los precios, descuentos, cupones y la disponibilidad mostrados están sujetos a cambios constantes y a los términos particulares establecidos por cada vendedor o plataforma de destino.
              </p>
              <h4 className="font-black text-sm sm:text-base text-yellow-400 mt-2">3. Propiedad intelectual</h4>
              <p>
                Los logotipos, marcas comerciales y nombres de productos (incluyendo Mercado Libre, Mercado Pago, etc.) pertenecen a sus respectivos titulares y se mencionan en este sitio bajo los lineamientos de uso legítimo y programas de afiliados.
              </p>
            </div>

            <div className="mt-8 text-center">
              <button 
                onClick={() => setShowTermsModal(false)}
                className="bg-yellow-400 hover:bg-yellow-300 text-black font-black px-6 py-3 rounded-xl uppercase tracking-wider text-xs shadow-md transition-transform hover:scale-105"
              >
                Aceptar y Cerrar
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {!isGamesView && (<>
      <section className={`relative overflow-hidden py-20 sm:py-24 px-4 border-b ${
        isLight 
          ? 'bg-gradient-to-br from-gray-50 via-white to-gray-50 border-gray-200 text-gray-800' 
          : 'bg-gradient-to-br from-neutral-950 via-neutral-900 to-black border-neutral-800 text-neutral-100'
      }`}>
        <div className="relative container mx-auto max-w-7xl z-10 flex flex-col items-center">
          <div className="text-center max-w-3xl mx-auto mb-12 sm:mb-16">
            <h2 className="text-2xl sm:text-3xl md:text-5xl font-black tracking-tight mb-4">
              ¿Por qué unirte a nuestros canales?
            </h2>
          </div>

          <div className="flex flex-col items-center justify-center pt-8 pb-16 relative">
            <FeatureCube isLight={isLight} isMobileDevice={isMobileDevice} />
          </div>
        </div>
      </section>

      <footer className={`py-12 border-t ${
        isLight ? 'bg-gray-900 text-white border-transparent' : 'bg-neutral-950 border-neutral-900 text-neutral-400'
      }`}>
        <div className="container mx-auto px-4 text-center">
          <div className="mb-6">
            <img src={logoUrl} alt="CapiBaraML" className="w-20 h-20 rounded-full mx-auto mb-4 ring-4 ring-white/20" />
            <h3 className="text-2xl font-bold mb-2">CapiBaraML</h3>
            <p className="text-gray-400">"Ahorra con estilo, compra con sabiduría"</p>
          </div>
          <div className="flex justify-center space-x-4 sm:space-x-6 mb-6">
            {socialLinks.map((social, index) => {
              const Icon = social.icon;
              return (
                <a
                  key={index}
                  href={social.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`w-11 h-11 sm:w-12 sm:h-12 rounded-full flex items-center justify-center transition-all hover:scale-110 text-white shadow-lg ${social.color}`}
                  title={social.name}
                >
                  <Icon className="w-5 h-5 sm:w-6 sm:h-6" />
                </a>
              );
            })}
          </div>

          <div className="flex justify-center items-center gap-6 mt-6">
            {isAdminVisible && (
              <button
                onClick={() => setShowAdminLogin(true)}
                className="text-xs text-yellow-400 hover:text-yellow-300 flex items-center gap-1 font-bold animate-pulse"
              >
                <Lock className="w-3 h-3" /> Panel Admin
              </button>
            )}
          </div>

          <div className={`mt-8 pt-6 border-t text-xs sm:text-sm max-w-4xl mx-auto p-4 sm:p-5 rounded-2xl border transition-all ${
            isLight 
              ? 'bg-gray-100 border-purple-200 text-gray-700 shadow-md font-semibold' 
              : 'bg-neutral-900 border-yellow-400/40 text-neutral-200 shadow-[0_0_20px_rgba(250,204,21,0.15)] font-semibold'
          }`}>
            <p className="mb-3 text-center leading-relaxed">
              📢 <strong className={isLight ? 'text-gray-900' : 'text-yellow-400'}>Aviso Legal y Afiliados:</strong> Mercado Libre y su logotipo son marcas registradas de Mercado Libre, S. de R.L. de C.V. Su utilización en este sitio es únicamente informativa como parte de su programa de afiliados.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-4 pt-3 border-t border-yellow-500/20">
              <button 
                onClick={() => setShowPrivacyModal(true)} 
                className={`min-h-[44px] px-2 font-black underline ${isLight ? 'text-purple-700 hover:text-purple-900' : 'text-purple-300 hover:text-purple-200'}`}
              >
                🔒 Política de Privacidad
              </button>
              <span>|</span>
              <button 
                onClick={() => setShowTermsModal(true)} 
                className={`min-h-[44px] px-2 font-black underline ${isLight ? 'text-purple-700 hover:text-purple-900' : 'text-purple-300 hover:text-purple-200'}`}
              >
                📄 Términos y Condiciones
              </button>
            </div>
          </div>

        </div>
      </footer>
      </>)}

      <CouponCopyDialog
        coupon={copyDialogCoupon}
        copyStatus={copyStatus}
        onClose={() => setCopyDialogCoupon(null)}
        fallbackLink="https://www.mercadolibre.com.mx"
      />

      {/* PANEL DE ADMIN INTACTO */}
      <AdminDashboard
        showAdminLogin={showAdminLogin}
        setShowAdminLogin={handleCloseAdminLogin}
        showAdminPanel={showAdminPanel}
        setShowAdminPanel={handleCloseAdminPanel}
        adminPassword={adminPassword}
        setAdminPassword={setAdminPassword}
        isAuthenticated={isAuthenticated}
        setIsAuthenticated={setIsAuthenticated}
        API={API}
        getSafeId={getSafeId}
        loadPublicOffers={() => loadPublicOffers(true)}
        loadPublicProducts={() => loadPublicProducts(true)}
        tiktokVideos={tiktokVideos}
        setTiktokVideos={setTiktokVideos}
        maintenanceOn={maintenanceOn}
        setMaintenanceOn={setMaintenanceOn}
      />

      {/* Indicador discreto para el admin: el modo mantenimiento está activo para los visitantes */}
      {maintenanceOn && isAuthenticated && (
        <button
          type="button"
          onClick={() => setShowAdminPanel(true)}
          data-testid="maintenance-badge"
          title="Abrir el panel para desactivarlo"
          className="fixed left-3 bottom-[76px] md:bottom-4 z-[66] max-w-[calc(100vw-6rem)] min-h-[40px] px-3 rounded-full bg-amber-400 text-black text-[11px] sm:text-xs font-black border-2 border-black shadow-lg flex items-center gap-1.5"
        >
          <span aria-hidden="true">🚧</span> <span className="truncate">Mantenimiento activo para visitantes</span>
        </button>
      )}

      {/* Pantalla de mantenimiento para todos los que no son admin autenticado */}
      {showMaintenanceCover && (
        <div
          role="alert"
          data-testid="maintenance-screen"
          className={`fixed inset-0 z-[97] flex flex-col items-center justify-center gap-5 px-6 text-center overflow-y-auto ${
            isLight ? 'bg-[#FFE600] text-[#333333]' : 'bg-neutral-950 text-neutral-100'
          }`}
        >
          <img src="./logo.png" alt="CapiBaraML" className="w-28 h-28 sm:w-36 sm:h-36 rounded-full object-cover border-4 border-black shadow-xl bg-black" />
          <div className="max-w-md">
            <h1 className="text-2xl sm:text-4xl font-black tracking-tight mb-3">Página en mantenimiento</h1>
            <p className={`text-base sm:text-lg font-medium leading-relaxed ${isLight ? 'text-[#333333]' : 'text-neutral-300'}`}>
              Estamos haciendo mejoras para ti. Vuelve en unos minutos y encontrarás tus ofertas y cupones de siempre.
            </p>
          </div>
          {isAdminVisible && (
            <button
              type="button"
              onClick={() => setShowAdminLogin(true)}
              className="mt-2 min-h-[44px] px-4 rounded-full text-xs font-bold border border-current opacity-70 hover:opacity-100"
            >
              <Lock className="w-3 h-3 inline mr-1" /> Acceso administrador
            </button>
          )}
        </div>
      )}

      {!isMobileDevice && (
        <div className={`fixed bottom-4 right-4 z-[96] pointer-events-auto ${isVideosView ? 'hidden' : ''}`}>
          <ChatbotWidget isLight={isLight} cupones={activeCupones} bankCupones={activeCuponesBancarios} products={products} exclusiveProducts={exclusiveProducts} onOpenTarget={openSharedTarget} isMobileDevice={isMobileDevice} compact={isGamesView} />
        </div>
      )}
    </div>
  );
}

export default App;

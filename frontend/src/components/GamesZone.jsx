import React, { useState, useEffect, useCallback, useRef } from 'react';
import { ShareMenu, parseShareParams, clearShareParams } from './shareKit';
import { track, setPlayingGame } from '../metrics';
import {
  FaCat, FaDog, FaHorse, FaFrog, FaFish, FaDove, FaDragon, FaHippo, FaKiwiBird, FaCrow, FaOtter, FaSpider,
  FaWhatsapp, FaTelegramPlane, FaFacebookMessenger, FaFacebookF, FaInstagram, FaTiktok, FaYoutube, FaSpotify, FaDiscord, FaPinterestP, FaLinkedinIn, FaReddit,
  FaCar, FaBus, FaTruck, FaMotorcycle, FaBicycle, FaPlane, FaRocket, FaShip, FaTrain, FaHelicopter, FaTractor, FaAmbulance,
} from 'react-icons/fa';
import { FaXTwitter } from 'react-icons/fa6';
import { Avatar, PROGRESS_EVENT } from './UserAccount';
import { Gamepad2, User, Trophy, Play, Pause, Sparkles, Volume2, VolumeX, RotateCcw, Clock, Lightbulb, Maximize, Minimize, Settings as SettingsIcon, Music, Zap, Award, BarChart3, Share2, Home, Calendar, ArrowUp, ArrowDown, ArrowLeft, ArrowRight, RotateCw } from 'lucide-react';

// ---------------------------------------------------------------------------
// CONFIGURACIÓN GENERAL DE LA ZONA DE JUEGOS
// ---------------------------------------------------------------------------
const GAME_LABELS = {
  '2048': '2048 Classic',
  tetris: 'Cyber Tetris',
  memory: 'Memoria Pro',
  ninja: 'Ninja Cut',
  clicker: 'Click Challenge'
};
const GAME_CARDS = [
  { key: '2048', icon: '🔢', title: '2048 Classic', desc: 'Une números y llega a 2048', grad: 'from-amber-400 via-orange-500 to-red-600' },
  { key: 'tetris', icon: '🧱', title: 'Cyber Tetris', desc: 'Encaja piezas y limpia líneas', grad: 'from-cyan-400 via-blue-600 to-indigo-800' },
  { key: 'memory', icon: '🎴', title: 'Memoria Pro', desc: 'Encuentra todas las parejas', grad: 'from-fuchsia-500 via-purple-600 to-indigo-700' },
  { key: 'ninja', icon: '⚔️', title: 'Ninja Cut', desc: 'Corta frutas, esquiva bombas', grad: 'from-emerald-400 via-green-600 to-teal-800' },
  { key: 'clicker', icon: '⚡', title: 'Click Challenge', desc: 'Toca lo más rápido que puedas', grad: 'from-yellow-300 via-yellow-500 to-orange-600' },
];
// Botones direccionales en pantalla de 2048 (desactivados: en teléfono se juega solo con gestos de deslizar).
const SHOW_2048_DPAD = false;
const EMPTY_SCORES = { '2048': 0, tetris: 0, memory: 0, ninja: 0, clicker: 0 };

// ---------------------------------------------------------------------------
// CONFIGURACIÓN DEL MEMORAMA
// ---------------------------------------------------------------------------
// Memorama por niveles: cada nivel suma pares y cambia de temática. Los gráficos son íconos vectoriales (SVG): se ven nítidos en cualquier pantalla.
const MEMORY_THEMES = {
  'Animales': [
    { id: 'an-cat', Icon: FaCat, color: '#f59e0b' }, { id: 'an-dog', Icon: FaDog, color: '#92400e' }, { id: 'an-horse', Icon: FaHorse, color: '#7c4a21' },
    { id: 'an-frog', Icon: FaFrog, color: '#16a34a' }, { id: 'an-fish', Icon: FaFish, color: '#0ea5e9' }, { id: 'an-dove', Icon: FaDove, color: '#64748b' },
    { id: 'an-dragon', Icon: FaDragon, color: '#dc2626' }, { id: 'an-hippo', Icon: FaHippo, color: '#7c3aed' }, { id: 'an-kiwi', Icon: FaKiwiBird, color: '#65a30d' },
    { id: 'an-crow', Icon: FaCrow, color: '#1f2937' }, { id: 'an-otter', Icon: FaOtter, color: '#a16207' }, { id: 'an-spider', Icon: FaSpider, color: '#be123c' },
  ],
  'Logos': [
    { id: 'lg-wa', Icon: FaWhatsapp, color: '#25D366' }, { id: 'lg-tg', Icon: FaTelegramPlane, color: '#26A5E4' }, { id: 'lg-ms', Icon: FaFacebookMessenger, color: '#0084FF' },
    { id: 'lg-fb', Icon: FaFacebookF, color: '#1877F2' }, { id: 'lg-x', Icon: FaXTwitter, color: '#000000' }, { id: 'lg-ig', Icon: FaInstagram, color: '#E4405F' },
    { id: 'lg-tt', Icon: FaTiktok, color: '#010101' }, { id: 'lg-yt', Icon: FaYoutube, color: '#FF0000' }, { id: 'lg-sp', Icon: FaSpotify, color: '#1DB954' },
    { id: 'lg-dc', Icon: FaDiscord, color: '#5865F2' }, { id: 'lg-pi', Icon: FaPinterestP, color: '#E60023' }, { id: 'lg-in', Icon: FaLinkedinIn, color: '#0A66C2' },
    { id: 'lg-rd', Icon: FaReddit, color: '#FF4500' },
  ],
  'Vehículos': [
    { id: 've-car', Icon: FaCar, color: '#dc2626' }, { id: 've-bus', Icon: FaBus, color: '#f59e0b' }, { id: 've-truck', Icon: FaTruck, color: '#2563eb' },
    { id: 've-moto', Icon: FaMotorcycle, color: '#111827' }, { id: 've-bike', Icon: FaBicycle, color: '#16a34a' }, { id: 've-plane', Icon: FaPlane, color: '#0284c7' },
    { id: 've-rocket', Icon: FaRocket, color: '#7c3aed' }, { id: 've-ship', Icon: FaShip, color: '#0f766e' }, { id: 've-train', Icon: FaTrain, color: '#be123c' },
    { id: 've-heli', Icon: FaHelicopter, color: '#475569' }, { id: 've-tractor', Icon: FaTractor, color: '#15803d' }, { id: 've-amb', Icon: FaAmbulance, color: '#e11d48' },
  ],
};
const MEMORY_THEME_ORDER = ['Animales', 'Logos', 'Vehículos'];
const MEMORY_ICON_BY_ID = Object.values(MEMORY_THEMES).flat().reduce((acc, it) => { acc[it.id] = it; return acc; }, {});
// Pares por nivel: 4, 6, 8, 10, 12, 16, 18 y 20 cartas (del nivel 8 en adelante se queda en 20 y solo sube la velocidad del reloj).
const MEMORY_LEVEL_PAIRS = [2, 3, 4, 5, 6, 8, 9, 10];
const MEMORY_GRID = { 4: [2, 2], 6: [3, 2], 8: [4, 2], 10: [5, 2], 12: [4, 3], 16: [4, 4], 18: [6, 3], 20: [5, 4] }; // [columnas, filas]
// Reloj holgado: 15 s base + 12 s por pareja (nivel 1 = 39 s, nivel 6 = 111 s); desde el nivel 9 se recorta un poco por nivel (mínimo 90 %).
const getMemoryLevelConfig = (level) => {
  const lv = Math.max(1, level | 0);
  const pairs = MEMORY_LEVEL_PAIRS[Math.min(lv, MEMORY_LEVEL_PAIRS.length) - 1];
  const [cols, rows] = MEMORY_GRID[pairs * 2];
  const theme = MEMORY_THEME_ORDER[Math.floor((lv - 1) / 2) % MEMORY_THEME_ORDER.length];
  const squeeze = lv > MEMORY_LEVEL_PAIRS.length ? Math.max(0.9, 1 - (lv - MEMORY_LEVEL_PAIRS.length) * 0.02) : 1;
  return { level: lv, pairs, cards: pairs * 2, cols, rows, theme, seconds: Math.round((15 + pairs * 12) * squeeze) };
};

const FRUIT_TYPES = [
  { name: 'Manzana', emoji: '🍎', color: '#ef4444', points: 10 },
  { name: 'Sandía', emoji: '🍉', color: '#22c55e', points: 10 },
  { name: 'Plátano', emoji: '🍌', color: '#eab308', points: 10 },
  { name: 'Piña', emoji: '🍍', color: '#f59e0b', points: 10 },
  { name: 'Kiwi', emoji: '🥝', color: '#84cc16', points: 10 },
  { name: 'Fresa', emoji: '🍓', color: '#f43f5e', points: 10 },
  { name: 'Durazno', emoji: '🍑', color: '#fb923c', points: 10 },
  { name: 'Uvas', emoji: '🍇', color: '#a855f7', points: 10 },
  { name: 'Cerezas', emoji: '🍒', color: '#dc2626', points: 10 },
  { name: 'Pera', emoji: '🍐', color: '#bef264', points: 10 },
  { name: 'Mango', emoji: '🥭', color: '#f97316', points: 10 },
  { name: 'Naranja', emoji: '🍊', color: '#fb923c', points: 10 },
  { name: 'Limón', emoji: '🍋', color: '#facc15', points: 10 }
];

const MEDALS = [
  { id: 'diamond', name: 'Diamante', threshold: 750, color: 'from-cyan-300 to-blue-500', icon: '💎' },
  { id: 'gold', name: 'Oro', threshold: 600, color: 'from-yellow-300 to-yellow-600', icon: '🥇' },
  { id: 'silver', name: 'Plata', threshold: 450, color: 'from-gray-300 to-gray-500', icon: '🥈' },
  { id: 'bronze', name: 'Bronce', threshold: 300, color: 'from-orange-400 to-orange-700', icon: '🥉' },
  { id: 'wood', name: 'Madera', threshold: 0, color: 'from-amber-700 to-amber-900', icon: '🪵' }
];

const ACHIEVEMENTS = [
  { id: 'first_blood', title: 'Primer Clic', desc: 'Haz tu primer clic.', target: 1 },
  { id: 'speed_100', title: 'Cien', desc: 'Alcanza 100 clics.', target: 100 },
  { id: 'speed_500', title: 'Medio Millar', desc: 'Alcanza 500 clics.', target: 500 },
  { id: 'cps_10', title: 'Rápido', desc: 'Alcanza 10 CPS.', targetCps: 10 },
  { id: 'cps_15', title: 'Rayo', desc: 'Alcanza 15 CPS.', targetCps: 15 }
];

const TAUNT_MESSAGES = [
  "¡CLICK!", "¡Más rápido!", "¡No te detengas!", "¡Aún puedes romper el récord!",
  "¡Vamos, acelera!", "¡Eso fue lento!", "¡Tus dedos pueden más!", "¡Dale con todo!",
  "¡No aflojes!", "¡Sigue, sigue!", "¡No pierdas el ritmo!", "¡Más velocidad!",
  "¡Aún no impresiona!", "¡Quiero ver humo en ese mouse!", "¡Haz clic como si no hubiera mañana!",
  "¡No me hagas dormir!", "¡Vamos campeón!", "¡Eso apenas calienta!", "¡El récord se está riendo de ti!",
  "¡Más fuerza!", "¡Más rapidez!", "¡Vamos, rompe ese botón!", "¡Tus clics necesitan cafeína!",
  "¡Acelera esos dedos!", "¡Todavía puedes ganar!", "¡No bajes el ritmo!", "¡No te rindas!",
  "¡Sorpréndeme!", "¡Demuéstralo!", "¡Quiero más clics!", "¡Eso estuvo cerca!",
  "¡Haz historia!", "¡El tiempo corre!", "¡Solo falta un poco más!", "¡No pares ahora!",
  "¡Estás encendido!", "¡Sigue así!", "¡No desperdicies segundos!", "¡Cada clic cuenta!",
  "¡Más, más, más!", "¡El botón aún respira!", "¡Hazlo sufrir!", "¡Dale sin miedo!",
  "¡No lo acaricies, haz clic!", "¡Muéstrale quién manda!", "¡Modo bestia!",
  "¡Modo turbo!", "¡Modo ninja!", "¡Modo máquina!", "¡Modo loco!",
  "¡Rompe el récord!", "¡Vas muy bien!", "¡No aflojes ahora!", "¡Eso fue rápido!",
  "¡Excelente ritmo!", "¡Sube la velocidad!", "¡No pierdas el impulso!",
  "¡Más potencia!", "¡Tus dedos pueden ir más rápido!", "¡Vamos, máquina de clics!",
  "¡Quiero ver un nuevo récord!", "¡Imparable!", "¡Increíble velocidad!",
  "¡Sigue atacando ese botón!", "¡No dejes respirar al botón!", "¡Haz que eche humo!",
  "¡No te distraigas!", "¡Cada segundo vale oro!", "¡Solo los mejores llegan al récord!",
  "¡Hazlo legendario!", "¡Un clic más!", "¡Diez clics más!", "¡No bajes la guardia!",
  "¡Estás cerca!", "¡A fondo!", "¡Sin descanso!", "¡Con todo!", "¡Exprime esos dedos!",
  "¡El récord te espera!", "¡Haz que valga la pena!", "¡Vamos, puedes más!",
  "¡No hay excusas!", "¡A romper marcas!", "¡Haz clic hasta el último segundo!",
  "¡No pares hasta que termine!", "¡El cronómetro no espera!", "¡Haz cada clic contar!",
  "¡Eso es velocidad!", "¡Más intensidad!", "¡No mires el tiempo, sigue clickeando!",
  "¡El récord está temblando!", "¡Hazlo épico!", "¡Lleva tus dedos al límite!",
  "¡No hay descanso para los campeones!", "¡Más rápido que eso!", "¡A romper todos los récords!"
];

// Configuración Tetris
const TETRIS_COLS = 10;
const TETRIS_ROWS = 20;
const TETRIS_HIDDEN_ROWS = 2;
const TETRIS_SHAPES = {
  I: { shape: [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]], color: '#22d3ee' },
  J: { shape: [[1,0,0],[1,1,1],[0,0,0]], color: '#3b82f6' },
  L: { shape: [[0,0,1],[1,1,1],[0,0,0]], color: '#fb923c' },
  O: { shape: [[1,1],[1,1]], color: '#facc15' },
  S: { shape: [[0,1,1],[1,1,0],[0,0,0]], color: '#4ade80' },
  T: { shape: [[0,1,0],[1,1,1],[0,0,0]], color: '#a855f7' },
  Z: { shape: [[1,1,0],[0,1,1],[0,0,0]], color: '#f43f5e' }
};

// Paleta descansada de 2048 (sin blancos quemados ni neones) con texto de buen contraste.
const TILE_2048 = {
  0: ['rgba(255,255,255,0.05)', 'transparent'],
  2: ['#e3d9c6', '#34322d'], 4: ['#dccba4', '#34322d'], 8: ['#e5a066', '#ffffff'], 16: ['#df8853', '#ffffff'],
  32: ['#d97060', '#ffffff'], 64: ['#d1564f', '#ffffff'], 128: ['#dfc169', '#2b2412'], 256: ['#dbb54a', '#2b2412'],
  512: ['#d2aa38', '#2b2412'], 1024: ['#c79f2a', '#241d0a'], 2048: ['#eec23c', '#241d0a'],
};
const tile2048Style = (val) => {
  const [bg, fg] = TILE_2048[val] || ['#7a70d8', '#ffffff'];
  return { backgroundColor: bg, color: fg };
};

// Capa visual compartida de la zona de juegos (solo estilos; no toca la lógica).
const GAMES_CSS = `
.gz-stage{background:radial-gradient(120% 90% at 50% 0%,#1c2640 0%,#131a2b 55%,#0e131f 100%);border-color:#2b3550;isolation:isolate}
.gz-stage::before{content:'';position:absolute;inset:-20%;z-index:-1;pointer-events:none;background:radial-gradient(40% 35% at 20% 25%,rgba(99,102,241,.22),transparent 70%),radial-gradient(35% 30% at 80% 75%,rgba(236,72,153,.16),transparent 70%),radial-gradient(30% 25% at 70% 20%,rgba(34,211,238,.12),transparent 70%);animation:gz-drift 16s ease-in-out infinite alternate;will-change:transform}
@keyframes gz-drift{from{transform:translate3d(-2%,-1%,0) scale(1)}to{transform:translate3d(2%,2%,0) scale(1.06)}}
@media (prefers-reduced-motion:reduce){.gz-stage::before{animation:none}}
@keyframes gz-pop{0%{transform:scale(.84)}60%{transform:scale(1.06)}100%{transform:scale(1)}}
.gz-pop{animation:gz-pop .16s ease-out}
.gz-cell{box-shadow:inset 0 2px 0 rgba(255,255,255,.2),inset 0 -3px 0 rgba(0,0,0,.22),inset 0 0 0 1px rgba(0,0,0,.18)}
.gz-block{border-radius:4px;background-image:linear-gradient(140deg,rgba(255,255,255,.5) 0%,rgba(255,255,255,.08) 38%,rgba(0,0,0,0) 55%,rgba(0,0,0,.32) 100%);box-shadow:inset 0 1.5px 0 rgba(255,255,255,.55),inset 1.5px 0 0 rgba(255,255,255,.25),inset 0 -2.5px 0 rgba(0,0,0,.3),inset -1.5px 0 0 rgba(0,0,0,.18),0 0 0 .5px rgba(0,0,0,.55),0 0 7px -1px var(--gz-glow,transparent)}
@keyframes gz-lockpop{0%{transform:scale(1.18);filter:brightness(1.6)}100%{transform:scale(1);filter:none}}
@keyframes gz-rotpop-a{0%{transform:scale(.8) rotate(-8deg)}100%{transform:none}}
@keyframes gz-rotpop-b{0%{transform:scale(.8) rotate(-8deg)}100%{transform:none}}
.gz-lock{animation:gz-lockpop .22s ease-out}
.gz-rot-a{animation:gz-rotpop-a .14s ease-out}
.gz-rot-b{animation:gz-rotpop-b .14s ease-out}
@keyframes gz-rowflash{0%{opacity:0;transform:scaleY(.4)}18%{opacity:1;transform:scaleY(1.15);filter:brightness(2)}60%{opacity:.9;transform:scaleY(1)}100%{opacity:0;transform:scaleY(.2)}}
@keyframes gz-spark{0%{opacity:1;transform:translate(0,0) scale(1)}100%{opacity:0;transform:translate(var(--dx),var(--dy)) scale(.2) rotate(180deg)}}
@keyframes gz-banner{0%{opacity:0;transform:translate(-50%,-30%) scale(.5)}20%{opacity:1;transform:translate(-50%,-50%) scale(1.15)}35%{transform:translate(-50%,-50%) scale(1)}80%{opacity:1;transform:translate(-50%,-70%) scale(1)}100%{opacity:0;transform:translate(-50%,-110%) scale(1)}}
.gz-rowflash{position:absolute;left:0;right:0;pointer-events:none;background:linear-gradient(90deg,rgba(255,255,255,0),#fff 20%,#fff 80%,rgba(255,255,255,0));box-shadow:0 0 18px 4px rgba(255,255,255,.85);animation:gz-rowflash .55s ease-out forwards;z-index:5}
.gz-spark{position:absolute;pointer-events:none;border-radius:2px;animation:gz-spark .6s ease-out forwards;z-index:6}
.gz-banner{position:absolute;left:50%;z-index:8;pointer-events:none;white-space:nowrap;font-weight:900;letter-spacing:.08em;color:#fff;text-shadow:0 2px 0 rgba(0,0,0,.6),0 0 14px rgba(250,204,21,.9);animation:gz-banner 1s ease-out forwards}
@keyframes gz-levelup{0%{opacity:0;transform:translate(-50%,-20%) scale(.4)}14%{opacity:1;transform:translate(-50%,-50%) scale(1.18)}26%{transform:translate(-50%,-50%) scale(1)}78%{opacity:1;transform:translate(-50%,-50%) scale(1)}100%{opacity:0;transform:translate(-50%,-90%) scale(.96)}}
.gz-levelup{position:absolute;left:50%;z-index:9;pointer-events:none;white-space:nowrap;animation:gz-levelup 1.6s ease-out forwards}
.gz-levelup-badge{display:inline-block;padding:.28em .8em;border-radius:999px;font-weight:900;letter-spacing:.06em;color:#1f1300;background:linear-gradient(90deg,#fde047,#fb923c);box-shadow:0 0 22px rgba(251,146,60,.85),0 3px 0 rgba(0,0,0,.45)}
.gz-levelup-num{margin-top:.25em;font-weight:900;font-size:1.5em;letter-spacing:.12em;color:#fff;text-shadow:0 2px 0 rgba(0,0,0,.65),0 0 16px rgba(250,204,21,.95)}
@media (prefers-reduced-motion:reduce){.gz-levelup{animation:none;opacity:1;transform:translate(-50%,-50%)}}
@media (prefers-reduced-motion:reduce){.gz-lock,.gz-rot-a,.gz-rot-b,.gz-rowflash,.gz-spark{animation:none}.gz-banner{animation:none;opacity:1;transform:translate(-50%,-50%)}}
.gz-pad{transition:transform .08s ease,background-color .15s ease;-webkit-tap-highlight-color:transparent}
.gz-pad:active{transform:scale(.93)}
.gz-hud{background:rgba(15,21,36,.72);border:1px solid #2b3550}
@media (prefers-reduced-motion:reduce){.gz-pop{animation:none}.gz-pad{transition:none}}
`;

// Ilustraciones vectoriales de cada juego (SVG ligero, animado solo con transform/opacity).
function GameArt({ gameKey, className = '' }) {
  const gloss = <linearGradient id={`gl-${gameKey}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".55" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>;
  const wrap = (children) => (
    <svg viewBox="0 0 200 150" className={className} role="img" aria-hidden="true" preserveAspectRatio="xMidYMid meet">
      <defs>{gloss}</defs>
      <ellipse cx="100" cy="138" rx="62" ry="7" fill="#000" opacity=".22" />
      {children}
    </svg>
  );
  if (gameKey === '2048') {
    const T = [[44, 22, '#eee4da', '#776e65', '2'], [104, 22, '#f2b179', '#fff', '8'], [44, 78, '#edc22e', '#fff', '64'], [104, 78, '#f65e3b', '#fff', '2048']];
    return wrap(
      <g className="gz-float">
        <rect x="30" y="8" width="140" height="124" rx="16" fill="#161e31" stroke="#2b3550" strokeWidth="3" />
        {T.map(([x, y, bg, fg, t]) => (
          <g key={t}>
            <rect x={x} y={y} width="52" height="48" rx="9" fill={bg} />
            <rect x={x} y={y} width="52" height="24" rx="9" fill={`url(#gl-${gameKey})`} />
            <text x={x + 26} y={y + 31} textAnchor="middle" fontSize={t.length > 3 ? 17 : 22} fontWeight="900" fill={fg} fontFamily="system-ui,sans-serif">{t}</text>
          </g>
        ))}
      </g>
    );
  }
  if (gameKey === 'tetris') {
    const B = (x, y, c) => (<g key={`${x}-${y}`}><rect x={x} y={y} width="26" height="26" rx="5" fill={c} /><rect x={x} y={y} width="26" height="13" rx="5" fill={`url(#gl-${gameKey})`} /><rect x={x + 1.5} y={y + 1.5} width="23" height="23" rx="4" fill="none" stroke="#000" strokeOpacity=".18" /></g>);
    return wrap(
      <g>
        <g className="gz-float">{[B(74, 8, '#a855f7'), B(48, 34, '#a855f7'), B(74, 34, '#a855f7'), B(100, 34, '#a855f7')]}</g>
        {[B(30, 106, '#22d3ee'), B(56, 106, '#22d3ee'), B(82, 106, '#22d3ee'), B(108, 106, '#22d3ee'), B(134, 106, '#facc15'), B(134, 80, '#facc15'), B(108, 80, '#f43f5e'), B(82, 80, '#f43f5e'), B(160, 106, '#4ade80')]}
      </g>
    );
  }
  if (gameKey === 'memory') {
    return wrap(
      <g>
        <g className="gz-tilt-l">
          <rect x="30" y="26" width="64" height="92" rx="10" fill="#6d28d9" stroke="#fff" strokeOpacity=".7" strokeWidth="3" />
          <rect x="40" y="36" width="44" height="72" rx="6" fill="none" stroke="#fff" strokeOpacity=".35" strokeWidth="2" strokeDasharray="4 4" />
          <text x="62" y="84" textAnchor="middle" fontSize="30" fill="#fff" fillOpacity=".8" fontWeight="900">?</text>
        </g>
        <g className="gz-tilt-r">
          <rect x="106" y="20" width="64" height="92" rx="10" fill="#fff" stroke="#f0abfc" strokeWidth="3" />
          <rect x="106" y="20" width="64" height="46" rx="10" fill={`url(#gl-${gameKey})`} />
          <text x="138" y="78" textAnchor="middle" fontSize="42">🐹</text>
        </g>
        <path d="M150 8l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" fill="#fde68a" className="gz-twinkle" />
      </g>
    );
  }
  if (gameKey === 'ninja') {
    return wrap(
      <g>
        <g className="gz-float">
          <circle cx="100" cy="70" r="40" fill="#16a34a" />
          <circle cx="100" cy="70" r="40" fill={`url(#gl-${gameKey})`} />
          <path d="M60 70a40 40 0 0 0 80 0z" fill="#fb7185" opacity=".0" />
        </g>
        <path d="M40 112L164 22" stroke="#fff" strokeWidth="5" strokeLinecap="round" className="gz-slash" />
        <path d="M44 116L168 26" stroke="#e5e7eb" strokeWidth="2" strokeLinecap="round" opacity=".7" />
        <g fill="#fb7185"><circle cx="70" cy="96" r="5" className="gz-twinkle" /><circle cx="132" cy="48" r="4" className="gz-twinkle" /><circle cx="150" cy="96" r="3.5" className="gz-twinkle" /></g>
        <path d="M100 30c0-10 8-16 18-16" stroke="#166534" strokeWidth="4" fill="none" strokeLinecap="round" />
      </g>
    );
  }
  return wrap(
    <g>
      <circle cx="100" cy="70" r="58" fill="none" stroke="#fff" strokeOpacity=".5" strokeWidth="3" className="gz-ring" />
      <circle cx="100" cy="70" r="58" fill="none" stroke="#fff" strokeOpacity=".5" strokeWidth="3" className="gz-ring gz-ring2" />
      <g className="gz-float">
        <circle cx="100" cy="70" r="42" fill="#ef4444" stroke="#fff" strokeWidth="4" />
        <circle cx="100" cy="70" r="42" fill={`url(#gl-${gameKey})`} />
        <path d="M108 36L80 76h18l-8 30 34-44h-19z" fill="#fde047" stroke="#a16207" strokeWidth="2" strokeLinejoin="round" />
      </g>
    </g>
  );
}

export default function GamesZone({ currentUser, isLight, exclusive = false, account = null }) {
  // Reto recibido por enlace compartido: ?reto=JUEGO&puntos=N (#/juegos). Abre ese juego directamente.
  const [challenge, setChallenge] = useState(() => {
    try {
      const p = parseShareParams(window.location.search);
      return p.game && GAME_LABELS[p.game] ? { game: p.game, score: p.score || 0 } : null;
    } catch (e) { return null; }
  });
  // Modo exclusivo (vista Juegos a pantalla completa): carga -> catálogo -> carga del juego -> juego.
  const [view, setView] = useState(exclusive ? 'loading' : 'game');
  const [loadingTarget, setLoadingTarget] = useState(() => (exclusive && challenge ? challenge.game : null));
  const [showRank, setShowRank] = useState(false);
  useEffect(() => {
    if (!exclusive || view !== 'loading') return undefined;
    let reduce = false;
    try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { /* sin matchMedia */ }
    const t = setTimeout(() => setView(loadingTarget ? 'game' : 'hub'), reduce ? 300 : (loadingTarget ? 800 : 1100));
    return () => clearTimeout(t);
  }, [exclusive, view, loadingTarget]);
  useEffect(() => {
    if (!showRank) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setShowRank(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showRank]);
  const [activeGame, setActiveGame] = useState(() => (challenge ? challenge.game : '2048')); 
  const [shareData, setShareData] = useState(null);
  const dismissChallenge = () => { setChallenge(null); clearShareParams(); };
  const [gamePhase, setGamePhase] = useState('menu'); 
  const [isEffectsMuted, setIsEffectsMuted] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [vp, setVp] = useState(() => ({ w: typeof window !== 'undefined' ? window.innerWidth : 1024, h: typeof window !== 'undefined' ? window.innerHeight : 768 }));
  // Alias de la cuenta (si inició sesión); si no, el nombre recibido o "Jugador" (el modo invitado funciona igual).
  const playerName = (account && account.alias) || (currentUser && String(currentUser).trim()) || 'Jugador';
  const accountRef = useRef(account);
  accountRef.current = account;

  // Detectar dispositivo móvil para ajustar controles
  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 768 || ('ontouchstart' in window) || (navigator.maxTouchPoints || 0) > 0);
      setVp({ w: window.innerWidth, h: window.innerHeight });
    };
    checkMobile();
    window.addEventListener('resize', checkMobile);
    window.addEventListener('orientationchange', checkMobile);
    return () => {
      window.removeEventListener('resize', checkMobile);
      window.removeEventListener('orientationchange', checkMobile);
    };
  }, []);

  // Estados de XP y Niveles
  const [playerXP, setPlayerXP] = useState(() => Number(localStorage.getItem('caza_player_xp')) || 0);
  const [playerLevel, setPlayerLevel] = useState(() => Number(localStorage.getItem('caza_player_level')) || 1);
  const [playerCoins, setPlayerCoins] = useState(() => Number(localStorage.getItem('caza_player_coins')) || 0);
  const [nextXpTarget, setNextXpTarget] = useState(() => {
    const lvl = Number(localStorage.getItem('caza_player_level')) || 1;
    return 1000 + lvl * 500;
  });

  const gameContainerRef = useRef(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  // Pantalla completa "simulada" para navegadores sin Fullscreen API (iPhone/Safari): cubre toda la ventana.
  const [pseudoFull, setPseudoFull] = useState(false);
  const fullActive = isFullscreen || pseudoFull;
  const autoFullRef = useRef(false);
  const dismissedRef = useRef(false);
  // Tamaño real del área de juego: los tableros se calculan a partir de aquí para no desbordar nunca.
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [, setTimeLeftMonth] = useState('0d 0h 0m 0s');

  // Récords independientes
  const [highScores, setHighScores] = useState(() => {
    try {
      const saved = localStorage.getItem('caza_arcade_highscores');
      return saved ? { ...EMPTY_SCORES, ...JSON.parse(saved) } : { ...EMPTY_SCORES };
    } catch(e) {
      return { ...EMPTY_SCORES };
    }
  });

  const [monthlyWinners, setMonthlyWinners] = useState(() => {
    try {
      const saved = localStorage.getItem('caza_monthly_winners');
      return saved ? JSON.parse(saved) : {};
    } catch(e) {
      return {};
    }
  });

  useEffect(() => {
    const updateTimer = () => {
      const now = new Date();
      const currentYear = now.getFullYear();
      const currentMonth = now.getMonth();
      const lastDayOfMonth = new Date(currentYear, currentMonth + 1, 0, 23, 59, 59);
      const diff = lastDayOfMonth - now;

      const lastSavedMonth = localStorage.getItem('caza_last_saved_month');
      const currentMonthKey = `${currentYear}-${currentMonth}`;

      if (lastSavedMonth !== currentMonthKey) {
        if (lastSavedMonth) {
          try {
            const monthNames = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
            const prevDate = new Date(currentYear, currentMonth - 1, 1);
            const prevMonthName = monthNames[prevDate.getMonth()];
            const prevYear = prevDate.getFullYear();
            const fullMonthKey = `${prevMonthName} ${prevYear}`;

            const savedWinners = JSON.parse(localStorage.getItem('caza_monthly_winners')) || {};
            savedWinners[fullMonthKey] = {
              user: playerName,
              scores: { ...highScores }
            };
            
            localStorage.setItem('caza_monthly_winners', JSON.stringify(savedWinners));
            setMonthlyWinners(savedWinners);
          } catch(e) {}
        }
        localStorage.setItem('caza_last_saved_month', currentMonthKey);
      }

      if (diff > 0) {
        const days = Math.floor(diff / (1000 * 60 * 60 * 24));
        const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
        const minutes = Math.floor((diff / 1000 / 60) % 60);
        const seconds = Math.floor((diff / 1000) % 60);
        setTimeLeftMonth(`${days}d ${hours}h ${minutes}m ${seconds}s`);
      } else {
        setTimeLeftMonth('0d 0h 0m 0s');
      }
    };

    updateTimer();
    const timerInterval = setInterval(updateTimer, 1000);
    return () => clearInterval(timerInterval);
  }, [highScores, playerName]);

  const [score, setScore] = useState(0);
  const scoreRef = useRef(0);
  const [isWon, setIsWon] = useState(false);

  // Estados 2048
  const [grid2048, setGrid2048] = useState(() => Array(4).fill(0).map(() => Array(4).fill(0)));
  const [history2048, setHistory2048] = useState([]);
  const [is2048Paused, setIs2048Paused] = useState(false);

  // Estados Tetris
  const [tetrisGrid, setTetrisGrid] = useState(() => Array(TETRIS_ROWS + TETRIS_HIDDEN_ROWS).fill(0).map(() => Array(TETRIS_COLS).fill(null)));
  const [tetrisCurrent, setTetrisCurrent] = useState(null);
  const [tetrisQueue, setTetrisQueue] = useState([]);
  const [tetrisLevel, setTetrisLevel] = useState(1);
  const [tetrisLevelUp, setTetrisLevelUp] = useState(null); // { id, level } aviso visual al subir de nivel
  const [tetrisLines, setTetrisLines] = useState(0);
  const [tetrisCombo, setTetrisCombo] = useState(0);
  const [isTetrisPaused, setIsTetrisPaused] = useState(false);
  const [isFastDropping, setIsFastDropping] = useState(false); 
  // Efectos visuales de Tetris (no afectan la lógica): línea completada, pieza fijada, rotación.
  const [tetrisClearFx, setTetrisClearFx] = useState(null);
  const [tetrisLockFx, setTetrisLockFx] = useState(null);
  const [tetrisRotTick, setTetrisRotTick] = useState(0);
  useEffect(() => {
    if (!tetrisClearFx) return undefined;
    const t = setTimeout(() => setTetrisClearFx(null), 1000);
    return () => clearTimeout(t);
  }, [tetrisClearFx]);
  useEffect(() => {
    if (!tetrisLockFx) return undefined;
    const t = setTimeout(() => setTetrisLockFx(null), 260);
    return () => clearTimeout(t);
  }, [tetrisLockFx]);
  const tetrisShapeRef = tetrisCurrent && tetrisCurrent.shape;
  useEffect(() => { if (tetrisShapeRef) setTetrisRotTick((n) => n + 1); }, [tetrisShapeRef]);
  const tetrisBagRef = useRef([]);

  // Estados Memoria
  const [memLevel, setMemLevel] = useState(1);
  const [memTimeLeft, setMemTimeLeft] = useState(0);
  const [memStreak, setMemStreak] = useState(0);
  const [memLevelDone, setMemLevelDone] = useState(null); // { level, stars, bonus, timeBonus } mientras se muestra el cambio de nivel
  const memLevelDoneRef = useRef(null);
  const finishGameRef = useRef(() => {});
  const advanceMemoryRef = useRef(() => {});
  const memTimeLeftRef = useRef(0);
  const memStreakRef = useRef(0);
  const memLevelRef = useRef(1);
  memTimeLeftRef.current = memTimeLeft;
  memLevelDoneRef.current = memLevelDone;
  memLevelRef.current = memLevel;
  const [memoryCards, setMemoryCards] = useState([]);
  const [memoryFlipped, setMemoryFlipped] = useState([]);
  const [memoryMatched, setMemoryMatched] = useState([]);
  const [memStats, setMemStats] = useState({ moves: 0, errors: 0, hints: 3, time: 0 });
  const [isMemoryPaused, setIsMemoryPaused] = useState(false);
  const [memoryStars, setMemoryStars] = useState(0);

  // Estados Ninja Cut
  const [ninjaMode, setNinjaMode] = useState('classic');
  const [ninjaLives, setNinjaLives] = useState(3);
  const [ninjaTimeLeft, setNinjaTimeLeft] = useState(60);
  const [ninjaTheme, setNinjaTheme] = useState('Dojo');
  const [ninjaKatana, setNinjaKatana] = useState('Katana');
  const [comboPopup, setComboPopup] = useState(null);
  const [screenRed, setScreenRed] = useState(false);
  const [isNinjaPaused, setIsNinjaPaused] = useState(false);
  const isNinjaPausedRef = useRef(false);

  const canvasRef = useRef(null);
  const ninjaObjectsRef = useRef([]);
  const ninjaParticlesRef = useRef([]);
  const sliceTrailRef = useRef([]);
  const isMouseDownRef = useRef(false);
  const lastMousePosRef = useRef({ x: 0, y: 0 });
  const ninjaGameLoopRef = useRef(null);
  const ninjaTimerRef = useRef(null);
  const ninjaLivesRef = useRef(3);
  const ninjaStatsRef = useRef({ fruitsCut: 0, gameTime: 0, lastHeartCutCount: 0 });

  // Estados Clicker Challenge
  const [clickerCountdown, setClickerCountdown] = useState(3);
  const [clickerButtonText, setClickerButtonText] = useState('¡CLICK!');
  const [clickerSettings, setClickerSettings] = useState(() => JSON.parse(localStorage.getItem('click_challenge_settings')) || {
    sound: true, music: false, theme: 'dark', vibration: true, showFps: false, buttonColor: 'blue'
  });
  const [clickerStats, setClickerStats] = useState(() => JSON.parse(localStorage.getItem('click_challenge_stats')) || {
    played: 0, highScore: 0, totalClicks: 0, timePlayed: 0, bestCps: 0, avgCps: 0, lastScore: 0, date: null, achievements: []
  });
  const [clickerLeaderboard, setClickerLeaderboard] = useState(() => JSON.parse(localStorage.getItem('click_challenge_leaderboard')) || []);

  const isClickerPlayingRef = useRef(false);
  const clickerClicksRef = useRef(0);
  const clickerMaxCpsRef = useRef(0);
  const clickerCpsHistoryRef = useRef([]);
  const clickTimestampsRef = useRef([]);
  const clickerStartTimeRef = useRef(0);
  const clickerGameLoopRef = useRef(null);
  
  const timerTextRef = useRef(null);
  const clicksTextRef = useRef(null);
  const cpsTextRef = useRef(null);
  const cpsBarRef = useRef(null);
  const fpsRef = useRef(null);
  const lastFrameTimeRef = useRef(performance.now());
  const activeMusicRef = useRef(null);

  const gameIntervalRef = useRef(null);
  const touchStartRef = useRef({ x: 0, y: 0 });

  // Récords reales guardados en este dispositivo (no hay servidor de ranking global).
  const myRecords = Object.keys(GAME_LABELS)
    .map((key) => ({ key, name: GAME_LABELS[key], score: Number(highScores[key]) || 0 }))
    .sort((a, b) => b.score - a.score);
  const hasAnyRecord = myRecords.some((r) => r.score > 0);

  useEffect(() => {
    localStorage.setItem('caza_arcade_highscores', JSON.stringify(highScores));
  }, [highScores]);

  useEffect(() => {
    localStorage.setItem('caza_player_xp', playerXP);
    localStorage.setItem('caza_player_level', playerLevel);
    localStorage.setItem('caza_player_coins', playerCoins);
  }, [playerXP, playerLevel, playerCoins]);

  useEffect(() => {
    const preventDefaultScroll = (e) => {
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        const tag = e.target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        // Solo se bloquea el scroll si el juego está a la vista; si el visitante bajó a ver ofertas, el teclado vuelve a funcionar normal.
        const box = gameContainerRef.current;
        if (box) {
          const r = box.getBoundingClientRect();
          if (r.bottom <= 0 || r.top >= window.innerHeight) return;
        }
        e.preventDefault();
      }
    };
    if (gamePhase !== 'playing') return undefined;
    window.addEventListener('keydown', preventDefaultScroll, { passive: false });
    return () => window.removeEventListener('keydown', preventDefaultScroll);
  }, [gamePhase]);

  // Al salir de la sección (p. ej. cambiar de pestaña en el celular) se detienen bucles y sonido.
  useEffect(() => () => {
    if (gameIntervalRef.current) clearInterval(gameIntervalRef.current);
    if (ninjaGameLoopRef.current) cancelAnimationFrame(ninjaGameLoopRef.current);
    if (ninjaTimerRef.current) clearInterval(ninjaTimerRef.current);
    if (clickerGameLoopRef.current) cancelAnimationFrame(clickerGameLoopRef.current);
    try { if (activeMusicRef.current) activeMusicRef.current.osc.stop(); } catch (e) { /* ya detenido */ }
    try { if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') audioCtxRef.current.close(); } catch (e) { /* sin audio */ }
  }, []);

  const setNinjaPausedState = (paused) => {
    setIsNinjaPaused(paused);
    isNinjaPausedRef.current = paused;
  };

  // Récord personal: solo sube. Se guarda al instante en localStorage (no depende de que la partida termine bien)
  // y nunca se borra al perder, quedarse sin tiempo, cancelar el futuro video o reiniciar desde el principio.
  const bumpRecord = (game, value) => {
    const v = Math.floor(Number(value) || 0);
    if (v <= 0) return;
    try {
      const cur = JSON.parse(localStorage.getItem('caza_arcade_highscores') || '{}') || {};
      if (v > (Number(cur[game]) || 0)) {
        cur[game] = v;
        localStorage.setItem('caza_arcade_highscores', JSON.stringify(cur));
      }
    } catch (e) { /* sin almacenamiento */ }
    setHighScores((prev) => (v > (Number(prev[game]) || 0) ? { ...prev, [game]: v } : prev));
  };

  const updateScore = (val) => {
    scoreRef.current = val;
    setScore(val);
    if (activeGame === '2048' || activeGame === 'tetris' || activeGame === 'memory') bumpRecord(activeGame, val);
  };

  // --- Cuenta: sincronización de récords/progreso (siempre gana el valor mayor; nunca se baja un récord) ---
  const progressHandlerRef = useRef(null);
  progressHandlerRef.current = (e) => {
    const progress = e && e.detail && e.detail.progress;
    if (!progress) return;
    const replace = !!e.detail.replace;
    const hs = progress.highScores || {};
    if (replace) setHighScores({ ...EMPTY_SCORES, ...hs });
    else Object.keys(EMPTY_SCORES).forEach((g) => bumpRecord(g, hs[g]));
    const pl = progress.player || {};
    const lvl = Number(pl.level) || 1;
    const xp = Number(pl.xp) || 0;
    if (replace || lvl > playerLevel || (lvl === playerLevel && xp > playerXP)) { setPlayerLevel(lvl); setPlayerXP(xp); }
    setPlayerCoins((c) => (replace ? (Number(pl.coins) || 0) : Math.max(c, Number(pl.coins) || 0)));
  };
  useEffect(() => {
    const h = (e) => { if (progressHandlerRef.current) progressHandlerRef.current(e); };
    window.addEventListener(PROGRESS_EVENT, h);
    return () => window.removeEventListener(PROGRESS_EVENT, h);
  }, []);
  // Mejor nivel alcanzado (Memorama / Tetris) y envío (con espera) de los cambios a la cuenta.
  useEffect(() => {
    try {
      if (memLevel > (Number(localStorage.getItem('caza_mem_best_level')) || 0) && memLevel > 1) localStorage.setItem('caza_mem_best_level', String(memLevel));
      if (tetrisLevel > (Number(localStorage.getItem('caza_tetris_best_level')) || 0) && tetrisLevel > 1) localStorage.setItem('caza_tetris_best_level', String(tetrisLevel));
    } catch (e) { /* sin almacenamiento */ }
    const acc = accountRef.current;
    if (acc && acc.scheduleSync) acc.scheduleSync();
  }, [highScores, playerLevel, playerXP, playerCoins, memLevel, tetrisLevel]);

  const toggleFullscreen = () => {
    if (pseudoFull) { autoFullRef.current = false; dismissedRef.current = true; setPseudoFull(false); return; }
    if (document.fullscreenElement || document.webkitFullscreenElement) {
      const exit = document.exitFullscreen || document.webkitExitFullscreen;
      if (exit) exit.call(document);
      return;
    }
    const el = gameContainerRef.current;
    const req = el && (el.requestFullscreen || el.webkitRequestFullscreen);
    if (req) {
      try {
        const r = req.call(el);
        if (r && typeof r.catch === 'function') r.catch(() => setPseudoFull(true));
      } catch (err) {
        setPseudoFull(true);
      }
    } else {
      setPseudoFull(true);
    }
  };

  useEffect(() => {
    const el = gameContainerRef.current;
    if (!el) return undefined;
    const measure = () => setBox({ w: Math.floor(el.clientWidth), h: Math.floor(el.clientHeight) });
    measure();
    let ro;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(measure);
      ro.observe(el);
    }
    window.addEventListener('resize', measure);
    return () => {
      if (ro) ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  // Pantalla completa simulada: bloquea el scroll de la página, oculta barras fijas y se cierra con Escape.
  const gameFill = exclusive && view === 'game';
  useEffect(() => {
    if (!pseudoFull && !gameFill) return undefined;
    const root = document.documentElement;
    root.classList.add('games-full');
    const onKey = (e) => { if (e.key === 'Escape') { autoFullRef.current = false; dismissedRef.current = true; setPseudoFull(false); } };
    window.addEventListener('keydown', onKey);
    return () => {
      root.classList.remove('games-full');
      window.removeEventListener('keydown', onKey);
    };
  }, [pseudoFull, gameFill]);

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
    };
  }, []);

  useEffect(() => { localStorage.setItem('click_challenge_settings', JSON.stringify(clickerSettings)); }, [clickerSettings]);
  useEffect(() => { localStorage.setItem('click_challenge_stats', JSON.stringify(clickerStats)); }, [clickerStats]);
  useEffect(() => { localStorage.setItem('click_challenge_leaderboard', JSON.stringify(clickerLeaderboard)); }, [clickerLeaderboard]);

  useEffect(() => {
    let interval;
    if (activeGame === 'clicker' && gamePhase === 'playing') {
      setClickerButtonText('¡CLICK!');
      interval = setInterval(() => {
        const randomPhrase = TAUNT_MESSAGES[Math.floor(Math.random() * TAUNT_MESSAGES.length)];
        setClickerButtonText(randomPhrase);
      }, 3500);
    } else {
      setClickerButtonText('¡CLICK!');
    }
    return () => clearInterval(interval);
  }, [activeGame, gamePhase]);

  useEffect(() => {
    let timer;
    if (activeGame === 'memory' && gamePhase === 'playing' && !isMemoryPaused) {
      timer = setInterval(() => {
        setMemStats(prev => ({ ...prev, time: prev.time + 1 }));
        setMemTimeLeft(t => Math.max(0, t - 1));
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [activeGame, gamePhase, isMemoryPaused]);

  // Memorama: se acabó el tiempo del nivel -> fin de la partida (ver restartFromBeginning).
  useEffect(() => {
    if (activeGame === 'memory' && gamePhase === 'playing' && !isMemoryPaused && !memLevelDone && memTimeLeft <= 0 && memoryCards.length > 0) {
      finishGameRef.current(scoreRef.current, false);
    }
  }, [memTimeLeft, activeGame, gamePhase, isMemoryPaused, memLevelDone, memoryCards.length]);

  // Memorama: tras completar un nivel, pasa solo al siguiente (o con el botón).
  useEffect(() => {
    if (!memLevelDone) return undefined;
    const t = setTimeout(() => advanceMemoryRef.current(), 3200);
    return () => clearTimeout(t);
  }, [memLevelDone]);

  // Tetris: el aviso de "subiste de nivel" se quita solo.
  useEffect(() => {
    if (!tetrisLevelUp) return undefined;
    const t = setTimeout(() => setTetrisLevelUp(null), 1700);
    return () => clearTimeout(t);
  }, [tetrisLevelUp]);

  const audioCtxRef = useRef(null);
  const getAudioContext = () => {
    if (!audioCtxRef.current) {
      audioCtxRef.current = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioCtxRef.current.state === 'suspended') {
      audioCtxRef.current.resume();
    }
    return audioCtxRef.current;
  };

  const playSoundEffect = (type) => {
    if (activeGame !== 'clicker' && isEffectsMuted) return;
    if (activeGame === 'clicker' && (!clickerSettings.sound || isEffectsMuted)) return;

    try {
      const ctx = getAudioContext();
      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();
      osc.connect(gainNode);
      gainNode.connect(ctx.destination);
      const now = ctx.currentTime;

      if (type === 'pop' || type === 'catch' || type === 'flip' || type === 'cut' || type === 'move') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(type === 'cut' ? 600 : type === 'move' ? 300 : 400, now);
        osc.frequency.exponentialRampToValueAtTime(type === 'cut' ? 200 : type === 'move' ? 150 : 800, now + 0.1);
        gainNode.gain.setValueAtTime(0.2, now);
        gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.1);
        osc.start();
        osc.stop(now + 0.1);
      } else if (type === 'coin' || type === 'rotate') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(type === 'rotate' ? 440 : 523.25, now);
        gainNode.gain.setValueAtTime(0.2, now);
        gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.15);
        osc.start(); osc.stop(now + 0.15);
      } else if (type === 'match' || type === 'clear') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(523.25, now);
        gainNode.gain.setValueAtTime(0.2, now);
        gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.3);
        osc.start(); osc.stop(now + 0.3);
      } else if (type === 'mismatch') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(150, now);
        osc.frequency.exponentialRampToValueAtTime(100, now + 0.2);
        gainNode.gain.setValueAtTime(0.2, now);
        gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.2);
        osc.start(); osc.stop(now + 0.2);
      } else if (type === 'explosion') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(100, now);
        osc.frequency.exponentialRampToValueAtTime(20, now + 0.6);
        gainNode.gain.setValueAtTime(0.6, now);
        gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.6);
        osc.start(); osc.stop(now + 0.6);
      } else if (type === 'heart') {
        [400, 600, 800].forEach((f, i) => {
          setTimeout(() => {
            if (ctx.state === 'running') {
              const o = ctx.createOscillator();
              const g = ctx.createGain();
              o.connect(g);
              g.connect(ctx.destination);
              o.type = 'sine';
              o.frequency.setValueAtTime(f, ctx.currentTime);
              g.gain.setValueAtTime(0.2, ctx.currentTime);
              g.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.15);
              o.start(); o.stop(ctx.currentTime + 0.15);
            }
          }, i * 80);
        });
      } else if (type === 'combo') {
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
          setTimeout(() => {
            if (ctx.state === 'running') {
              const o = ctx.createOscillator();
              const g = ctx.createGain();
              o.connect(g);
              g.connect(ctx.destination);
              o.type = 'triangle';
              o.frequency.setValueAtTime(f, ctx.currentTime);
              g.gain.setValueAtTime(0.2, ctx.currentTime);
              g.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.15);
              o.start(); o.stop(ctx.currentTime + 0.15);
            }
          }, i * 60);
        });
      } else if (type === 'win') {
        [440, 554.37, 659.25, 880].forEach((f, i) => {
          setTimeout(() => {
            if (ctx.state === 'running') {
              const o = ctx.createOscillator();
              const g = ctx.createGain();
              o.connect(g);
              g.connect(ctx.destination);
              o.type = 'square';
              o.frequency.setValueAtTime(f, ctx.currentTime);
              g.gain.setValueAtTime(0.2, ctx.currentTime);
              g.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.2);
              o.start();
              o.stop(ctx.currentTime + 0.2);
            }
          }, i * 100);
        });
      } else if (type === 'gameover') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(300, now);
        osc.frequency.exponentialRampToValueAtTime(80, now + 0.4);
        gainNode.gain.setValueAtTime(0.4, now);
        gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.4);
        osc.start();
        osc.stop(now + 0.4);
      }
      else if (type === 'click') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(800 + Math.random() * 200, now);
        osc.frequency.exponentialRampToValueAtTime(100, now + 0.1);
        gainNode.gain.setValueAtTime(0.15, now);
        gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.1);
        osc.start(now); osc.stop(now + 0.1);
      } else if (type === 'tick') {
        osc.type = 'square';
        osc.frequency.setValueAtTime(400, now);
        gainNode.gain.setValueAtTime(0.1, now);
        gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.05);
        osc.start(now); osc.stop(now + 0.05);
      } else if (type === 'beep') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(600, now);
        gainNode.gain.setValueAtTime(0.3, now);
        gainNode.gain.linearRampToValueAtTime(0.01, now + 0.2);
        osc.start(now); osc.stop(now + 0.2);
      } else if (type === 'go') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(800, now);
        osc.frequency.linearRampToValueAtTime(1200, now + 0.3);
        gainNode.gain.setValueAtTime(0.4, now);
        gainNode.gain.linearRampToValueAtTime(0.01, now + 0.4);
        osc.start(now); osc.stop(now + 0.4);
      } else if (type === 'over') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(300, now);
        osc.frequency.exponentialRampToValueAtTime(50, now + 1);
        gainNode.gain.setValueAtTime(0.3, now);
        gainNode.gain.linearRampToValueAtTime(0.01, now + 1);
        osc.start(now); osc.stop(now + 1);
      } else if (type === 'record') {
        [400, 500, 600, 800].forEach((freq, i) => {
          setTimeout(() => {
            if (ctx.state === 'running') {
              const o = ctx.createOscillator(); const g = ctx.createGain();
              o.connect(g); g.connect(ctx.destination);
              o.type = 'sine'; o.frequency.value = freq;
              g.gain.setValueAtTime(0.2, ctx.currentTime);
              g.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.3);
              o.start(); o.stop(ctx.currentTime + 0.3);
            }
          }, i * 150);
        });
      }
    } catch (e) {}
  };

  const handleShareScore = (gameTitle, finalScore) => {
    let detailText = '';
    if (activeGame === 'ninja') {
      detailText = ` (${ninjaStatsRef.current.fruitsCut} frutas cortadas)`;
    } else if (activeGame === 'memory') {
      detailText = ` (Tiempo: ${formatTime(memStats.time)}, Movimientos: ${memStats.moves})`;
    } else if (activeGame === 'clicker') {
      const avg = (finalScore / 60).toFixed(2);
      const medal = getClickerMedal(finalScore);
      detailText = ` (${avg} CPS) - Medalla: ${medal.name} ${medal.icon}`;
    } else if (activeGame === 'tetris') {
      detailText = ` (Líneas: ${tetrisLines}, Nivel: ${tetrisLevel})`;
    }

    // Menú con logos de redes; el enlace lleva a la zona de juegos con el reto (juego + puntaje a superar).
    setShareData({
      type: 'game',
      item: {},
      extra: { id: activeGame, score: finalScore, gameTitle, detail: detailText, alias: accountRef.current && accountRef.current.alias ? accountRef.current.alias : '' },
      heading: 'Compartir mi puntaje',
    });
  };

  const handleFinishGame = (finalScore, won = false) => {
    if (gameIntervalRef.current) clearInterval(gameIntervalRef.current);
    if (ninjaGameLoopRef.current) cancelAnimationFrame(ninjaGameLoopRef.current);
    if (ninjaTimerRef.current) clearInterval(ninjaTimerRef.current);
    if (clickerGameLoopRef.current) cancelAnimationFrame(clickerGameLoopRef.current);
    
    const validScore = finalScore !== undefined ? finalScore : scoreRef.current;
    updateScore(validScore);
    setIsWon(won);
    
    const currentHighScore = highScores[activeGame] || 0;
    if (validScore > currentHighScore) {
      setHighScores(prev => ({ ...prev, [activeGame]: validScore }));
    }
    bumpRecord(activeGame, validScore);

    const earnedXp = Math.floor(validScore / 3); 
    let newXp = playerXP + earnedXp;
    let newLevel = playerLevel;
    let newTarget = nextXpTarget;
    let newCoins = playerCoins + Math.floor(validScore / 10);

    while (newXp >= newTarget) {
      newXp -= newTarget;
      newLevel += 1;
      newTarget += 1000;
    }

    setPlayerXP(newXp);
    setPlayerLevel(newLevel);
    setNextXpTarget(newTarget);
    setPlayerCoins(newCoins);

    setGamePhase('gameover');
    if (won) playSoundEffect('win'); else playSoundEffect('gameover');
  };

  const handleSelectGame = (gameKey) => {
    if (gameIntervalRef.current) clearInterval(gameIntervalRef.current);
    if (ninjaGameLoopRef.current) cancelAnimationFrame(ninjaGameLoopRef.current);
    if (ninjaTimerRef.current) clearInterval(ninjaTimerRef.current);
    if (clickerGameLoopRef.current) cancelAnimationFrame(clickerGameLoopRef.current);
    
    setActiveGame(gameKey);
    setGamePhase('menu'); 
    updateScore(0);
    setIsWon(false);
  };

  const openGameFromHub = (gameKey) => {
    handleSelectGame(gameKey);
    setShowRank(false);
    setLoadingTarget(gameKey);
    setView('loading');
  };

  const backToHub = () => {
    handleSelectGame(activeGame);
    try {
      if (document.fullscreenElement || document.webkitFullscreenElement) {
        const exit = document.exitFullscreen || document.webkitExitFullscreen;
        if (exit) exit.call(document);
      }
    } catch (e) { /* sin fullscreen */ }
    setPseudoFull(false);
    setShowRank(false);
    setLoadingTarget(null);
    setView('hub');
  };

  const startGameFlow = () => { 
    setGamePhase('rules'); 
  };
  
  const startPlaying = () => {
    setGamePhase('playing');
    updateScore(0);
    setIs2048Paused(false);
    setIsTetrisPaused(false);
    setIsMemoryPaused(false);
    
    if (activeGame === '2048') init2048();
    if (activeGame === 'tetris') initTetris();
    if (activeGame === 'memory') initMemory(1);
    if (activeGame === 'ninja') initNinja();
    if (activeGame === 'clicker') startClickerCountdown();
  };

  useEffect(() => {
    return () => { 
      if (gameIntervalRef.current) clearInterval(gameIntervalRef.current); 
      if (ninjaGameLoopRef.current) cancelAnimationFrame(ninjaGameLoopRef.current);
      if (ninjaTimerRef.current) clearInterval(ninjaTimerRef.current);
      if (clickerGameLoopRef.current) cancelAnimationFrame(clickerGameLoopRef.current);
    };
  }, []);

  const init2048 = () => {
    let newGrid = Array(4).fill(0).map(() => Array(4).fill(0));
    newGrid = addRandom2048Tile(newGrid);
    newGrid = addRandom2048Tile(newGrid);
    setGrid2048(newGrid);
    setHistory2048([]);
    updateScore(0);
  };

  const addRandom2048Tile = (grid) => {
    const empty = [];
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        if (grid[r][c] === 0) empty.push({ r, c });
      }
    }
    if (empty.length === 0) return grid;
    const { r, c } = empty[Math.floor(Math.random() * empty.length)];
    const copy = grid.map(row => [...row]);
    copy[r][c] = Math.random() < 0.9 ? 2 : 4;
    return copy;
  };

  const move2048 = useCallback((dir) => {
    if (gamePhase !== 'playing' || is2048Paused) return;
    let currentScore = scoreRef.current;
    let moved = false;
    const oldGrid = grid2048.map(row => [...row]);

    const slideRow = (row) => {
      let arr = row.filter(v => v !== 0);
      for (let i = 0; i < arr.length - 1; i++) {
        if (arr[i] === arr[i + 1]) {
          arr[i] *= 2;
          currentScore += arr[i];
          arr[i + 1] = 0;
          playSoundEffect('pop');
        }
      }
      arr = arr.filter(v => v !== 0);
      while (arr.length < 4) arr.push(0);
      return arr;
    };

    let newGrid = grid2048.map(row => [...row]);

    if (dir === 'left' || dir === 'right') {
      for (let r = 0; r < 4; r++) {
        let row = [...newGrid[r]];
        if (dir === 'right') row.reverse();
        let sl = slideRow(row);
        if (dir === 'right') sl.reverse();
        if (sl.toString() !== newGrid[r].toString()) moved = true;
        newGrid[r] = sl;
      }
    } else {
      for (let c = 0; c < 4; c++) {
        let col = [newGrid[0][c], newGrid[1][c], newGrid[2][c], newGrid[3][c]];
        if (dir === 'down') col.reverse();
        let sl = slideRow(col);
        if (dir === 'down') sl.reverse();
        for (let r = 0; r < 4; r++) {
          if (newGrid[r][c] !== sl[r]) moved = true;
          newGrid[r][c] = sl[r];
        }
      }
    }

    if (moved) {
      setHistory2048(prev => [...prev, { grid: oldGrid, score: scoreRef.current }]);
      let finalGrid = addRandom2048Tile(newGrid);
      setGrid2048(finalGrid);
      updateScore(currentScore);

      if (finalGrid.some(row => row.includes(2048))) setIsWon(true);
      if (is2048GameOver(finalGrid)) handleFinishGame(currentScore, false);
    }
  }, [grid2048, gamePhase, is2048Paused]);

  const is2048GameOver = (grid) => {
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        if (grid[r][c] === 0) return false;
        if (r < 3 && grid[r][c] === grid[r + 1][c]) return false;
        if (c < 3 && grid[r][c] === grid[r][c + 1]) return false;
      }
    }
    return true;
  };

  const undo2048 = () => {
    if (history2048.length === 0 || is2048Paused) return;
    const lastState = history2048[history2048.length - 1];
    setGrid2048(lastState.grid);
    updateScore(lastState.score);
    setHistory2048(prev => prev.slice(0, -1));
  };

  // ---------------- TETRIS ------------------------------------------------
  const getNextTetrisPiece = () => {
    if (tetrisBagRef.current.length === 0) {
      tetrisBagRef.current = Object.keys(TETRIS_SHAPES).sort(() => Math.random() - 0.5);
    }
    const type = tetrisBagRef.current.pop();
    return { type, ...TETRIS_SHAPES[type] };
  };

  const initTetris = () => {
    tetrisBagRef.current = [];
    const emptyGrid = Array(TETRIS_ROWS + TETRIS_HIDDEN_ROWS).fill(0).map(() => Array(TETRIS_COLS).fill(null));
    setTetrisGrid(emptyGrid);
    
    const queue = [];
    for (let i = 0; i < 6; i++) {
      queue.push(getNextTetrisPiece());
    }
    const current = queue.shift();
    const placedCurrent = {
      ...current,
      x: Math.floor((TETRIS_COLS - current.shape[0].length) / 2),
      y: 0
    };

    setTetrisQueue(queue);
    setTetrisCurrent(placedCurrent);
    setTetrisLevel(1);
    setTetrisLevelUp(null);
    setTetrisLines(0);
    setTetrisCombo(0);
    updateScore(0);
    setIsTetrisPaused(false);
    setIsFastDropping(false);
  };

  const checkTetrisCollision = (piece, board, offsetX, offsetY) => {
    for (let r = 0; r < piece.shape.length; r++) {
      for (let c = 0; c < piece.shape[r].length; c++) {
        if (piece.shape[r][c]) {
          let newX = piece.x + c + offsetX;
          let newY = piece.y + r + offsetY;
          if (newX < 0 || newX >= TETRIS_COLS || newY >= TETRIS_ROWS + TETRIS_HIDDEN_ROWS) return true;
          if (newY >= 0 && board[newY][newX] !== null) return true;
        }
      }
    }
    return false;
  };

  const rotateTetrisPiece = (piece) => {
    const rotatedShape = piece.shape[0].map((_, index) => piece.shape.map(row => row[index]).reverse());
    const newPiece = { ...piece, shape: rotatedShape };
    
    let kicks = [0, 1, -1, 2, -2];
    for (let k of kicks) {
      if (!checkTetrisCollision(newPiece, tetrisGrid, k, 0)) {
        return { ...newPiece, x: newPiece.x + k };
      }
    }
    return piece;
  };

  const getTetrisGhostY = () => {
    if (!tetrisCurrent) return 0;
    let gy = tetrisCurrent.y;
    while (!checkTetrisCollision(tetrisCurrent, tetrisGrid, 0, (gy - tetrisCurrent.y) + 1)) {
      gy++;
    }
    return gy;
  };

  const lockTetrisPiece = () => {
    if (!tetrisCurrent) return;
    const newGrid = tetrisGrid.map(row => [...row]);
    let gameOver = false;

    for (let r = 0; r < tetrisCurrent.shape.length; r++) {
      for (let c = 0; c < tetrisCurrent.shape[r].length; c++) {
        if (tetrisCurrent.shape[r][c]) {
          let boardY = tetrisCurrent.y + r;
          let boardX = tetrisCurrent.x + c;
          if (boardY < TETRIS_HIDDEN_ROWS) {
            gameOver = true;
          } else {
            newGrid[boardY][boardX] = tetrisCurrent.color;
          }
        }
      }
    }

    if (gameOver) {
      handleFinishGame(scoreRef.current, false);
      return;
    }

    let linesCleared = 0;
    const clearedRows = [];
    newGrid.forEach((row, rIdx) => { if (rIdx >= TETRIS_HIDDEN_ROWS && row.every((cell) => cell !== null)) clearedRows.push({ r: rIdx - TETRIS_HIDDEN_ROWS, cells: [...row] }); });
    let filteredGrid = newGrid.filter((row, rIdx) => {
      const isFull = row.every(cell => cell !== null);
      if (isFull && rIdx >= TETRIS_HIDDEN_ROWS) linesCleared++;
      return !isFull || rIdx < TETRIS_HIDDEN_ROWS;
    });

    while (filteredGrid.length < TETRIS_ROWS + TETRIS_HIDDEN_ROWS) {
      filteredGrid.unshift(Array(TETRIS_COLS).fill(null));
    }

    let addedScore = 0;
    let newCombo = tetrisCombo;
    if (linesCleared > 0) {
      playSoundEffect('clear');
      const basePoints = [0, 100, 300, 500, 800][linesCleared] || 800;
      newCombo += 1;
      addedScore = basePoints * tetrisLevel * Math.max(1, newCombo);
    } else {
      newCombo = 0;
    }

    if (linesCleared > 0) {
      setTetrisClearFx({ id: Date.now(), n: linesCleared, combo: newCombo, rows: clearedRows });
    } else {
      const lockSet = [];
      for (let rr = 0; rr < tetrisCurrent.shape.length; rr++) for (let cc = 0; cc < tetrisCurrent.shape[rr].length; cc++) {
        if (tetrisCurrent.shape[rr][cc]) lockSet.push(`${tetrisCurrent.y + rr - TETRIS_HIDDEN_ROWS}-${tetrisCurrent.x + cc}`);
      }
      setTetrisLockFx({ id: Date.now(), set: lockSet });
    }
    const newLines = tetrisLines + linesCleared;
    const newLevel = Math.floor(newLines / 10) + 1;
    if (newLevel > tetrisLevel) { playSoundEffect('win'); setTetrisLevelUp({ id: Date.now(), level: newLevel }); }

    const nextQueue = [...tetrisQueue];
    const nextPiece = nextQueue.shift();
    nextQueue.push(getNextTetrisPiece());

    const placedNext = {
      ...nextPiece,
      x: Math.floor((TETRIS_COLS - nextPiece.shape[0].length) / 2),
      y: 0
    };

    if (checkTetrisCollision(placedNext, filteredGrid, 0, 0)) {
      setTetrisGrid(filteredGrid);
      updateScore(scoreRef.current + addedScore);
      handleFinishGame(scoreRef.current + addedScore, false);
      return;
    }

    setTetrisGrid(filteredGrid);
    setTetrisCurrent(placedNext);
    setTetrisQueue(nextQueue);
    setTetrisLines(newLines);
    setTetrisLevel(newLevel);
    setTetrisCombo(newCombo);
    updateScore(scoreRef.current + addedScore);
    playSoundEffect('lock');
  };

  const moveTetrisDown = () => {
    if (!tetrisCurrent || isTetrisPaused || gamePhase !== 'playing') return;
    if (!checkTetrisCollision(tetrisCurrent, tetrisGrid, 0, 1)) {
      setTetrisCurrent(prev => ({ ...prev, y: prev.y + 1 }));
    } else {
      lockTetrisPiece();
    }
  };

  const softDropTetris = () => {
    if (!tetrisCurrent || isTetrisPaused || gamePhase !== 'playing') return;
    if (!checkTetrisCollision(tetrisCurrent, tetrisGrid, 0, 1)) {
      setTetrisCurrent(prev => ({ ...prev, y: prev.y + 1 }));
      updateScore(scoreRef.current + 1);
    } else {
      lockTetrisPiece();
    }
  };

  const getTetrisSpeedMs = (lvl) => {
    if (lvl === 1) return 800;
    if (lvl === 2) return 720;
    if (lvl === 3) return 630;
    if (lvl === 4) return 550;
    if (lvl === 5) return 470;
    if (lvl === 6) return 380;
    if (lvl === 7) return 300;
    if (lvl === 8) return 220;
    if (lvl === 9) return 160;
    return Math.max(60, 160 - (lvl - 9) * 15);
  };

  useEffect(() => {
    if (activeGame !== 'tetris' || gamePhase !== 'playing' || isTetrisPaused) return;
    const baseSpeed = getTetrisSpeedMs(tetrisLevel);
    const activeSpeed = isFastDropping ? baseSpeed / 5 : baseSpeed;
    
    const interval = setInterval(() => {
      if (isFastDropping) {
        softDropTetris();
      } else {
        moveTetrisDown();
      }
    }, activeSpeed);
    
    gameIntervalRef.current = interval;
    return () => clearInterval(interval);
  }, [activeGame, gamePhase, tetrisCurrent, tetrisGrid, tetrisLevel, isTetrisPaused, isFastDropping]);

  const initMemory = (level = 1, keepScore = false) => {
    const config = getMemoryLevelConfig(level);
    const shuffledAssets = [...MEMORY_THEMES[config.theme]].sort(() => Math.random() - 0.5);
    const selected = shuffledAssets.slice(0, config.pairs).map((it) => it.id);
    const deck = [...selected, ...selected]
      .sort(() => Math.random() - 0.5)
      .map((item, i) => ({
        id: i, content: item, flipped: false, matched: false, errorAnim: false, isHint: false
      }));
    setMemLevel(config.level);
    memLevelRef.current = config.level;
    setMemTimeLeft(config.seconds);
    memTimeLeftRef.current = config.seconds;
    memStreakRef.current = 0;
    setMemStreak(0);
    setMemLevelDone(null);
    setMemoryCards(deck);
    setMemoryFlipped([]);
    setMemoryMatched([]);
    setMemStats({ moves: 0, errors: 0, hints: 3, time: 0 });
    if (!keepScore) updateScore(0);
    setIsMemoryPaused(false);
    setIsWon(false);
    setGamePhase('playing');
  };

  // Pasa al siguiente nivel conservando los puntos acumulados.
  const advanceMemory = () => {
    const done = memLevelDoneRef.current;
    if (!done) return;
    memLevelDoneRef.current = null;
    initMemory(done.level + 1, true);
  };

  const checkWinCondition = (matchedCount, totalCards, currentScore) => {
    if (matchedCount === totalCards) {
      // Nivel completado: pausa el reloj, calcula estrellas y bonos, y muestra el cambio de nivel.
      setIsMemoryPaused(true);
      const config = getMemoryLevelConfig(memLevelRef.current);
      let stars = 1;
      const maxMoves = config.pairs * 2.5;
      if (memStats.errors <= 2 && memStats.moves <= maxMoves) stars = 3;
      else if (memStats.errors <= 6) stars = 2;
      setMemoryStars(stars);
      const timeBonus = Math.max(0, memTimeLeftRef.current) * 5;
      const bonus = stars * 100 + timeBonus;
      const finalScore = currentScore + bonus;
      updateScore(finalScore);
      playSoundEffect('win');
      setMemLevelDone({ level: config.level, stars, bonus, timeBonus });
    }
  };

  const handleFlipCard = (idx) => {
    if (isMemoryPaused || memoryFlipped.length >= 2 || memoryCards[idx].flipped || memoryCards[idx].matched || memoryCards[idx].isHint) return;
    playSoundEffect('flip');
    const newCards = [...memoryCards];
    newCards[idx].flipped = true;
    setMemoryCards(newCards);
    const newFlipped = [...memoryFlipped, idx];
    setMemoryFlipped(newFlipped);

    if (newFlipped.length === 2) {
      setMemStats(s => ({ ...s, moves: s.moves + 1 }));
      const [idx1, idx2] = newFlipped;
      if (newCards[idx1].content === newCards[idx2].content) {
        const streak = memStreakRef.current + 1;
        memStreakRef.current = streak;
        setMemStreak(streak);
        const streakBonus = Math.min(streak - 1, 5) * 25; // racha: +25 por acierto seguido (máx. +125)
        const nextScore = scoreRef.current + 50 + Math.max(0, 100 - memStats.time) + streakBonus;
        updateScore(nextScore);
        setTimeout(() => {
          playSoundEffect('match');
          setMemoryMatched(prev => {
            const newMatched = [...prev, idx1, idx2];
            checkWinCondition(newMatched.length, memoryCards.length, scoreRef.current);
            return newMatched;
          });
          setMemoryFlipped([]);
        }, 400);
      } else {
        updateScore(Math.max(0, scoreRef.current - 10));
        memStreakRef.current = 0;
        setMemStreak(0);
        setTimeout(() => {
            const errorCards = [...memoryCards];
            errorCards[idx1].errorAnim = true;
            errorCards[idx2].errorAnim = true;
            setMemoryCards(errorCards);
        }, 300);
        setTimeout(() => {
          playSoundEffect('mismatch');
          const resetCards = [...memoryCards];
          resetCards[idx1].flipped = false;
          resetCards[idx2].flipped = false;
          resetCards[idx1].errorAnim = false;
          resetCards[idx2].errorAnim = false;
          setMemoryCards(resetCards);
          setMemoryFlipped([]);
          setMemStats(s => ({ ...s, errors: s.errors + 1 }));
        }, 700);
      }
    }
  };

  const useMemoryHint = () => {
    if (memStats.hints <= 0 || isMemoryPaused || memoryFlipped.length > 0) return;
    const unmatched = memoryCards.filter(c => !c.matched);
    if (unmatched.length === 0) return;
    const targetContent = unmatched[0].content;
    const pair = memoryCards.filter(c => c.content === targetContent);
    const newCards = [...memoryCards];
    newCards[pair[0].id].isHint = true;
    newCards[pair[1].id].isHint = true;
    setMemoryCards(newCards);
    setMemStats(s => ({ ...s, hints: s.hints - 1 }));
    updateScore(Math.max(0, scoreRef.current - 20));
    setTimeout(() => {
        const resetCards = [...memoryCards];
        resetCards[pair[0].id].isHint = false;
        resetCards[pair[1].id].isHint = false;
        setMemoryCards(resetCards);
    }, 2000);
  };
  
  const formatTime = (seconds) => {
    const m = Math.floor(seconds / 60).toString().padStart(2, '0');
    const s = (seconds % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  // ---------------- NINJA CUT -------------------------------------------
  const initNinja = () => {
    ninjaLivesRef.current = 3;
    setNinjaLives(3);
    const initialTime = ninjaMode === 'arcade' ? 60 : 0;
    setNinjaTimeLeft(initialTime);
    updateScore(0);
    ninjaObjectsRef.current = [];
    ninjaParticlesRef.current = [];
    sliceTrailRef.current = [];
    setNinjaPausedState(false);
    ninjaStatsRef.current = { fruitsCut: 0, gameTime: 0, lastHeartCutCount: 0 };

    if (ninjaGameLoopRef.current) cancelAnimationFrame(ninjaGameLoopRef.current);
    if (ninjaTimerRef.current) clearInterval(ninjaTimerRef.current);

    ninjaTimerRef.current = setInterval(() => {
      if (!isNinjaPausedRef.current) {
        ninjaStatsRef.current.gameTime += 1;
        if (ninjaMode === 'arcade') {
          setNinjaTimeLeft(prev => {
            if (prev <= 1) {
              clearInterval(ninjaTimerRef.current);
              handleFinishGame(scoreRef.current, true);
              return 0;
            }
            return prev - 1;
          });
        }
      }
    }, 1000);
    
    let lastSpawnTime = 0;

    const gameLoop = (timestamp) => {
      if (isNinjaPausedRef.current) {
        lastSpawnTime = timestamp;
        ninjaGameLoopRef.current = requestAnimationFrame(gameLoop);
        return;
      }

      const canvas = canvasRef.current;
      if (!canvas) {
        ninjaGameLoopRef.current = requestAnimationFrame(gameLoop);
        return;
      }

      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      
      if (canvas.width !== Math.floor(rect.width * dpr) || canvas.height !== Math.floor(rect.height * dpr)) {
        canvas.width = Math.floor(rect.width * dpr);
        canvas.height = Math.floor(rect.height * dpr);
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      
      ctx.save();
      ctx.scale(dpr, dpr);
      const width = rect.width;
      const height = rect.height;

      ctx.clearRect(0, 0, width, height);
      drawNinjaBackground(ctx, width, height);

      const gTime = ninjaStatsRef.current.gameTime;
      const stage = getNinjaStageConfig(gTime);
      const spawnInterval = stage.interval * 1000;

      if (timestamp - lastSpawnTime > spawnInterval) {
        lastSpawnTime = timestamp;
        spawnNinjaWave(width, height, stage);
      }

      const cutTotal = ninjaStatsRef.current.fruitsCut;
      if (cutTotal > 0 && cutTotal % 50 === 0 && cutTotal !== ninjaStatsRef.current.lastHeartCutCount) {
        ninjaStatsRef.current.lastHeartCutCount = cutTotal;
        ninjaObjectsRef.current.push({
          type: 'heart',
          emoji: '❤️',
          x: width * 0.15 + Math.random() * (width * 0.7),
          y: height + 60,
          vx: Math.random() * 150 - 75,
          vy: -(Math.random() * 150 + height * 1.3),
          rotation: 0,
          vRot: Math.random() * 60 - 30,
          isHalf: false
        });
      }

      const dt = 1 / 60;
      const gravity = height * 1.8; 

      let currentObjects = [...ninjaObjectsRef.current];

      for (let i = currentObjects.length - 1; i >= 0; i--) {
        let obj = currentObjects[i];

        if (!obj.isHalf) {
          obj.x += obj.vx * dt;
          obj.y += obj.vy * dt;
          obj.vy += gravity * dt; 
          obj.rotation += obj.vRot * dt;
        } else {
          obj.x += obj.vx * dt;
          obj.y += obj.vy * dt;
          obj.vy += gravity * 1.3 * dt;
          obj.rotation += obj.vRot * dt;
          obj.alpha -= 0.02;
        }

        ctx.save();
        ctx.translate(obj.x, obj.y);
        ctx.rotate(obj.rotation);
        ctx.globalAlpha = obj.alpha !== undefined ? obj.alpha : 1;
        
        const scaleFactor = Math.min(1, width / 840);
        ctx.scale(scaleFactor, scaleFactor);

        if (obj.type === 'bomb') {
          ctx.beginPath();
          ctx.arc(0, 0, 32, 0, Math.PI * 2);
          ctx.fillStyle = '#18181b';
          ctx.fill();
          ctx.lineWidth = 4;
          ctx.strokeStyle = '#ef4444';
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(0, -32);
          ctx.lineTo(12, -45);
          ctx.strokeStyle = '#f59e0b';
          ctx.lineWidth = 3;
          ctx.stroke();
          ctx.font = '28px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('💣', 0, 0);
        } else if (obj.type === 'heart') {
          ctx.font = '48px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('❤️', 0, 0);
        } else {
          ctx.shadowColor = 'rgba(0,0,0,0.6)';
          ctx.shadowBlur = 12;
          ctx.font = '56px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(obj.emoji, 0, 0);
        }
        ctx.restore();

        if (!obj.countedMiss && !obj.isHalf && obj.type === 'fruit' && ninjaMode !== 'zen' && obj.y > height && obj.vy > 0) {
          obj.countedMiss = true;
          ninjaLivesRef.current = Math.max(0, ninjaLivesRef.current - 1);
          setNinjaLives(ninjaLivesRef.current);
          if (ninjaLivesRef.current <= 0) {
            ctx.restore(); 
            handleFinishGame(scoreRef.current, false);
            return;
          }
        }

        if (obj.y > height + 120) {
          currentObjects.splice(i, 1);
        }
      }
      ninjaObjectsRef.current = currentObjects;

      let currentParticles = [...ninjaParticlesRef.current];
      for (let p = currentParticles.length - 1; p >= 0; p--) {
        let pt = currentParticles[p];
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vy += gravity * dt;
        pt.alpha -= 0.03;

        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.alpha);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        if (pt.alpha <= 0) currentParticles.splice(p, 1);
      }
      ninjaParticlesRef.current = currentParticles;

      let trail = sliceTrailRef.current;
      if (trail.length > 1) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(trail[0].x, trail[0].y);
        for (let t = 1; t < trail.length; t++) {
          ctx.lineTo(trail[t].x, trail[t].y);
        }

        if (ninjaKatana === 'Láser') {
          ctx.lineWidth = 8;
          ctx.strokeStyle = '#06b6d4';
          ctx.shadowColor = '#22d3ee';
          ctx.shadowBlur = 25;
        } else if (ninjaKatana === 'Fuego') {
          ctx.lineWidth = 12;
          ctx.strokeStyle = '#f97316';
          ctx.shadowColor = '#ef4444';
          ctx.shadowBlur = 30;
        } else if (ninjaKatana === 'Rayos') {
          ctx.lineWidth = 7;
          ctx.strokeStyle = '#facc15';
          ctx.shadowColor = '#fde047';
          ctx.shadowBlur = 25;
        } else {
          ctx.lineWidth = 6;
          ctx.strokeStyle = '#f43f5e';
          ctx.shadowColor = '#fb7185';
          ctx.shadowBlur = 18;
        }
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.stroke();
        // Núcleo claro de la estela (efecto de filo)
        ctx.shadowBlur = 0;
        ctx.strokeStyle = 'rgba(255,255,255,0.85)';
        ctx.lineWidth = Math.max(2, ctx.lineWidth * 0.3);
        ctx.stroke();
        ctx.restore();

        if (!isMouseDownRef.current && trail.length > 0) {
          trail.shift();
        }
      }
      ctx.restore(); 

      ninjaGameLoopRef.current = requestAnimationFrame(gameLoop);
    };

    ninjaGameLoopRef.current = requestAnimationFrame(gameLoop);
  };

  const getNinjaStageConfig = (gTime) => {
    if (gTime < 30) return { minFruits: 1, maxFruits: 1, interval: 2.2, speed: 1.5, bombChance: 0 };
    if (gTime < 60) return { minFruits: 1, maxFruits: 2, interval: 1.8, speed: 1.6, bombChance: 3 };
    if (gTime < 120) return { minFruits: 1, maxFruits: 2, interval: 1.4, speed: 1.7, bombChance: 6 };
    if (gTime < 180) return { minFruits: 2, maxFruits: 3, interval: 1.2, speed: 1.8, bombChance: 8 };
    if (gTime < 300) return { minFruits: 2, maxFruits: 3, interval: 1.0, speed: 1.9, bombChance: 10 };
    return { minFruits: 2, maxFruits: 4, interval: 0.9, speed: 2.0, bombChance: 12 };
  };

  const drawNinjaBackground = (ctx, width, height) => {
    let grad = ctx.createLinearGradient(0, 0, width, height);
    if (ninjaTheme === 'Bosque') {
      grad.addColorStop(0, '#022c22'); grad.addColorStop(0.5, '#064e3b'); grad.addColorStop(1, '#022c22');
    } else if (ninjaTheme === 'Atardecer') {
      grad.addColorStop(0, '#431407'); grad.addColorStop(0.5, '#7c2d12'); grad.addColorStop(1, '#9a3412');
    } else if (ninjaTheme === 'Noche') {
      grad.addColorStop(0, '#09090b'); grad.addColorStop(0.5, '#1e1b4b'); grad.addColorStop(1, '#312e81');
    } else {
      grad.addColorStop(0, '#3f1a0d'); grad.addColorStop(0.5, '#2a1208'); grad.addColorStop(1, '#180a04');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    // Viñeta suave: centra la vista y descansa los bordes.
    const vg = ctx.createRadialGradient(width / 2, height * 0.45, Math.min(width, height) * 0.25, width / 2, height / 2, Math.max(width, height) * 0.75);
    vg.addColorStop(0, 'rgba(255,255,255,0.04)');
    vg.addColorStop(1, 'rgba(0,0,0,0.38)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, width, height);
  };

  const spawnNinjaWave = (width, height, stage) => {
    const fruitCount = Math.floor(Math.random() * (stage.maxFruits - stage.minFruits + 1)) + stage.minFruits;
    const gravity = height * 1.8; 

    for (let f = 0; f < fruitCount; f++) {
      const isBomb = ninjaMode !== 'zen' && Math.random() * 100 < stage.bombChance;
      const minX = width * 0.15;
      const maxX = width * 0.85;
      const startX = minX + Math.random() * (maxX - minX);
      const startY = height + 60; 
      const vx = Math.random() * (width * 0.4) - (width * 0.2); 
      
      const targetPeak = height * (0.15 + Math.random() * 0.10);
      const dy = startY - targetPeak;
      const vy = -Math.sqrt(2 * gravity * dy);

      const rotationDegPerSec = Math.random() * 150 - 75;
      const vRot = (rotationDegPerSec * Math.PI) / 180;

      if (isBomb) {
        ninjaObjectsRef.current.push({ type: 'bomb', x: startX, y: startY, vx, vy, rotation: Math.random() * Math.PI, vRot, isHalf: false });
      } else {
        const fruitTemplate = FRUIT_TYPES[Math.floor(Math.random() * FRUIT_TYPES.length)];
        ninjaObjectsRef.current.push({ type: 'fruit', emoji: fruitTemplate.emoji, color: fruitTemplate.color, points: fruitTemplate.points, x: startX, y: startY, vx, vy, rotation: Math.random() * Math.PI, vRot, isHalf: false });
      }
    }
  };

  const getCanvasCoordinates = (e) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    
    return { 
      x: (clientX - rect.left), 
      y: (clientY - rect.top) 
    };
  };

  const handleNinjaPointerDown = (e) => {
    if (isNinjaPausedRef.current) return;
    isMouseDownRef.current = true;
    const { x, y } = getCanvasCoordinates(e);
    lastMousePosRef.current = { x, y };
    sliceTrailRef.current = [{ x, y }];
  };

  const handleNinjaPointerMove = (e) => {
    if (!isMouseDownRef.current || isNinjaPausedRef.current) return;
    const { x: currentX, y: currentY } = getCanvasCoordinates(e);
    sliceTrailRef.current.push({ x: currentX, y: currentY });
    if (sliceTrailRef.current.length > 14) sliceTrailRef.current.shift();
    checkNinjaSlices(currentX, currentY);
  };

  const handleNinjaPointerUp = () => { isMouseDownRef.current = false; };

  const checkNinjaSlices = (x, y) => {
    let objects = ninjaObjectsRef.current;
    let cutCount = 0;
    const canvas = canvasRef.current;
    const width = canvas ? canvas.getBoundingClientRect().width : 840;
    const scaleFactor = Math.min(1, width / 840);
    const hitRadius = 55 * scaleFactor;

    for (let i = objects.length - 1; i >= 0; i--) {
      let obj = objects[i];
      if (obj.isHalf) continue;

      const dist = Math.hypot(obj.x - x, obj.y - y);
      if (dist < hitRadius) {
        if (obj.type === 'bomb') {
          playSoundEffect('explosion');
          setScreenRed(true);
          setTimeout(() => setScreenRed(false), 500);
          objects.splice(i, 1);
          ninjaLivesRef.current = Math.max(0, ninjaLivesRef.current - 1);
          setNinjaLives(ninjaLivesRef.current);
          if (ninjaLivesRef.current <= 0) {
            handleFinishGame(scoreRef.current, false);
            return;
          }
        } else if (obj.type === 'heart') {
          playSoundEffect('heart');
          objects.splice(i, 1);
          ninjaLivesRef.current = Math.min(3, ninjaLivesRef.current + 1);
          setNinjaLives(ninjaLivesRef.current);
        } else {
          playSoundEffect('cut');
          cutCount++;
          ninjaStatsRef.current.fruitsCut++;
          for (let p = 0; p < 15; p++) {
            ninjaParticlesRef.current.push({ x: obj.x, y: obj.y, vx: Math.random() * 250 - 125, vy: Math.random() * 250 - 125, radius: Math.random() * 6 + 3, color: obj.color, alpha: 1 });
          }
          objects.splice(i, 1);
          objects.push({ ...obj, isHalf: true, vx: -140 - Math.random() * 80, vy: -120 - Math.random() * 60, vRot: -8, alpha: 1 });
          objects.push({ ...obj, isHalf: true, vx: 140 + Math.random() * 80, vy: -120 - Math.random() * 60, vRot: 8, alpha: 1 });
        }
      }
    }

    if (cutCount > 0) {
      const addedPoints = cutCount * 10 * (cutCount > 1 ? cutCount * 1.5 : 1);
      const nextScore = scoreRef.current + addedPoints;
      updateScore(nextScore);
      if (cutCount >= 2) {
        playSoundEffect('combo');
        setComboPopup(`COMBO x${cutCount}!`);
        setTimeout(() => setComboPopup(null), 1000);
      }
    }
  };

  // ---------------- CLICKER CHALLENGE -------------------------------------------
  const toggleClickerMusic = () => {
    const nextState = !clickerSettings.music;
    setClickerSettings(prev => ({ ...prev, music: nextState }));
    if (nextState) {
      try {
        const ctx = getAudioContext();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain); gain.connect(ctx.destination);
        osc.type = 'sine'; osc.frequency.value = 150;
        gain.gain.value = 0.05;
        osc.start(); activeMusicRef.current = { osc, gain };
      } catch (e) {}
    } else {
      if (activeMusicRef.current) {
        activeMusicRef.current.osc.stop(); activeMusicRef.current = null;
      }
    }
  };

  const startClickerCountdown = () => {
    setGamePhase('clicker-countdown');
    setClickerCountdown(3);
    playSoundEffect('beep');
    let count = 3;
    const interval = setInterval(() => {
      count -= 1;
      if (count > 0) {
        setClickerCountdown(count);
        playSoundEffect('beep');
      } else {
        clearInterval(interval);
        initClicker();
      }
    }, 1000);
  };

  const initClicker = () => {
    playSoundEffect('go');
    clickerClicksRef.current = 0;
    clickerMaxCpsRef.current = 0;
    clickerCpsHistoryRef.current = [];
    clickTimestampsRef.current = [];
    clickerStartTimeRef.current = performance.now();
    
    setGamePhase('playing');
    setClickerButtonText('¡CLICK!');
    isClickerPlayingRef.current = true;
    
    if (timerTextRef.current) {
      timerTextRef.current.classList.remove('text-red-500', 'animate-pulse', 'scale-110');
      timerTextRef.current.classList.add('text-current');
    }
    if (clicksTextRef.current) clicksTextRef.current.innerText = '0';
    
    if (clickerGameLoopRef.current) cancelAnimationFrame(clickerGameLoopRef.current);
    clickerGameLoopRef.current = requestAnimationFrame(clickerLoop);
  };

  const checkAchievements = (clicks, maxCps) => {
    const newAchieved = [];
    ACHIEVEMENTS.forEach(ach => {
      if (!clickerStats.achievements.includes(ach.id)) {
        if (ach.target && clicks >= ach.target) newAchieved.push(ach.id);
        if (ach.targetCps && maxCps >= ach.targetCps) newAchieved.push(ach.id);
      }
    });
    return newAchieved;
  };

  const endClickerGame = () => {
    isClickerPlayingRef.current = false;
    playSoundEffect('over');
    const finalClicks = clickerClicksRef.current;
    const finalMaxCps = clickerMaxCpsRef.current;
    
    const currentHighScore = highScores['clicker'] || 0;
    if (finalClicks > currentHighScore) {
      setHighScores(prev => ({ ...prev, 'clicker': finalClicks }));
    }

    const isNewRecord = finalClicks > clickerStats.highScore;
    updateScore(finalClicks);
    
    if (isNewRecord) setTimeout(() => { playSoundEffect('record'); }, 500);

    const avg = finalClicks / 60;
    const newAchievements = checkAchievements(finalClicks, finalMaxCps);

    const newStats = {
      played: clickerStats.played + 1,
      highScore: Math.max(clickerStats.highScore, finalClicks),
      totalClicks: clickerStats.totalClicks + finalClicks,
      timePlayed: clickerStats.timePlayed + 60,
      bestCps: Math.max(clickerStats.bestCps, finalMaxCps),
      avgCps: ((clickerStats.avgCps * clickerStats.played) + avg) / (clickerStats.played + 1),
      lastScore: finalClicks,
      date: isNewRecord ? new Date().toISOString() : clickerStats.date,
      achievements: [...clickerStats.achievements, ...newAchievements]
    };
    setClickerStats(newStats);

    const newLeaderboard = [...clickerLeaderboard, {
      clicks: finalClicks, cps: Number(avg.toFixed(2)), date: new Date().toLocaleDateString(), time: new Date().toLocaleTimeString()
    }].sort((a, b) => b.clicks - a.clicks).slice(0, 10);
    setClickerLeaderboard(newLeaderboard);

    setGamePhase('clicker-result');
  };

  const clickerLoop = useCallback((timestamp) => {
    if (!isClickerPlayingRef.current) return;
    
    if (clickerSettings.showFps && fpsRef.current) {
      const delta = timestamp - lastFrameTimeRef.current;
      fpsRef.current.innerText = `${Math.round(1000 / delta)} FPS`;
    }
    lastFrameTimeRef.current = timestamp;

    const now = performance.now();
    const elapsed = (now - clickerStartTimeRef.current) / 1000;
    const remaining = Math.max(0, 60 - elapsed);
    
    if (timerTextRef.current) {
      const secs = Math.ceil(remaining);
      const formatSecs = secs.toString().padStart(2, '0');
      timerTextRef.current.innerText = `00:${formatSecs}`;
      
      if (secs <= 10 && secs > 0 && remaining % 1 < 0.05) {
          if (!timerTextRef.current.dataset.lastTick || now - timerTextRef.current.dataset.lastTick > 900) {
              playSoundEffect('tick');
              timerTextRef.current.dataset.lastTick = now;
          }
      }
      if (secs <= 10) {
          timerTextRef.current.classList.add('text-red-500', 'animate-pulse', 'scale-110');
          timerTextRef.current.classList.remove('text-current');
      }
    }

    const currentTimestamps = clickTimestampsRef.current;
    while (currentTimestamps.length > 0 && now - currentTimestamps[0] > 1000) { currentTimestamps.shift(); }
    const cps = currentTimestamps.length;
    if (cps > clickerMaxCpsRef.current) clickerMaxCpsRef.current = cps;
    
    if (cpsTextRef.current) cpsTextRef.current.innerText = cps;
    if (cpsBarRef.current) {
      const percentage = Math.min(100, (cps / 15) * 100);
      cpsBarRef.current.style.width = `${percentage}%`;
      if (cps > 12) cpsBarRef.current.style.backgroundColor = '#ef4444';
      else if (cps > 7) cpsBarRef.current.style.backgroundColor = '#f59e0b';
      else cpsBarRef.current.style.backgroundColor = '#3b82f6';
    }

    if (remaining <= 0) { 
      endClickerGame(); 
      return; 
    }
    clickerGameLoopRef.current = requestAnimationFrame(clickerLoop);
  }, [clickerSettings.showFps, highScores]);

  useEffect(() => {
    let interval;
    if (activeGame === 'clicker' && gamePhase === 'playing') {
      interval = setInterval(() => { clickerCpsHistoryRef.current.push(clickTimestampsRef.current.length); }, 1000);
    }
    return () => clearInterval(interval);
  }, [activeGame, gamePhase]);

  const handleMainClickerAction = (e) => {
    if (activeGame !== 'clicker' || !isClickerPlayingRef.current) return;
    
    if (e) {
      if (!e.isTrusted && e.type !== 'keydown') return; 
      if (e.type === 'keydown' && e.code !== 'Space' && e.code !== 'Enter') return;
      if (e.type === 'keydown') e.preventDefault();
    }

    clickerClicksRef.current += 1;
    clickTimestampsRef.current.push(performance.now());
    
    if (clicksTextRef.current) clicksTextRef.current.innerText = clickerClicksRef.current;

    playSoundEffect('click');
    if (clickerSettings.vibration && navigator.vibrate) navigator.vibrate(15);
  };

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (gamePhase !== 'playing') return;
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      const tgt = e.target && e.target.tagName;
      if (tgt === 'INPUT' || tgt === 'TEXTAREA' || tgt === 'SELECT') return;

      if (activeGame === '2048' && !is2048Paused) {
        if (e.repeat) return; // una pulsación = un movimiento (mantener la tecla ya no dispara varios)
        if (['ArrowUp', 'KeyW'].includes(e.code)) { move2048('up'); }
        if (['ArrowDown', 'KeyS'].includes(e.code)) { move2048('down'); }
        if (['ArrowLeft', 'KeyA'].includes(e.code)) { move2048('left'); }
        if (['ArrowRight', 'KeyD'].includes(e.code)) { move2048('right'); }
      } 
      else if (activeGame === 'tetris' && !isTetrisPaused && tetrisCurrent) {
        if (['ArrowLeft', 'KeyA'].includes(e.code)) {
          if (!checkTetrisCollision(tetrisCurrent, tetrisGrid, -1, 0)) {
            playSoundEffect('move');
            setTetrisCurrent(prev => ({ ...prev, x: prev.x - 1 }));
          }
        } else if (['ArrowRight', 'KeyD'].includes(e.code)) {
          if (!checkTetrisCollision(tetrisCurrent, tetrisGrid, 1, 0)) {
            playSoundEffect('move');
            setTetrisCurrent(prev => ({ ...prev, x: prev.x + 1 }));
          }
        } else if (['ArrowDown', 'KeyS'].includes(e.code)) {
          moveTetrisDown();
        } else if (['ArrowUp', 'KeyW'].includes(e.code) || e.code === 'KeyX') {
          playSoundEffect('rotate');
          setTetrisCurrent(prev => rotateTetrisPiece(prev));
        } else if (e.code === 'Space') {
          softDropTetris();
        }
      }
      else if (activeGame === 'clicker') {
        if (['Space', 'Enter'].includes(e.code)) { 
          handleMainClickerAction(e); 
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeGame, gamePhase, move2048, is2048Paused, isTetrisPaused, tetrisCurrent, tetrisGrid]);

  const handleTouchStart = (e) => {
    if (e.touches && e.touches.length > 0) {
      touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    }
  };

  // 2048: el movimiento se dispara apenas el dedo recorre ~26px (sin esperar a soltar) y permite encadenar deslizamientos.
  const swipedRef = useRef(false);
  const handleTouchMove2048 = (e) => {
    if (activeGame !== '2048' || is2048Paused || gamePhase !== 'playing') return;
    if (!touchStartRef.current.x || !e.touches || e.touches.length === 0) return;
    const t = e.touches[0];
    const dx = t.clientX - touchStartRef.current.x;
    const dy = t.clientY - touchStartRef.current.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 26) return;
    if (Math.abs(dx) > Math.abs(dy)) move2048(dx > 0 ? 'right' : 'left'); else move2048(dy > 0 ? 'down' : 'up');
    swipedRef.current = true;
    touchStartRef.current = { x: t.clientX, y: t.clientY };
  };

  const handleTouchEnd = (e) => {
    if (activeGame === '2048' && swipedRef.current) { swipedRef.current = false; touchStartRef.current = { x: 0, y: 0 }; return; }
    if (!touchStartRef.current.x || !touchStartRef.current.y || e.changedTouches.length === 0) return;
    const diffX = e.changedTouches[0].clientX - touchStartRef.current.x;
    const diffY = e.changedTouches[0].clientY - touchStartRef.current.y;
    const minSwipeDistance = activeGame === 'tetris' ? 24 : 30;
    const absX = Math.abs(diffX);
    const absY = Math.abs(diffY);

    // Toque corto sin desplazamiento: en Tetris rota la pieza.
    if (activeGame === 'tetris' && !isTetrisPaused && tetrisCurrent && absX < 10 && absY < 10) {
      playSoundEffect('rotate');
      setTetrisCurrent(prev => rotateTetrisPiece(prev));
      touchStartRef.current = { x: 0, y: 0 };
      return;
    }

    if (activeGame === '2048' && !is2048Paused) {
      if (Math.abs(diffX) > Math.abs(diffY)) {
        if (Math.abs(diffX) > minSwipeDistance) {
          if (diffX > 0) move2048('right'); else move2048('left');
        }
      } else {
        if (Math.abs(diffY) > minSwipeDistance) {
          if (diffY > 0) move2048('down'); else move2048('up');
        }
      }
    } else if (activeGame === 'tetris' && !isTetrisPaused && tetrisCurrent) {
      if (Math.abs(diffX) > Math.abs(diffY)) {
        if (Math.abs(diffX) > minSwipeDistance) {
          // Un swipe largo mueve varias columnas (una por cada ~28px), deteniéndose en paredes/piezas.
          const dir = diffX > 0 ? 1 : -1;
          const wanted = Math.max(1, Math.round(absX / 28));
          let steps = 0;
          while (steps < wanted && !checkTetrisCollision(tetrisCurrent, tetrisGrid, dir * (steps + 1), 0)) steps += 1;
          if (steps > 0) {
            playSoundEffect('move');
            setTetrisCurrent(prev => ({ ...prev, x: prev.x + dir * steps }));
          }
        }
      } else {
        if (Math.abs(diffY) > minSwipeDistance) {
          if (diffY > 0) {
            softDropTetris();
          } else {
            playSoundEffect('rotate');
            setTetrisCurrent(prev => rotateTetrisPiece(prev));
          }
        }
      }
    }
    touchStartRef.current = { x: 0, y: 0 };
  };

  const getClickerThemeClasses = () => {
    switch (clickerSettings.theme) {
      case 'light': return 'bg-gray-100 text-gray-900 border-gray-300';
      case 'neon': return 'bg-neutral-950 text-cyan-400 border-cyan-800 shadow-[0_0_20px_rgba(34,211,238,0.2)]';
      default: return 'bg-neutral-900 text-gray-100 border-neutral-700 shadow-xl';
    }
  };

  const getClickerButtonColorClasses = () => {
    switch(clickerSettings.buttonColor) {
      case 'red': return 'from-red-500 to-red-700 shadow-red-500/50';
      case 'purple': return 'from-purple-500 to-purple-700 shadow-purple-500/50';
      case 'gold': return 'from-yellow-400 to-amber-600 shadow-yellow-500/50 text-black';
      default: return 'from-blue-500 to-blue-700 shadow-blue-500/50';
    }
  };

  const getClickerMedal = (score) => {
    return MEDALS.find(m => score >= m.threshold) || MEDALS[MEDALS.length - 1];
  };

  const renderClickerChart = () => {
    const data = clickerCpsHistoryRef.current;
    if (data.length === 0) return null;
    const maxVal = Math.max(...data, 10);
    return (
      <div className="w-full h-20 md:h-24 flex items-end justify-between gap-0.5 mt-2 p-2 bg-black/20 rounded-lg">
        {data.map((val, i) => (
          <div 
            key={i} 
            className="w-full bg-blue-500 rounded-t-sm transition-all"
            style={{ height: `${(val / maxVal) * 100}%`, opacity: 0.7 + (val/maxVal)*0.3 }}
            title={`Seg ${i+1}: ${val} CPS`}
          />
        ))}
      </div>
    );
  };

  const PAUSE_HELP = {
    '2048': ['Desliza el dedo (o usa flechas / WASD) para mover todas las fichas.', 'Al chocar dos fichas iguales se suman en una sola.', 'Llega a 2048 y sigue por tu récord; si te equivocas usa Deshacer.'],
    tetris: ['Desliza a los lados para mover la pieza y toca la pantalla para rotarla.', 'Usa el botón de abajo (o ↓) para acelerar la caída.', 'Completa líneas para sumar puntos y no dejes que el tablero se llene.'],
    memory: ['Voltea dos cartas por turno y encuentra todas las parejas.', 'Hazlo en el menor tiempo y con menos movimientos para ganar más estrellas.', 'Las pistas son limitadas: úsalas con cuidado.'],
    ninja: ['Desliza el dedo para cortar la fruta que sube.', 'Cuidado con las bombas: te quitan una vida.', 'Si pierdes todas las vidas (o se acaba el tiempo en arcade) termina la partida.'],
  };

  const renderUnifiedPauseOverlay = (onResume, onQuit) => (
    <div role="dialog" aria-label="Juego pausado" data-testid="pause-overlay" className="absolute inset-0 bg-neutral-950/92 z-50 flex flex-col items-center p-4 pt-16 text-center text-white backdrop-blur-md animate-in fade-in duration-200 overflow-y-auto overscroll-contain" style={{ touchAction: 'pan-y' }}>
      <div className="my-auto w-full flex flex-col items-center">
        <h2 className="text-2xl sm:text-3xl font-black text-yellow-400 mb-1 uppercase tracking-widest">JUEGO PAUSADO</h2>
        <p className="text-xs text-neutral-300 font-bold mb-3">{GAME_LABELS[activeGame]}</p>
        {PAUSE_HELP[activeGame] && (
          <div className="bg-neutral-900 border border-neutral-700 rounded-2xl p-3 sm:p-4 mb-4 max-w-sm w-full text-left shadow-lg">
            <p className="text-[11px] font-black uppercase tracking-wide text-yellow-300 mb-1.5">Cómo se juega</p>
            <ul className="space-y-1.5 text-[13px] leading-snug text-neutral-100 list-disc pl-4">
              {PAUSE_HELP[activeGame].map((t) => <li key={t}>{t}</li>)}
            </ul>
          </div>
        )}
        <div className="flex flex-col gap-2.5 w-full max-w-xs">
          <button onClick={onResume} className="min-h-[48px] px-6 py-3 bg-yellow-400 text-black font-black rounded-xl text-sm uppercase shadow-lg active:scale-95 transition-all">Reanudar ▶️</button>
          <div className="grid grid-cols-2 gap-2.5">
            <button onClick={() => { startPlaying(); }} data-testid="pause-restart" className="min-h-[46px] px-3 py-2.5 bg-neutral-800 hover:bg-neutral-700 text-white font-bold rounded-xl text-sm flex items-center justify-center gap-1.5 border border-neutral-600 active:scale-95 transition-all"><RotateCcw size={15} /> Reiniciar</button>
            <button onClick={exclusive ? backToHub : onQuit} data-testid="pause-exit" className="min-h-[46px] px-3 py-2.5 bg-red-900/50 hover:bg-red-900/80 text-red-200 font-bold rounded-xl text-sm border border-red-500/40 active:scale-95 transition-all">Salir</button>
          </div>
          <button onClick={() => setIsEffectsMuted(!isEffectsMuted)} className="min-h-[40px] px-6 py-2 bg-transparent text-neutral-300 font-bold rounded-xl text-xs flex items-center justify-center gap-2 border border-neutral-700">
            {isEffectsMuted ? <VolumeX size={14} /> : <Volume2 size={14} />} Sonido: {isEffectsMuted ? 'Silenciado' : 'Activado'}
          </button>
        </div>
        <p className="text-[11px] text-neutral-400 font-semibold mt-4">Juego desarrollado por Omar Navarro para CapiBaraML</p>
      </div>
    </div>
  );

  const shortLandscape = vp.w > vp.h && vp.h < 520;
  // Celular en horizontal: al jugar se usa toda la pantalla (si no, las barras fijas dejan muy poco alto).
  useEffect(() => {
    const want = isMobile && shortLandscape && gamePhase === 'playing';
    if (!want) dismissedRef.current = false;
    if (want && !pseudoFull && !isFullscreen && !dismissedRef.current) {
      autoFullRef.current = true;
      setPseudoFull(true);
    } else if (!want && pseudoFull && autoFullRef.current) {
      autoFullRef.current = false;
      setPseudoFull(false);
    }
  }, [isMobile, shortLandscape, gamePhase, pseudoFull, isFullscreen]);
  const getContainerHeightClass = () => {
    if (pseudoFull) return 'fixed inset-0 z-[100] w-screen rounded-none border-none';
    if (gameFill) return 'fixed inset-0 z-[99] w-screen max-w-none rounded-none border-none';
    if (isFullscreen) return 'h-screen w-screen rounded-none border-none max-h-none min-h-screen';
    return '';
  };
  // El alto sigue a la ventana visible (dvh): ni se sale de la pantalla ni deja el tablero diminuto.
  const getContainerStyle = () => {
    if (pseudoFull || gameFill) return { height: '100dvh', touchAction: gamePhase === 'playing' ? 'none' : 'manipulation', overscrollBehavior: 'none' };
    if (isFullscreen) return undefined;
    if (exclusive) return { flex: '1 1 0%', minHeight: 0 };
    if (isMobile) {
      return shortLandscape
        ? { height: 'clamp(300px, calc(100dvh - 150px), 520px)' }
        : { height: 'clamp(420px, calc(100dvh - 210px), 760px)' };
    }
    return { height: 'clamp(470px, calc(100dvh - 250px), 640px)' };
  };

  // ---- Medidas derivadas del área de juego real ----
  const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const bw = box.w || Math.min(vp.w - 32, 840);
  const bh = box.h || 520;
  const landscape = isMobile && bw > bh * 1.1;

  // Tetris: celdas cuadradas calculadas con el espacio libre (paneles laterales y botones incluidos).
  const tetrisWide = vp.w >= 640;
  // Teléfono/tablet vertical: NEXT pasa a una franja compacta sobre el tablero para que este use todo el ancho.
  const tetrisStrip = isMobile && !landscape;
  const tetrisStripH = tetrisStrip ? 62 : 0;
  const tetrisSides = tetrisStrip ? 0 : (tetrisWide ? 2 * 112 + 2 * 24 : 2 * 56 + 2 * 6) + (landscape ? 2 * 76 : 0);
  const tetrisCtrlH = isMobile && !landscape ? 64 : 0;
  const tetrisCell = clampN(
    Math.floor(Math.min((bw - 16 - tetrisSides - 20) / TETRIS_COLS, (bh - 56 - tetrisCtrlH - tetrisStripH - 14 - 10) / TETRIS_ROWS)),
    9, exclusive ? 42 : 30
  );

  // 2048: tablero cuadrado que cabe junto al D-pad (abajo en vertical, al costado en horizontal).
  const board2048 = clampN(
    Math.floor(Math.min(bw - 16 - (SHOW_2048_DPAD && landscape ? 200 : 0), bh - 56 - 44 - 14 - (SHOW_2048_DPAD && isMobile && !landscape ? 150 : 28))),
    exclusive ? 110 : 150, exclusive ? 640 : 480
  );

  // Memorama: cuadrado que cabe bajo la barra de estado.
  const memorySize = clampN(Math.floor(Math.min(bw - 24, bh - 56 - 52 - 24 - 40)), 150, 560);

  // Click Challenge: botón proporcional al espacio disponible.
  const clickerSize = clampN(Math.floor(Math.min(bw * 0.62, bh - 56 - 80 - 40 - 50)), 104, 260);

  // Controles táctiles de Tetris con repetición al mantener pulsado.
  const tetrisLiveRef = useRef({});
  tetrisLiveRef.current = { cur: tetrisCurrent, grid: tetrisGrid, paused: isTetrisPaused };
  const repeatTimerRef = useRef({ t: null, i: null });
  const stopRepeat = () => {
    clearTimeout(repeatTimerRef.current.t);
    clearInterval(repeatTimerRef.current.i);
  };
  useEffect(() => stopRepeat, []);
  const moveTetrisSide = (dir) => {
    const { cur, grid, paused } = tetrisLiveRef.current;
    if (!cur || paused) return;
    if (!checkTetrisCollision(cur, grid, dir, 0)) {
      playSoundEffect('move');
      setTetrisCurrent((prev) => (prev ? { ...prev, x: prev.x + dir } : prev));
    }
  };
  const rotateTetrisNow = () => {
    const { cur, paused } = tetrisLiveRef.current;
    if (!cur || paused) return;
    playSoundEffect('rotate');
    setTetrisCurrent((prev) => (prev ? rotateTetrisPiece(prev) : prev));
  };
  const repeatProps = (fn) => ({
    onPointerDown: (e) => {
      e.preventDefault();
      stopRepeat();
      fn();
      repeatTimerRef.current.t = setTimeout(() => { repeatTimerRef.current.i = setInterval(fn, 55); }, 170);
    },
    onPointerUp: stopRepeat,
    onPointerLeave: stopRepeat,
    onPointerCancel: stopRepeat,
    onContextMenu: (e) => e.preventDefault(),
    style: { touchAction: 'none' },
  });
  const tcBtn = 'gz-pad min-w-[48px] min-h-[52px] rounded-2xl border shadow-lg flex items-center justify-center select-none touch-none';
  const renderTetrisControls = (which) => {
    const moveBtns = (
      <div className={`flex ${which === 'left' ? 'flex-col' : 'flex-row'} gap-1.5 items-center`}>
        <div className="flex gap-1.5">
          <button type="button" aria-label="Mover a la izquierda" {...repeatProps(() => moveTetrisSide(-1))} className={`${tcBtn} bg-[#222c44]/90 border-[#34415f] text-amber-300 active:bg-[#34415f]`}><ArrowLeft size={22} /></button>
          {which !== 'left' && (
            <button
              type="button"
              aria-label="Bajar"
              onPointerDown={(e) => { e.preventDefault(); setIsFastDropping(true); softDropTetris(); }}
              onPointerUp={() => setIsFastDropping(false)}
              onPointerLeave={() => setIsFastDropping(false)}
              onPointerCancel={() => setIsFastDropping(false)}
              onContextMenu={(e) => e.preventDefault()}
              className={`${tcBtn} bg-[#222c44]/90 border-[#34415f] text-amber-300 active:bg-[#34415f]`}
              style={{ touchAction: 'none' }}
            ><ArrowDown size={24} /></button>
          )}
          <button type="button" aria-label="Mover a la derecha" {...repeatProps(() => moveTetrisSide(1))} className={`${tcBtn} bg-[#222c44]/90 border-[#34415f] text-amber-300 active:bg-[#34415f]`}><ArrowRight size={24} /></button>
        </div>
        {which === 'left' && (
          <button
            type="button"
            aria-label="Bajar"
            onPointerDown={(e) => { e.preventDefault(); setIsFastDropping(true); softDropTetris(); }}
            onPointerUp={() => setIsFastDropping(false)}
            onPointerLeave={() => setIsFastDropping(false)}
            onPointerCancel={() => setIsFastDropping(false)}
            onContextMenu={(e) => e.preventDefault()}
            className={`${tcBtn} w-full bg-[#222c44]/90 border-[#34415f] text-amber-300 active:bg-[#34415f]`}
            style={{ touchAction: 'none' }}
          ><ArrowDown size={24} /></button>
        )}
      </div>
    );
    const actionBtns = (
      <div className={`flex ${which === 'right' ? 'flex-col' : 'flex-row'} gap-1.5 items-center`}>
        <button type="button" aria-label="Rotar pieza" onPointerDown={(e) => { e.preventDefault(); rotateTetrisNow(); }} className={`${tcBtn} bg-[#4a6fd0]/95 border-[#6b8ae0] text-white active:bg-[#5b7fe0]`} style={{ touchAction: 'none' }}><RotateCw size={24} /></button>
      </div>
    );
    if (which === 'left') return <div className="shrink-0 z-10">{moveBtns}</div>;
    if (which === 'right') return <div className="shrink-0 z-10">{actionBtns}</div>;
    // Vertical en celular: 4 botones iguales que llenan todo el ancho (izquierda, abajo, derecha, rotar).
    const gridBtn = `${tcBtn} w-full min-h-[56px]`;
    const dropProps = {
      onPointerDown: (e) => { e.preventDefault(); setIsFastDropping(true); softDropTetris(); },
      onPointerUp: () => setIsFastDropping(false),
      onPointerLeave: () => setIsFastDropping(false),
      onPointerCancel: () => setIsFastDropping(false),
      onContextMenu: (e) => e.preventDefault(),
    };
    return (
      <div data-testid="tetris-controls" className="w-full grid grid-cols-4 gap-2 px-1 z-10 mt-2 shrink-0">
        <button type="button" aria-label="Mover a la izquierda" {...repeatProps(() => moveTetrisSide(-1))} className={`${gridBtn} bg-[#222c44]/90 border-[#34415f] text-amber-300 active:bg-[#34415f]`}><ArrowLeft size={26} /></button>
        <button type="button" aria-label="Bajar" {...dropProps} style={{ touchAction: 'none' }} className={`${gridBtn} bg-[#222c44]/90 border-[#34415f] text-amber-300 active:bg-[#34415f]`}><ArrowDown size={26} /></button>
        <button type="button" aria-label="Mover a la derecha" {...repeatProps(() => moveTetrisSide(1))} className={`${gridBtn} bg-[#222c44]/90 border-[#34415f] text-amber-300 active:bg-[#34415f]`}><ArrowRight size={26} /></button>
        <button type="button" aria-label="Rotar pieza" onPointerDown={(e) => { e.preventDefault(); rotateTetrisNow(); }} className={`${gridBtn} bg-[#4a6fd0]/95 border-[#6b8ae0] text-white active:bg-[#5b7fe0]`}><RotateCw size={26} /></button>
      </div>
    );
  };

  const pausable = ['2048', 'tetris', 'memory', 'ninja'].includes(activeGame);
  const isPausedNow = activeGame === '2048' ? is2048Paused : activeGame === 'tetris' ? isTetrisPaused : activeGame === 'memory' ? isMemoryPaused : isNinjaPaused;
  const setPausedNow = (paused) => {
    if (activeGame === '2048') setIs2048Paused(paused);
    else if (activeGame === 'tetris') setIsTetrisPaused(paused);
    else if (activeGame === 'memory') setIsMemoryPaused(paused);
    else if (activeGame === 'ninja') setNinjaPausedState(paused);
  };

  useEffect(() => {
    if (!gameFill) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      if (gamePhase === 'playing' && pausable) setPausedNow(!isPausedNow); else backToHub();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [gameFill, activeGame, gamePhase, isPausedNow]);

  // Métricas en vivo de la partida (arriba a la derecha): solo leen el estado existente.
  const getHudItems = () => {
    const best = highScores[activeGame] || 0;
    if (activeGame === '2048') return [['Puntos', score], ['Récord', best]];
    if (activeGame === 'tetris') return [['Puntos', score], ['Nivel', tetrisLevel], ['Líneas', tetrisLines], ...(tetrisCombo > 1 ? [['Combo', `x${tetrisCombo}`]] : [])];
    if (activeGame === 'memory') return [['Puntos', score], ['Nivel', memLevel], ['Tiempo', formatTime(memTimeLeft)]];
    if (activeGame === 'ninja') return [['Puntos', score], ['Vidas', '❤️'.repeat(Math.max(0, ninjaLives)) || '💀'], ...(ninjaMode === 'arcade' ? [['Tiempo', `${ninjaTimeLeft}s`]] : [])];
    return [['Récord', best]];
  };

  const renderGameBar = () => (
    <div
      className="absolute top-0 inset-x-0 z-[70] flex items-start justify-between gap-2 px-2 pb-2 pointer-events-none"
      style={{ paddingTop: 'max(0.5rem, env(safe-area-inset-top))', paddingLeft: 'max(0.5rem, env(safe-area-inset-left))', paddingRight: 'max(0.5rem, env(safe-area-inset-right))' }}
    >
      <button
        type="button"
        onClick={backToHub}
        aria-label="Volver al catálogo de juegos"
        data-testid="game-exit"
        className="pointer-events-auto min-h-[44px] min-w-[44px] px-3 rounded-xl bg-black/65 hover:bg-black/80 active:scale-95 backdrop-blur text-white font-black text-xs flex items-center gap-1.5 border border-white/25 shadow-lg transition"
      >
        <span aria-hidden="true" className="text-base leading-none">←</span> <span>Salir</span>
      </button>
      {gamePhase === 'playing' && pausable && (
        <button
          type="button"
          onClick={() => setPausedNow(!isPausedNow)}
          aria-label={isPausedNow ? 'Reanudar partida' : 'Pausar partida'}
          data-testid="game-pause"
          className="pointer-events-auto min-h-[44px] min-w-[44px] px-2.5 rounded-xl bg-black/65 hover:bg-black/80 active:scale-95 backdrop-blur text-yellow-300 font-black text-xs flex items-center justify-center gap-1 border border-white/25 shadow-lg transition"
        >
          {isPausedNow ? <Play size={18} /> : <Pause size={18} />} <span className="hidden sm:inline">{isPausedNow ? 'Reanudar' : 'Pausa'}</span>
        </button>
      )}
      {(gamePhase === 'playing' || gamePhase === 'gameover') && (
        <div data-testid="game-hud" aria-live="off" className="pointer-events-none flex flex-wrap justify-end gap-1.5 ml-auto max-w-[calc(100%-150px)] sm:max-w-[60%]">
          {getHudItems().map(([label, val]) => (
            <div key={label} className="px-2 py-1 min-w-[46px] rounded-lg bg-black/65 backdrop-blur border border-white/20 text-white text-right leading-tight shadow">
              <div className="text-[9px] uppercase tracking-wide text-white/75 font-bold">{label}</div>
              <div className="text-sm font-black tabular-nums">{val}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  const EXCL_CSS = `
    @keyframes gz-bar { from { transform: translateX(-100%); } to { transform: translateX(0); } }
    @keyframes gz-bob { 0%,100% { transform: translateY(0) rotate(-4deg); } 50% { transform: translateY(-10px) rotate(4deg); } }
    @keyframes gz-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
    @keyframes gz-float { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-5px); } }
    @keyframes gz-twinkle { 0%,100% { opacity: .25; } 50% { opacity: 1; } }
    @keyframes gz-ring { from { transform: scale(.7); opacity: .7; } to { transform: scale(1.1); opacity: 0; } }
    @keyframes gz-slash { 0%,100% { stroke-dasharray: 0 200; } 40%,80% { stroke-dasharray: 200 0; } }
    .gz-float { animation: gz-float 3.2s ease-in-out infinite; }
    .gz-twinkle { animation: gz-twinkle 1.8s ease-in-out infinite; }
    .gz-ring { transform-origin: 100px 70px; animation: gz-ring 2.2s ease-out infinite; }
    .gz-ring2 { animation-delay: 1.1s; }
    .gz-slash { animation: gz-slash 2.6s ease-in-out infinite; }
    .gz-tilt-l { transform-origin: 62px 72px; transform: rotate(-8deg); transition: transform .3s; }
    .gz-tilt-r { transform-origin: 138px 66px; transform: rotate(7deg); transition: transform .3s; }
    .gz-card:hover .gz-tilt-l, .gz-card:focus-visible .gz-tilt-l { transform: rotate(-14deg) translateX(-4px); }
    .gz-card:hover .gz-tilt-r, .gz-card:focus-visible .gz-tilt-r { transform: rotate(13deg) translateX(4px); }
    .gz-card { transition: transform .2s ease, box-shadow .25s ease; }
    .gz-card:hover { box-shadow: 0 14px 34px -10px rgba(250,204,21,.45), 0 6px 14px rgba(0,0,0,.25); }
    .gz-card:focus-visible { outline: 3px solid #facc15; outline-offset: 2px; }
    .gz-art { transition: transform .3s ease; }
    .gz-card:hover .gz-art { transform: scale(1.08) rotate(-1.5deg); }
    .gz-shine { position: absolute; inset: 0; background: linear-gradient(115deg, transparent 35%, rgba(255,255,255,.35) 50%, transparent 65%); transform: translateX(-120%); pointer-events: none; }
    .gz-card:hover .gz-shine { transform: translateX(120%); transition: transform .7s ease; }
    .gz-dots { background-image: radial-gradient(rgba(255,255,255,.22) 1.2px, transparent 1.4px); background-size: 16px 16px; }
    .gz-bar-fill { animation: gz-bar 1s ease-out forwards; }
    .gz-bob { animation: gz-bob 1.1s ease-in-out infinite; }
    .gz-in { animation: gz-in .35s ease-out both; }
    @media (prefers-reduced-motion: reduce) { .gz-bar-fill, .gz-bob, .gz-in, .gz-float, .gz-twinkle, .gz-ring, .gz-slash, .gz-shine { animation: none; transform: none; } .gz-ring { opacity: .3; } .gz-slash { stroke-dasharray: none; } }
  `;

  const renderLoadingScreen = () => {
    const target = GAME_CARDS.find((g) => g.key === loadingTarget);
    return (
      <div
        role="status"
        aria-live="polite"
        data-testid="games-loading"
        className="absolute inset-0 z-40 flex flex-col items-center justify-center gap-4 px-6 text-center rounded-2xl bg-gradient-to-b from-neutral-950 via-neutral-900 to-black text-white gz-in"
      >
        <style>{EXCL_CSS}</style>
        <div className="gz-bob w-28 h-28 sm:w-32 sm:h-32 rounded-3xl bg-yellow-400 text-black flex items-center justify-center shadow-[0_0_40px_rgba(250,204,21,.45)] overflow-hidden">
          {target ? <GameArt gameKey={target.key} className={`w-full h-full bg-gradient-to-br ${target.grad}`} /> : <Gamepad2 className="w-14 h-14 sm:w-16 sm:h-16" aria-hidden="true" />}
        </div>
        <div>
          <p className="text-xl sm:text-2xl font-black tracking-tight">{target ? target.title : 'Zona de juegos'}</p>
          <p className="text-sm text-neutral-300 mt-1">{target ? `Cargando ${target.title}…` : 'Preparando tus juegos…'}</p>
        </div>
        <div className="w-56 sm:w-72 h-2 rounded-full bg-white/15 overflow-hidden" aria-hidden="true">
          <div className="gz-bar-fill h-full w-full rounded-full bg-yellow-400" />
        </div>
      </div>
    );
  };

  const renderHub = () => (
    <div
      data-testid="games-hub"
      className={`absolute inset-0 z-30 flex flex-col gap-2 sm:gap-3 p-2 sm:p-4 rounded-2xl gz-in overflow-hidden ${isLight ? 'bg-white' : 'bg-neutral-900'}`}
    >
      <style>{EXCL_CSS}</style>
      <div className="shrink-0 flex items-center gap-2 sm:gap-3">
        <div className="w-10 h-10 shrink-0 rounded-xl bg-yellow-400 text-black flex items-center justify-center" aria-hidden="true"><Gamepad2 className="w-6 h-6" /></div>
        <div className="min-w-0 flex-1">
          <h2 className={`text-base sm:text-xl font-black leading-tight truncate ${isLight ? 'text-gray-900' : 'text-neutral-100'}`}>Zona de juegos CapiBaraML</h2>
          <p className={`text-[11px] sm:text-xs truncate ${isLight ? 'text-gray-600' : 'text-neutral-400'}`}>@{playerName} · Nv {playerLevel} · 💰 {playerCoins} · XP {playerXP}/{nextXpTarget}</p>
        </div>
        {account && (
          <button type="button" data-testid="games-account" onClick={() => account.open()} aria-label={account.user ? `Mi cuenta: ${account.user.alias}` : 'Iniciar sesión para guardar mis récords'} className={`min-h-[44px] min-w-[44px] px-2 rounded-xl border flex items-center justify-center gap-1.5 text-xs font-black ${isLight ? 'bg-white border-gray-300 text-[#2968C8]' : 'bg-neutral-800 border-neutral-600 text-yellow-300'}`}>
            {account.user ? <Avatar avatar={account.user.avatar} size={28} ring={false} /> : <span aria-hidden="true">👤</span>}
            <span className="hidden sm:inline">{account.user ? account.user.alias : 'Guardar récords'}</span>
          </button>
        )}
        <button type="button" onClick={() => setShowRank(true)} aria-label="Ver ranking y récords" className="min-h-[44px] min-w-[44px] px-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-black text-xs flex items-center justify-center gap-1.5">
          <Trophy className="w-4 h-4 text-yellow-300" /> <span className="hidden sm:inline">Ranking</span>
        </button>
      </div>
      {challenge && (
        <div data-testid="challenge-banner" role="status" className="shrink-0 rounded-xl border-2 border-yellow-400 bg-gradient-to-r from-yellow-400/20 to-orange-500/20 px-3 py-2 flex items-center gap-2 sm:gap-3">
          <span className="text-2xl" aria-hidden="true">🏆</span>
          <p className={`flex-1 min-w-0 text-xs sm:text-sm font-bold leading-snug ${isLight ? 'text-gray-900' : 'text-neutral-100'}`}>
            ¡Te retaron! Un amigo hizo <b className="text-orange-500">{challenge.score} puntos</b> en <b>{GAME_LABELS[challenge.game]}</b>. ¿Puedes superarlo?
          </p>
          <button type="button" data-testid="challenge-accept" onClick={() => { const g = challenge.game; track('challenge_accept', g); dismissChallenge(); openGameFromHub(g); }} className="min-h-[40px] px-3 rounded-lg bg-yellow-400 hover:bg-yellow-300 text-black font-black text-xs whitespace-nowrap">Aceptar reto</button>
          <button type="button" onClick={dismissChallenge} aria-label="Cerrar reto" className="min-h-[40px] min-w-[36px] rounded-lg bg-black/20 hover:bg-black/30 text-sm font-black">×</button>
        </div>
      )}
      <div className="flex-1 min-h-0 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 sm:gap-3 content-center auto-rows-fr lg:auto-rows-auto lg:max-h-[460px] lg:my-auto" role="list" aria-label="Catálogo de juegos">
        {GAME_CARDS.map((g, i) => (
          <button
            key={g.key}
            type="button"
            role="listitem"
            data-game={g.key}
            onClick={() => openGameFromHub(g.key)}
            aria-label={`Jugar ${g.title}`}
            className={`gz-card group relative min-h-[96px] lg:min-h-[260px] rounded-2xl overflow-hidden border text-left flex flex-col shadow-md hover:-translate-y-1 active:scale-[0.97] ${i === GAME_CARDS.length - 1 ? 'col-span-2 sm:col-span-1' : ''} ${isLight ? 'bg-white border-gray-200' : 'bg-neutral-950 border-neutral-800'}`}
          >
            <div className={`relative flex-1 min-h-0 overflow-hidden bg-gradient-to-br ${g.grad} flex items-center justify-center p-1`} aria-hidden="true">
              <div className="absolute inset-0 gz-dots opacity-60" />
              <div className="absolute -top-8 -left-8 w-28 h-28 rounded-full bg-white/25 blur-2xl" />
              <GameArt gameKey={g.key} className="gz-art relative h-full w-full max-h-[190px] drop-shadow-[0_6px_10px_rgba(0,0,0,.35)]" />
              <div className="gz-shine" />
            </div>
            <div className="shrink-0 px-2.5 py-2">
              <p className={`text-[13px] sm:text-sm font-black leading-tight truncate ${isLight ? 'text-gray-900' : 'text-neutral-100'}`}>{g.title}</p>
              <p className={`hidden sm:block text-[11px] leading-snug truncate ${isLight ? 'text-gray-600' : 'text-neutral-400'}`}>{g.desc}</p>
              <p className={`text-[11px] font-bold mt-0.5 ${isLight ? 'text-[#2968C8]' : 'text-yellow-300'}`}>🏆 {highScores[g.key] || 0} pts</p>
            </div>
          </button>
        ))}
      </div>
    </div>
  );

  finishGameRef.current = handleFinishGame;
  advanceMemoryRef.current = advanceMemory;

  // ---------------------------------------------------------------------------
  // ANUNCIO / VIDEO PROMOCIONAL DE CAPIBARAML (FUTURO) — Memorama, Tetris y 2048
  // Hoy NO existe el video: al perder / quedarse sin tiempo, "Jugar de nuevo" reinicia el juego COMPLETO desde el principio
  // (Memorama: Nivel 1 con 0 puntos; Tetris y 2048: partida nueva) y registra 'game_restart' en las métricas.
  // El récord personal (caza_arcade_highscores) NO se toca nunca: solo sube.
  //
  // Cuando el video exista, este es el único punto a cambiar (en el bloque "FUTURO" del overlay de fin de partida):
  //   <PromoVideoGate
  //     onCompleted={continueCurrent}       // video visto completo -> continuar / reintentar el nivel o punto actual conservando progreso
  //     onDismissed={restartFromBeginning}  // video quitado, cerrado o cancelado sin completarse -> reinicio total desde el principio
  //   />
  // Mientras tanto, el flujo activo es restartFromBeginning (equivale a "se canceló el video").
  // ---------------------------------------------------------------------------
  const restartFromBeginning = () => {
    if (activeGame === 'memory' || activeGame === 'tetris' || activeGame === '2048') track('game_restart', activeGame);
    startPlaying();
  };

  // Métricas: inicio/fin de cada partida y tiempo de juego real (sin contar pausas ni pestaña oculta; el latido lo hace metrics.js).
  const metricPlaying = view === 'game' && gamePhase === 'playing' && Boolean(activeGame);
  useEffect(() => {
    if (!metricPlaying) return undefined;
    track('game_start', activeGame);
    return () => track('game_end', activeGame);
  }, [metricPlaying, activeGame]);
  const metricPaused = is2048Paused || isTetrisPaused || isMemoryPaused || isNinjaPaused;
  useEffect(() => {
    setPlayingGame(metricPlaying && !metricPaused ? activeGame : null);
    return () => setPlayingGame(null);
  }, [metricPlaying, metricPaused, activeGame]);

  return (
    <div className={exclusive ? 'w-full flex-1 min-h-0 relative flex flex-col px-1 sm:px-3' : 'container mx-auto px-1 sm:px-4 mb-16 relative z-10'} data-games-exclusive={exclusive ? 'true' : undefined}>
      <ShareMenu share={shareData} onClose={() => setShareData(null)} />
      {exclusive && view === 'game' && challenge && (
        <div data-testid="challenge-game-banner" role="status" className="absolute top-2 inset-x-2 sm:inset-x-6 z-[45] rounded-xl border-2 border-yellow-400 bg-black/85 text-white px-3 py-2 flex items-center gap-2 shadow-xl">
          <span className="text-xl" aria-hidden="true">🏆</span>
          <p className="flex-1 min-w-0 text-xs sm:text-sm font-bold leading-snug">
            Reto: supera los <b className="text-yellow-300">{challenge.score} puntos</b> en <b>{GAME_LABELS[challenge.game]}</b>
          </p>
          <button type="button" onClick={dismissChallenge} aria-label="Cerrar reto" className="min-h-[36px] min-w-[36px] rounded-lg bg-white/15 hover:bg-white/25 text-sm font-black">×</button>
        </div>
      )}
      {exclusive && view === 'loading' && renderLoadingScreen()}
      {exclusive && view === 'hub' && renderHub()}
      
      <div className={`${exclusive ? `flex-1 min-h-0 flex flex-col p-1.5 sm:p-3 rounded-2xl ${view !== 'game' ? 'invisible' : ''}` : 'rounded-3xl p-2 sm:p-4 md:p-8'} shadow-xl border ${isLight ? 'bg-white border-purple-200' : 'bg-neutral-900/85 border-neutral-800'}`}>
        <h2 className={`${exclusive ? 'hidden ' : ''}text-2xl sm:text-3xl font-bold text-center mb-6 flex items-center justify-center gap-2 ${isLight ? 'text-purple-700' : 'text-neutral-100 font-black'}`}>
          <Gamepad2 className="w-8 h-8 text-yellow-400" /> ZONA DE JUEGOS CAPIBARAML
        </h2>

        <div className={`${exclusive ? 'hidden' : 'flex'} justify-center gap-2 mb-6 flex-wrap`}>
          <button onClick={() => handleSelectGame('2048')} className={`px-4 py-2 rounded-full font-bold text-xs transition-all border ${activeGame === '2048' ? 'bg-yellow-400 text-black border-yellow-400 shadow-lg scale-105' : 'bg-neutral-800 text-neutral-300 border-neutral-700 hover:bg-neutral-700'}`}>🔢 2048 Classic</button>
          <button onClick={() => handleSelectGame('tetris')} className={`px-4 py-2 rounded-full font-bold text-xs transition-all border ${activeGame === 'tetris' ? 'bg-yellow-400 text-black border-yellow-400 shadow-lg scale-105' : 'bg-neutral-800 text-neutral-300 border-neutral-700 hover:bg-neutral-700'}`}>🧱 Cyber Tetris</button>
          <button onClick={() => handleSelectGame('memory')} className={`px-4 py-2 rounded-full font-bold text-xs transition-all border ${activeGame === 'memory' ? 'bg-yellow-400 text-black border-yellow-400 shadow-lg scale-105' : 'bg-neutral-800 text-neutral-300 border-neutral-700 hover:bg-neutral-700'}`}>🎴 Memoria Pro</button>
          <button onClick={() => handleSelectGame('ninja')} className={`px-4 py-2 rounded-full font-bold text-xs transition-all border ${activeGame === 'ninja' ? 'bg-yellow-400 text-black border-yellow-400 shadow-lg scale-105' : 'bg-neutral-800 text-neutral-300 border-neutral-700 hover:bg-neutral-700'}`}>⚔️ Ninja Cut</button>
          <button onClick={() => handleSelectGame('clicker')} className={`px-4 py-2 rounded-full font-bold text-xs transition-all border ${activeGame === 'clicker' ? 'bg-yellow-400 text-black border-yellow-400 shadow-lg scale-105' : 'bg-neutral-800 text-neutral-300 border-neutral-700 hover:bg-neutral-700'}`}>⚡ Click Challenge</button>
        </div>

        <div className={exclusive ? 'flex-1 min-h-0 flex flex-col gap-2 w-full' : 'flex flex-col xl:flex-row gap-6 items-center xl:items-start justify-center w-full'}>
          
          {/* PROGRESO GLOBAL */}
          <div className={`w-full max-w-sm xl:w-64 shrink-0 bg-gradient-to-b from-red-600 to-red-900 rounded-2xl p-5 text-white shadow-lg border border-red-500 relative overflow-hidden order-2 xl:order-1 ${exclusive ? 'hidden' : ''}`}>
            <h3 className="text-center font-black text-sm uppercase tracking-wider mb-3 flex items-center justify-center gap-2">
              <User className="w-4 h-4" /> PROGRESO GLOBAL
            </h3>
            <div className="bg-black/40 rounded-xl p-3 text-center space-y-2">
              <p className="text-xs font-bold text-red-100 truncate">@{playerName}</p>
              <div className="flex justify-around items-center pt-1 border-t border-red-500/30">
                <div>
                  <span className="text-[10px] uppercase text-red-100 block">NIVEL</span>
                  <span className="text-lg font-black text-yellow-300">{playerLevel}</span>
                </div>
                <div>
                  <span className="text-[10px] uppercase text-red-100 block">MONEDAS</span>
                  <span className="text-lg font-black text-yellow-300">💰 {playerCoins}</span>
                </div>
              </div>
              <div className="w-full bg-black/50 h-2 rounded-full overflow-hidden mt-1">
                <div className="bg-yellow-400 h-full transition-all duration-300" style={{ width: `${Math.min(100, (playerXP / nextXpTarget) * 100)}%` }} />
              </div>
              <span className="text-[10px] text-red-100 block">XP: {playerXP} / {nextXpTarget} (Difícil)</span>
              <div className="pt-2 text-[11px] text-yellow-300 font-bold border-t border-red-500/30">
                🏆 Récord Mes: {highScores[activeGame] || 0} pts
              </div>
            </div>
          </div>

          {/* CONTENEDOR CENTRAL DEL JUEGO */}
          <div className={`flex flex-col gap-3 w-full min-w-0 order-1 xl:order-2 ${exclusive ? 'flex-1 min-h-0 max-w-[1100px] mx-auto gap-2' : 'max-w-[840px]'}`}>
            {gamePhase === 'playing' && activeGame !== 'memory' && activeGame !== 'ninja' && activeGame !== 'clicker' && activeGame !== 'tetris' && (
              <div className="w-full flex flex-wrap justify-between items-center gap-2 bg-neutral-900 border border-neutral-800 px-4 py-2 rounded-xl shadow-md text-white text-xs font-bold">
                <div>Puntos: <span className="text-yellow-400 text-sm font-black">{score}</span></div>
                <div>Récord: <span className="text-yellow-400 text-sm font-black">{highScores[activeGame] || 0}</span></div>
                <div className="flex gap-2">
                  <button onClick={() => {
                    if (activeGame === '2048') setIs2048Paused(true);
                  }} className="px-3 py-1 bg-neutral-800 hover:bg-neutral-700 rounded-lg flex items-center gap-1 text-xs text-yellow-400">
                    <Pause size={14} /> Pausa
                  </button>
                  <button onClick={() => setIsEffectsMuted(!isEffectsMuted)} className="px-3 py-1 bg-neutral-800 hover:bg-neutral-700 rounded-lg flex items-center gap-1 text-xs">
                    {isEffectsMuted ? <VolumeX size={14} /> : <Volume2 size={14} />} Efectos
                  </button>
                </div>
              </div>
            )}

            <div 
              ref={gameContainerRef} 
              data-game-full={pseudoFull || gameFill ? 'true' : undefined}
              style={getContainerStyle()}
              className={`${pseudoFull || gameFill ? '' : 'relative'} w-full ${getContainerHeightClass()} ${activeGame === 'clicker' ? 'bg-neutral-950' : 'gz-stage'} rounded-2xl border flex items-center justify-center shadow-2xl overflow-hidden ${
                activeGame === 'clicker' ? getClickerThemeClasses() : ''
              } ${screenRed ? 'ring-4 ring-red-600 animate-pulse' : ''}`}
            >
              <style>{GAMES_CSS}</style>
              {gameFill && renderGameBar()}
              {/* BOTÓN DE PANTALLA COMPLETA */}
              <button
                onClick={toggleFullscreen}
                hidden={gameFill}
                className={`absolute top-3 right-3 z-[60] p-2 rounded-xl backdrop-blur-sm border shadow-lg transition-all ${activeGame === 'clicker' ? 'bg-black/10 hover:bg-black/20 border-transparent' : 'bg-neutral-800/80 hover:bg-neutral-700 text-yellow-400 border-neutral-700'}`}
                title={fullActive ? 'Salir de pantalla completa' : 'Pantalla completa'}
                aria-label={fullActive ? 'Salir de pantalla completa' : 'Pantalla completa'}
              >
                {fullActive ? <Minimize size={18} /> : <Maximize size={18} />}
              </button>

              {/* INDICADOR FPS (Clicker) */}
              {activeGame === 'clicker' && clickerSettings.showFps && gamePhase === 'playing' && (
                <div ref={fpsRef} className="absolute top-16 left-3 text-[10px] font-mono text-green-500 z-50 bg-black/50 px-2 py-1 rounded">0 FPS</div>
              )}
              
              {gamePhase === 'menu' && (
                <div className="absolute inset-0 bg-neutral-900/95 flex flex-col items-center justify-center z-30 p-6 pt-14 text-center rounded-2xl overflow-y-auto">
                  <div className="my-auto flex flex-col items-center py-4">
                    <Gamepad2 className="w-16 h-16 text-yellow-400 mb-4 animate-bounce" />
                    <h3 className="text-3xl font-black text-white mb-2 uppercase tracking-tight">
                      {activeGame === '2048' && '2048 Classic'}
                      {activeGame === 'tetris' && 'Cyber Tetris Pro'}
                      {activeGame === 'memory' && 'Memoria Pro'}
                      {activeGame === 'ninja' && 'Ninja Cut HD'}
                      {activeGame === 'clicker' && 'Click Challenge'}
                    </h3>
                    <p className="text-sm text-neutral-400 max-w-md mb-6">Supera tu propio récord. Se guarda en este dispositivo.</p>
                    <button onClick={startGameFlow} className="flex items-center gap-2 px-8 py-3.5 bg-yellow-400 text-black font-black rounded-full shadow-lg hover:scale-105 transition-all uppercase text-sm">
                      <Play className="w-5 h-5 fill-current" /> Jugar Ahora
                    </button>
                  </div>
                </div>
              )}

              {gamePhase === 'rules' && activeGame !== 'clicker' && (
                <div className="absolute inset-0 bg-neutral-950 z-40 flex flex-col items-center p-6 sm:p-8 pt-14 sm:pt-14 text-white text-center rounded-2xl overflow-y-auto">
                  <div className="my-auto w-full flex flex-col items-center py-4">
                    <h3 className="text-2xl font-black text-yellow-400 mb-3 uppercase">Instrucciones</h3>
                    <p className="text-sm text-neutral-300 max-w-md mb-6 leading-relaxed">
                      {activeGame === '2048' && 'Usa el teclado (Flechas o las teclas W,A,S,D) o usa los botones en pantalla para combinar fichas iguales.'}
                      {activeGame === 'tetris' && 'Mueve piezas con los botones en pantalla o teclado. Evita que la pantalla se llene.'}
                      {activeGame === 'memory' && 'Voltea las cartas, encuentra las parejas ocultas en el menor tiempo posible y usa tus pistas sabiamente.'}
                      {activeGame === 'ninja' && 'Corta la mayor cantidad de frutas posibles. Desliza el dedo o el mouse, ¡Cuidado con las bombas (restan 1 vida)!'}
                    </p>

                    {/* Memoria Pro por niveles: empieza fácil (4 cartas) y sube de a poco, con temática nueva cada 2 niveles */}
                    {activeGame === 'memory' && (
                      <div data-testid="memory-levels-info" className="w-full max-w-md mb-6 text-left bg-neutral-900/80 border border-neutral-700 rounded-xl p-3 text-xs text-neutral-300">
                        <p className="font-black text-yellow-400 uppercase tracking-wider mb-1.5">Niveles progresivos</p>
                        <ul className="grid grid-cols-2 gap-x-3 gap-y-0.5">
                          {[1, 2, 3, 4, 5, 6].map((lv) => { const c = getMemoryLevelConfig(lv); return (
                            <li key={lv}>Nivel {lv}: <b className="text-white">{c.cards} cartas</b> · {c.theme}</li>
                          ); })}
                        </ul>
                        <p className="mt-1.5 text-neutral-400">Cada nivel tiene su reloj (con margen de sobra). Encadena aciertos para ganar racha y bonos.</p>
                      </div>
                    )}

                    {activeGame === 'ninja' && (
                       <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 w-full max-w-lg mb-6 text-left">
                          <div className="flex flex-col gap-1">
                            <label className="text-xs font-bold text-neutral-400 uppercase">Modo</label>
                            <select value={ninjaMode} onChange={(e) => setNinjaMode(e.target.value)} className="bg-neutral-800 text-white text-xs p-2 rounded-lg border border-neutral-700">
                              <option value="classic">Clásico (3 Vidas)</option>
                              <option value="arcade">Arcade (60s)</option>
                              <option value="zen">Zen (Sin Bombas)</option>
                            </select>
                          </div>
                          <div className="flex flex-col gap-1">
                            <label className="text-xs font-bold text-neutral-400 uppercase">Fondo</label>
                            <select value={ninjaTheme} onChange={(e) => setNinjaTheme(e.target.value)} className="bg-neutral-800 text-white text-xs p-2 rounded-lg border border-neutral-700">
                              <option value="Dojo">Dojo Tradicional</option>
                              <option value="Bosque">Bosque Místico</option>
                              <option value="Atardecer">Atardecer Épico</option>
                              <option value="Noche">Noche Estrellada</option>
                            </select>
                          </div>
                          <div className="flex flex-col gap-1">
                            <label className="text-xs font-bold text-neutral-400 uppercase">Katana</label>
                            <select value={ninjaKatana} onChange={(e) => setNinjaKatana(e.target.value)} className="bg-neutral-800 text-white text-xs p-2 rounded-lg border border-neutral-700">
                              <option value="Katana">Katana Clásica</option>
                              <option value="Láser">Láser Cibernético</option>
                              <option value="Fuego">Espada de Fuego</option>
                              <option value="Rayos">Rayos de Trueno</option>
                            </select>
                          </div>
                        </div>
                    )}

                    <button onClick={startPlaying} className="px-8 py-3 bg-yellow-400 text-black font-black rounded-xl text-sm shadow-lg hover:scale-105 transition-transform uppercase">¡Comenzar Partida! 🚀</button>
                  </div>
                </div>
              )}

              {/* MENU ESPECÍFICO CLICKER */}
              {activeGame === 'clicker' && gamePhase === 'rules' && (
                <div className="absolute inset-0 flex flex-col z-30 p-6 pt-16 overflow-y-auto">
                  <div className="flex justify-between items-center mb-4 shrink-0">
                    <div className="flex items-center gap-2">
                      <Zap className={`w-6 h-6 ${clickerSettings.theme === 'neon' ? 'text-cyan-400' : 'text-blue-500'}`} />
                      <h1 className="text-lg sm:text-xl font-black uppercase tracking-wider">Click Challenge</h1>
                    </div>
                    <div className="flex gap-2">
                      <button onClick={() => setGamePhase('clicker-stats')} className="p-2 bg-black/10 hover:bg-black/20 rounded-xl transition-all" title="Estadísticas"><BarChart3 size={18} /></button>
                      <button onClick={() => setGamePhase('clicker-leaderboard')} className="p-2 bg-black/10 hover:bg-black/20 rounded-xl transition-all" title="Ranking"><Trophy size={18} /></button>
                      <button onClick={() => setGamePhase('clicker-settings')} className="p-2 bg-black/10 hover:bg-black/20 rounded-xl transition-all" title="Ajustes"><SettingsIcon size={18} /></button>
                    </div>
                  </div>
                  
                  <div className="flex-1 flex flex-col items-center justify-center text-center animate-in fade-in zoom-in duration-300 py-4">
                    <div className="mb-6 sm:mb-8 p-4 sm:p-6 bg-black/5 rounded-2xl w-full max-w-xs">
                      <p className="text-xs sm:text-sm font-bold uppercase tracking-widest opacity-60 mb-1">Récord Personal</p>
                      <p className={`text-5xl sm:text-6xl font-black ${clickerSettings.theme === 'neon' ? 'text-cyan-400 drop-shadow-[0_0_15px_rgba(34,211,238,0.8)]' : ''}`}>{highScores['clicker'] || 0}</p>
                      <p className="text-xs opacity-50 mt-2">Mejor racha: {clickerStats.bestCps} CPS</p>
                    </div>
                    <button 
                      onClick={startClickerCountdown}
                      className={`relative px-10 sm:px-12 py-4 sm:py-5 text-xl sm:text-2xl font-black uppercase tracking-wider text-white rounded-full transition-all hover:scale-105 active:scale-95 shadow-2xl bg-gradient-to-r ${getClickerButtonColorClasses()} overflow-hidden group`}
                    >
                      <span className="relative z-20 flex items-center gap-2"><Play fill="currentColor" /> Comenzar</span>
                      <div className="absolute inset-0 bg-white/20 translate-y-full group-hover:translate-y-0 transition-transform z-10"></div>
                    </button>
                    <p className="mt-6 text-xs font-medium opacity-60 max-w-xs">Tienes exactamente 60 segundos para hacer la mayor cantidad de clics posibles sobre el botón gigante.</p>
                  </div>
                </div>
              )}

              {/* COUNTDOWN CLICKER */}
              {activeGame === 'clicker' && gamePhase === 'clicker-countdown' && (
                <div className="absolute inset-0 z-30 flex flex-col items-center justify-center animate-pulse">
                  <p className="text-sm font-bold uppercase tracking-widest mb-4 opacity-70">Prepárate...</p>
                  <span className={`text-[120px] sm:text-[150px] leading-none font-black ${clickerSettings.theme === 'neon' ? 'text-cyan-400 drop-shadow-[0_0_30px_rgba(34,211,238,1)]' : 'text-blue-500'}`}>
                    {clickerCountdown}
                  </span>
                </div>
              )}

              {/* ESTADÍSTICAS CLICKER */}
              {activeGame === 'clicker' && gamePhase === 'clicker-stats' && (
                <div className="absolute inset-0 z-30 flex flex-col items-center justify-center p-4 sm:p-6 bg-black/30 backdrop-blur-md overflow-y-auto">
                  <div className="w-full max-w-lg animate-in fade-in text-left bg-black/60 p-5 sm:p-6 rounded-2xl border border-white/10 shadow-2xl my-auto">
                    <h2 className="text-xl sm:text-2xl font-black mb-4 sm:mb-6 uppercase flex items-center gap-2 border-b border-current pb-2"><BarChart3 /> Estadísticas Globales</h2>
                    <div className="grid grid-cols-2 gap-3 sm:gap-4 mb-6">
                      <div className="p-3 bg-black/40 rounded-xl"><span className="text-[10px] uppercase font-bold opacity-60 block">Partidas Jugadas</span><span className="text-lg font-black">{clickerStats.played}</span></div>
                      <div className="p-3 bg-black/40 rounded-xl"><span className="text-[10px] uppercase font-bold opacity-60 block">Clicks Totales</span><span className="text-lg font-black">{clickerStats.totalClicks.toLocaleString()}</span></div>
                      <div className="p-3 bg-blue-500/80 rounded-xl text-white"><span className="text-[10px] uppercase font-bold opacity-80 block">Mejor Récord</span><span className="text-lg font-black">{highScores['clicker'] || 0}</span></div>
                      <div className="p-3 bg-black/40 rounded-xl"><span className="text-[10px] uppercase font-bold opacity-60 block">CPS Promedio</span><span className="text-lg font-black">{clickerStats.avgCps.toFixed(2)}</span></div>
                    </div>
                    <h3 className="text-sm font-black uppercase mb-3 opacity-70">Logros ({clickerStats.achievements.length}/{ACHIEVEMENTS.length})</h3>
                    <div className="space-y-2 max-h-32 sm:max-h-40 overflow-y-auto pr-2 custom-scrollbar">
                      {ACHIEVEMENTS.map(ach => {
                        const unlocked = clickerStats.achievements.includes(ach.id);
                        return (
                          <div key={ach.id} className={`p-2 rounded-xl border flex items-center gap-3 ${unlocked ? 'bg-black/20 border-blue-500/30' : 'bg-black/5 border-transparent opacity-40'}`}>
                            <div className={`w-8 h-8 shrink-0 rounded-full flex items-center justify-center text-sm ${unlocked ? 'bg-blue-500 text-white' : 'bg-black/20'}`}>{unlocked ? '🏆' : '🔒'}</div>
                            <div>
                              <p className="font-bold text-xs">{ach.title}</p>
                              <p className="text-[10px] opacity-70">{ach.desc}</p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    <button onClick={() => setGamePhase('rules')} className="mt-4 w-full py-2 bg-black/40 hover:bg-black/60 font-bold rounded-xl transition-all">Volver</button>
                  </div>
                </div>
              )}

              {/* LEADERBOARD CLICKER */}
              {activeGame === 'clicker' && gamePhase === 'clicker-leaderboard' && (
                <div className="absolute inset-0 z-30 flex flex-col items-center justify-center p-4 sm:p-6 bg-black/30 backdrop-blur-md overflow-y-auto">
                  <div className="w-full max-w-lg animate-in fade-in text-left bg-black/60 p-5 sm:p-6 rounded-2xl border border-white/10 shadow-2xl my-auto">
                    <h2 className="text-xl sm:text-2xl font-black mb-4 sm:mb-6 uppercase flex items-center gap-2 border-b border-current pb-2"><Trophy className="text-yellow-500" /> Mejores Puntuaciones</h2>
                    {clickerLeaderboard.length === 0 ? (
                      <p className="text-center opacity-50 py-10">Aún no hay partidas registradas.</p>
                    ) : (
                      <div className="space-y-2 max-h-[250px] sm:max-h-[300px] overflow-y-auto custom-scrollbar pr-2">
                        {clickerLeaderboard.map((entry, idx) => (
                          <div key={idx} className={`p-2 sm:p-3 rounded-xl flex items-center justify-between ${idx === 0 ? 'bg-yellow-500/20 border border-yellow-500/50 text-yellow-300' : 'bg-black/20 border border-transparent'}`}>
                            <div className="flex items-center gap-2 sm:gap-3">
                              <span className="text-sm sm:text-lg font-black opacity-60 w-5 sm:w-6 text-center">#{idx + 1}</span>
                              <div>
                                <p className="font-black text-sm sm:text-base">{entry.clicks} <span className="text-[9px] sm:text-[10px] font-normal opacity-70">clicks</span></p>
                                <p className="text-[9px] sm:text-[10px] opacity-60">{entry.date} - {entry.time}</p>
                              </div>
                            </div>
                            <div className="text-right">
                              <p className="font-bold text-xs sm:text-sm">{entry.cps} CPS</p>
                              <p className="text-[9px] sm:text-[10px] opacity-60">Promedio</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    <button onClick={() => setGamePhase('rules')} className="mt-4 sm:mt-6 w-full py-2 bg-black/40 hover:bg-black/60 font-bold rounded-xl transition-all">Volver</button>
                  </div>
                </div>
              )}

              {/* CONFIGURACIÓN CLICKER */}
              {activeGame === 'clicker' && gamePhase === 'clicker-settings' && (
                <div className="absolute inset-0 z-30 flex flex-col items-center justify-center p-4 sm:p-6 bg-black/30 backdrop-blur-md overflow-y-auto">
                  <div className="w-full max-w-sm animate-in fade-in text-left bg-black/60 p-5 sm:p-6 rounded-2xl border border-white/10 shadow-2xl my-auto">
                    <h2 className="text-xl font-black mb-4 uppercase flex items-center gap-2 border-b border-current pb-2"><SettingsIcon /> Configuración</h2>
                    <div className="space-y-3">
                      <div className="flex justify-between items-center p-3 bg-black/20 rounded-xl cursor-pointer" onClick={() => setClickerSettings(s => ({...s, sound: !s.sound}))}>
                        <div className="flex items-center gap-2"><span className="opacity-70">{clickerSettings.sound ? <Volume2 size={16}/> : <VolumeX size={16}/>}</span><span className="font-bold text-xs">Efectos Sonido</span></div>
                        <div className={`w-8 h-4 rounded-full relative transition-colors ${clickerSettings.sound ? 'bg-blue-500' : 'bg-white/20'}`}><div className={`absolute top-0.5 left-0.5 w-3 h-3 rounded-full bg-white transition-transform ${clickerSettings.sound ? 'translate-x-4' : 'translate-x-0'}`}></div></div>
                      </div>
                      <div className="flex justify-between items-center p-3 bg-black/20 rounded-xl cursor-pointer" onClick={toggleClickerMusic}>
                        <div className="flex items-center gap-2"><span className="opacity-70"><Music size={16}/></span><span className="font-bold text-xs">Música Fondo</span></div>
                        <div className={`w-8 h-4 rounded-full relative transition-colors ${clickerSettings.music ? 'bg-blue-500' : 'bg-white/20'}`}><div className={`absolute top-0.5 left-0.5 w-3 h-3 rounded-full bg-white transition-transform ${clickerSettings.music ? 'translate-x-4' : 'translate-x-0'}`}></div></div>
                      </div>
                      <div className="flex justify-between items-center p-3 bg-black/20 rounded-xl cursor-pointer" onClick={() => setClickerSettings(s => ({...s, showFps: !s.showFps}))}>
                        <div className="flex items-center gap-2"><span className="opacity-70"><BarChart3 size={16}/></span><span className="font-bold text-xs">Mostrar FPS</span></div>
                        <div className={`w-8 h-4 rounded-full relative transition-colors ${clickerSettings.showFps ? 'bg-blue-500' : 'bg-white/20'}`}><div className={`absolute top-0.5 left-0.5 w-3 h-3 rounded-full bg-white transition-transform ${clickerSettings.showFps ? 'translate-x-4' : 'translate-x-0'}`}></div></div>
                      </div>
                      <div className="pt-2">
                        <p className="text-[10px] font-bold uppercase mb-2 opacity-60">Tema Visual</p>
                        <div className="grid grid-cols-3 gap-2">
                          {['light', 'dark', 'neon'].map(t => (
                            <button key={t} onClick={() => setClickerSettings(s => ({...s, theme: t}))} className={`py-1.5 rounded-lg text-[10px] font-bold transition-all border ${clickerSettings.theme === t ? 'bg-current text-current bg-opacity-20 border-current' : 'border-transparent bg-black/20 opacity-60 hover:opacity-100'}`}>
                              {t === 'light' ? 'Claro' : t === 'dark' ? 'Oscuro' : 'Neón'}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="pt-2">
                        <p className="text-[10px] font-bold uppercase mb-2 opacity-60">Color del Botón</p>
                        <div className="flex gap-2 justify-center">
                          {['blue', 'red', 'purple', 'gold'].map(color => (
                            <button key={color} onClick={() => setClickerSettings(s => ({...s, buttonColor: color}))}
                              className={`w-8 h-8 rounded-full border-2 transition-all ${clickerSettings.buttonColor === color ? 'border-current scale-110' : 'border-transparent opacity-50'} ${color === 'blue' ? 'bg-blue-500' : color === 'red' ? 'bg-red-500' : color === 'purple' ? 'bg-purple-500' : 'bg-yellow-500'}`} />
                          ))}
                        </div>
                      </div>
                    </div>
                    <button onClick={() => setGamePhase('rules')} className="mt-4 sm:mt-6 w-full py-2 bg-black/40 hover:bg-black/60 font-bold rounded-xl transition-all">Guardar y Volver</button>
                  </div>
                </div>
              )}

              {/* JUGANDO CLICKER */}
              {activeGame === 'clicker' && gamePhase === 'playing' && (
                <div className="w-full h-full flex flex-col items-center justify-between py-2 relative z-20 min-h-0">
                  <div className="w-full flex justify-between items-start px-4 sm:px-6 pt-12 sm:pt-14 shrink-0">
                    <div className="flex flex-col items-start bg-black/10 p-2 sm:p-3 rounded-xl min-w-[100px] sm:min-w-[120px] backdrop-blur-md">
                      <span className="text-[9px] sm:text-[10px] uppercase font-bold opacity-60">Tiempo</span>
                      <span ref={timerTextRef} className="text-3xl sm:text-4xl font-black font-mono tracking-tighter">01:00</span>
                    </div>
                    <div className="flex flex-col items-end bg-black/10 p-2 sm:p-3 rounded-xl min-w-[100px] sm:min-w-[120px] backdrop-blur-md">
                      <span className="text-[9px] sm:text-[10px] uppercase font-bold opacity-60">Clicks</span>
                      <span ref={clicksTextRef} className="text-3xl sm:text-4xl font-black font-mono tracking-tighter text-blue-500">0</span>
                    </div>
                  </div>
                  <div className="w-full max-w-md px-4 sm:px-6 relative shrink-0 mx-auto pointer-events-none">
                    <div className="flex justify-between text-[9px] sm:text-[10px] font-bold uppercase opacity-60 mb-1">
                      <span>Velocidad Actual</span>
                      <span><span ref={cpsTextRef}>0</span> CPS</span>
                    </div>
                    <div className="w-full h-1.5 sm:h-2 bg-black/20 rounded-full overflow-hidden">
                      <div ref={cpsBarRef} className="h-full bg-blue-500 w-0 transition-all duration-100 ease-linear"></div>
                    </div>
                  </div>
                  <div className="flex-1 min-h-0 flex items-center justify-center w-full touch-none select-none my-2">
                    <button
                      onPointerDown={handleMainClickerAction}
                      className={`rounded-full font-black text-xl sm:text-2xl md:text-3xl text-white outline-none px-4 text-center
                        bg-gradient-to-br ${getClickerButtonColorClasses()} 
                        shadow-[0_20px_50px_rgba(0,0,0,0.4)]
                        hover:brightness-110 active:brightness-90
                        active:scale-95 transition-all duration-75 cursor-pointer 
                        flex items-center justify-center flex-col gap-2 relative group focus-visible:ring-8 focus-visible:ring-blue-400`}
                      style={{ WebkitTapHighlightColor: 'transparent', touchAction: 'manipulation', width: clickerSize, height: clickerSize }}
                    >
                      <span className="pointer-events-none drop-shadow-md leading-tight">{clickerButtonText}</span>
                      <div className="absolute inset-0 rounded-full shadow-[inset_0_5px_15px_rgba(255,255,255,0.4)] pointer-events-none"></div>
                      <div className="absolute inset-0 rounded-full border-2 border-white/0 group-hover:border-white/30 group-hover:scale-105 transition-all duration-300 pointer-events-none"></div>
                    </button>
                  </div>
                  <div className="text-[10px] sm:text-xs font-medium opacity-40 px-4 text-center">Presiona el botón, Espacio o Enter.</div>
                </div>
              )}

              {/* RESULTADOS CLICKER */}
              {activeGame === 'clicker' && gamePhase === 'clicker-result' && (() => {
                const finalScore = clickerClicksRef.current;
                const avg = (finalScore / 60).toFixed(2);
                const medal = getClickerMedal(finalScore);
                const isNewRecord = finalScore >= (highScores['clicker'] || 0) && finalScore > 0;
                return (
                  <div className="absolute inset-0 z-30 flex flex-col items-center justify-center p-4 sm:p-6 bg-black/80 backdrop-blur-md overflow-y-auto">
                    <div className="w-full max-w-2xl flex flex-col items-center text-center animate-in slide-in-from-bottom-8 duration-500 bg-neutral-900 border border-white/10 p-5 md:p-8 rounded-3xl shadow-2xl my-auto">
                      {isNewRecord && (
                        <div className="inline-flex items-center gap-2 px-3 sm:px-4 py-1 sm:py-1.5 bg-yellow-400 text-black font-black uppercase text-[10px] sm:text-xs rounded-full mb-3 sm:mb-4 animate-bounce">
                          <Award size={14} /> ¡Nuevo Récord Personal!
                        </div>
                      )}
                      <h2 className="text-4xl sm:text-6xl md:text-7xl font-black mb-1">{finalScore}</h2>
                      <p className="text-[10px] sm:text-sm uppercase font-bold opacity-60 tracking-widest mb-4">Clicks Totales</p>
                      
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 sm:gap-3 w-full mb-4">
                        <div className="bg-black/20 p-2 sm:p-3 rounded-xl sm:rounded-2xl flex flex-col items-center"><span className="text-[9px] sm:text-[10px] uppercase font-bold opacity-50 mb-1">Promedio</span><span className="text-base sm:text-lg font-black">{avg} <span className="text-[9px] sm:text-[10px]">CPS</span></span></div>
                        <div className="bg-black/20 p-2 sm:p-3 rounded-xl sm:rounded-2xl flex flex-col items-center"><span className="text-[9px] sm:text-[10px] uppercase font-bold opacity-50 mb-1">Mejor Racha</span><span className="text-base sm:text-lg font-black">{clickerMaxCpsRef.current} <span className="text-[9px] sm:text-[10px]">CPS</span></span></div>
                        <div className="bg-black/20 p-2 sm:p-3 rounded-xl sm:rounded-2xl flex flex-col items-center col-span-2 md:col-span-2"><span className="text-[9px] sm:text-[10px] uppercase font-bold opacity-50 mb-1">Medalla Obtenida</span>
                          <div className="flex items-center gap-2"><span className="text-lg sm:text-xl">{medal.icon}</span><span className={`text-sm sm:text-base font-black bg-clip-text text-transparent bg-gradient-to-r ${medal.color}`}>{medal.name}</span></div>
                        </div>
                      </div>
                      <div className="w-full mb-4 sm:mb-6">
                        <p className="text-[9px] sm:text-[10px] uppercase font-bold opacity-50 text-left mb-1">Rendimiento (CPS por segundo)</p>
                        {renderClickerChart()}
                      </div>
                      <div className="flex flex-wrap justify-center gap-2 sm:gap-3 w-full">
                        <button onClick={startClickerCountdown} className="px-4 sm:px-6 py-2.5 sm:py-3 bg-blue-500 hover:bg-blue-600 text-white font-black rounded-xl text-xs sm:text-sm transition-all shadow-lg flex items-center gap-2 flex-1 min-w-[140px] justify-center"><RotateCcw size={16} /> Volver a Jugar</button>
                        <button onClick={() => handleShareScore('Click Challenge', finalScore)} className="px-4 sm:px-6 py-2.5 sm:py-3 bg-green-600 hover:bg-green-700 text-white font-black rounded-xl text-xs sm:text-sm transition-all shadow-lg flex items-center gap-2 flex-1 min-w-[130px] justify-center"><Share2 size={16} /> Compartir</button>
                        <button onClick={() => setGamePhase('rules')} className="px-4 sm:px-6 py-2.5 sm:py-3 bg-black/40 hover:bg-black/60 font-bold rounded-xl text-xs sm:text-sm transition-all flex items-center gap-2 flex-1 min-w-[100px] justify-center"><Home size={16} /> Menú</button>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* JUGANDO 2048 */}
              {activeGame === '2048' && gamePhase === 'playing' && (
                <div className={`w-full h-full flex ${landscape ? 'flex-row gap-4' : 'flex-col'} items-center justify-center p-2 pt-12 sm:pt-14 select-none touch-none relative`} onTouchStart={handleTouchStart} onTouchMove={handleTouchMove2048} style={{ touchAction: 'none' }} onTouchEnd={handleTouchEnd}>
                  {is2048Paused && renderUnifiedPauseOverlay(() => setIs2048Paused(false), () => setGamePhase('menu'))}
                  <div className="flex flex-col items-center">
                  <div className="flex justify-between items-center mb-2 px-1" style={{ width: board2048 }}>
                    <span className="text-[10px] sm:text-xs font-bold text-neutral-400">{isWon ? '✨ ¡2048 Conseguido! (Infinito)' : 'Combina fichas iguales'}</span>
                    <button onClick={undo2048} className="px-2.5 py-1 bg-neutral-800 hover:bg-neutral-700 text-xs font-bold text-yellow-400 rounded-lg flex items-center gap-1 shadow"><RotateCcw size={12} /> Deshacer</button>
                  </div>
                  <div className="grid grid-cols-4 grid-rows-4 gap-1.5 sm:gap-2.5 bg-[#161e31] p-2 sm:p-3 rounded-2xl border-2 border-[#2b3550] shadow-2xl relative z-10 box-border touch-none" style={{ width: board2048, height: board2048 }}>
                    {grid2048.map((row, r) => row.map((val, c) => (
                      <div key={`${r}-${c}-${val}`} style={{ ...tile2048Style(val), fontSize: Math.max(12, Math.floor(board2048 / 4 * (val >= 1000 ? 0.26 : val >= 100 ? 0.31 : 0.4))) }} className={`w-full h-full min-w-0 rounded-xl flex items-center justify-center font-black ${val === 0 ? '' : 'gz-pop gz-cell'}`}>
                        {val !== 0 ? val : ''}
                      </div>
                    )))}
                  </div>
                  
                  {!isMobile ? (
                    <p className="text-[10px] sm:text-[11px] text-neutral-500 mt-2 font-medium px-4 text-center">💡 En PC usa Teclas de Flecha / WASD</p>
                  ) : (
                    <p className="text-[11px] text-neutral-400 mt-3 font-semibold px-4 text-center">👆 Desliza en cualquier dirección para mover las fichas</p>
                  )}
                  </div>

                  {/* ON-SCREEN BUTTONS 2048 MOBILE */}
                  {SHOW_2048_DPAD && isMobile && (
                    <div className={`grid grid-cols-3 gap-2 w-[180px] z-10 shrink-0 ${landscape ? '' : 'mt-3'}`}>
                      <div />
                      <button onClick={() => move2048('up')} className="gz-pad bg-[#222c44]/90 active:bg-[#34415f] border border-[#34415f] text-amber-300 min-h-[56px] rounded-2xl flex items-center justify-center shadow-lg touch-manipulation"><ArrowUp size={24} /></button>
                      <div />
                      <button onClick={() => move2048('left')} className="gz-pad bg-[#222c44]/90 active:bg-[#34415f] border border-[#34415f] text-amber-300 min-h-[56px] rounded-2xl flex items-center justify-center shadow-lg touch-manipulation"><ArrowLeft size={24} /></button>
                      <button onClick={() => move2048('down')} className="gz-pad bg-[#222c44]/90 active:bg-[#34415f] border border-[#34415f] text-amber-300 min-h-[56px] rounded-2xl flex items-center justify-center shadow-lg touch-manipulation"><ArrowDown size={24} /></button>
                      <button onClick={() => move2048('right')} className="gz-pad bg-[#222c44]/90 active:bg-[#34415f] border border-[#34415f] text-amber-300 min-h-[56px] rounded-2xl flex items-center justify-center shadow-lg touch-manipulation"><ArrowRight size={24} /></button>
                    </div>
                  )}
                </div>
              )}

              {/* JUGANDO TETRIS */}
              {activeGame === 'tetris' && gamePhase === 'playing' && (() => {
                const ghostY = getTetrisGhostY();
                const displayGrid = tetrisGrid.map(row => [...row]);
                
                if (tetrisCurrent) {
                  for (let r = 0; r < tetrisCurrent.shape.length; r++) {
                    for (let c = 0; c < tetrisCurrent.shape[r].length; c++) {
                      if (tetrisCurrent.shape[r][c]) {
                        let gy = ghostY + r;
                        let gx = tetrisCurrent.x + c;
                        if (gy >= TETRIS_HIDDEN_ROWS && gy < TETRIS_ROWS + TETRIS_HIDDEN_ROWS && gx >= 0 && gx < TETRIS_COLS) {
                          if (displayGrid[gy][gx] === null) {
                            displayGrid[gy][gx] = 'ghost';
                          }
                        }
                      }
                    }
                  }
                  for (let r = 0; r < tetrisCurrent.shape.length; r++) {
                    for (let c = 0; c < tetrisCurrent.shape[r].length; c++) {
                      if (tetrisCurrent.shape[r][c]) {
                        let by = tetrisCurrent.y + r;
                        let bx = tetrisCurrent.x + c;
                        if (by >= TETRIS_HIDDEN_ROWS && by < TETRIS_ROWS + TETRIS_HIDDEN_ROWS && bx >= 0 && bx < TETRIS_COLS) {
                          displayGrid[by][bx] = tetrisCurrent.color;
                        }
                      }
                    }
                  }
                }

                const activeSet = new Set();
                if (tetrisCurrent) {
                  for (let rr = 0; rr < tetrisCurrent.shape.length; rr++) for (let cc = 0; cc < tetrisCurrent.shape[rr].length; cc++) {
                    if (tetrisCurrent.shape[rr][cc]) activeSet.add(`${tetrisCurrent.y + rr - TETRIS_HIDDEN_ROWS}-${tetrisCurrent.x + cc}`);
                  }
                }
                const lockSet = tetrisLockFx ? new Set(tetrisLockFx.set) : null;
                const miniPiece = (piece, px) => (
                  <div className="grid gap-px" style={{ gridTemplateColumns: `repeat(${piece.shape[0].length}, ${px}px)` }}>
                    {piece.shape.map((row, ri) => row.map((cell, ci) => (
                      <div key={`${ri}-${ci}`} className={cell ? 'gz-block' : ''} style={{ width: px, height: px, backgroundColor: cell ? piece.color : 'transparent', '--gz-glow': piece.color }} />
                    )))}
                  </div>
                );
                const fx = tetrisClearFx;
                const fxStrong = fx && fx.n >= 4;
                return (
                  <div className={`w-full h-full flex ${landscape ? 'flex-row' : 'flex-col'} items-center justify-center gap-2 px-2 pb-2 pt-12 sm:pt-14 select-none touch-none relative`}>
                    {isTetrisPaused && renderUnifiedPauseOverlay(() => setIsTetrisPaused(false), () => setGamePhase('menu'))}
                    
                    {isMobile && landscape && renderTetrisControls('left')}
                    <div className={`flex ${tetrisStrip ? 'flex-col items-center gap-2' : 'flex-row items-start justify-center gap-1 sm:gap-6'} max-w-full relative z-10 min-h-0`}>
                      {tetrisStrip && (
                        <div data-testid="tetris-strip" className="flex items-center gap-2 bg-[#161e31]/90 border border-[#2b3550] rounded-xl px-2 box-border" style={{ height: tetrisStripH - 8, width: tetrisCell * TETRIS_COLS + 16 }}>
                          <span className="font-black text-yellow-400 uppercase text-[11px] tracking-wider shrink-0">NEXT</span>
                          <div className="flex-1 min-w-0 grid grid-cols-3 gap-1.5 h-[calc(100%-10px)]">
                            {tetrisQueue.slice(0, 3).map((piece, idx) => (
                              <div key={idx} className={`min-w-0 bg-black/50 rounded-lg flex items-center justify-center border ${idx === 0 ? 'border-yellow-400/50' : 'border-neutral-800'} overflow-hidden`}>{miniPiece(piece, tetrisCell * TETRIS_COLS < 260 ? 8 : 10)}</div>
                            ))}
                          </div>
                        </div>
                      )}
                      {/* Panel izquierdo: ayuda de teclado (solo PC) para equilibrar el tablero con NEXT */}
                      {!tetrisStrip && !isMobile && (
                        <div className="flex flex-col gap-1.5 w-14 sm:w-28 bg-[#161e31]/90 p-1 sm:p-3 rounded-xl sm:rounded-2xl border border-[#2b3550] text-white text-[10px] sm:text-xs">
                          <span className="font-black text-yellow-400 uppercase tracking-normal sm:tracking-widest text-center text-[9px] sm:text-xs w-full block">TECLAS</span>
                          <p className="text-neutral-300 leading-snug">← → mover</p>
                          <p className="text-neutral-300 leading-snug">↑ rotar</p>
                          <p className="text-neutral-300 leading-snug">↓ bajar</p>
                          <p className="text-neutral-300 leading-snug">Espacio: caída</p>
                          {!gameFill && <button onClick={() => setIsTetrisPaused(true)} className="mt-1 py-1 bg-neutral-800 hover:bg-neutral-700 text-yellow-400 font-bold rounded-lg text-[9px] sm:text-xs">Pausa</button>}
                        </div>
                      )}

                      {/* Tablero Tetris Centrado */}
                      <div className={`bg-[#161e31] p-1 sm:p-2 rounded-2xl border-2 border-[#2b3550] shadow-2xl flex flex-col justify-center shrink-0 touch-none ${fx && fx.n >= 3 ? 'animate-shake' : ''}`} onTouchStart={handleTouchStart} onTouchEnd={handleTouchEnd}>
                        <div 
                          className="grid bg-[#0c111c] rounded-xl overflow-hidden border border-[#243049] relative"
                          style={{ 
                            gridTemplateColumns: `repeat(${TETRIS_COLS}, minmax(0, 1fr))`, 
                            gridTemplateRows: `repeat(${TETRIS_ROWS}, minmax(0, 1fr))`,
                            width: `${tetrisCell * TETRIS_COLS}px`,
                            height: `${tetrisCell * TETRIS_ROWS}px`
                          }}
                        >
                          {displayGrid.slice(TETRIS_HIDDEN_ROWS).map((row, r) => row.map((cell, c) => (
                            <div 
                              key={`${r}-${c}`} 
                              className={`w-full h-full ${
                                cell === 'ghost' ? 'border border-dashed border-white/25 bg-white/5 rounded-[3px]' : cell ? `gz-block ${activeSet.has(`${r}-${c}`) ? (tetrisRotTick % 2 ? 'gz-rot-a' : 'gz-rot-b') : ''} ${lockSet && lockSet.has(`${r}-${c}`) ? 'gz-lock' : ''}` : 'border border-white/[0.035]'
                              }`}
                              style={cell && cell !== 'ghost' ? { backgroundColor: cell, '--gz-glow': cell } : undefined}
                            />
                          )))}
                          {fx && (
                            <>
                              {fx.rows.map((row) => (
                                <React.Fragment key={`fx-${fx.id}-${row.r}`}>
                                  <div className="gz-rowflash" style={{ top: row.r * tetrisCell, height: tetrisCell }} />
                                  {row.cells.map((col, ci) => [0, 1].map((k) => (
                                    <span
                                      key={`${ci}-${k}`}
                                      className="gz-spark"
                                      style={{
                                        left: ci * tetrisCell + tetrisCell / 3, top: row.r * tetrisCell + tetrisCell / 3,
                                        width: Math.max(4, tetrisCell / 3), height: Math.max(4, tetrisCell / 3), backgroundColor: col,
                                        '--dx': `${(((ci * 53 + k * 29 + row.r * 7) % 100) - 50) * (fxStrong ? 2.2 : 1.4)}px`,
                                        '--dy': `${-(20 + ((ci * 31 + k * 17) % 70)) * (fxStrong ? 1.6 : 1)}px`,
                                      }}
                                    />
                                  )))}
                                </React.Fragment>
                              ))}
                              {fx.n >= 2 && (
                                <div className="gz-banner text-center" style={{ top: (fx.rows.reduce((a, rw) => a + rw.r, 0) / fx.rows.length + 0.5) * tetrisCell, fontSize: Math.max(16, tetrisCell * (fxStrong ? 1.1 : 0.85)) }}>
                                  {['', '', 'DOBLE', 'TRIPLE', '¡TETRIS!'][Math.min(fx.n, 4)]}
                                  {fx.combo > 1 && <div style={{ fontSize: '0.5em', color: '#fde047' }}>COMBO x{fx.combo}</div>}
                                </div>
                              )}
                            </>
                          )}
                          {tetrisLevelUp && (
                            <div key={tetrisLevelUp.id} data-testid="tetris-levelup" role="status" aria-live="polite" className="gz-levelup text-center" style={{ top: '30%', fontSize: Math.max(14, tetrisCell * 0.78) }}>
                              <div className="gz-levelup-badge">¡SUBISTE DE NIVEL!</div>
                              <div className="gz-levelup-num">NIVEL {tetrisLevelUp.level}</div>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Panel Derecho (Next) */}
                      {!tetrisStrip && (
                      <div className="flex flex-col gap-2 w-14 sm:w-28 bg-[#161e31]/90 p-1 sm:p-3 rounded-xl sm:rounded-2xl border border-[#2b3550] text-white text-[10px] sm:text-xs">
                        <span className="font-black text-yellow-400 uppercase tracking-normal sm:tracking-widest text-center text-[9px] sm:text-xs w-full block">NEXT</span>
                        <div className="flex flex-col gap-1 sm:gap-2 overflow-y-auto max-h-[220px] sm:max-h-[340px] pr-1 custom-scrollbar">
                          {tetrisQueue.slice(0, 4).map((piece, idx) => (
                            <div key={idx} className="w-full h-10 sm:h-14 bg-black/50 rounded-lg sm:rounded-xl flex items-center justify-center border border-neutral-800 p-1">
                              <div className="grid gap-0.5" style={{ gridTemplateColumns: `repeat(${piece.shape[0].length}, 1fr)` }}>
                                {piece.shape.map((row, ri) => row.map((cell, ci) => (
                                  <div key={`${ri}-${ci}`} className={`w-1.5 h-1.5 sm:w-2.5 sm:h-2.5 ${cell ? 'gz-block' : 'opacity-0'}`} style={{ backgroundColor: cell ? piece.color : 'transparent' }} />
                                )))}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                      )}
                    </div>

                    {isMobile && landscape && renderTetrisControls('right')}
                    {isMobile && !landscape && renderTetrisControls('both')}
                  </div>
                );
              })()}

              {/* JUGANDO NINJA CUT */}
              {activeGame === 'ninja' && gamePhase === 'playing' && (
                <div className="w-full h-full relative select-none touch-none overflow-hidden flex flex-col">
                  <div className="absolute top-2 sm:top-3 left-2 sm:left-3 right-12 sm:right-16 z-20 flex justify-between items-center pointer-events-none px-3 sm:px-4 py-1.5 sm:py-2 gz-hud backdrop-blur-md rounded-xl text-white font-bold text-[10px] sm:text-xs mt-12 sm:mt-0">
                    <div>Puntos: <span className="text-yellow-400 text-xs sm:text-sm font-black">{score}</span></div>
                    {ninjaMode === 'classic' && (
                      <div className="flex gap-0.5 sm:gap-1 items-center">
                        {[1, 2, 3].map(heartIndex => (
                          <span key={heartIndex} className="text-sm sm:text-base relative inline-block">
                            {heartIndex <= ninjaLives ? '❤️' : '🖤'}
                          </span>
                        ))}
                      </div>
                    )}
                    {ninjaMode === 'arcade' && <div>⏱️ <span className="text-yellow-400 font-black">{ninjaTimeLeft}s</span></div>}
                    
                    <div className="flex gap-1 sm:gap-2 pointer-events-auto">
                      <button onClick={() => setNinjaPausedState(true)} className="p-1.5 bg-neutral-800 hover:bg-neutral-700 rounded-lg text-yellow-400 flex items-center gap-1" title="Pausar">
                        <Pause size={14} />
                      </button>
                      <button onClick={() => setIsEffectsMuted(!isEffectsMuted)} className="p-1.5 bg-neutral-800 hover:bg-neutral-700 rounded-lg">
                        {isEffectsMuted ? <VolumeX size={14} /> : <Volume2 size={14} />}
                      </button>
                    </div>
                  </div>

                  {isNinjaPaused && renderUnifiedPauseOverlay(() => setNinjaPausedState(false), () => { setNinjaPausedState(false); setGamePhase('menu'); })}

                  {comboPopup && (
                    <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 z-30 pointer-events-none animate-bounce">
                      <span className="text-xl sm:text-3xl font-black text-yellow-400 drop-shadow-[0_0_15px_rgba(250,204,21,0.8)] uppercase">{comboPopup}</span>
                    </div>
                  )}

                  <canvas 
                    ref={canvasRef}
                    onMouseDown={handleNinjaPointerDown}
                    onMouseMove={handleNinjaPointerMove}
                    onMouseUp={handleNinjaPointerUp}
                    onMouseLeave={handleNinjaPointerUp}
                    onTouchStart={handleNinjaPointerDown}
                    onTouchMove={handleNinjaPointerMove}
                    onTouchEnd={handleNinjaPointerUp}
                    className="w-full h-full cursor-crosshair touch-none absolute inset-0 rounded-2xl"
                  />
                </div>
              )}

              {/* JUGANDO MEMORY */}
              {activeGame === 'memory' && gamePhase === 'playing' && (() => {
                const mcfg = getMemoryLevelConfig(memLevel);
                const lowTime = memTimeLeft <= Math.max(8, Math.round(mcfg.seconds * 0.2));
                const pct = Math.max(0, Math.min(100, (memTimeLeft / mcfg.seconds) * 100));
                const cell = Math.floor(memorySize / Math.max(mcfg.cols, mcfg.rows));
                const iconCls = mcfg.cols >= 6 ? 'w-[58%] h-[58%]' : 'w-[56%] h-[56%]';
                return (
                <div className="w-full h-full flex flex-col p-2 sm:p-4 pt-14 sm:pt-16 relative overflow-hidden">
                  <div className="w-full max-w-[calc(100%-4rem)] mx-auto flex justify-between items-center bg-neutral-900 border border-neutral-800 px-2 sm:px-3 py-1.5 rounded-xl shadow-md text-white font-bold z-10 shrink-0 mb-1">
                    <div className="flex gap-1.5 sm:gap-3 items-center text-[10px] sm:text-xs">
                      <span data-testid="memory-level" className="px-1.5 py-0.5 rounded-md bg-fuchsia-600 text-white font-black">Nivel {memLevel}</span>
                      <span data-testid="memory-timer" className={`flex items-center gap-1 ${lowTime ? 'text-red-400 animate-pulse' : ''}`}><Clock size={12} className={lowTime ? 'text-red-400' : 'text-yellow-400'}/> {formatTime(memTimeLeft)}</span>
                      <span className="flex items-center gap-1 hidden sm:flex"><RotateCcw size={12} className="text-blue-400"/> Mov: {memStats.moves}</span>
                      <span className="flex items-center gap-1 text-red-400 hidden sm:flex">❌ Err: {memStats.errors}</span>
                    </div>
                    <div className="text-[10px] sm:text-xs">Pts: <span className="text-yellow-400 font-black">{score}</span></div>
                    <div className="flex gap-1 sm:gap-2">
                       <button onClick={useMemoryHint} disabled={memStats.hints === 0 || isMemoryPaused} className="px-2 py-1 bg-neutral-800 hover:bg-neutral-700 disabled:opacity-50 rounded-lg flex items-center gap-1 text-[10px] sm:text-xs border border-yellow-500/30 text-white">
                          <Lightbulb size={12} className="text-yellow-400" /> <span className="hidden sm:inline">({memStats.hints})</span>
                       </button>
                       <button onClick={() => setIsMemoryPaused(!isMemoryPaused)} className="px-2 py-1 bg-neutral-800 hover:bg-neutral-700 rounded-lg flex items-center gap-1 text-[10px] sm:text-xs text-yellow-400">
                          <Pause size={12} /> <span className="hidden sm:inline">Pausa</span>
                       </button>
                    </div>
                  </div>
                  <div className="w-full max-w-[calc(100%-4rem)] mx-auto mb-2 shrink-0 z-10" role="progressbar" aria-label="Tiempo del nivel" aria-valuemin={0} aria-valuemax={mcfg.seconds} aria-valuenow={memTimeLeft}>
                    <div className="h-2 rounded-full bg-neutral-800 overflow-hidden">
                      <div data-testid="memory-timebar" className={`h-full rounded-full transition-all duration-1000 ease-linear ${lowTime ? 'bg-red-500 animate-pulse' : 'bg-emerald-400'}`} style={{ width: `${pct}%` }} />
                    </div>
                    <div className="flex justify-between text-[10px] mt-0.5 font-bold">
                      <span className="text-neutral-400">{mcfg.theme} · {mcfg.cards} cartas</span>
                      <span role="status" aria-live="polite" className="text-red-400">{lowTime ? '¡Date prisa!' : ''}</span>
                      {memStreak >= 2 ? <span data-testid="memory-streak" className="text-orange-300">🔥 Racha x{memStreak}</span> : <span />}
                    </div>
                  </div>

                  {isMemoryPaused && !isWon && !memLevelDone && renderUnifiedPauseOverlay(() => setIsMemoryPaused(false), () => setGamePhase('menu'))}

                  {memLevelDone && (
                    <div data-testid="memory-level-complete" role="status" className="absolute inset-0 z-40 flex items-center justify-center bg-neutral-950/85 backdrop-blur-sm p-4">
                      <div className="text-center text-white bg-gradient-to-br from-fuchsia-600 to-indigo-700 border border-white/30 rounded-3xl px-6 py-5 shadow-2xl max-w-xs w-full" style={{ animation: 'gz-pop .5s ease-out' }}>
                        <p className="text-2xl font-black uppercase">¡Nivel {memLevelDone.level} completado!</p>
                        <div className="flex gap-1.5 justify-center my-2">{[1, 2, 3].map((st) => <span key={st} className={`text-3xl ${st <= memLevelDone.stars ? 'drop-shadow-[0_0_10px_rgba(250,204,21,0.9)]' : 'opacity-30 grayscale'}`}>⭐</span>)}</div>
                        <p className="text-sm font-bold">Bono: <span className="text-yellow-300">+{memLevelDone.bonus}</span> <span className="text-white/70 text-xs">(tiempo +{memLevelDone.timeBonus})</span></p>
                        <p className="text-xs text-white/80 mt-1">Siguiente: nivel {memLevelDone.level + 1} · {getMemoryLevelConfig(memLevelDone.level + 1).cards} cartas · {getMemoryLevelConfig(memLevelDone.level + 1).theme}</p>
                        <button type="button" data-testid="memory-next-level" onClick={advanceMemory} className="mt-3 px-5 py-2.5 rounded-xl bg-yellow-400 text-black font-black text-xs uppercase hover:scale-105 transition-all">Siguiente nivel</button>
                      </div>
                    </div>
                  )}

                  {/* CAJA DE MEMORAMA: celdas cuadradas calculadas para que la cuadrícula nunca se desborde */}
                  <div className="flex-1 w-full flex items-center justify-center min-h-0 overflow-hidden my-auto p-1">
                     <div className="grid gap-1.5 sm:gap-2 mx-auto" data-testid="memory-grid"
                         style={{
                            width: cell * mcfg.cols, height: cell * mcfg.rows,
                            gridTemplateColumns: `repeat(${mcfg.cols}, minmax(0, 1fr))`,
                            gridTemplateRows: `repeat(${mcfg.rows}, minmax(0, 1fr))`
                         }}>
                      {memoryCards.map((card, idx) => {
                        const isFlipped = card.flipped || memoryMatched.includes(idx) || card.isHint;
                        const art = MEMORY_ICON_BY_ID[card.content];
                        const ArtIcon = art && art.Icon;
                        return (
                          <div key={card.id}
                               data-testid="memory-card"
                               data-card-id={card.content}
                               onClick={() => handleFlipCard(idx)}
                               className={`w-full h-full cursor-pointer ${card.errorAnim ? 'animate-shake' : ''}`}
                               style={{ perspective: '1000px', touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }}>
                            <div className={`w-full h-full absolute transition-all duration-500 rounded-md sm:rounded-lg shadow-sm border ${memoryMatched.includes(idx) ? 'border-emerald-300 shadow-[0_0_8px_rgba(110,231,183,0.45)]' : 'border-[#34415f]'}`}
                                 style={{ transformStyle: 'preserve-3d', transform: isFlipped ? 'rotateY(180deg)' : 'rotateY(0deg)', transformOrigin: 'center center' }}>
                              <div className="absolute w-full h-full backface-hidden bg-gradient-to-br from-[#27324d] to-[#161e31] rounded-md sm:rounded-lg flex items-center justify-center overflow-hidden hover:border-amber-300 transition-colors"
                                   style={{ backfaceVisibility: 'hidden' }}>
                                <Sparkles className="absolute text-yellow-400/30 w-1/3 h-1/3" />
                              </div>
                              <div className="absolute w-full h-full backface-hidden rounded-md sm:rounded-lg flex items-center justify-center bg-[#eee6d6] text-neutral-800"
                                   style={{ backfaceVisibility: 'hidden', transform: 'rotateY(180deg)' }}>
                                {ArtIcon ? <ArtIcon className={`${iconCls} ${memoryMatched.includes(idx) ? 'animate-bounce' : ''}`} style={{ color: art.color }} aria-hidden="true" /> : null}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
                );
              })()}

              {/* GAMEOVER PARA 2048, TETRIS, MEMORY Y NINJA */}
              {gamePhase === 'gameover' && activeGame !== 'clicker' && (
                <div className="absolute inset-0 bg-neutral-950/95 z-50 flex flex-col items-center justify-center p-4 sm:p-6 text-center text-white rounded-2xl backdrop-blur-md overflow-y-auto">
                  <div className="my-auto w-full flex flex-col items-center py-4">
                    <h3 className={`text-2xl sm:text-3xl font-black mb-2 uppercase ${isWon ? 'text-green-400' : 'text-red-500'}`}>{isWon ? '🎉 ¡Victoria!' : '💥 ¡Partida Finalizada!'}</h3>
                    
                    {activeGame === 'memory' && isWon && (
                      <div className="flex gap-2 mb-4">
                         {[1, 2, 3].map(star => (
                           <div key={star} className={`text-3xl sm:text-4xl ${star <= memoryStars ? 'text-yellow-400 scale-110 drop-shadow-[0_0_10px_rgba(250,204,21,0.8)]' : 'text-neutral-700 opacity-50'} transition-all duration-500 transform`}>
                             ⭐
                           </div>
                         ))}
                      </div>
                    )}

                    {activeGame === 'memory' && !isWon && (
                      <p data-testid="memory-timeup" className="text-sm font-bold text-orange-300 mb-3">⏱️ Se acabó el tiempo en el Nivel {memLevel}</p>
                    )}
                    <p className="text-xs sm:text-sm text-neutral-300 mb-2">Puntuación obtenida: <strong className="text-yellow-400 text-xl sm:text-2xl block mt-1">{score}</strong></p>
                    {(activeGame === 'memory' || activeGame === 'tetris' || activeGame === '2048') && (
                      <p data-testid="personal-record" className="text-xs text-neutral-400 mb-5">🏆 Tu récord personal: <b className="text-yellow-300">{highScores[activeGame] || 0}</b> — ¡vuelve a intentarlo para superarlo!</p>
                    )}

                    {/* FUTURO: ANUNCIO / VIDEO PROMOCIONAL DE CAPIBARAML (Memorama, Tetris y 2048).
                        Aquí se mostrará el video para continuar/reintentar el nivel o punto actual.
                          - Video completado  -> continuar/reintentar el nivel o punto actual conservando el progreso.
                          - Video quitado, cerrado o cancelado sin completarse -> restartFromBeginning() (juego completo desde el principio).
                        Mientras no exista el video, el botón de abajo ya aplica la regla de "cancelado": reinicia desde el principio.
                        El récord personal nunca se borra. */}
                    <div className="flex flex-wrap gap-2 sm:gap-3 justify-center w-full max-w-md">
                      <button data-testid="restart-from-beginning" onClick={restartFromBeginning} className="px-4 sm:px-5 py-2.5 sm:py-3 bg-yellow-400 text-black font-black rounded-xl text-xs uppercase shadow-lg hover:scale-105 transition-all flex items-center gap-2 flex-1 justify-center min-w-[140px]"><RotateCcw size={16} /> Volver a Jugar</button>
                      <button onClick={() => handleShareScore(activeGame === '2048' ? '2048 Classic' : activeGame === 'tetris' ? 'Cyber Tetris Pro' : activeGame === 'memory' ? 'Memoria Pro' : 'Ninja Cut', score)} className="px-4 sm:px-5 py-2.5 sm:py-3 bg-green-600 hover:bg-green-700 text-white font-black rounded-xl text-xs uppercase shadow-lg transition-all flex items-center gap-2 flex-1 justify-center min-w-[140px]"><Share2 size={16} /> Compartir</button>
                      <button onClick={() => setGamePhase('menu')} className="px-4 sm:px-5 py-2.5 sm:py-3 bg-neutral-800 text-neutral-300 font-bold rounded-xl text-xs hover:bg-neutral-700 transition-all border border-neutral-700 flex items-center gap-2 justify-center w-full"><Home size={16} /> Menú Principal</button>
                    </div>
                  </div>
                </div>
              )}

            </div>
          </div>

          {/* COLUMNA DERECHA: TOP GLOBAL + GANADORES DEL MES */}
          <div
            role={exclusive ? 'dialog' : undefined}
            aria-label={exclusive ? 'Ranking y récords' : undefined}
            className={exclusive
              ? (showRank
                ? 'visible fixed inset-x-2 top-16 bottom-16 sm:inset-auto sm:right-4 sm:top-20 sm:bottom-4 sm:w-80 z-[98] overflow-y-auto overscroll-contain rounded-2xl bg-neutral-950 border border-neutral-700 p-3 flex flex-col gap-4 shadow-2xl'
                : 'hidden')
              : 'w-full max-w-sm xl:w-64 shrink-0 flex flex-col gap-6 order-3'}
          >
            {exclusive && showRank && (
              <button type="button" onClick={() => setShowRank(false)} aria-label="Cerrar ranking" className="self-end min-h-[44px] px-4 rounded-xl bg-neutral-800 text-white font-black text-xs border border-neutral-600">✕ Cerrar</button>
            )}
            
            {/* TOP GLOBAL MENSUAL */}
            <div className="bg-gradient-to-b from-blue-600 to-blue-950 rounded-2xl p-5 text-white shadow-lg border border-blue-500 flex flex-col gap-3">
              <h3 className="text-center font-black text-sm uppercase tracking-wider mb-2 flex items-center justify-center gap-2">
                <Trophy className="w-4 h-4 text-yellow-400" /> TUS RÉCORDS
              </h3>
              {hasAnyRecord ? (
                <div className="space-y-2">
                  {myRecords.map((record, index) => (
                    <div key={record.key} className={`flex justify-between items-center p-2 rounded-xl text-xs ${record.key === activeGame ? 'bg-yellow-400 text-black font-bold shadow' : 'bg-black/30'}`}>
                      <span>#{index + 1} {record.name}</span>
                      <span className="font-black">{record.score}</span>
                    </div>
                  ))}
                  <p className="text-[10px] text-blue-200/80 text-center pt-1">Guardados en este dispositivo.</p>
                </div>
              ) : (
                <p className="text-[11px] text-center text-blue-50 py-4 italic">
                  Aún no tienes récords. Juega una partida y aquí verás tu mejor puntuación de cada juego.
                </p>
              )}
            </div>

            {/* APARTADO: GANADORES DEL MES */}
            <div className="bg-gradient-to-b from-purple-900 to-neutral-950 rounded-2xl p-5 text-white shadow-lg border border-purple-500 flex flex-col gap-3">
              <h3 className="text-center font-black text-sm uppercase tracking-wider mb-2 flex items-center justify-center gap-2">
                <Calendar className="w-4 h-4 text-yellow-400" /> TUS MESES ANTERIORES
              </h3>
              
              {Object.keys(monthlyWinners).length === 0 ? (
                <p className="text-[11px] text-center text-purple-100 py-4 italic">
                  Aún no hay meses anteriores. Al terminar cada mes guardaremos aquí tus mejores puntuaciones.
                </p>
              ) : (
                <div className="space-y-3 max-h-56 overflow-y-auto pr-1 custom-scrollbar">
                  {Object.entries(monthlyWinners).map(([monthName, data], idx) => (
                    <div key={idx} className="bg-black/40 rounded-xl p-3 border border-purple-500/30 text-xs">
                      <p className="font-black text-yellow-400 mb-1 border-b border-purple-500/20 pb-1">📅 {monthName}</p>
                      <p className="text-[10px] text-purple-200 mb-2">Jugador: <span className="font-bold text-white">@{data.user}</span></p>
                      <div className="space-y-1">
                        {Object.entries(data.scores || {}).map(([gKey, gScore], sIdx) => (
                          <div key={sIdx} className="flex justify-between items-center text-[10px] text-purple-300">
                            <span className="capitalize">{gKey}:</span>
                            <span className="font-black text-yellow-300">{gScore} pts</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

          </div>

        </div>

      </div>
      
      <style dangerouslySetInnerHTML={{__html: `
        @keyframes shake {
          0%, 100% { transform: translateX(0); }
          25% { transform: translateX(-5px) rotate(-5deg); }
          50% { transform: translateX(5px) rotate(5deg); }
          75% { transform: translateX(-5px) rotate(-5deg); }
        }
        .animate-shake {
          animation: shake 0.4s ease-in-out;
        }
        .backface-hidden {
          backface-visibility: hidden;
          -webkit-backface-visibility: hidden;
        }
        .custom-scrollbar::-webkit-scrollbar { width: 4px; }
        html.games-full, html.games-full body { overflow: hidden !important; overscroll-behavior: none !important; }
        html.games-full .fixed:not([data-game-full]), html.games-full .sticky, html.games-full header, html.games-full nav { visibility: hidden !important; }
        .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: rgba(150,150,150,0.3); border-radius: 10px; }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: rgba(150,150,150,0.5); }
      `}} />
    </div>
  );
}

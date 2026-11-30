// src/siteConfig.js
// Datos oficiales de la marca. SOLO edita este archivo para agregar/quitar redes:
//  - El pie de página (App.js) muestra todas las redes que tengan `url`.
//  - Para SEO, copia las mismas URLs al arreglo "sameAs" del bloque JSON-LD de public/index.html.
// Deja `url: ''` en las redes que aún no tengas: no se muestran ni se publican.
export const SITE = {
  name: 'CapiBaraML',
  url: 'https://capibaraml.com',
  logo: 'https://capibaraml.com/logo.png',
};

export const SOCIAL_LINKS = [
  { id: 'whatsapp', name: 'WhatsApp', url: 'https://chat.whatsapp.com/IRASJWGThXcLi0VcBLolUi?mode=hqrt1', color: 'bg-[#16803f] hover:bg-[#126a35]' },
  { id: 'telegram', name: 'Telegram', url: 'https://t.me/+QFHGS37AyAk5M2Ex', color: 'bg-[#229ED9] hover:bg-[#1a8ac2]' },
  { id: 'facebook', name: 'Facebook', url: 'https://www.facebook.com/share/1RpfPkSzit/', color: 'bg-[#1877F2] hover:bg-[#1367d5]' },
  { id: 'youtube', name: 'YouTube', url: 'https://www.youtube.com/@CazaOfertasML06', color: 'bg-[#FF0000] hover:bg-[#cc0000]' },
  { id: 'instagram', name: 'Instagram', url: '', color: 'bg-[#C13584] hover:bg-[#a52b72]' }, // ← pon aquí tu URL de Instagram
  { id: 'tiktok', name: 'TikTok', url: '', color: 'bg-black hover:bg-neutral-800' }, // ← pon aquí tu URL de TikTok
];

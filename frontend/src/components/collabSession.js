// Sesión del portal de colaboradores. Clave y almacenamiento propios: no se mezcla con la sesión admin ni con la de usuarios.
export const COLLAB_TOKEN_KEY = 'CapiBaraCollabToken';
export const COLLAB_PORTAL_HASH = '#/colaboradores';
export const readCollabToken = () => { try { return window.sessionStorage.getItem(COLLAB_TOKEN_KEY) || ''; } catch (e) { return ''; } };
export const saveCollabToken = (t) => {
  try { if (t) window.sessionStorage.setItem(COLLAB_TOKEN_KEY, t); else window.sessionStorage.removeItem(COLLAB_TOKEN_KEY); } catch (e) { /* sin almacenamiento */ }
};

// Descarga/visualización de archivos protegidos (se piden con el token y se entregan como Blob).
export function saveBlobAs(blob, fileName) {
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = fileName || 'comprobante'; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  setTimeout(() => window.URL.revokeObjectURL(url), 60000);
}
export function openBlobInTab(blob, targetWindow) {
  const url = window.URL.createObjectURL(blob);
  if (targetWindow && !targetWindow.closed) targetWindow.location.href = url;
  else window.open(url, '_blank', 'noopener');
  setTimeout(() => window.URL.revokeObjectURL(url), 120000);
}
export const MONTHS_ES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export const PAYMENT_MAX_MB = 6;
export const PAYMENT_EXTS = ['.pdf', '.xlsx', '.xlsm', '.csv'];
export const fmtBytes = (n) => { const v = Number(n) || 0; return v >= 1048576 ? `${(v / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(v / 1024))} KB`; };

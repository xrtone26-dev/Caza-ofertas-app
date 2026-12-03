// Punto de entrada: el portal privado de colaboradores (#/colaboradores) vive aparte del sitio público.
// El sitio (App) no se modifica ni se monta mientras el colaborador está en su portal.
import React, { useEffect, useState } from 'react';
import App, { BACKEND_URL } from './App';
import CollaboratorPortal from './components/CollaboratorPortal';

const isPortalHash = (h) => /^#\/colaboradores(\/|\?|$)/i.test(String(h || ''));

export default function Root() {
  const [portal, setPortal] = useState(() => isPortalHash(window.location.hash));
  useEffect(() => {
    const onHash = () => setPortal(isPortalHash(window.location.hash));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  return portal ? <CollaboratorPortal API={BACKEND_URL} /> : <App />;
}

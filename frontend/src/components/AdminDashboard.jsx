import React, { useState, useRef, useMemo } from 'react';
import { X, Plus, Edit2, Trash2, Video, Copy, ShoppingCart, Image as ImageIcon, Star, Lock, Sparkles, CreditCard, BarChart3, Users } from 'lucide-react';
import axios from 'axios';
import CouponsAdminBank from './CouponsAdminBank';
import MetricsPanel from './MetricsPanel';
import CollaboratorsAdmin from './CollaboratorsAdmin';

export const decodeCoupon = (offer) => {
  let expires_at = offer.expires_at;
  let description = offer.description || '';
  const match = description.match(/\|\|exp:(.*?)\|\|/);
  if (match) {
    if (match[1]) expires_at = match[1];
    description = description.replace(match[0], '').trim();
  }
  return { ...offer, expires_at, description };
};

export default function AdminDashboard({
  showAdminLogin,
  setShowAdminLogin,
  showAdminPanel,
  setShowAdminPanel,
  adminPassword,
  setAdminPassword,
  isAuthenticated,
  setIsAuthenticated,
  API,
  getSafeId,
  loadPublicOffers,
  loadPublicProducts,
  tiktokVideos,
  setTiktokVideos,
  maintenanceOn = false,
  setMaintenanceOn = () => {},
}) {
  // Sesión del panel: el backend entrega un token firmado al iniciar sesión.
  // La contraseña ya nunca viaja en la URL; el token se guarda solo en memoria.
  const adminTokenRef = useRef('');
  const adminHttp = useMemo(() => {
    const instance = axios.create({ baseURL: API });
    instance.interceptors.request.use((config) => {
      if (adminTokenRef.current) {
        config.headers = { ...(config.headers || {}), Authorization: `Bearer ${adminTokenRef.current}` };
      }
      return config;
    });
    instance.interceptors.response.use(
      (response) => response,
      (error) => {
        const url = error?.config?.url || '';
        if (error?.response?.status === 401 && adminTokenRef.current && !url.includes('/admin/login') && !url.includes('/admin/change-password')) {
          adminTokenRef.current = '';
          setIsAuthenticated(false);
          setShowAdminPanel(false);
          alert('Tu sesión de administrador expiró. Vuelve a iniciar sesión.');
        }
        return Promise.reject(error);
      }
    );
    return instance;
  }, [API]);

  const [allOffers, setAllOffers] = useState([]);
  const [allProducts, setAllProducts] = useState([]);
  const [adminSection, setAdminSection] = useState('offers');
  const [maintenanceBusy, setMaintenanceBusy] = useState(false);

  const toggleMaintenance = async () => {
    if (maintenanceBusy) return;
    const next = !maintenanceOn;
    setMaintenanceBusy(true);
    // PUT primero; si el navegador/servidor lo rechaza (CORS o 405) se prueba PATCH y POST.
    const methods = ['put', 'patch', 'post'];
    let lastError = null;
    for (const method of methods) {
      try {
        const { data } = await adminHttp[method]('/admin/maintenance', { enabled: next });
        setMaintenanceOn(Boolean(data?.maintenance));
        setMaintenanceBusy(false);
        return;
      } catch (error) {
        lastError = error;
        const status = error?.response?.status;
        if (status && status !== 405 && status !== 404) break; // error real del servidor: no reintentar
      }
    }
    setMaintenanceBusy(false);
    const status = lastError?.response?.status;
    if (status === 401) return; // el interceptor ya avisó de la sesión expirada
    const detail = lastError?.response?.data?.detail;
    const detailText = typeof detail === 'string' ? detail : detail ? JSON.stringify(detail) : '';
    let message;
    if (status) {
      message = `No se pudo cambiar el modo mantenimiento (HTTP ${status}${detailText ? `: ${detailText}` : ''}).`;
      if (status === 404 || status === 405) message += ' El backend en Render aún no tiene el endpoint /admin/maintenance: vuelve a desplegar backend/server.py.';
    } else {
      message = `No se pudo cambiar el modo mantenimiento: sin respuesta del servidor (${lastError?.message || 'error de red'}). Puede ser que Render esté despertando, que el backend no esté actualizado o un bloqueo CORS (el backend debe permitir PUT desde este dominio).`;
    }
    alert(message);
  };
  const [showAddOfferModal, setShowAddOfferModal] = useState(false);
  const [editingOffer, setEditingOffer] = useState(null);
  
  const [showAddProductModal, setShowAddProductModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  
  const [showAddPromoModal, setShowAddPromoModal] = useState(false);
  const [editingPromo, setEditingPromo] = useState(null);
  
  const [showDeleteAllProductsModal, setShowDeleteAllProductsModal] = useState(false);
  const [isDeletingAll, setIsDeletingAll] = useState(false); 

  const [showAddVideoModal, setShowAddVideoModal] = useState(false);
  const [editingVideo, setEditingVideo] = useState(null);
  const [videoFormTitle, setVideoFormTitle] = useState('');
  const [videoFormUrl, setVideoFormUrl] = useState('');
  const [videoFormBuyUrl, setVideoFormBuyUrl] = useState('');
  const [videoFormImageUrl, setVideoFormImageUrl] = useState('');

  const [loginMode, setLoginMode] = useState('login');
  const [recoverIdentifier, setRecoverIdentifier] = useState('');
  const [changePwData, setChangePwData] = useState({ current_password: '', new_password: '' });

  const [newOffer, setNewOffer] = useState({
    type: 'cupon',
    title: '',
    description: '',
    code: '',
    min_purchase: '',
    max_discount: '',
    link: '',
    expires_at: '',
    giro: '',
    active: true,
  });

  const [newProduct, setNewProduct] = useState({
    title: '',
    description: '',
    original_price: '',
    discount_price: '',
    discount_percentage: '',
    coupon: '',
    affiliate_link: '',
    image_url: '',
    is_exclusive: false,
    active: true,
    installments_text: '',
    features: '',
    specs: '',
  });

  const [newPromo, setNewPromo] = useState({
    title: '',
    promo_subtitle: '',
    model_capacity: '',
    original_price: '',
    discount_price: '',
    coupon1_desc: '',
    coupon1_code: '',
    coupon2_desc: '',
    coupon2_code: '',
    msi_text: '',
    shipping_text: '',
    affiliate_earning: '',
    affiliate_desc: '',
    affiliate_link: '',
    image_url: '',
    is_promo_card: true,
    active: true
  });

  const formatCurrencyInput = (value) => {
    if (value === undefined || value === null) return '';
    const rawDigits = String(value).replace(/\D/g, '');
    if (!rawDigits) return '';
    return '$' + Number(rawDigits).toLocaleString('en-US');
  };

  const parsePrice = (value) => {
    if (value === undefined || value === null || value === '') return 0.0;
    return parseFloat(String(value).replace(/,/g, ''));
  };

  const loadAllOffers = async () => {
    try {
      const response = await adminHttp.get(`/admin/offers`, {
        params: { t: Date.now() },
      });
      
      const decodedOffers = response.data.map(decodeCoupon);
      const now = new Date();

      // Filtrar cupones: solo mantener los que NO hayan expirado
      const activeNonExpiredOffers = decodedOffers.filter((offer) => {
        if (!offer.expires_at) return true;
        const expireDate = new Date(offer.expires_at);
        return expireDate > now;
      });

      setAllOffers(activeNonExpiredOffers);
    } catch (error) {
      console.error("--- ⚠️ Error al cargar ofertas en Admin: ---", error);
    }
  };

  const loadAllProducts = async () => {
    try {
      const response = await adminHttp.get(`/admin/products`, {
        params: { t: Date.now() },
      });
      setAllProducts(response.data);
    } catch (error) {
      console.error("--- ⚠️ Error al cargar productos en Admin: ---", error);
    }
  };

  const handleAdminLogin = async () => {
    try {
      const response = await adminHttp.post(`/admin/login`, {
        password: adminPassword,
      });
      if (response.data.success && response.data.token) {
        adminTokenRef.current = response.data.token;
        setAdminPassword('');
        setIsAuthenticated(true);
        setShowAdminLogin(false);
        setShowAdminPanel(true);
        loadAllOffers();
        loadAllProducts();
      }
    } catch (error) {
      console.error("Error en login:", error);
      const status = error?.response?.status;
      if (status === 429) alert('Demasiados intentos fallidos. Espera 15 minutos e inténtalo de nuevo.');
      else if (status === 503) alert('El acceso admin no está configurado en el servidor (falta ADMIN_PASSWORD).');
      else alert('Contraseña incorrecta');
    }
  };

  const handleRecover = async () => {
    try {
      const response = await adminHttp.post(`/admin/recover`, { identifier: recoverIdentifier });
      if (response.data.success) {
        alert('Si los datos coinciden, te enviamos una clave provisional (válida 30 minutos). Revisa el correo del administrador. Tu contraseña actual sigue funcionando.');
        setLoginMode('login');
      }
    } catch (error) {
      const status = error?.response?.status;
      if (status === 503) alert('La recuperación por correo no está configurada en el servidor.');
      else if (status === 429) alert('Demasiados intentos. Espera 15 minutos.');
      else alert('No se pudo enviar el correo de recuperación. Inténtalo más tarde.');
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    try {
      const response = await adminHttp.post(`/admin/change-password`, changePwData);
      if (response.data.success) {
        if (response.data.token) adminTokenRef.current = response.data.token;
        alert('¡Contraseña actualizada con éxito! A salvo de los piratas informáticos 🏴‍☠️');
        setChangePwData({ current_password: '', new_password: '' });
      }
    } catch (error) {
      alert(error?.response?.data?.detail || 'La contraseña actual es incorrecta. 🛑');
    }
  };

  const handleSaveVideoAdmin = (e) => {
    e.preventDefault();
    if (!videoFormTitle.trim() || !videoFormUrl.trim()) {
      alert('Por favor ingresa el título y la URL del video.');
      return;
    }

    if (editingVideo) {
      setTiktokVideos(tiktokVideos.map(v => v.id === editingVideo.id ? { 
        ...v, 
        title: videoFormTitle, 
        url: videoFormUrl, 
        buyUrl: videoFormBuyUrl,
        imageUrl: videoFormImageUrl 
      } : v));
      alert('¡Video actualizado con éxito!');
    } else {
      const newVid = {
        id: 'video-' + Date.now(),
        title: videoFormTitle,
        author: 'CapiBara Oficial',
        url: videoFormUrl,
        buyUrl: videoFormBuyUrl,
        imageUrl: videoFormImageUrl,
        likes: Math.floor(Math.random() * 200) + 50,
        dislikes: Math.floor(Math.random() * 10),
        hearts: Math.floor(Math.random() * 500) + 100
      };
      setTiktokVideos([...tiktokVideos, newVid]);
      alert('¡Video cargado con éxito!');
    }

    setVideoFormTitle('');
    setVideoFormUrl('');
    setVideoFormBuyUrl('');
    setVideoFormImageUrl('');
    setEditingVideo(null);
    setShowAddVideoModal(false);
  };

  const handleDeleteVideoAdmin = (id) => {
    if (window.confirm('¿Estás seguro de eliminar este video?')) {
      setTiktokVideos(tiktokVideos.filter(v => v.id !== id));
    }
  };

  const handleCopyVideoLinkAdmin = (videoId) => {
    const uniqueUrl = `${window.location.origin}${window.location.pathname}?video=${videoId}`;
    navigator.clipboard.writeText(uniqueUrl);
    alert('🔗 ¡Link único del video copiado al portapapeles!');
  };

  const handleCreateOffer = async () => {
    try {
      const rawMin = newOffer.min_purchase ? Number(String(newOffer.min_purchase).replace(/\D/g, '')) : 0;
      // Tope de descuento: solo se guarda si el admin lo escribió (vacío = no se muestra nada en la tarjeta).
      const rawMax = newOffer.max_discount ? Number(String(newOffer.max_discount).replace(/\D/g, '')) : 0;
      
      let desc = (newOffer.description || '').replace(/\s*\|\|exp:.*?\|\|/g, '');
      if (newOffer.expires_at) desc += ` ||exp:${newOffer.expires_at}||`;

      const offerData = {
        ...newOffer,
        description: desc,
        min_purchase: rawMin,
        max_discount: rawMax > 0 ? rawMax : undefined,
        type: 'cupon',
        id: 'offer_' + Date.now(),
      };
      await adminHttp.post(`/admin/offers`,
        offerData
      );
      setShowAddOfferModal(false);
      setNewOffer({
        type: 'cupon', title: '', description: '', code: '', min_purchase: '', max_discount: '', link: '', expires_at: '', giro: '', active: true,
      });
      loadAllOffers();
      if (loadPublicOffers) loadPublicOffers();
    } catch (error) {
      console.error("Error al crear cupón:", error);
      alert('Error al crear cupón');
    }
  };

  const handleUpdateOffer = async (offerOrId, updates) => {
    try {
      const offerId = getSafeId(offerOrId);
      if (!offerId) return;
      
      const rawMin = updates.min_purchase !== undefined && updates.min_purchase !== ''
        ? Number(String(updates.min_purchase).replace(/\D/g, ''))
        : 0;
        
      let desc = (updates.description || '').replace(/\s*\|\|exp:.*?\|\|/g, '');
      if (updates.expires_at) desc += ` ||exp:${updates.expires_at}||`;

      const rawMaxUpd = updates.max_discount ? Number(String(updates.max_discount).replace(/\D/g, '')) : 0;
      const updateData = { ...updates, min_purchase: rawMin, max_discount: rawMaxUpd, type: 'cupon', description: desc };
      await adminHttp.patch(`/admin/offers/${offerId}`,
        updateData
      );
      loadAllOffers();
      if (loadPublicOffers) loadPublicOffers();
      setEditingOffer(null);
      setShowAddOfferModal(false);
    } catch (error) {
      console.error("Error al actualizar cupón:", error);
      alert('Error al actualizar cupón');
    }
  };

  const handleDeleteOffer = async (offerOrId) => {
    const offerId = getSafeId(offerOrId);
    if (!offerId) return;
    if (window.confirm('¿Estás seguro de eliminar este cupón?')) {
      try {
        await adminHttp.delete(`/admin/offers/${offerId}`
        );
        loadAllOffers();
        if (loadPublicOffers) loadPublicOffers();
      } catch (error) {
        console.error("Error al eliminar cupón:", error);
        alert('Error al eliminar cupón');
      }
    }
  };

  const handleCreateProduct = async () => {
    try {
      const productData = {
        ...newProduct,
        id: 'prod_' + Date.now(),
        created_at: new Date().toISOString(),
        original_price: parsePrice(newProduct.original_price),
        discount_price: parsePrice(newProduct.discount_price),
        discount_percentage: newProduct.discount_percentage !== '' && newProduct.discount_percentage != null
          ? parseInt(newProduct.discount_percentage)
          : null,
      };
      await adminHttp.post(`/admin/products`,
        productData
      );
      setShowAddProductModal(false);
      setNewProduct({
        title: '', description: '', original_price: '', discount_price: '', discount_percentage: '',
        coupon: '', affiliate_link: '', image_url: '', is_exclusive: false, active: true,
        installments_text: '', features: '', specs: '',
      });
      loadAllProducts();
      if (loadPublicProducts) loadPublicProducts();
    } catch (error) {
      console.error("Error al crear producto:", error);
      alert('Error al crear producto');
    }
  };

  const handleUpdateProduct = async (productOrId, updates) => {
    try {
      const productId = getSafeId(productOrId);
      if (!productId) return;
      const updateData = { ...updates };
      
      updateData.original_price = parsePrice(updateData.original_price);
      updateData.discount_price = parsePrice(updateData.discount_price);

      if (updateData.discount_percentage !== '' && updateData.discount_percentage != null)
        updateData.discount_percentage = parseInt(updateData.discount_percentage);
      else
        updateData.discount_percentage = null;

      await adminHttp.patch(`/admin/products/${productId}`,
        updateData
      );
      loadAllProducts();
      if (loadPublicProducts) loadPublicProducts();
      setEditingProduct(null);
      setShowAddProductModal(false);
    } catch (error) {
      console.error("Error al actualizar producto:", error);
      alert('Error al actualizar producto');
    }
  };

  const handleCreatePromo = async () => {
    try {
      const promoData = {
        ...newPromo,
        id: 'promo_' + Date.now(),
        created_at: new Date().toISOString(),
        original_price: parsePrice(newPromo.original_price),
        discount_price: parsePrice(newPromo.discount_price),
      };
      await adminHttp.post(`/admin/products`,
        promoData
      );
      setShowAddPromoModal(false);
      setNewPromo({
        title: '', promo_subtitle: '', model_capacity: '', original_price: '', discount_price: '',
        coupon1_desc: '', coupon1_code: '', coupon2_desc: '', coupon2_code: '', msi_text: '', shipping_text: '',
        affiliate_earning: '', affiliate_desc: '', affiliate_link: '', image_url: '', is_promo_card: true, active: true
      });
      loadAllProducts();
      if (loadPublicProducts) loadPublicProducts();
    } catch (error) {
      console.error("Error al crear promo:", error);
      alert('Error al crear promoción');
    }
  };

  const handleUpdatePromo = async (promoOrId, updates) => {
    try {
      const promoId = getSafeId(promoOrId);
      if (!promoId) return;
      const updateData = { ...updates };
      
      updateData.original_price = parsePrice(updateData.original_price);
      updateData.discount_price = parsePrice(updateData.discount_price);

      await adminHttp.patch(`/admin/products/${promoId}`,
        updateData
      );
      loadAllProducts();
      if (loadPublicProducts) loadPublicProducts();
      setEditingPromo(null);
      setShowAddPromoModal(false);
    } catch (error) {
      console.error("Error al actualizar promo:", error);
      alert('Error al actualizar promoción');
    }
  };

  const handleDeleteProduct = async (productOrId) => {
    const productId = getSafeId(productOrId);
    if (!productId) return;
    if (window.confirm('¿Estás seguro de eliminar este ítem?')) {
      try {
        await adminHttp.delete(`/admin/products/${productId}`
        );
        loadAllProducts();
        if (loadPublicProducts) loadPublicProducts();
      } catch (error) {
        console.error("Error al eliminar:", error);
        alert('Error al eliminar');
      }
    }
  };

  const handleDeleteAllProducts = async () => {
    setIsDeletingAll(true);
    try {
      const response = await adminHttp.delete(`/admin/products`);
      loadAllProducts();
      if (loadPublicProducts) loadPublicProducts();
      setShowDeleteAllProductsModal(false);
      alert(response.data.message || '¡Lista vaciada con éxito! Tus terminales exclusivas están a salvo.');
    } catch (error) {
      console.error("Error al vaciar productos normales:", error);
      alert('Error al vaciar la lista de productos.');
    } finally {
      setIsDeletingAll(false);
    }
  };

  const regularAdminOffers = allOffers.filter(o => o.type !== 'bancario');

  const regularAdminProducts = allProducts.filter(p => !p.is_exclusive && !p.is_promo_card);
  const exclusiveAdminProducts = allProducts.filter(p => p.is_exclusive && !p.is_promo_card);
  const promoAdminProducts = allProducts.filter(p => p.is_promo_card);

  return (
    <>
      {showAdminLogin && (
        <div className="fixed inset-0 bg-black/55 flex items-center justify-center z-[100] p-4">
          <div className="bg-white rounded-3xl p-8 max-w-md w-full text-gray-800 shadow-2xl relative">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-2xl font-bold">🔐 Acceso Administrador</h2>
              <button
                onClick={() => setShowAdminLogin(false)}
                className="text-gray-500 hover:text-gray-700"
              >
                <X className="w-6 h-6" />
              </button>
            </div>
            {loginMode === 'login' ? (
              <>
                <input
                  type="password"
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  placeholder="Contraseña de administrador"
                  className="w-full px-4 py-3 border-2 border-gray-300 rounded-lg mb-4 text-gray-800 focus:outline-none focus:border-purple-500"
                />
                <button
                  onClick={handleAdminLogin}
                  className="w-full bg-gradient-to-r from-purple-500 to-indigo-500 text-white py-3 rounded-lg font-bold hover:shadow-lg mb-4"
                >
                  Entrar
                </button>
                <button
                  onClick={() => setLoginMode('recover')}
                  className="w-full text-center text-sm text-purple-600 hover:text-purple-800 font-bold"
                >
                  ¿Olvidaste tu contraseña?
                </button>
              </>
            ) : (
              <>
                <p className="text-sm text-gray-600 mb-4">Ingresa tu correo o usuario para recuperar el acceso con una clave provisional.</p>
                <input
                  type="text"
                  value={recoverIdentifier}
                  onChange={(e) => setRecoverIdentifier(e.target.value)}
                  placeholder="Correo o usuario"
                  className="w-full px-4 py-3 border-2 border-gray-300 rounded-lg mb-4 text-gray-800 focus:outline-none focus:border-purple-500"
                />
                <button
                  onClick={handleRecover}
                  className="w-full bg-yellow-400 text-black border-2 border-black py-3 rounded-lg font-black hover:shadow-lg mb-4 hover:bg-yellow-300 transition-all"
                >
                  Recuperar Acceso
                </button>
                <button
                  onClick={() => setLoginMode('login')}
                  className="w-full text-center text-sm text-gray-600 hover:text-gray-800 font-bold"
                >
                  Volver al inicio de sesión
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {showAdminPanel && isAuthenticated && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[100] p-4">
          <div className="bg-white rounded-3xl p-8 max-w-4xl w-full max-h-[90vh] overflow-y-auto text-gray-800 shadow-2xl relative">
            <div className="flex justify-between items-center mb-6 sticky top-0 bg-white z-10 pb-4 border-b">
              <h2 className="text-2xl font-bold">🛠️ Panel de Administración</h2>
              <button
                onClick={() => setShowAdminPanel(false)}
                className="text-gray-500 hover:text-gray-700 bg-gray-100 p-2 rounded-full"
              >
                <X className="w-6 h-6" />
              </button>
            </div>
            
            <div
              data-testid="maintenance-switch-row"
              className={`flex items-center justify-between gap-3 mb-5 rounded-xl border-2 px-4 py-3 ${maintenanceOn ? 'bg-amber-50 border-amber-400' : 'bg-gray-50 border-gray-200'}`}
            >
              <div className="min-w-0">
                <p className="font-bold text-sm text-gray-900">🚧 Página en mantenimiento</p>
                <p className="text-xs text-gray-600">
                  {maintenanceOn ? 'ACTIVO: los visitantes ven la pantalla de mantenimiento. Tú sigues entrando normal.' : 'Desactivado: la página es visible para todos.'}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={maintenanceOn}
                aria-label="Página en mantenimiento"
                disabled={maintenanceBusy}
                onClick={toggleMaintenance}
                className={`relative shrink-0 w-14 h-8 rounded-full transition-colors disabled:opacity-60 ${maintenanceOn ? 'bg-amber-500' : 'bg-gray-400'}`}
              >
                <span className={`absolute top-1 left-1 w-6 h-6 rounded-full bg-white shadow transition-transform ${maintenanceOn ? 'translate-x-6' : ''}`} />
              </button>
            </div>

            <div className="flex flex-wrap gap-3 mb-6">
              <button
                onClick={() => setAdminSection('offers')}
                className={`px-4 py-2 rounded-lg font-bold ${
                  adminSection === 'offers'
                    ? 'bg-purple-500 text-white'
                    : 'bg-gray-200 text-gray-700'
                }`}
              >
                Cupones
              </button>
              <button
                onClick={() => setAdminSection('bank')}
                className={`px-4 py-2 rounded-lg font-bold flex items-center gap-1.5 ${
                  adminSection === 'bank'
                    ? 'bg-blue-600 text-white shadow-lg'
                    : 'bg-gray-200 text-gray-700'
                }`}
              >
                <CreditCard size={18} /> Cupones Bancarios
              </button>
              <button
                onClick={() => setAdminSection('products')}
                className={`px-4 py-2 rounded-lg font-bold ${
                  adminSection === 'products'
                    ? 'bg-purple-500 text-white'
                    : 'bg-gray-200 text-gray-700'
                }`}
              >
                Productos
              </button>
              <button
                onClick={() => setAdminSection('exclusive')}
                className={`px-4 py-2 rounded-lg font-bold flex items-center gap-1.5 ${
                  adminSection === 'exclusive'
                    ? 'bg-yellow-500 text-black'
                    : 'bg-gray-200 text-gray-700'
                }`}
              >
                <Star size={18} /> Exclusivos / MP
              </button>
              <button
                onClick={() => setAdminSection('promos')}
                className={`px-4 py-2 rounded-lg font-bold flex items-center gap-1.5 ${
                  adminSection === 'promos'
                    ? 'bg-blue-600 text-white shadow-lg'
                    : 'bg-gray-200 text-gray-700'
                }`}
              >
                <Sparkles size={18} /> Promos Especiales
              </button>
              <button
                onClick={() => setAdminSection('videos')}
                className={`px-4 py-2 rounded-lg font-bold flex items-center gap-1.5 ${
                  adminSection === 'videos'
                    ? 'bg-yellow-500 text-black'
                    : 'bg-gray-200 text-gray-700'
                }`}
              >
                <Video size={18} /> Videos
              </button>
              <button
                onClick={() => setAdminSection('metrics')}
                data-testid="admin-tab-metrics"
                className={`px-4 py-2 rounded-lg font-bold flex items-center gap-1.5 ${
                  adminSection === 'metrics'
                    ? 'bg-green-600 text-white shadow-lg'
                    : 'bg-gray-200 text-gray-700'
                }`}
              >
                <BarChart3 size={18} /> Métricas
              </button>
              <button
                onClick={() => setAdminSection('collabs')}
                data-testid="admin-tab-collabs"
                className={`px-4 py-2 rounded-lg font-bold flex items-center gap-1.5 ${
                  adminSection === 'collabs'
                    ? 'bg-indigo-600 text-white shadow-lg'
                    : 'bg-gray-200 text-gray-700'
                }`}
              >
                <Users size={18} /> Colaboradores
              </button>
              <button
                onClick={() => setAdminSection('security')}
                className={`px-4 py-2 rounded-lg font-bold flex items-center gap-1.5 ${
                  adminSection === 'security'
                    ? 'bg-purple-500 text-white'
                    : 'bg-gray-200 text-gray-700'
                }`}
              >
                <Lock size={18} /> Inicio de Sesión
              </button>
            </div>

            {adminSection === 'metrics' && <MetricsPanel http={adminHttp} />}
            {adminSection === 'collabs' && <CollaboratorsAdmin http={adminHttp} />}

            {adminSection === 'security' && (
              <div className="bg-gray-50 border-2 border-gray-300 rounded-xl p-6">
                <h3 className="text-xl font-bold mb-4">Cambiar Contraseña</h3>
                <p className="text-sm text-gray-600 mb-6">Cambia tu contraseña actual o provisional aquí. ¡Mantén segura la cueva del tesoro! 🐝</p>
                <form onSubmit={handleChangePassword} className="space-y-4 max-w-md">
                  <div>
                    <label className="block text-gray-700 font-bold mb-2 text-sm">Contraseña Actual / Provisional</label>
                    <input
                      type="password"
                      value={changePwData.current_password}
                      onChange={(e) => setChangePwData({ ...changePwData, current_password: e.target.value })}
                      className="w-full px-4 py-2.5 border-2 border-gray-300 rounded-lg focus:outline-none focus:border-purple-500 text-sm"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-gray-700 font-bold mb-2 text-sm">Nueva Contraseña</label>
                    <input
                      type="password"
                      value={changePwData.new_password}
                      onChange={(e) => setChangePwData({ ...changePwData, new_password: e.target.value })}
                      className="w-full px-4 py-2.5 border-2 border-gray-300 rounded-lg focus:outline-none focus:border-purple-500 text-sm"
                      required
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full bg-gradient-to-r from-purple-500 to-indigo-500 text-white py-3 rounded-lg font-bold hover:shadow-lg transition-all"
                  >
                    Actualizar Contraseña
                  </button>
                </form>
              </div>
            )}

            {adminSection === 'offers' && (
              <>
                <button
                  onClick={() => setShowAddOfferModal(true)}
                  className="mb-6 bg-gradient-to-r from-pink-500 to-purple-500 text-white px-6 py-3 rounded-lg font-bold hover:shadow-lg transition-all flex items-center gap-2"
                >
                  <Plus className="w-5 h-5" /> Nuevo Cupón
                </button>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {regularAdminOffers.map((offer) => (
                    <div
                      key={getSafeId(offer) || offer.title}
                      className={`border-2 rounded-xl p-6 ${
                        offer.active
                          ? 'border-green-300 bg-green-50'
                          : 'border-gray-300 bg-gray-50'
                      }`}
                    >
                      <div className="flex justify-between items-start mb-3">
                        <span className="px-3 py-1 rounded-full text-sm font-bold bg-purple-200 text-purple-800">
                          ✨ Cupón
                        </span>
                        <div className="flex gap-2">
                          <button
                            onClick={() => {
                              setEditingOffer({
                                ...offer,
                                min_purchase: offer.min_purchase ? formatCurrencyInput(String(offer.min_purchase)) : '',
                                max_discount: offer.max_discount ? formatCurrencyInput(String(offer.max_discount)) : ''
                              });
                              setShowAddOfferModal(true);
                            }}
                            className="text-blue-600 hover:text-blue-800 bg-blue-100 p-1.5 rounded-lg"
                          >
                            <Edit2 className="w-5 h-5" />
                          </button>
                          <button
                            onClick={() => handleDeleteOffer(offer)}
                            className="text-red-600 hover:text-red-800 bg-red-100 p-1.5 rounded-lg"
                          >
                            <Trash2 className="w-5 h-5" />
                          </button>
                        </div>
                      </div>
                      <h3 className="text-xl font-bold mb-2">{offer.title}</h3>
                      <p className="text-gray-600 mb-2">{offer.description}</p>
                      {offer.giro && (
                        <p className="text-xs text-indigo-700 font-black mt-1">
                          🏢 Giro: {offer.giro}
                        </p>
                      )}
                      {offer.code && (
                        <p className="text-sm text-gray-500 mt-1">
                          Código:{' '}
                          <span className="font-bold text-black">{offer.code}</span>
                        </p>
                      )}
                      {Number(offer.min_purchase) > 0 && (
                        <p className="text-sm text-purple-700 font-bold mt-1">
                          Mínimo de compra: ${Number(offer.min_purchase).toLocaleString('en-US')}
                        </p>
                      )}
                      {Number(offer.max_discount) > 0 && (
                        <p className="text-sm text-purple-700 font-bold mt-1">
                          Descuento máximo: ${Number(offer.max_discount).toLocaleString('en-US')}
                        </p>
                      )}
                      {offer.expires_at && (
                        <p className="text-xs text-red-500 mt-1 font-bold">
                          ⏰ Expira: {new Date(offer.expires_at).toLocaleString()}
                        </p>
                      )}
                      {offer.link && (
                        <p className="text-sm text-blue-600 truncate mt-1">
                          Link: {offer.link}
                        </p>
                      )}
                      <p className="text-xs text-gray-500 mt-2 font-semibold">
                        Estado: {offer.active ? 'Activo ✓' : 'Inactivo'}
                      </p>
                    </div>
                  ))}
                </div>
              </>
            )}

            {adminSection === 'bank' && (
              <CouponsAdminBank 
                API={API} 
                adminHttp={adminHttp} 
                getSafeId={getSafeId} 
                loadPublicOffers={loadPublicOffers} 
              />
            )}

            {adminSection === 'products' && (
              <>
                <div className="flex justify-between items-center mb-6">
                  <button
                    onClick={() => setShowAddProductModal(true)}
                    className="bg-gradient-to-r from-green-500 to-emerald-500 text-white px-6 py-3 rounded-lg font-bold hover:shadow-lg transition-all flex items-center gap-2"
                  >
                    <Plus className="w-5 h-5" /> Nuevo Producto
                  </button>

                  {regularAdminProducts.length > 0 && (
                    <button
                      onClick={() => setShowDeleteAllProductsModal(true)}
                      className="bg-red-100 text-red-600 hover:bg-red-200 px-4 py-3 rounded-lg font-bold transition-all flex items-center gap-2 border border-red-200"
                      title="Vaciar Lista"
                    >
                      <Trash2 className="w-5 h-5" /> Vaciar Lista
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {regularAdminProducts.map((prod) => (
                    <div
                      key={getSafeId(prod) || prod.title}
                      className="border-2 rounded-xl p-6 border-gray-300 bg-gray-50"
                    >
                      <div className="flex justify-between items-start mb-3">
                        <span className="px-3 py-1 rounded-full text-sm font-bold bg-green-200 text-green-800">
                          📦 Producto
                        </span>
                        <div className="flex gap-2">
                          <button
                            onClick={() => {
                              setEditingProduct({
                                ...prod,
                                original_price: prod.original_price ? prod.original_price.toString() : '',
                                discount_price: prod.discount_price ? prod.discount_price.toString() : '',
                              });
                              setShowAddProductModal(true);
                            }}
                            className="text-blue-600 hover:text-blue-800 bg-blue-100 p-1.5 rounded-lg"
                          >
                            <Edit2 className="w-5 h-5" />
                          </button>
                          <button
                            onClick={() => handleDeleteProduct(prod)}
                            className="text-red-600 hover:text-red-800 bg-red-100 p-1.5 rounded-lg"
                          >
                            <Trash2 className="w-5 h-5" />
                          </button>
                        </div>
                      </div>
                      <h3 className="text-xl font-bold mb-2">{prod.title}</h3>
                      <p className="text-gray-600 mb-2 font-semibold">
                        ${Number(prod.discount_price).toLocaleString('en-US')} / <span className="line-through text-gray-400">${Number(prod.original_price).toLocaleString('en-US')}</span>
                      </p>
                    </div>
                  ))}
                </div>
              </>
            )}

            {adminSection === 'exclusive' && (
              <>
                <button
                  onClick={() => {
                    setNewProduct({ ...newProduct, is_exclusive: true });
                    setShowAddProductModal(true);
                  }}
                  className="mb-6 bg-yellow-400 text-black px-6 py-3 rounded-lg font-black hover:bg-yellow-300 transition-all flex items-center gap-2 border-2 border-black"
                >
                  <Plus className="w-5 h-5" /> Nuevo Producto Exclusivo / Terminal
                </button>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {exclusiveAdminProducts.map((prod) => (
                    <div
                      key={getSafeId(prod) || prod.title}
                      className="border-2 rounded-xl p-6 border-yellow-400 bg-yellow-50/50"
                    >
                      <div className="flex justify-between items-start mb-3">
                        <span className="px-3 py-1 rounded-full text-xs font-black bg-yellow-200 text-yellow-900 border border-yellow-400">
                          ⭐ Exclusivo / Mercado Pago
                        </span>
                        <div className="flex gap-2">
                          <button
                            onClick={() => {
                              setEditingProduct({
                                ...prod,
                                original_price: prod.original_price ? prod.original_price.toString() : '',
                                discount_price: prod.discount_price ? prod.discount_price.toString() : '',
                              });
                              setShowAddProductModal(true);
                            }}
                            className="text-blue-600 hover:text-blue-800 bg-blue-100 p-1.5 rounded-lg"
                          >
                            <Edit2 className="w-5 h-5" />
                          </button>
                          <button
                            onClick={() => handleDeleteProduct(prod)}
                            className="text-red-600 hover:text-red-800 bg-red-100 p-1.5 rounded-lg"
                          >
                            <Trash2 className="w-5 h-5" />
                          </button>
                        </div>
                      </div>
                      <h3 className="text-xl font-bold mb-2">{prod.title}</h3>
                      <p className="text-gray-800 mb-2 font-black text-lg">
                        ${Number(prod.discount_price).toLocaleString('en-US')} <span className="line-through text-gray-400 text-sm font-medium ml-2">${Number(prod.original_price).toLocaleString('en-US')}</span>
                      </p>
                    </div>
                  ))}
                </div>
              </>
            )}

            {adminSection === 'promos' && (
              <>
                <button
                  onClick={() => {
                    setNewPromo({
                      title: '', promo_subtitle: '', model_capacity: '', original_price: '', discount_price: '',
                      coupon1_desc: '', coupon1_code: '', coupon2_desc: '', coupon2_code: '', msi_text: '', shipping_text: '',
                      affiliate_earning: '', affiliate_desc: '', affiliate_link: '', image_url: '', is_promo_card: true, active: true
                    });
                    setEditingPromo(null);
                    setShowAddPromoModal(true);
                  }}
                  className="mb-6 bg-blue-600 text-white px-6 py-3 rounded-lg font-black hover:bg-blue-700 transition-all flex items-center gap-2 shadow-lg"
                >
                  <Plus className="w-5 h-5" /> Crear Promo Especial (Estilo Tarjeta)
                </button>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {promoAdminProducts.map((prod) => (
                    <div
                      key={getSafeId(prod) || prod.title}
                      className="border-2 rounded-xl p-6 border-blue-400 bg-blue-50/50"
                    >
                      <div className="flex justify-between items-start mb-3">
                        <span className="px-3 py-1 rounded-full text-xs font-black bg-blue-200 text-blue-900 border border-blue-400">
                          🌟 Promo Especial
                        </span>
                        <div className="flex gap-2">
                          <button
                            onClick={() => {
                              setEditingPromo({
                                ...prod,
                                original_price: prod.original_price ? prod.original_price.toString() : '',
                                discount_price: prod.discount_price ? prod.discount_price.toString() : '',
                              });
                              setShowAddPromoModal(true);
                            }}
                            className="text-blue-600 hover:text-blue-800 bg-blue-100 p-1.5 rounded-lg"
                          >
                            <Edit2 className="w-5 h-5" />
                          </button>
                          <button
                            onClick={() => handleDeleteProduct(prod)}
                            className="text-red-600 hover:text-red-800 bg-red-100 p-1.5 rounded-lg"
                          >
                            <Trash2 className="w-5 h-5" />
                          </button>
                        </div>
                      </div>
                      <h3 className="text-xl font-bold mb-2">{prod.title}</h3>
                      <p className="text-gray-800 mb-2 font-black text-lg">
                        ${Number(prod.discount_price).toLocaleString('en-US')} 
                        <span className="line-through text-gray-400 text-sm font-medium ml-2">${Number(prod.original_price).toLocaleString('en-US')}</span>
                      </p>
                      <p className="text-xs text-blue-600 font-bold">Cupones: {prod.coupon1_code} & {prod.coupon2_code}</p>
                    </div>
                  ))}
                </div>
              </>
            )}

            {adminSection === 'videos' && (
              <>
                <button
                  onClick={() => {
                    setEditingVideo(null);
                    setVideoFormTitle('');
                    setVideoFormUrl('');
                    setVideoFormBuyUrl('');
                    setVideoFormImageUrl('');
                    setShowAddVideoModal(true);
                  }}
                  className="mb-6 bg-yellow-400 hover:bg-yellow-300 text-black px-6 py-3 rounded-lg font-bold hover:shadow-lg transition-all flex items-center gap-2 border-2 border-black"
                >
                  <Plus className="w-5 h-5" /> Cargar Nuevo Video y Producto
                </button>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {tiktokVideos && tiktokVideos.map((video) => (
                    <div key={video.id} className="border-2 border-gray-300 bg-gray-50 rounded-xl p-4 flex flex-col justify-between">
                      <div className="flex gap-3 items-center">
                        <div className="w-14 h-14 bg-gray-200 rounded-lg overflow-hidden border border-gray-300 flex-shrink-0 flex items-center justify-center">
                          {(video.imageUrl || video.image_url) ? (
                            <img src={video.imageUrl || video.image_url} alt="" className="w-full h-full object-cover" />
                          ) : (
                            <ImageIcon size={20} className="text-gray-400" />
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex justify-between items-start mb-1">
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-yellow-200 text-yellow-800 border border-yellow-300">
                              🎬 Video Probado
                            </span>
                            <div className="flex gap-1">
                              <button
                                onClick={() => handleCopyVideoLinkAdmin(video.id)}
                                className="text-yellow-600 hover:text-yellow-800 bg-yellow-100 p-1 rounded-md"
                                title="Copiar Link Único"
                              >
                                <Copy size={14} />
                              </button>
                              <button
                                onClick={() => {
                                  setEditingVideo(video);
                                  setVideoFormTitle(video.title);
                                  setVideoFormUrl(video.url);
                                  setVideoFormBuyUrl(video.buyUrl || '');
                                  setVideoFormImageUrl(video.imageUrl || video.image_url || '');
                                  setShowAddVideoModal(true);
                                }}
                                className="text-blue-600 hover:text-blue-800 bg-blue-100 p-1 rounded-md"
                                title="Editar"
                              >
                                <Edit2 size={14} />
                              </button>
                              <button
                                onClick={() => handleDeleteVideoAdmin(video.id)}
                                className="text-red-600 hover:text-red-800 bg-red-100 p-1 rounded-md"
                                title="Eliminar"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </div>
                          <h4 className="font-bold text-gray-800 text-sm truncate">{video.title}</h4>
                          <p className="text-xs text-blue-600 truncate font-semibold flex items-center gap-1 mt-1">
                            <ShoppingCart size={10} /> Compra ML asignado
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}

          </div>
        </div>
      )}

      {showDeleteAllProductsModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-[110] p-4">
          <div className="bg-white rounded-3xl p-8 max-w-sm w-full text-center text-gray-800 shadow-2xl relative">
            <div className="w-16 h-16 bg-red-100 text-red-500 rounded-full flex items-center justify-center mx-auto mb-4 border border-red-200">
              <Trash2 className={`w-8 h-8 ${isDeletingAll ? 'animate-bounce' : ''}`} />
            </div>
            <h3 className="text-2xl font-black mb-2">
              {isDeletingAll ? 'Borrando...' : '¿Vaciar Productos Normales?'}
            </h3>
            <p className="text-gray-600 mb-6 font-medium text-sm">
              {isDeletingAll 
                ? 'Por favor espera unos segundos mientras limpiamos tu inventario normal. Tus terminales exclusivas están blindadas y seguras.' 
                : `Estás a punto de eliminar TODOS los productos normales (${regularAdminProducts.length}). Tus terminales exclusivas se mantendrán intactas.`}
            </p>
            <div className="flex gap-3">
              <button
                onClick={handleDeleteAllProducts}
                disabled={isDeletingAll}
                className={`flex-1 text-white py-3 rounded-xl font-black shadow-lg transition-all ${
                  isDeletingAll ? 'bg-gray-400 cursor-not-allowed' : 'bg-red-500 hover:bg-red-600'
                }`}
              >
                {isDeletingAll ? 'Procesando...' : 'Sí, vaciar normales'}
              </button>
              {!isDeletingAll && (
                <button
                  onClick={() => setShowDeleteAllProductsModal(false)}
                  className="flex-1 bg-gray-200 hover:bg-gray-300 text-gray-800 py-3 rounded-xl font-bold transition-all"
                >
                  Cancelar
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {showAddVideoModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[110] p-4">
          <div className="bg-white rounded-3xl p-8 max-w-md w-full text-gray-800 shadow-2xl relative">
            <button
              onClick={() => setShowAddVideoModal(false)}
              className="absolute top-6 right-6 text-gray-500 hover:text-gray-800 bg-gray-100 p-1.5 rounded-full"
            >
              <X className="w-5 h-5" />
            </button>
            <h3 className="text-2xl font-bold mb-4 pr-8">
              {editingVideo ? 'Editar Video y Producto' : 'Cargar Video y Vista Previa'}
            </h3>
            <form onSubmit={handleSaveVideoAdmin} className="space-y-4">
              <div>
                <label className="block text-gray-700 font-bold mb-1.5 text-sm">Título del Video / Producto</label>
                <input
                  type="text"
                  value={videoFormTitle}
                  onChange={(e) => setVideoFormTitle(e.target.value)}
                  placeholder="Ej: Probando artefacto viral 🔥"
                  className="w-full px-4 py-2.5 border-2 border-gray-300 rounded-lg focus:outline-none focus:border-yellow-500 text-sm"
                />
              </div>
              <div>
                <label className="block text-gray-700 font-bold mb-1.5 text-sm">URL del Video (MP4 o Facebook)</label>
                <input
                  type="text"
                  value={videoFormUrl}
                  onChange={(e) => setVideoFormUrl(e.target.value)}
                  placeholder="https://... o enlace de Facebook"
                  className="w-full px-4 py-2.5 border-2 border-gray-300 rounded-lg focus:outline-none focus:border-yellow-500 text-sm"
                />
              </div>
              <div>
                <label className="block text-gray-700 font-bold mb-1.5 text-sm">URL de Compra en Mercado Libre 🛒</label>
                <input
                  type="text"
                  value={videoFormBuyUrl}
                  onChange={(e) => setVideoFormBuyUrl(e.target.value)}
                  placeholder="https://mercadolibre.com.mx/..."
                  className="w-full px-4 py-2.5 border-2 border-gray-300 rounded-lg focus:outline-none focus:border-yellow-500 text-sm font-semibold text-blue-600"
                />
              </div>
              <div>
                <label className="block text-gray-700 font-bold mb-1.5 text-sm">URL de la Miniatura del Producto 🖼️</label>
                <input
                  type="text"
                  value={videoFormImageUrl}
                  onChange={(e) => setVideoFormImageUrl(e.target.value)}
                  placeholder="https://... (imagen para el botón)"
                  className="w-full px-4 py-2.5 border-2 border-gray-300 rounded-lg focus:outline-none focus:border-yellow-500 text-sm"
                />
              </div>
              <button
                type="submit"
                className="w-full bg-yellow-400 text-black py-3 rounded-lg font-bold hover:bg-yellow-300 transition-all border-2 border-black mt-2"
              >
                {editingVideo ? 'Guardar Cambios' : 'Cargar Video y Vista Previa'}
              </button>
            </form>
          </div>
        </div>
      )}

      {showAddOfferModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[110] p-4">
          <div className="bg-white rounded-3xl p-8 max-w-lg w-full max-h-[90vh] overflow-y-auto text-gray-800 shadow-2xl relative">
            <button
              onClick={() => {
                setShowAddOfferModal(false);
                setEditingOffer(null);
              }}
              className="absolute top-6 right-6 text-gray-500 hover:text-gray-800 bg-gray-100 p-1.5 rounded-full"
            >
              <X className="w-5 h-5" />
            </button>
            <h2 className="text-2xl font-bold mb-4 pr-8">
              {editingOffer ? 'Editar Cupón' : 'Agregar Cupón'}
            </h2>
            <div className="space-y-4">
              <div>
                <label className="block text-gray-700 font-bold mb-2">Título</label>
                <input
                  type="text"
                  value={editingOffer ? editingOffer.title : newOffer.title}
                  onChange={(e) => editingOffer ? setEditingOffer({ ...editingOffer, title: e.target.value }) : setNewOffer({ ...newOffer, title: e.target.value })}
                  placeholder="Ej: Descuento en artículos seleccionados"
                  className="w-full px-4 py-3 border-2 border-gray-300 rounded-lg focus:outline-none focus:border-purple-500"
                />
              </div>
              <div>
                <label className="block text-gray-700 font-bold mb-2">Descripción</label>
                <textarea
                  value={editingOffer ? editingOffer.description : newOffer.description}
                  onChange={(e) => editingOffer ? setEditingOffer({ ...editingOffer, description: e.target.value }) : setNewOffer({ ...newOffer, description: e.target.value })}
                  placeholder="Descripción detallada del cupón"
                  rows="3"
                  className="w-full px-4 py-3 border-2 border-gray-300 rounded-lg focus:outline-none focus:border-purple-500"
                />
              </div>
              <div>
                <label className="block text-gray-700 font-bold mb-2">🏢 Giro / Categoría Comercial</label>
                <input
                  type="text"
                  value={editingOffer ? (editingOffer.giro || '') : newOffer.giro}
                  onChange={(e) => editingOffer ? setEditingOffer({ ...editingOffer, giro: e.target.value }) : setNewOffer({ ...newOffer, giro: e.target.value })}
                  placeholder="Ej: Supermercado, Tecnología, Moda..."
                  className="w-full px-4 py-3 border-2 border-gray-300 rounded-lg focus:outline-none focus:border-purple-500"
                />
              </div>
              <div>
                <label className="block text-gray-700 font-bold mb-2">Código (opcional)</label>
                <input
                  type="text"
                  value={editingOffer ? editingOffer.code : newOffer.code}
                  onChange={(e) => editingOffer ? setEditingOffer({ ...editingOffer, code: e.target.value }) : setNewOffer({ ...newOffer, code: e.target.value })}
                  placeholder="Ej: CUPON50"
                  className="w-full px-4 py-3 border-2 border-gray-300 rounded-lg focus:outline-none focus:border-purple-500"
                />
              </div>
              <div>
                <label className="block text-gray-700 font-bold mb-2">Mínimo de Compra ($)</label>
                <input
                  type="text"
                  value={editingOffer ? editingOffer.min_purchase || '' : newOffer.min_purchase || ''}
                  onChange={(e) => {
                    const rawDigits = e.target.value.replace(/\D/g, '');
                    const formatted = rawDigits ? '$' + Number(rawDigits).toLocaleString('en-US') : '';
                    if (editingOffer) {
                      setEditingOffer({ ...editingOffer, min_purchase: formatted });
                    } else {
                      setNewOffer({ ...newOffer, min_purchase: formatted });
                    }
                  }}
                  placeholder="$10,000"
                  className="w-full px-4 py-3 border-2 border-gray-300 rounded-lg focus:outline-none focus:border-purple-500"
                />
              </div>
              <div>
                <label className="block text-gray-700 font-bold mb-2">Descuento máximo ($) — opcional</label>
                <input
                  type="text"
                  value={editingOffer ? editingOffer.max_discount || '' : newOffer.max_discount || ''}
                  onChange={(e) => {
                    const rawDigits = e.target.value.replace(/\D/g, '');
                    const formatted = rawDigits ? '$' + Number(rawDigits).toLocaleString('en-US') : '';
                    if (editingOffer) {
                      setEditingOffer({ ...editingOffer, max_discount: formatted });
                    } else {
                      setNewOffer({ ...newOffer, max_discount: formatted });
                    }
                  }}
                  placeholder="Déjalo vacío si no hay tope"
                  className="w-full px-4 py-3 border-2 border-gray-300 rounded-lg focus:outline-none focus:border-purple-500"
                />
              </div>
              <div>
                <label className="block text-gray-700 font-bold mb-2">Fecha y Hora de Expiración</label>
                <input
                  type="datetime-local"
                  value={editingOffer ? editingOffer.expires_at || '' : newOffer.expires_at || ''}
                  onChange={(e) => editingOffer ? setEditingOffer({ ...editingOffer, expires_at: e.target.value }) : setNewOffer({ ...newOffer, expires_at: e.target.value })}
                  className="w-full px-4 py-3 border-2 border-gray-300 rounded-lg focus:outline-none focus:border-purple-500"
                />
              </div>
              <div>
                <label className="block text-gray-700 font-bold mb-2">Enlace / Link (opcional)</label>
                <input
                  type="text"
                  value={editingOffer ? editingOffer.link : newOffer.link}
                  onChange={(e) => editingOffer ? setEditingOffer({ ...editingOffer, link: e.target.value }) : setNewOffer({ ...newOffer, link: e.target.value })}
                  placeholder="https://..."
                  className="w-full px-4 py-3 border-2 border-gray-300 rounded-lg focus:outline-none focus:border-purple-500"
                />
              </div>
              <button
                onClick={() => {
                  if (editingOffer) {
                    const cleanUpdates = { ...editingOffer, type: 'cupon' };
                    const idKeys = ['id', '_id', 'offer_id', 'product_id', 'Id', 'ID', 'uuid'];
                    idKeys.forEach((k) => delete cleanUpdates[k]);
                    handleUpdateOffer(editingOffer, cleanUpdates);
                  } else {
                    handleCreateOffer();
                  }
                }}
                className="w-full bg-gradient-to-r from-purple-500 to-indigo-500 text-white py-3 rounded-lg font-bold hover:shadow-lg transition-all"
              >
                {editingOffer ? 'Actualizar Cupón' : 'Guardar Cupón'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showAddProductModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[110] p-4">
          <div className="bg-white rounded-3xl p-8 max-w-lg w-full max-h-[90vh] overflow-y-auto text-gray-800 shadow-2xl relative">
            <button
              onClick={() => {
                setShowAddProductModal(false);
                setEditingProduct(null);
              }}
              className="absolute top-6 right-6 text-gray-500 hover:text-gray-800 bg-gray-100 p-1.5 rounded-full"
            >
              <X className="w-6 h-6" />
            </button>
            <h2 className="text-2xl font-bold mb-4 pr-8">
              {editingProduct ? 'Editar Producto' : 'Agregar Producto'}
            </h2>
            <div className="space-y-4">
              <div>
                <label className="block text-gray-700 font-bold mb-2">Título del Producto</label>
                <input
                  type="text"
                  value={editingProduct ? editingProduct.title : newProduct.title}
                  onChange={(e) => editingProduct ? setEditingProduct({ ...editingProduct, title: e.target.value }) : setNewProduct({ ...newProduct, title: e.target.value })}
                  className="w-full px-4 py-3 border-2 border-gray-300 rounded-lg focus:outline-none focus:border-purple-500"
                />
              </div>
              <div>
                <label className="block text-gray-700 font-bold mb-2">Descripción corta (Subtítulo)</label>
                <textarea
                  value={editingProduct ? editingProduct.description : newProduct.description}
                  onChange={(e) => editingProduct ? setEditingProduct({ ...editingProduct, description: e.target.value }) : setNewProduct({ ...newProduct, description: e.target.value })}
                  placeholder="Ej: Con chip 4G gratis, WiFi e impresión de recibos."
                  rows="2"
                  className="w-full px-4 py-3 border-2 border-gray-300 rounded-lg focus:outline-none focus:border-purple-500 text-sm"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-gray-700 font-bold mb-1 text-xs">Precio Original ($)</label>
                  <input
                    type="text"
                    value={editingProduct ? editingProduct.original_price : newProduct.original_price}
                    onChange={(e) => editingProduct ? setEditingProduct({ ...editingProduct, original_price: e.target.value }) : setNewProduct({ ...newProduct, original_price: e.target.value })}
                    placeholder="4499"
                    className="w-full px-3 py-2.5 border-2 border-gray-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-gray-700 font-bold mb-1 text-xs">Precio Oferta ($)</label>
                  <input
                    type="text"
                    value={editingProduct ? editingProduct.discount_price : newProduct.discount_price}
                    onChange={(e) => editingProduct ? setEditingProduct({ ...editingProduct, discount_price: e.target.value }) : setNewProduct({ ...newProduct, discount_price: e.target.value })}
                    placeholder="529"
                    className="w-full px-3 py-2.5 border-2 border-gray-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-gray-700 font-bold mb-1 text-xs">% Descuento</label>
                  <input
                    type="number"
                    value={editingProduct ? editingProduct.discount_percentage : newProduct.discount_percentage}
                    onChange={(e) => editingProduct ? setEditingProduct({ ...editingProduct, discount_percentage: e.target.value }) : setNewProduct({ ...newProduct, discount_percentage: e.target.value })}
                    placeholder="88"
                    className="w-full px-3 py-2.5 border-2 border-gray-300 rounded-lg text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-gray-700 font-bold mb-1 text-sm">Texto de Meses Sin Intereses</label>
                <input
                  type="text"
                  value={editingProduct ? editingProduct.installments_text || '' : newProduct.installments_text || ''}
                  onChange={(e) => editingProduct ? setEditingProduct({ ...editingProduct, installments_text: e.target.value }) : setNewProduct({ ...newProduct, installments_text: e.target.value })}
                  placeholder="o 6x $88.16 sin intereses"
                  className="w-full px-4 py-2.5 border-2 border-gray-300 rounded-lg text-sm"
                />
              </div>

              <div>
                <label className="block text-gray-700 font-bold mb-1 text-sm">Beneficios con palomita (Un beneficio por renglón)</label>
                <textarea
                  value={editingProduct ? editingProduct.features || '' : newProduct.features || ''}
                  onChange={(e) => editingProduct ? setEditingProduct({ ...editingProduct, features: e.target.value }) : setNewProduct({ ...newProduct, features: e.target.value })}
                  placeholder={`Acepta débito, crédito y vales.\n1 año de garantía.`}
                  rows="4"
                  className="w-full px-4 py-2.5 border-2 border-gray-300 rounded-lg text-xs font-mono"
                />
              </div>

              <div>
                <label className="block text-gray-700 font-bold mb-1 text-sm">Especificaciones técnicas (Un renglón por especificación)</label>
                <textarea
                  value={editingProduct ? editingProduct.specs || '' : newProduct.specs || ''}
                  onChange={(e) => editingProduct ? setEditingProduct({ ...editingProduct, specs: e.target.value }) : setNewProduct({ ...newProduct, specs: e.target.value })}
                  placeholder={`Plan de datos 4G gratis y Wi-Fi.\n72 horas de batería.`}
                  rows="4"
                  className="w-full px-4 py-2.5 border-2 border-gray-300 rounded-lg text-xs font-mono"
                />
              </div>

              <div>
                <label className="block text-gray-700 font-bold mb-2">URL de la Imagen</label>
                <input
                  type="text"
                  value={editingProduct ? editingProduct.image_url : newProduct.image_url}
                  onChange={(e) => editingProduct ? setEditingProduct({ ...editingProduct, image_url: e.target.value }) : setNewProduct({ ...newProduct, image_url: e.target.value })}
                  placeholder="https://..."
                  className="w-full px-4 py-3 border-2 border-gray-300 rounded-lg focus:outline-none focus:border-purple-500"
                />
              </div>
              <div>
                <label className="block text-gray-700 font-bold mb-2">Enlace de Afiliado / Link del Producto</label>
                <input
                  type="text"
                  value={editingProduct ? editingProduct.affiliate_link || editingProduct.link || editingProduct.url || '' : newProduct.affiliate_link}
                  onChange={(e) => editingProduct ? setEditingProduct({ ...editingProduct, affiliate_link: e.target.value }) : setNewProduct({ ...newProduct, affiliate_link: e.target.value })}
                  placeholder="https://..."
                  className="w-full px-4 py-3 border-2 border-gray-300 rounded-lg focus:outline-none focus:border-purple-500"
                />
              </div>
              
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={editingProduct ? !!editingProduct.is_exclusive : newProduct.is_exclusive}
                  onChange={(e) => editingProduct ? setEditingProduct({ ...editingProduct, is_exclusive: e.target.checked }) : setNewProduct({ ...newProduct, is_exclusive: e.target.checked })}
                  className="w-5 h-5 accent-purple-500"
                />
                <label className="text-gray-700 font-bold">⭐ Producto Exclusivo / Terminal</label>
              </div>
              <div className="flex items-center">
                <input
                  type="checkbox"
                  checked={editingProduct ? editingProduct.active : newProduct.active}
                  onChange={(e) => editingProduct ? setEditingProduct({ ...editingProduct, active: e.target.checked }) : setNewProduct({ ...newProduct, active: e.target.checked })}
                  className="w-5 h-5 mr-3 accent-purple-500"
                />
                <label className="text-gray-700 font-bold">Activo (visible en carrusel)</label>
              </div>

              <button
                onClick={() => {
                  if (editingProduct) {
                    const cleanUpdates = { ...editingProduct };
                    const idKeys = ['id', '_id', 'product_id', 'offer_id', 'Id', 'ID', 'uuid', 'created_at'];
                    idKeys.forEach((k) => delete cleanUpdates[k]);
                    handleUpdateProduct(editingProduct, cleanUpdates);
                  } else {
                    handleCreateProduct();
                  }
                }}
                className="w-full bg-gradient-to-r from-purple-500 to-indigo-500 text-white py-3 rounded-lg font-bold hover:shadow-lg transition-all"
              >
                {editingProduct ? 'Actualizar Producto' : 'Crear Producto'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showAddPromoModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[110] p-4">
          <div className="bg-white rounded-3xl p-8 max-w-xl w-full max-h-[90vh] overflow-y-auto text-gray-800 shadow-2xl relative border-t-8 border-blue-500">
            <button
              onClick={() => {
                setShowAddPromoModal(false);
                setEditingPromo(null);
              }}
              className="absolute top-6 right-6 text-gray-500 hover:text-gray-800 bg-gray-100 p-1.5 rounded-full"
            >
              <X className="w-6 h-6" />
            </button>
            <h2 className="text-2xl font-black mb-1 pr-8 text-blue-600">
              {editingPromo ? 'Editar Promo Especial' : 'Nueva Promo Especial'}
            </h2>
            <p className="text-sm font-medium text-gray-500 mb-6">Configura la tarjeta promocional idéntica al diseño de la imagen.</p>
            
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-gray-700 font-bold mb-1 text-sm">Título Principal</label>
                  <input
                    type="text"
                    value={editingPromo ? editingPromo.title : newPromo.title}
                    onChange={(e) => editingPromo ? setEditingPromo({ ...editingPromo, title: e.target.value }) : setNewPromo({ ...newPromo, title: e.target.value })}
                    placeholder="Galaxy Z Fold8 Ultra"
                    className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-gray-700 font-bold mb-1 text-sm">Subtítulo Superior</label>
                  <input
                    type="text"
                    value={editingPromo ? editingPromo.promo_subtitle : newPromo.promo_subtitle}
                    onChange={(e) => editingPromo ? setEditingPromo({ ...editingPromo, promo_subtitle: e.target.value }) : setNewPromo({ ...newPromo, promo_subtitle: e.target.value })}
                    placeholder="Galaxy AI ✨"
                    className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:border-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-gray-700 font-bold mb-1 text-sm">Texto del Modelo / Capacidad</label>
                <input
                  type="text"
                  value={editingPromo ? editingPromo.model_capacity : newPromo.model_capacity}
                  onChange={(e) => editingPromo ? setEditingPromo({ ...editingPromo, model_capacity: e.target.value }) : setNewPromo({ ...newPromo, model_capacity: e.target.value })}
                  placeholder="Z Fold8 Ultra 512 GB"
                  className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:border-blue-500 font-bold"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-gray-700 font-bold mb-1 text-sm">Precio Inicial (Tachado)</label>
                  <input
                    type="text"
                    value={editingPromo ? editingPromo.original_price : newPromo.original_price}
                    onChange={(e) => editingPromo ? setEditingPromo({ ...editingPromo, original_price: e.target.value }) : setNewPromo({ ...newPromo, original_price: e.target.value })}
                    placeholder="50999"
                    className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-gray-700 font-bold mb-1 text-sm">Precio Final</label>
                  <input
                    type="text"
                    value={editingPromo ? editingPromo.discount_price : newPromo.discount_price}
                    onChange={(e) => editingPromo ? setEditingPromo({ ...editingPromo, discount_price: e.target.value }) : setNewPromo({ ...newPromo, discount_price: e.target.value })}
                    placeholder="29834"
                    className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:border-blue-500 text-blue-600 font-black"
                  />
                </div>
              </div>

              <div className="bg-blue-50 border border-blue-200 p-4 rounded-xl space-y-3">
                <h4 className="font-bold text-blue-800 text-sm">Configuración de Cupones Múltiples</h4>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-gray-700 font-bold mb-1 text-[11px]">Texto Cupón 1</label>
                    <input
                      type="text"
                      value={editingPromo ? editingPromo.coupon1_desc : newPromo.coupon1_desc}
                      onChange={(e) => editingPromo ? setEditingPromo({ ...editingPromo, coupon1_desc: e.target.value }) : setNewPromo({ ...newPromo, coupon1_desc: e.target.value })}
                      placeholder="35% dto. con cupón"
                      className="w-full px-3 py-1.5 border-2 border-white rounded-lg text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-gray-700 font-bold mb-1 text-[11px]">Código Cupón 1</label>
                    <input
                      type="text"
                      value={editingPromo ? editingPromo.coupon1_code : newPromo.coupon1_code}
                      onChange={(e) => editingPromo ? setEditingPromo({ ...editingPromo, coupon1_code: e.target.value }) : setNewPromo({ ...newPromo, coupon1_code: e.target.value })}
                      placeholder="FF8CLUB_35"
                      className="w-full px-3 py-1.5 border-2 border-white rounded-lg text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-gray-700 font-bold mb-1 text-[11px]">Texto Cupón 2</label>
                    <input
                      type="text"
                      value={editingPromo ? editingPromo.coupon2_desc : newPromo.coupon2_desc}
                      onChange={(e) => editingPromo ? setEditingPromo({ ...editingPromo, coupon2_desc: e.target.value }) : setNewPromo({ ...newPromo, coupon2_desc: e.target.value })}
                      placeholder="10% dto. con cupón"
                      className="w-full px-3 py-1.5 border-2 border-white rounded-lg text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-gray-700 font-bold mb-1 text-[11px]">Código Cupón 2</label>
                    <input
                      type="text"
                      value={editingPromo ? editingPromo.coupon2_code : newPromo.coupon2_code}
                      onChange={(e) => editingPromo ? setEditingPromo({ ...editingPromo, coupon2_code: e.target.value }) : setNewPromo({ ...newPromo, coupon2_code: e.target.value })}
                      placeholder="LIVESEM"
                      className="w-full px-3 py-1.5 border-2 border-white rounded-lg text-xs font-bold"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-gray-700 font-bold mb-1 text-sm">Texto MSI (Icono Tarjeta)</label>
                  <input
                    type="text"
                    value={editingPromo ? editingPromo.msi_text : newPromo.msi_text}
                    onChange={(e) => editingPromo ? setEditingPromo({ ...editingPromo, msi_text: e.target.value }) : setNewPromo({ ...newPromo, msi_text: e.target.value })}
                    placeholder="Hasta 24 MSI*"
                    className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-gray-700 font-bold mb-1 text-sm">Texto Envío (Icono Camión)</label>
                  <input
                    type="text"
                    value={editingPromo ? editingPromo.shipping_text : newPromo.shipping_text}
                    onChange={(e) => editingPromo ? setEditingPromo({ ...editingPromo, shipping_text: e.target.value }) : setNewPromo({ ...newPromo, shipping_text: e.target.value })}
                    placeholder="Envío gratis"
                    className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:border-blue-500"
                  />
                </div>
              </div>

              <div className="bg-gray-50 border border-gray-200 p-4 rounded-xl space-y-3">
                <h4 className="font-bold text-gray-800 text-sm">Textos Afiliado & Link</h4>
                <div>
                  <input
                    type="text"
                    value={editingPromo ? editingPromo.affiliate_earning : newPromo.affiliate_earning}
                    onChange={(e) => editingPromo ? setEditingPromo({ ...editingPromo, affiliate_earning: e.target.value }) : setNewPromo({ ...newPromo, affiliate_earning: e.target.value })}
                    placeholder="Gana el 5% por cada venta"
                    className="w-full px-3 py-2 border-2 border-white rounded-lg text-sm mb-2"
                  />
                  <input
                    type="text"
                    value={editingPromo ? editingPromo.affiliate_desc : newPromo.affiliate_desc}
                    onChange={(e) => editingPromo ? setEditingPromo({ ...editingPromo, affiliate_desc: e.target.value }) : setNewPromo({ ...newPromo, affiliate_desc: e.target.value })}
                    placeholder="Comparte tu enlace y multiplica tus ganancias."
                    className="w-full px-3 py-2 border-2 border-white rounded-lg text-sm mb-2"
                  />
                  <input
                    type="text"
                    value={editingPromo ? editingPromo.affiliate_link || editingPromo.link || '' : newPromo.affiliate_link}
                    onChange={(e) => editingPromo ? setEditingPromo({ ...editingPromo, affiliate_link: e.target.value }) : setNewPromo({ ...newPromo, affiliate_link: e.target.value })}
                    placeholder="Link de compra (Ej: https://...)"
                    className="w-full px-3 py-2 border-2 border-blue-200 rounded-lg text-sm font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="block text-gray-700 font-bold mb-2">URL de la Imagen (Renderiza sobre el morado)</label>
                <input
                  type="text"
                  value={editingPromo ? editingPromo.image_url : newPromo.image_url}
                  onChange={(e) => editingPromo ? setEditingPromo({ ...editingPromo, image_url: e.target.value }) : setNewPromo({ ...newPromo, image_url: e.target.value })}
                  placeholder="https://..."
                  className="w-full px-4 py-3 border-2 border-gray-300 rounded-lg focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="flex items-center">
                <input
                  type="checkbox"
                  checked={editingPromo ? editingPromo.active : newPromo.active}
                  onChange={(e) => editingPromo ? setEditingPromo({ ...editingPromo, active: e.target.checked }) : setNewPromo({ ...newPromo, active: e.target.checked })}
                  className="w-5 h-5 mr-3 accent-blue-500"
                />
                <label className="text-gray-700 font-bold">Activo (Visible en el inicio)</label>
              </div>

              <button
                onClick={() => {
                  if (editingPromo) {
                    const cleanUpdates = { ...editingPromo };
                    const idKeys = ['id', '_id', 'product_id', 'offer_id', 'Id', 'ID', 'uuid', 'created_at'];
                    idKeys.forEach((k) => delete cleanUpdates[k]);
                    handleUpdatePromo(editingPromo, cleanUpdates);
                  } else {
                    handleCreatePromo();
                  }
                }}
                className="w-full bg-blue-600 text-white py-4 rounded-xl font-black hover:bg-blue-700 transition-all shadow-lg"
              >
                {editingPromo ? 'Actualizar Promo Especial' : 'Guardar Promo Especial'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

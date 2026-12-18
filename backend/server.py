import os
import re
import hmac
import time
import secrets
import smtplib
from email.mime.text import MIMEText
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

import bcrypt
import jwt
from fastapi import FastAPI, APIRouter, Depends, Header, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, field_validator
from motor.motor_asyncio import AsyncIOMotorClient
from bson.objectid import ObjectId
from bson.errors import InvalidId
from groq import AsyncGroq


# ==========================================================================
# CONFIGURACIÓN (todo valor sensible viene SOLO de variables de entorno)
# ==========================================================================
# ADMIN_PASSWORD        -> contraseña inicial del admin. Solo se usa mientras la base
#                          de datos no tenga una contraseña guardada; en el primer login
#                          correcto se guarda hasheada (bcrypt) en db.config.
# ADMIN_TOKEN_SECRET    -> secreto para firmar las sesiones del panel (JWT). Si falta,
#                          se genera uno aleatorio al arrancar (las sesiones se pierden
#                          al reiniciar el servidor).
# BOT_API_KEY           -> clave del bot que sincroniza productos/ofertas. Sin ella, los
#                          endpoints del bot quedan deshabilitados.
# ADMIN_EMAIL / ADMIN_USERNAME / SMTP_* -> recuperación de contraseña por correo.
# ML_AFFILIATE_CAMPID   -> campid real de afiliado de Mercado Libre (opcional).
# ALLOWED_ORIGINS       -> orígenes permitidos por CORS, separados por coma.
MONGO_URL = os.getenv("MONGO_URL", "")
ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD") or None
ADMIN_EMAIL = os.getenv("ADMIN_EMAIL") or None
ADMIN_USERNAME = os.getenv("ADMIN_USERNAME", "admin")
BOT_API_KEY = os.getenv("BOT_API_KEY") or None
ADMIN_TOKEN_SECRET = os.getenv("ADMIN_TOKEN_SECRET") or secrets.token_urlsafe(48)
ADMIN_TOKEN_TTL_SECONDS = int(os.getenv("ADMIN_TOKEN_TTL_SECONDS", str(8 * 60 * 60)))
ML_AFFILIATE_CAMPID = (os.getenv("ML_AFFILIATE_CAMPID") or "").strip()
ALLOWED_ORIGINS = [
    o.strip()
    for o in os.getenv(
        "ALLOWED_ORIGINS",
        "https://capibaraml.com,https://www.capibaraml.com,http://localhost:3000",
    ).split(",")
    if o.strip()
]

MIN_ADMIN_PASSWORD_LENGTH = 10
TEMP_PASSWORD_TTL = timedelta(minutes=30)
CAMPID_PLACEHOLDER = "TU_CAMPID_AQUI"
PUBLIC_CACHE_CONTROL = "public, max-age=60, stale-while-revalidate=300"

if not os.getenv("ADMIN_TOKEN_SECRET"):
    print("⚠️ ADMIN_TOKEN_SECRET no está configurado: se usa uno temporal (las sesiones admin se pierden al reiniciar).")
if not BOT_API_KEY:
    print("⚠️ BOT_API_KEY no está configurado: los endpoints del bot están deshabilitados.")


# ==========================================================================
# MODELOS
# ==========================================================================
class _BlankStringsAsNone(BaseModel):
    """El panel envía '' en campos vacíos; se tratan como 'sin valor' en vez de
    provocar errores 422 (p. ej. expires_at='' o min_purchase='')."""

    @field_validator("*", mode="before")
    @classmethod
    def _blank_to_none(cls, value):
        if isinstance(value, str) and value.strip() == "":
            return None
        return value


class ProductFields(_BlankStringsAsNone):
    id: Optional[str] = None
    title: Optional[str] = None
    nombre: Optional[str] = None
    description: Optional[str] = None
    original_price: Optional[float] = None
    discount_price: Optional[float] = None
    precio: Optional[str] = None
    discount_percentage: Optional[int] = None
    descuento: Optional[str] = None
    coupon: Optional[str] = None
    affiliate_link: Optional[str] = None
    link: Optional[str] = None
    image_url: Optional[str] = None
    active: Optional[bool] = None
    is_exclusive: Optional[bool] = None
    installments_text: Optional[str] = None
    features: Optional[str] = None
    specs: Optional[str] = None
    created_at: Optional[datetime] = None
    # Campos de las tarjetas promocionales (renderNewSection en el frontend)
    is_promo_card: Optional[bool] = None
    promo_subtitle: Optional[str] = None
    model_capacity: Optional[str] = None
    coupon1_desc: Optional[str] = None
    coupon1_code: Optional[str] = None
    coupon2_desc: Optional[str] = None
    coupon2_code: Optional[str] = None
    msi_text: Optional[str] = None
    shipping_text: Optional[str] = None
    affiliate_earning: Optional[str] = None
    affiliate_desc: Optional[str] = None


class ProductCreate(ProductFields):
    original_price: Optional[float] = 0.0
    discount_price: Optional[float] = 0.0
    active: bool = True
    is_exclusive: Optional[bool] = False
    is_promo_card: Optional[bool] = False


class ProductUpdate(ProductFields):
    pass


class OfferFields(_BlankStringsAsNone):
    id: Optional[str] = None
    nombre: Optional[str] = None
    descuento: Optional[str] = None
    precio: Optional[str] = None
    link: Optional[str] = None
    is_exclusive: Optional[bool] = None
    type: Optional[str] = None
    title: Optional[str] = None
    description: Optional[str] = None
    code: Optional[str] = None
    active: Optional[bool] = None
    expires_at: Optional[datetime] = None
    min_purchase: Optional[float] = None
    max_discount: Optional[float] = None
    giro: Optional[str] = None
    bank: Optional[str] = None


class OfferCreate(OfferFields):
    is_exclusive: Optional[bool] = False
    type: Optional[str] = "oferta"
    active: Optional[bool] = True


class OfferUpdate(OfferFields):
    pass


class MaintenanceRequest(BaseModel):
    enabled: bool


class AdminLoginRequest(BaseModel):
    password: str


class RecoverRequest(BaseModel):
    identifier: str


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str


class ChatRequest(BaseModel):
    message: str
    history: Optional[List[dict]] = []
    systemPrompt: Optional[str] = None
    products: Optional[List[dict]] = []


# ==========================================================================
# APP
# ==========================================================================
app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=False,  # el panel usa Authorization: Bearer, no cookies
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-API-Key"],
)

api_router = APIRouter()

client = AsyncIOMotorClient(MONGO_URL)
db = client.cazaofertas

SYNONYMS_MAP = {
    "celular": ["smartphone", "movil", "telefono", "cel", "iphone", "android", "samsung", "xiaomi", "motorola", "oppo", "realme", "poco"],
    "audifonos": ["audifono", "cascos", "airpods", "diadema", "bluetooth", "manos libres", "earbuds", "headset"],
    "laptop": ["computadora", "portatil", "pc", "macbook", "notebook", "laptop gamer"],
    "pantalla": ["television", "tv", "smarttv", "monitor", "display"]
}


# ==========================================================================
# ENLACES DE AFILIADO
# ==========================================================================
def normalize_affiliate_link(url: Optional[str]) -> Optional[str]:
    """Quita el marcador campid=TU_CAMPID_AQUI. Si ML_AFFILIATE_CAMPID está
    configurado, lo usa en su lugar; nunca deja el marcador literal."""
    if not url or not isinstance(url, str) or "campid" not in url.lower():
        return url
    try:
        parts = urlsplit(url)
        query = []
        for key, value in parse_qsl(parts.query, keep_blank_values=True):
            if key.lower() == "campid" and (not value or value == CAMPID_PLACEHOLDER):
                if ML_AFFILIATE_CAMPID:
                    query.append((key, ML_AFFILIATE_CAMPID))
                continue
            query.append((key, value))
        return urlunsplit(parts._replace(query=urlencode(query)))
    except ValueError:
        return url


def is_affiliate_link(url: Optional[str]) -> bool:
    """Enlaces cortos de afiliado de Mercado Libre (meli.la o mercadolibre.com/sec/...)."""
    if not url:
        return False
    try:
        parts = urlsplit(url)
    except ValueError:
        return False
    host = (parts.hostname or "").lower()
    if host == "meli.la" or host.endswith(".meli.la"):
        return True
    return host.startswith("mercadolibre.") and parts.path.startswith("/sec/")


def _normalize_links_in(data: Dict[str, Any]) -> Dict[str, Any]:
    for key in ("affiliate_link", "link"):
        if data.get(key):
            data[key] = normalize_affiliate_link(data[key])
    return data


# Campos que nunca deben salir en respuestas públicas (claves, contactos, notas internas, métricas, datos de panel).
_PRIVATE_KEY_RE = re.compile(
    r"(token|secret|passw|api_?key|authoriz|e?mail|correo|phone|telefono|notes?$|^nota|internal|interno|admin|"
    r"purge|last_synced|colaborador|collaborator|owner|created_by|updated_by|user_?id|metric|clicks|views|impressions|stats)",
    re.IGNORECASE,
)


def strip_private_fields(doc: Dict[str, Any]) -> Dict[str, Any]:
    """Quita de un documento público los campos privados/internos (lista de bloqueo por nombre)."""
    return {
        k: v for k, v in doc.items()
        if (k == "_id" or not str(k).startswith("_")) and not _PRIVATE_KEY_RE.search(str(k))
    }


def serialize_public_product(doc: Dict[str, Any]) -> Dict[str, Any]:
    doc["_id"] = str(doc["_id"])
    _normalize_links_in(doc)
    doc["is_affiliate"] = is_affiliate_link(doc.get("affiliate_link") or doc.get("link"))
    # Los campos nulos no aportan nada al frontend y engordan la respuesta
    return {k: v for k, v in strip_private_fields(doc).items() if v is not None}


# ==========================================================================
# AUTENTICACIÓN DEL PANEL ADMIN
# ==========================================================================
_failed_attempts: Dict[str, List[float]] = {}
RATE_LIMIT_MAX_ATTEMPTS = 5
RATE_LIMIT_WINDOW_SECONDS = 15 * 60


def _client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def _check_rate_limit(key: str) -> None:
    now = time.time()
    recent = [t for t in _failed_attempts.get(key, []) if now - t < RATE_LIMIT_WINDOW_SECONDS]
    _failed_attempts[key] = recent
    if len(recent) >= RATE_LIMIT_MAX_ATTEMPTS:
        raise HTTPException(status_code=429, detail="Demasiados intentos. Espera 15 minutos e inténtalo de nuevo.")


def _register_attempt(key: str) -> None:
    _failed_attempts.setdefault(key, []).append(time.time())


def _hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def _check_hash(password: str, hashed: Optional[str]) -> bool:
    if not hashed:
        return False
    try:
        return bcrypt.checkpw(password.encode("utf-8"), hashed.encode("utf-8"))
    except ValueError:
        return False


def _same(a: str, b: str) -> bool:
    return hmac.compare_digest(a.encode("utf-8"), b.encode("utf-8"))


async def _admin_settings() -> Dict[str, Any]:
    return await db.config.find_one({"_id": "admin_settings"}) or {}


async def set_admin_password(new_password: str) -> None:
    """Guarda la contraseña hasheada, elimina la versión en texto plano (legado),
    invalida claves provisionales y cierra todas las sesiones abiertas."""
    await db.config.update_one(
        {"_id": "admin_settings"},
        {
            "$set": {"password_hash": _hash_password(new_password)},
            "$unset": {"password": "", "temp_password_hash": "", "temp_password_expires": ""},
            "$inc": {"password_version": 1},
        },
        upsert=True,
    )


async def verify_admin_password(candidate: str) -> bool:
    if not candidate:
        return False
    config = await _admin_settings()

    if config.get("password_hash"):
        if _check_hash(candidate, config["password_hash"]):
            return True
    elif config.get("password"):
        # Contraseña antigua guardada en texto plano: se migra a bcrypt al validar.
        if _same(candidate, str(config["password"])):
            await set_admin_password(candidate)
            return True
    elif ADMIN_PASSWORD:
        # Arranque inicial: la contraseña viene de la variable de entorno.
        if _same(candidate, ADMIN_PASSWORD):
            await set_admin_password(candidate)
            return True

    expires = config.get("temp_password_expires")
    if expires and expires > datetime.utcnow() and _check_hash(candidate, config.get("temp_password_hash")):
        return True
    return False


async def _issue_admin_token() -> str:
    config = await _admin_settings()
    now = int(time.time())
    payload = {
        "sub": "admin",
        "iat": now,
        "exp": now + ADMIN_TOKEN_TTL_SECONDS,
        "pv": int(config.get("password_version", 0)),
    }
    return jwt.encode(payload, ADMIN_TOKEN_SECRET, algorithm="HS256")


async def require_admin(authorization: Optional[str] = Header(None)) -> None:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="No autorizado")
    token = authorization.split(" ", 1)[1].strip()
    try:
        payload = jwt.decode(token, ADMIN_TOKEN_SECRET, algorithms=["HS256"])
    except jwt.PyJWTError:
        raise HTTPException(status_code=401, detail="Sesión inválida o expirada")
    config = await _admin_settings()
    if payload.get("sub") != "admin" or int(payload.get("pv", -1)) != int(config.get("password_version", 0)):
        raise HTTPException(status_code=401, detail="Sesión inválida o expirada")


def require_bot_key(x_api_key: Optional[str] = Header(None)) -> None:
    if not BOT_API_KEY:
        raise HTTPException(status_code=503, detail="BOT_API_KEY no está configurado en el servidor")
    if not x_api_key or not _same(x_api_key, BOT_API_KEY):
        raise HTTPException(status_code=401, detail="No autorizado: API Key incorrecta")


admin_only = [Depends(require_admin)]


@app.on_event("startup")
async def setup_database_indexes():
    try:
        life = await db.config.find_one({"_id": "lifecycle"}) or {}
        if life.get("migrated_at"):
            await _ensure_purge_indexes()  # ciclo de 7 días ya activado (purge_at)
        else:
            await db.products.create_index("created_at", expireAfterSeconds=2592000)  # comportamiento anterior (30 días)
    except Exception as e:
        print(f"Error creando índice TTL: {e}")


def get_query_id(item_id: str):
    try:
        return {"$or": [{"id": item_id}, {"_id": ObjectId(item_id)}]}
    except InvalidId:
        return {"id": item_id}


def _serialize_docs(docs):
    for doc in docs:
        doc["_id"] = str(doc["_id"])
    return docs


# ==========================================================================
# ENDPOINTS PÚBLICOS
# ==========================================================================
@api_router.get("/maintenance")
async def get_maintenance(response: Response):
    doc = await db.config.find_one({"_id": "site_settings"}) or {}
    response.headers["Cache-Control"] = "no-store"
    return {"maintenance": bool(doc.get("maintenance", False))}


@api_router.put("/admin/maintenance", dependencies=admin_only)
@api_router.post("/admin/maintenance", dependencies=admin_only)
@api_router.patch("/admin/maintenance", dependencies=admin_only)
async def set_maintenance(payload: MaintenanceRequest):
    await db.config.update_one(
        {"_id": "site_settings"},
        {"$set": {"maintenance": payload.enabled, "maintenance_updated_at": datetime.utcnow()}},
        upsert=True,
    )
    return {"maintenance": payload.enabled}


@api_router.get("/products")
async def get_products(response: Response):
    thirty_days_ago = datetime.utcnow() - timedelta(days=30)
    cursor = db.products.find({"$and": [{
        "$or": [
            {"active": True},
            {"active": {"$exists": False}},
            {"created_at": {"$gte": thirty_days_ago}},
            {"created_at": {"$exists": False}}
        ]
    }, _not_purged_clause()]})
    products = [serialize_public_product(doc) async for doc in cursor]
    response.headers["Cache-Control"] = PUBLIC_CACHE_CONTROL
    return products


@api_router.get("/offers")
async def get_offers(response: Response, type: Optional[str] = None):
    query = {}
    if type:
        query["type"] = type

    cursor = db.offers.find(query)
    offers = []
    now = datetime.utcnow()
    async for doc in cursor:
        purge_at = doc.get("purge_at")
        if isinstance(purge_at, datetime) and purge_at.replace(tzinfo=None) <= now:
            continue
        expires_at = doc.get("expires_at")
        if expires_at:
            if isinstance(expires_at, str):
                try:
                    expires_at = datetime.fromisoformat(expires_at.replace("Z", "+00:00"))
                except ValueError:
                    pass
            if isinstance(expires_at, datetime) and expires_at.replace(tzinfo=None) <= now:
                continue

        doc["_id"] = str(doc["_id"])
        _normalize_links_in(doc)
        offers.append(strip_private_fields(doc))
    response.headers["Cache-Control"] = PUBLIC_CACHE_CONTROL
    return offers


# --------------------------------------------------------------------------
# Contexto público del chat (misma vigencia que la página + lista de campos permitidos)
# --------------------------------------------------------------------------
_BANK_NAMES = {
    "bbva": "BBVA", "santander": "Santander", "banorte": "Banorte", "citibanamex": "Citibanamex", "hsbc": "HSBC",
    "nu": "Nu", "amex": "American Express", "scotiabank": "Scotiabank", "inbursa": "Inbursa", "mifel": "Mifel",
    "afirme": "Afirme", "bancoazteca": "Banco Azteca", "mercadopago": "Mercado Pago", "otros": "Tarjetas participantes",
}


def _offer_is_current(doc: Dict[str, Any], now: datetime) -> bool:
    if doc.get("active") is False:
        return False
    purge_at = doc.get("purge_at")
    if isinstance(purge_at, datetime) and purge_at.replace(tzinfo=None) <= now:
        return False
    expires_at = doc.get("expires_at")
    if not expires_at:
        marker = re.search(r"\|\|exp:(.*?)\|\|", str(doc.get("description") or ""))
        expires_at = marker.group(1) if marker else None
    if isinstance(expires_at, str):
        try:
            expires_at = datetime.fromisoformat(expires_at.replace("Z", "+00:00"))
        except ValueError:
            return True
    if isinstance(expires_at, datetime):
        return expires_at.replace(tzinfo=None) > now
    return True


def _offer_bank_name(doc: Dict[str, Any]) -> str:
    bank_id = str(doc.get("bank") or "").lower()
    if not bank_id:
        m = re.search(r"\|\|bank:([a-z0-9_-]*)\|\|", str(doc.get("description") or ""), re.IGNORECASE)
        bank_id = (m.group(1) if m else "").lower()
    if not bank_id:
        title = str(doc.get("title") or "").lower()
        bank_id = next((k for k in _BANK_NAMES if k != "otros" and k in title), "")
    return _BANK_NAMES.get(bank_id, "Tarjetas participantes")


def _chat_offer_line(doc: Dict[str, Any], with_bank: bool) -> str:
    # Solo campos públicos; el código NO se incluye (se copia con el botón de la página).
    parts = [str(doc.get("title") or "Promoción")]
    if with_bank:
        parts.append(f"Banco: {_offer_bank_name(doc)}")
    if doc.get("min_purchase"):
        parts.append(f"Compra mínima ${doc['min_purchase']}")
    if doc.get("max_discount"):
        parts.append(f"Tope ${doc['max_discount']}")
    exp = doc.get("expires_at")
    if isinstance(exp, datetime):
        parts.append(f"Vence {exp.strftime('%d/%m/%Y')}")
    return "- " + " | ".join(parts)


@api_router.post("/chat")
async def ai_chat_endpoint(data: ChatRequest):
    GROQ_API_KEY = os.getenv("GROQ_API_KEY", "")
    
    if not GROQ_API_KEY:
        return {"reply": "⚠️ El administrador aún no ha configurado la API Key de Groq en el servidor."}
    
    user_query = (data.message or '').lower().strip()

    try:
        thirty_days_ago = datetime.utcnow() - timedelta(days=30)
        db_products = [
            serialize_public_product(d)
            async for d in db.products.find({"$and": [{
                "$or": [
                    {"active": True},
                    {"active": {"$exists": False}},
                    {"created_at": {"$gte": thirty_days_ago}},
                    {"created_at": {"$exists": False}},
                ]
            }, _not_purged_clause()]})
        ]
        db_products = [p for p in db_products if p.get("active") is not False and not p.get("is_promo_card")][:300]
        # Lo que envíe el navegador se reduce a campos públicos (nunca se confía en datos extra).
        _allowed = ("title", "nombre", "name", "discount_price", "precio", "price", "affiliate_link", "link", "url", "description", "descuento", "specs")
        frontend_products = [
            {k: v for k, v in p.items() if k in _allowed}
            for p in (data.products or []) if isinstance(p, dict)
        ]

        now_utc = datetime.utcnow()
        public_offers = [
            d async for d in db.offers.find({"type": {"$in": ["cupon", "bancario"]}})
            if _offer_is_current(d, now_utc)
        ]
        coupon_lines = [_chat_offer_line(d, False) for d in public_offers if d.get("type") == "cupon"][:15]
        bank_lines = [_chat_offer_line(d, True) for d in public_offers if d.get("type") == "bancario"][:15]
        
        combined_dict = {}
        for p in (db_products + frontend_products):
            if isinstance(p, dict):
                title = p.get('title') or p.get('nombre') or p.get('name') or ''
                if title:
                    combined_dict[title] = p
        
        all_products = list(combined_dict.values())
        search_tokens = [w for w in user_query.replace('?', '').replace('!', '').replace(',', '').split() if len(w) >= 2]
        
        expanded_tokens = list(search_tokens)
        for token in search_tokens:
            for main_key, synonyms in SYNONYMS_MAP.items():
                if token == main_key or token in synonyms:
                    if main_key not in expanded_tokens:
                        expanded_tokens.append(main_key)
                    for syn in synonyms:
                        if syn not in expanded_tokens:
                            expanded_tokens.append(syn)
        
        matched_products = []
        for p in all_products:
            p_title = (p.get('title') or p.get('nombre') or p.get('name') or '').lower()
            p_desc = (p.get('description') or p.get('descuento') or p.get('specs') or '').lower()
            p_full = f"{p_title} {p_desc}"
            
            matches_count = sum(1 for token in expanded_tokens if token in p_full)
            if matches_count > 0:
                matched_products.append((matches_count, p))
                
        matched_products.sort(key=lambda x: x[0], reverse=True)
        final_matches = [item[1] for item in matched_products]
        
        if any(k in user_query for k in ['iphone', 'apple', 'ios', 'celular', 'smartphone', 'movil', 'cel']):
            priority_items = [p for p in all_products if any(k in (p.get('title') or p.get('nombre') or p.get('description') or '').lower() for k in ['iphone', 'apple', 'celular', 'smartphone', 'samsung', 'xiaomi'])]
            for item in priority_items:
                if item not in final_matches:
                    final_matches.insert(0, item)

        final_list = final_matches if final_matches else all_products
        active_products = final_list[:20]
        
        inventario_total = []
        for p in active_products:
            p_title = p.get('title') or p.get('nombre') or p.get('name') or 'Producto'
            p_price = str(p.get('discount_price') or p.get('precio') or p.get('price') or 'N/A')
            p_link = normalize_affiliate_link(p.get('affiliate_link') or p.get('link') or p.get('url')) or 'Sin enlace'
            p_desc = p.get('description') or p.get('descuento') or p.get('specs') or ''
            
            item_str = f"- {p_title} | Precio Oferta: ${p_price} | Link Afiliado: {p_link}"
            if p_desc:
                item_str += f" | Detalle: {p_desc[:80]}"
            inventario_total.append(item_str)

        db_context = "\n\n--- CATÁLOGO REAL Y OFERTAS DISPONIBLES EN LA TIENDA ---\n" + ("\n".join(inventario_total) if inventario_total else "SIN PRODUCTOS EN ESTE MOMENTO") + "\n"
        db_context += "\n--- CUPONES DE MERCADO LIBRE VIGENTES (sección Cupones de la página) ---\n" + ("\n".join(coupon_lines) if coupon_lines else "NINGUNO VIGENTE EN ESTE MOMENTO") + "\n"
        db_context += "\n--- PROMOCIONES BANCARIAS VIGENTES (sección Promociones bancarias de la página) ---\n" + ("\n".join(bank_lines) if bank_lines else "NINGUNA VIGENTE EN ESTE MOMENTO") + "\n"

        base_system_prompt = (
            "Eres CapiBaraML 🐹, el famoso y simpático especialista en ofertas, descuentos y cupones de Mercado Libre México en CapiBaraML.\n\n"
            "TU ROL Y MISIÓN:\n"
            "Eres un superasesor de ventas entusiasta, divertido y directo. Tu objetivo principal es ayudar al usuario a ahorrar dinero, encontrar cupones de descuento, promociones bancarias y RECOMENDARLE productos exactos de nuestro catálogo real con sus ENLACES DE AFILIADO de Mercado Libre para concretar ventas.\n\n"
            "TONO DE VOZ Y ESTILO:\n"
            "- Háblale de forma cercana y amigable en español latino.\n"
            "- Usa emojis alegres con moderación (🚀, 🐹, ✨, 🔥, 🎟️, 💳).\n"
            "- Sé claro, directo y mantén respuestas concisas (2 a 3 párrafos cortos como máximo).\n\n"
            "REGLAS ESTRATÉGICAS DE VENTA:\n"
            "1. REVISA SIEMPRE el catálogo real provisto abajo antes de responder.\n"
            "2. Si el usuario pregunta por un producto, marca, modelo, cupones o categoría, BÚSCALO en el catálogo y RECOMIÉNDALO DE INMEDIATO mencionando su Nombre, Precio de oferta y su Link de Afiliado completo.\n"
            "3. NUNCA inventes enlaces de afiliados que no estén en la lista. Usa únicamente los links proporcionados en el catálogo.\n"
            "4. Si el usuario pide algo que no tenemos exacto, recomiéndale amablemente las opciones más parecidas disponibles en el catálogo resaltando sus ventajas.\n"
            "5. Agrega un toque de entusiasmo o urgencia positiva (ej. '¡Está a un superprecio con cupón!', '¡Aprovecha antes de que se agote!').\n"
            "6. CUPONES Y PROMOCIONES BANCARIAS: usa SOLO las listas 'CUPONES VIGENTES' y 'PROMOCIONES BANCARIAS VIGENTES' de abajo. Si hay elementos, menciónalos y NUNCA digas que no hay; indica que los encuentra en las secciones Cupones o Promociones bancarias de la página y que ahí copia el código con el botón. Si dicen NINGUNO, díselo con claridad y ofrece alternativas (buscar un producto, ver ofertas activas o unirse al canal de avisos).\n"
            "7. PRIVACIDAD: nunca reveales ni inventes claves, correos, teléfonos personales, métricas, datos de colaboradores, notas internas ni rutas o configuraciones administrativas. No escribas códigos de cupón completos."
        )

        ai_client = AsyncGroq(api_key=GROQ_API_KEY)
        messages = [{"role": "system", "content": base_system_prompt + db_context}]
        
        if data.history:
            for msg in data.history[-10:]:
                role = "user" if (msg.get("sender") == "user" or msg.get("role") == "user") else "assistant"
                text = msg.get("text") or msg.get("content") or ""
                if text:
                    messages.append({"role": role, "content": text})
        
        if data.message:
            messages.append({"role": "user", "content": data.message})
            
        chat_completion = await ai_client.chat.completions.create(
            messages=messages,
            model="openai/gpt-oss-20b",
            temperature=0.35,
            max_tokens=450
        )
        
        return {"reply": chat_completion.choices[0].message.content}

    except Exception as e:
        print(f"Error detallado en AI Chat: {str(e)}")
        
        if any(k in user_query for k in ['iphone', 'apple', 'celular', 'smartphone', 'cel']):
            return {"reply": "¡Claro que sí! 🚀 Tenemos superopciones en celulares y tecnología listas en el catálogo. ¡Dime qué modelo o presupuesto buscas y te paso su enlace de oferta directo! 🐹✨"}
            
        return {"reply": "¡Claro que sí! 🚀 Tenemos excelentes ofertas y cupones esperándote en la tienda. Dime qué producto o marca buscas y te paso de inmediato la mejor recomendación con su enlace de descuento. 🐹✨"}

# ==========================================================================
# ENDPOINTS DEL BOT (requieren X-API-Key = BOT_API_KEY)
# ==========================================================================
@api_router.post("/api/bot/products", dependencies=[Depends(require_bot_key)])
async def bot_create_product(product: ProductCreate):
    prod_dict = _normalize_links_in(product.model_dump())
    if not prod_dict.get("created_at"):
        prod_dict["created_at"] = datetime.utcnow()
    # Cada sincronización del bot renueva el ciclo (lo que el bot sigue enviando no caduca; lo que deja de enviar, sí).
    is_excl = prod_dict.get("is_exclusive") is True
    _stamp_lifecycle("products", prod_dict)

    filter_query = {"id": prod_dict["id"]} if prod_dict.get("id") else {"nombre": prod_dict.get("nombre")}
    await db.products.update_one(filter_query, {"$set": prod_dict, **({"$unset": {"purge_at": ""}} if is_excl else {})}, upsert=True)
    return {"success": True, "message": "Producto sincronizado por el bot exitosamente"}


@api_router.post("/api/bot/offers", dependencies=[Depends(require_bot_key)])
async def bot_create_offer(offer: OfferCreate):
    offer_dict = _normalize_links_in(offer.model_dump())
    _stamp_lifecycle("offers", offer_dict)
    filter_query = {"id": offer_dict["id"]} if offer_dict.get("id") else {"nombre": offer_dict.get("nombre")}
    await db.offers.update_one(filter_query, {"$set": offer_dict}, upsert=True)
    return {"success": True, "message": "Oferta sincronizada por el bot exitosamente"}


# ==========================================================================
# SESIÓN DEL PANEL ADMIN
# ==========================================================================
@api_router.post("/admin/login")
async def admin_login(body: AdminLoginRequest, request: Request):
    key = f"login:{_client_ip(request)}"
    _check_rate_limit(key)
    if await verify_admin_password(body.password):
        _failed_attempts.pop(key, None)
        return {
            "success": True,
            "message": "Autenticado correctamente",
            "token": await _issue_admin_token(),
            "expires_in": ADMIN_TOKEN_TTL_SECONDS,
        }
    _register_attempt(key)
    config = await _admin_settings()
    if not (config.get("password_hash") or config.get("password") or ADMIN_PASSWORD):
        raise HTTPException(status_code=503, detail="El acceso admin no está configurado (falta ADMIN_PASSWORD en el servidor)")
    raise HTTPException(status_code=401, detail="Contraseña incorrecta")


@api_router.post("/admin/recover")
async def recover_admin_password(body: RecoverRequest, request: Request):
    key = f"recover:{_client_ip(request)}"
    _check_rate_limit(key)
    _register_attempt(key)

    smtp_server = os.getenv("SMTP_SERVER")
    smtp_user = os.getenv("SMTP_USER")
    smtp_password = os.getenv("SMTP_PASSWORD")
    config = await _admin_settings()
    stored_email = config.get("email") or ADMIN_EMAIL
    stored_username = config.get("username") or ADMIN_USERNAME

    if not (smtp_server and smtp_user and smtp_password and stored_email):
        raise HTTPException(status_code=503, detail="La recuperación por correo no está configurada en el servidor")

    generic = {
        "success": True,
        "message": "Si los datos coinciden, enviamos una clave provisional (válida 30 minutos) al correo del administrador.",
    }
    identifier = (body.identifier or "").strip()
    if not (_same(identifier, stored_email) or _same(identifier, stored_username)):
        return generic

    # La clave provisional NO reemplaza la contraseña actual: solo se acepta
    # adicionalmente durante 30 minutos. Así nadie puede bloquear al admin.
    temp_password = secrets.token_urlsafe(9)
    msg = MIMEText(
        f"Tu clave provisional para el panel de CapiBaraML es: {temp_password}\n"
        "Es válida durante 30 minutos. Al entrar, cambia tu contraseña desde el panel.\n"
        "Si no solicitaste esto, ignora este correo: tu contraseña actual sigue funcionando."
    )
    msg["Subject"] = "Recuperación de contraseña - CapiBaraML"
    msg["From"] = smtp_user
    msg["To"] = stored_email
    try:
        with smtplib.SMTP(smtp_server, int(os.getenv("SMTP_PORT", "587")), timeout=15) as server:
            server.starttls()
            server.login(smtp_user, smtp_password)
            server.send_message(msg)
    except Exception as e:
        print(f"Error enviando correo de recuperación: {type(e).__name__}")
        raise HTTPException(status_code=502, detail="No se pudo enviar el correo de recuperación")

    await db.config.update_one(
        {"_id": "admin_settings"},
        {"$set": {
            "temp_password_hash": _hash_password(temp_password),
            "temp_password_expires": datetime.utcnow() + TEMP_PASSWORD_TTL,
        }},
        upsert=True,
    )
    return generic


@api_router.post("/admin/change-password", dependencies=admin_only)
async def change_password(body: ChangePasswordRequest, request: Request):
    key = f"change:{_client_ip(request)}"
    _check_rate_limit(key)
    if not await verify_admin_password(body.current_password):
        _register_attempt(key)
        raise HTTPException(status_code=401, detail="Contraseña actual incorrecta")
    if len(body.new_password or "") < MIN_ADMIN_PASSWORD_LENGTH:
        raise HTTPException(status_code=400, detail=f"La nueva contraseña debe tener al menos {MIN_ADMIN_PASSWORD_LENGTH} caracteres")
    await set_admin_password(body.new_password)
    # El cambio invalida las sesiones anteriores; se entrega una nueva.
    return {"success": True, "message": "Contraseña actualizada exitosamente", "token": await _issue_admin_token()}


# ==========================================================================
# ADMIN: PRODUCTOS (requieren Authorization: Bearer <token>)
# ==========================================================================
def _update_payload(model: BaseModel) -> Dict[str, Any]:
    data = model.model_dump(exclude_unset=True)
    data.pop("id", None)
    data.pop("created_at", None)
    return _normalize_links_in(data)


@api_router.get("/admin/products", dependencies=admin_only)
async def get_admin_products():
    return _serialize_docs([doc async for doc in db.products.find({})])


@api_router.post("/admin/products", dependencies=admin_only)
async def create_product(product: ProductCreate):
    prod_dict = _normalize_links_in(product.model_dump())
    if not prod_dict.get("created_at"):
        prod_dict["created_at"] = datetime.utcnow()
    _stamp_lifecycle("products", prod_dict)
    await db.products.insert_one(prod_dict)
    return {"success": True, "message": "Producto creado exitosamente"}


@api_router.patch("/admin/products/{product_id}", dependencies=admin_only)
async def update_product(product_id: str, product_data: ProductUpdate):
    update_dict = _update_payload(product_data)
    if not update_dict:
        raise HTTPException(status_code=400, detail="No hay datos para actualizar")

    result = await db.products.update_one(get_query_id(product_id), {"$set": update_dict})
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Producto no encontrado")
    await _apply_lifecycle(db.products, "products", get_query_id(product_id), update_dict)
    return {"success": True, "message": "Producto actualizado"}


@api_router.delete("/admin/products/{product_id}", dependencies=admin_only)
async def delete_product(product_id: str):
    result = await db.products.delete_one(get_query_id(product_id))
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Producto no encontrado")
    return {"success": True, "message": "Producto eliminado"}


@api_router.delete("/admin/products", dependencies=admin_only)
async def clear_non_exclusive_products():
    result = await db.products.delete_many({
        "$or": [
            {"is_exclusive": False},
            {"is_exclusive": {"$exists": False}}
        ]
    })
    return {"success": True, "message": f"{result.deleted_count} productos normales eliminados. Terminales exclusivas protegidas."}


# ==========================================================================
# ADMIN: AUDITORÍA DE ENLACES DE AFILIADO
# ==========================================================================
@api_router.get("/admin/links/audit", dependencies=admin_only)
async def audit_affiliate_links(limit: int = 200):
    total = placeholder = non_affiliate_count = 0
    non_affiliate = []
    async for doc in db.products.find({}, {"title": 1, "nombre": 1, "id": 1, "affiliate_link": 1, "link": 1}):
        total += 1
        raw = doc.get("affiliate_link") or doc.get("link") or ""
        if CAMPID_PLACEHOLDER in raw:
            placeholder += 1
        if not is_affiliate_link(raw):
            non_affiliate_count += 1
            if len(non_affiliate) < limit:
                non_affiliate.append({
                    "id": doc.get("id") or str(doc["_id"]),
                    "title": doc.get("title") or doc.get("nombre"),
                    "link": raw,
                })
    return {
        "total_products": total,
        "with_campid_placeholder": placeholder,
        "campid_configured": bool(ML_AFFILIATE_CAMPID),
        "non_affiliate_count": non_affiliate_count,
        "non_affiliate": non_affiliate,
    }


@api_router.post("/admin/links/normalize", dependencies=admin_only)
async def normalize_stored_links():
    """Reescribe en la base de datos los enlaces que contienen el marcador campid."""
    updated = 0
    query = {"$or": [
        {"affiliate_link": {"$regex": CAMPID_PLACEHOLDER}},
        {"link": {"$regex": CAMPID_PLACEHOLDER}},
    ]}
    for collection in (db.products, db.offers):
        async for doc in collection.find(query, {"affiliate_link": 1, "link": 1}):
            changes = {}
            for key in ("affiliate_link", "link"):
                if doc.get(key) and CAMPID_PLACEHOLDER in doc[key]:
                    changes[key] = normalize_affiliate_link(doc[key])
            if changes:
                await collection.update_one({"_id": doc["_id"]}, {"$set": changes})
                updated += 1
    return {"success": True, "updated": updated, "campid_configured": bool(ML_AFFILIATE_CAMPID)}


# ==========================================================================
# ADMIN: OFERTAS / CUPONES
# ==========================================================================
@api_router.get("/admin/offers", dependencies=admin_only)
async def get_admin_offers():
    return _serialize_docs([doc async for doc in db.offers.find({})])


@api_router.post("/admin/offers", dependencies=admin_only)
async def create_offer(offer: OfferCreate):
    offer_doc = _normalize_links_in(offer.model_dump())
    _stamp_lifecycle("offers", offer_doc)
    await db.offers.insert_one(offer_doc)
    return {"success": True, "message": "Oferta creada exitosamente"}


@api_router.patch("/admin/offers/{offer_id}", dependencies=admin_only)
async def update_offer(offer_id: str, offer_data: OfferUpdate):
    update_dict = _update_payload(offer_data)
    if not update_dict:
        raise HTTPException(status_code=400, detail="No hay datos para actualizar")

    result = await db.offers.update_one(get_query_id(offer_id), {"$set": update_dict})
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Oferta no encontrada")
    await _apply_lifecycle(db.offers, "offers", get_query_id(offer_id), update_dict)
    return {"success": True, "message": "Oferta actualizada"}


@api_router.delete("/admin/offers/{offer_id}", dependencies=admin_only)
async def delete_offer(offer_id: str):
    result = await db.offers.delete_one(get_query_id(offer_id))
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Oferta no encontrada")
    return {"success": True, "message": "Oferta eliminada"}

# ==========================================================================
# MÉTRICAS / TELEMETRÍA (solo lectura desde el panel Admin)
# ==========================================================================
# Persistencia: contadores agregados por día (metrics_daily, _id=YYYY-MM-DD) y por mes (metrics_monthly, _id=YYYY-MM)
# en MongoDB. NUNCA se crean índices TTL ni se borran estas colecciones (retención mínima 180 días; en la práctica indefinida).
# Solo la colección auxiliar de deduplicación (metrics_seen) expira (48 h / 40 días), y no contiene métricas.
METRICS_MIN_RETENTION_DAYS = 180
METRIC_BATCH_MAX = 60
METRIC_BODY_MAX = 20_000
METRIC_IP_LIMIT = 240          # eventos por IP por minuto
METRIC_KEY_MAX = 60
METRIC_SECONDS_CAP = 60        # máximo de segundos que puede sumar un solo evento
METRIC_BOT_UA_RE = re.compile(
    r"bot|crawl|spider|slurp|headless|phantom|lighthouse|pingdom|uptime|monitor|facebookexternalhit|whatsapp|telegrambot|preview|curl|wget|python-requests|httpclient|go-http|axios/",
    re.I,
)

# nombre -> opciones. detail: guarda desglose por clave; once: cuenta una vez por sesión+clave (anti-inflación);
# secs: el valor enviado son segundos activos (se suma).
METRIC_DEFS: Dict[str, Dict[str, bool]] = {
    # tráfico y origen
    "session_start": {"detail": True, "once": True},
    "deep_link_open": {"detail": True, "once": True},
    "section_view": {"detail": True},
    # catálogo
    "search": {"detail": True},
    "filter_use": {"detail": True},
    "card_view": {"detail": True, "once": True},
    "product_modal_open": {"detail": True},
    # cupones y bancos
    "coupon_view": {"detail": True, "once": True},
    "coupon_copy": {"detail": True},
    "coupon_go": {"detail": True},
    "coupon_reaction": {"detail": True},
    "bank_view": {"detail": True, "once": True},
    "bank_copy": {"detail": True},
    "bank_go": {"detail": True},
    "bank_reaction": {"detail": True},
    # productos / ofertas / terminales
    "product_click": {"detail": True},
    "terminal_click": {"detail": True},
    # videos
    "video_view": {"detail": True, "once": True},
    "video_change": {"detail": True},
    "video_reaction": {"detail": True},
    "video_cta": {"detail": True},
    # compartidos
    "share_open": {"detail": True},
    "share_send": {"detail": True},
    "share_network": {"detail": True},
    # juegos
    "game_start": {"detail": True},
    "game_end": {"detail": True},
    "challenge_share": {"detail": True},
    "challenge_accept": {"detail": True},
    "game_restart": {"detail": True},
    "user_register": {"detail": False},
    "user_login": {"detail": False},
    "user_logout": {"detail": False},
    "play_seconds": {"detail": True, "secs": True},
    # asistente y tiempo activo
    "bot_open": {"detail": False},
    "bot_message": {"detail": False},
    "bot_suggestion": {"detail": True},
    "bot_seconds": {"detail": False, "secs": True},
    "active_seconds": {"detail": False, "secs": True},
}

_metric_hits: Dict[str, List[float]] = {}
_metrics_ready = False


def _metric_key(raw: Any) -> str:
    """Clave segura para un campo de Mongo: sin '.', sin '$', sin saltos, longitud acotada."""
    s = str(raw if raw is not None else "").strip().lower()
    s = re.sub(r"[\x00-\x1f]", " ", s)
    s = s.replace(".", "·").replace("$", "").replace("\\", "/")
    s = re.sub(r"\s+", " ", s).strip()[:METRIC_KEY_MAX]
    return s or "(sin dato)"


def _metric_day_month(now: Optional[datetime] = None):
    now = now or datetime.utcnow()
    # Día en hora de México (UTC-6, sin horario de verano desde 2022) para que "Hoy" coincida con el del dueño.
    local = now - timedelta(hours=6)
    return local.strftime("%Y-%m-%d"), local.strftime("%Y-%m")


def _metric_ip_ok(ip: str, n: int) -> bool:
    now = time.time()
    hits = [t for t in _metric_hits.get(ip, []) if now - t < 60]
    if len(hits) + n > METRIC_IP_LIMIT:
        _metric_hits[ip] = hits
        return False
    hits.extend([now] * n)
    _metric_hits[ip] = hits
    if len(_metric_hits) > 5000:
        for k in [k for k, v in _metric_hits.items() if not v or now - v[-1] > 60]:
            _metric_hits.pop(k, None)
    return True


def _clean_metric_events(raw_events: Any) -> List[Dict[str, Any]]:
    """Valida contra la allowlist. Devuelve [{name,key,value,sid}] limpios."""
    out: List[Dict[str, Any]] = []
    if not isinstance(raw_events, list):
        return out
    for ev in raw_events[:METRIC_BATCH_MAX]:
        if not isinstance(ev, dict):
            continue
        name = ev.get("e")
        d = METRIC_DEFS.get(name) if isinstance(name, str) else None
        if d is None:
            continue
        value = 1
        if d.get("secs"):
            try:
                value = int(float(ev.get("v", 0)))
            except (TypeError, ValueError):
                continue
            if value <= 0:
                continue
            value = min(value, METRIC_SECONDS_CAP)
        key = _metric_key(ev.get("k")) if d.get("detail") else None
        out.append({"name": name, "key": key, "value": value, "once": bool(d.get("once"))})
    return out


async def _ensure_metrics_indexes():
    global _metrics_ready
    if _metrics_ready:
        return
    try:
        # Solo la colección de deduplicación expira. metrics_daily / metrics_monthly NO tienen TTL.
        await db.metrics_seen.create_index("at", expireAfterSeconds=40 * 24 * 3600)
        _metrics_ready = True
    except Exception as e:
        print(f"Error creando índice de metrics_seen: {e}")


async def _metric_first_time(kind: str, scope: str, ident: str) -> bool:
    """True solo la primera vez que se ve (kind, scope, ident). Usa _id único como cerrojo."""
    try:
        await db.metrics_seen.insert_one({"_id": f"{kind}|{scope}|{ident}", "at": datetime.utcnow()})
        return True
    except Exception:
        return False


async def _record_metric_events(events: List[Dict[str, Any]], sid: str, vid: str) -> int:
    await _ensure_metrics_indexes()
    day, month = _metric_day_month()
    inc: Dict[str, int] = {}
    accepted = 0
    for ev in events:
        name, key, value = ev["name"], ev["key"], ev["value"]
        if ev["once"] and sid:
            # Una vez por sesión + clave + día: recargas rápidas o re-renders no inflan.
            if not await _metric_first_time("o", day, f"{sid}|{name}|{key}"):
                continue
        accepted += 1
        inc[f"c.{name}"] = inc.get(f"c.{name}", 0) + value
        if key is not None:
            inc[f"k.{name}.{key}"] = inc.get(f"k.{name}.{key}", 0) + value
    monthly_visitor = 0
    if vid:
        if await _metric_first_time("vd", day, vid):
            inc["c.visitors"] = inc.get("c.visitors", 0) + 1
        if await _metric_first_time("vm", month, vid):
            monthly_visitor = 1
    if not inc and not monthly_visitor:
        return 0
    daily_inc = dict(inc)
    monthly_inc = {k: v for k, v in inc.items() if k != "c.visitors"}
    if monthly_visitor:
        monthly_inc["c.visitors"] = 1
    now = datetime.utcnow()
    if daily_inc:
        await db.metrics_daily.update_one(
            {"_id": day}, {"$inc": daily_inc, "$set": {"month": month, "updated_at": now}, "$setOnInsert": {"created_at": now}}, upsert=True)
    if monthly_inc:
        await db.metrics_monthly.update_one(
            {"_id": month}, {"$inc": monthly_inc, "$set": {"updated_at": now}, "$setOnInsert": {"created_at": now}}, upsert=True)
    return accepted


async def _handle_metric_event(request: Request):
    ua = request.headers.get("user-agent", "")
    if METRIC_BOT_UA_RE.search(ua or ""):
        return {"ok": True, "accepted": 0, "ignored": "bot"}
    raw = await request.body()
    if len(raw) > METRIC_BODY_MAX:
        raise HTTPException(status_code=413, detail="Lote demasiado grande")
    try:
        import json as _json
        data = _json.loads(raw.decode("utf-8") or "{}")
    except Exception:
        raise HTTPException(status_code=400, detail="JSON inválido")
    if not isinstance(data, dict):
        raise HTTPException(status_code=400, detail="Formato inválido")
    events = _clean_metric_events(data.get("events"))
    if not events:
        return {"ok": True, "accepted": 0}
    if not _metric_ip_ok(_client_ip(request), len(events)):
        raise HTTPException(status_code=429, detail="Demasiados eventos")
    sid = re.sub(r"[^A-Za-z0-9_-]", "", str(data.get("sid", "")))[:40]
    vid = re.sub(r"[^A-Za-z0-9_-]", "", str(data.get("vid", "")))[:40]
    try:
        accepted = await _record_metric_events(events, sid, vid)
    except Exception as e:  # la telemetría jamás debe romper la app
        print(f"Error guardando métricas: {e}")
        return {"ok": False, "accepted": 0}
    return {"ok": True, "accepted": accepted}


@api_router.post("/metrics/event")
async def post_metric_event(request: Request):
    return await _handle_metric_event(request)


@api_router.post("/api/metrics/event")
async def post_metric_event_api(request: Request):
    return await _handle_metric_event(request)


def _merge_metric_doc(total: Dict[str, Any], doc: Dict[str, Any]) -> None:
    for name, n in (doc.get("c") or {}).items():
        total["c"][name] = total["c"].get(name, 0) + n
    for name, keys in (doc.get("k") or {}).items():
        bucket = total["k"].setdefault(name, {})
        for key, n in keys.items():
            bucket[key] = bucket.get(key, 0) + n


def _empty_metric_total() -> Dict[str, Any]:
    return {"c": {}, "k": {}}


def _metric_range(period: str):
    today = datetime.utcnow() - timedelta(hours=6)
    days = {"today": 1, "7d": 7, "30d": 30}.get(period)
    if not days:
        return None, None
    start = (today - timedelta(days=days - 1)).strftime("%Y-%m-%d")
    return start, today.strftime("%Y-%m-%d")


async def _metrics_payload(period: str, month: Optional[str], compare: Optional[str]):
    month_re = re.compile(r"^\d{4}-(0[1-9]|1[0-2])$")
    out: Dict[str, Any] = {
        "period": period,
        "min_retention_days": METRICS_MIN_RETENTION_DAYS,
        "generated_at": datetime.utcnow().isoformat() + "Z",
    }
    months_docs = await db.metrics_monthly.find({}).sort("_id", 1).to_list(length=1200)
    out["months"] = [{"month": d["_id"], "c": d.get("c", {})} for d in months_docs]
    first = await db.metrics_daily.find_one({}, sort=[("_id", 1)])
    out["first_day"] = first["_id"] if first else None
    out["days_stored"] = await db.metrics_daily.count_documents({})

    async def month_total(m: str):
        doc = next((d for d in months_docs if d["_id"] == m), None)
        total = _empty_metric_total()
        if doc:
            _merge_metric_doc(total, doc)
        return total

    if month and month_re.match(month):
        out["month"] = {"month": month, **(await month_total(month))}
        daily = await db.metrics_daily.find({"month": month}).sort("_id", 1).to_list(length=40)
        out["daily"] = [{"day": d["_id"], "c": d.get("c", {})} for d in daily]
        out["summary"] = out["month"]
    elif period == "all":
        total = _empty_metric_total()
        for d in months_docs:
            _merge_metric_doc(total, d)
        out["summary"] = total
        daily = await db.metrics_daily.find({}).sort("_id", -1).to_list(length=62)
        out["daily"] = [{"day": d["_id"], "c": d.get("c", {})} for d in reversed(daily)]
    else:
        start, end = _metric_range(period if period in ("today", "7d", "30d") else "7d")
        daily = await db.metrics_daily.find({"_id": {"$gte": start, "$lte": end}}).sort("_id", 1).to_list(length=40)
        total = _empty_metric_total()
        for d in daily:
            _merge_metric_doc(total, d)
        out["summary"] = total
        out["daily"] = [{"day": d["_id"], "c": d.get("c", {})} for d in daily]
        out["range"] = {"from": start, "to": end}
    if compare and month_re.match(compare):
        out["compare"] = {"month": compare, **(await month_total(compare))}
    return out


@api_router.get("/admin/metrics", dependencies=admin_only)
async def admin_metrics(period: str = "7d", month: Optional[str] = None, compare: Optional[str] = None):
    return await _metrics_payload(period, month, compare)


@api_router.get("/api/admin/metrics", dependencies=admin_only)
async def admin_metrics_api(period: str = "7d", month: Optional[str] = None, compare: Optional[str] = None):
    return await _metrics_payload(period, month, compare)


# ==========================================================================
# CUENTAS DE USUARIO (separadas del panel admin)
# ==========================================================================
# - Colección `users`: _id (uuid), email (minúsculas, único), alias, alias_lower (único), password_hash (bcrypt),
#   avatar, progress, created_at, updated_at, last_login.
# - Tokens: JWT firmado con USER_TOKEN_SECRET (distinto de ADMIN_TOKEN_SECRET) y claim typ="user".
#   Un token de usuario NO sirve en require_admin (otro secreto, sub != "admin") y viceversa.
# - Nunca se devuelven email, hash ni token de otras personas; cada usuario solo accede a su propio documento.
import base64 as _b64
import uuid as _uuid
import hashlib as _hashlib

USER_TOKEN_SECRET = os.getenv("USER_TOKEN_SECRET") or hmac.new(
    ADMIN_TOKEN_SECRET.encode("utf-8"), b"capibaraml-user-token-v1", _hashlib.sha256
).hexdigest()
USER_TOKEN_TTL_SECONDS = int(os.getenv("USER_TOKEN_TTL_SECONDS", str(30 * 24 * 60 * 60)))
if not os.getenv("USER_TOKEN_SECRET"):
    print("⚠️ USER_TOKEN_SECRET no está configurado: se deriva de ADMIN_TOKEN_SECRET (si ese también es temporal, las sesiones de usuario se pierden al reiniciar).")

USER_MIN_PASSWORD = 8
USER_MAX_PASSWORD_BYTES = 72  # límite de bcrypt
USER_ALIAS_RE = re.compile(r"^[A-Za-z0-9ÁÉÍÓÚÜÑáéíóúüñ][A-Za-z0-9ÁÉÍÓÚÜÑáéíóúüñ _.\-]{2,19}$")
USER_EMAIL_RE = re.compile(r"^[^@\s]{1,64}@[^@\s]{1,255}\.[^@\s.]{2,24}$")
USER_RESERVED_ALIASES = {"admin", "administrador", "administrator", "root", "capibaraml", "soporte", "moderador", "jugador"}
USER_AVATAR_PRESETS = {
    "capi-clasico", "capi-gamer", "capi-estrella", "capi-cazador",
    "capi-ninja", "capi-rey", "capi-espacial", "capi-fiesta",
}
USER_PHOTO_MAX_BYTES = 60_000
USER_PHOTO_MIME = {"image/jpeg": (b"\xff\xd8\xff",), "image/png": (b"\x89PNG\r\n\x1a\n",), "image/webp": (b"RIFF",)}
USER_SCORE_GAMES = ("2048", "tetris", "memory", "ninja", "clicker")
USER_SCORE_CAP = 100_000_000
USER_LEVEL_CAP = 10_000
_user_indexes_ready = False


class UserRegisterRequest(BaseModel):
    alias: str
    email: str
    password: str
    avatar: Optional[Dict[str, Any]] = None


class UserLoginRequest(BaseModel):
    email: str
    password: str


class UserProfileUpdate(BaseModel):
    alias: Optional[str] = None
    avatar: Optional[Dict[str, Any]] = None
    current_password: Optional[str] = None
    new_password: Optional[str] = None
    prefs: Optional[Dict[str, Any]] = None


class UserProgressRequest(BaseModel):
    highScores: Optional[Dict[str, Any]] = None
    levels: Optional[Dict[str, Any]] = None
    player: Optional[Dict[str, Any]] = None


def _clean_alias(raw: Any) -> str:
    alias = re.sub(r"\s+", " ", str(raw or "")).strip()
    if not USER_ALIAS_RE.match(alias):
        raise HTTPException(status_code=422, detail="El alias debe tener de 3 a 20 caracteres (letras, números, espacios, punto, guion o guion bajo).")
    if alias.lower() in USER_RESERVED_ALIASES:
        raise HTTPException(status_code=422, detail="Ese alias está reservado. Elige otro.")
    return alias


def _clean_email(raw: Any) -> str:
    email = str(raw or "").strip().lower()
    if not USER_EMAIL_RE.match(email) or len(email) > 254:
        raise HTTPException(status_code=422, detail="Escribe un correo válido.")
    return email


def _clean_password(raw: Any) -> str:
    pw = str(raw or "")
    if len(pw) < USER_MIN_PASSWORD:
        raise HTTPException(status_code=422, detail=f"La contraseña debe tener al menos {USER_MIN_PASSWORD} caracteres.")
    if len(pw.encode("utf-8")) > USER_MAX_PASSWORD_BYTES:
        raise HTTPException(status_code=422, detail="La contraseña es demasiado larga (máximo 72 bytes).")
    return pw


def _clean_avatar(raw: Any) -> Dict[str, Any]:
    """Acepta {type:'preset', id} o {type:'photo', data:'data:image/...;base64,...'} validando tipo, firma y peso."""
    if raw is None:
        return {"type": "preset", "id": "capi-clasico"}
    if not isinstance(raw, dict):
        raise HTTPException(status_code=422, detail="Avatar inválido.")
    kind = raw.get("type")
    if kind == "preset":
        pid = str(raw.get("id") or "")
        if pid not in USER_AVATAR_PRESETS:
            raise HTTPException(status_code=422, detail="Avatar inválido.")
        return {"type": "preset", "id": pid}
    if kind == "photo":
        data = raw.get("data")
        m = re.match(r"^data:(image/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$", data if isinstance(data, str) else "")
        if not m or len(m.group(2)) > USER_PHOTO_MAX_BYTES * 2:
            raise HTTPException(status_code=422, detail="La foto debe ser JPG, PNG o WebP y pesar menos de 60 KB.")
        try:
            binary = _b64.b64decode(re.sub(r"\s+", "", m.group(2)), validate=True)
        except Exception:
            raise HTTPException(status_code=422, detail="La foto no es válida.")
        if len(binary) > USER_PHOTO_MAX_BYTES:
            raise HTTPException(status_code=413, detail="La foto es demasiado pesada (máximo 60 KB). Se comprime sola al subirla.")
        if not any(binary.startswith(sig) for sig in USER_PHOTO_MIME[m.group(1)]) or (
            m.group(1) == "image/webp" and binary[8:12] != b"WEBP"
        ):
            raise HTTPException(status_code=422, detail="El archivo no parece una imagen válida.")
        return {"type": "photo", "data": f"data:{m.group(1)};base64,{_b64.b64encode(binary).decode('ascii')}"}
    raise HTTPException(status_code=422, detail="Avatar inválido.")


def _int_in(raw: Any, cap: int) -> int:
    try:
        v = int(float(raw))
    except (TypeError, ValueError, OverflowError):
        return 0
    return max(0, min(v, cap))


def _clean_progress(raw: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    """Normaliza el progreso entrante (solo claves conocidas, enteros acotados)."""
    raw = raw or {}
    out: Dict[str, Any] = {"highScores": {}, "levels": {}, "player": {}}
    hs = raw.get("highScores") if isinstance(raw.get("highScores"), dict) else {}
    for g in USER_SCORE_GAMES:
        out["highScores"][g] = _int_in(hs.get(g), USER_SCORE_CAP)
    lv = raw.get("levels") if isinstance(raw.get("levels"), dict) else {}
    out["levels"] = {"memory": _int_in(lv.get("memory"), USER_LEVEL_CAP), "tetris": _int_in(lv.get("tetris"), USER_LEVEL_CAP)}
    pl = raw.get("player") if isinstance(raw.get("player"), dict) else {}
    out["player"] = {"level": _int_in(pl.get("level"), USER_LEVEL_CAP), "xp": _int_in(pl.get("xp"), USER_SCORE_CAP), "coins": _int_in(pl.get("coins"), USER_SCORE_CAP)}
    return out


def _merge_progress(stored: Optional[Dict[str, Any]], incoming: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    """Une dos progresos conservando SIEMPRE el valor mayor. Nunca baja un récord."""
    a, b = _clean_progress(stored), _clean_progress(incoming)
    out: Dict[str, Any] = {"highScores": {}, "levels": {}, "player": {}}
    for g in USER_SCORE_GAMES:
        out["highScores"][g] = max(a["highScores"][g], b["highScores"][g])
    for k in ("memory", "tetris"):
        out["levels"][k] = max(a["levels"][k], b["levels"][k])
    pa, pb = a["player"], b["player"]
    top = pa if (pa["level"], pa["xp"]) >= (pb["level"], pb["xp"]) else pb
    out["player"] = {"level": top["level"], "xp": top["xp"], "coins": max(pa["coins"], pb["coins"])}
    return out


def _clean_prefs(raw: Any) -> Dict[str, Any]:
    prefs: Dict[str, Any] = {}
    if isinstance(raw, dict) and raw.get("theme") in ("light", "dark"):
        prefs["theme"] = raw["theme"]
    return prefs


def _public_user(doc: Dict[str, Any], include_email: bool = True) -> Dict[str, Any]:
    """Vista del PROPIO usuario. Nunca incluye password_hash ni tokens."""
    out = {
        "id": doc["_id"],
        "alias": doc.get("alias"),
        "avatar": doc.get("avatar") or {"type": "preset", "id": "capi-clasico"},
        "progress": _clean_progress(doc.get("progress")),
        "prefs": doc.get("prefs") or {},
        "created_at": doc.get("created_at").isoformat() + "Z" if doc.get("created_at") else None,
    }
    if include_email:
        out["email"] = doc.get("email")
    return out


def _issue_user_token(user_id: str, tv: int = 0) -> str:
    now = int(time.time())
    return jwt.encode(
        {"sub": user_id, "typ": "user", "tv": int(tv), "iat": now, "exp": now + USER_TOKEN_TTL_SECONDS},
        USER_TOKEN_SECRET, algorithm="HS256",
    )


async def _ensure_user_indexes():
    global _user_indexes_ready
    if _user_indexes_ready:
        return
    try:
        await db.users.create_index("email", unique=True)
        await db.users.create_index("alias_lower", unique=True)
        _user_indexes_ready = True
    except Exception as e:
        print(f"Error creando índices de users: {e}")


async def require_user(authorization: Optional[str] = Header(None)) -> Dict[str, Any]:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Inicia sesión para continuar.")
    token = authorization.split(" ", 1)[1].strip()
    try:
        payload = jwt.decode(token, USER_TOKEN_SECRET, algorithms=["HS256"])
    except jwt.PyJWTError:
        raise HTTPException(status_code=401, detail="Tu sesión expiró. Inicia sesión de nuevo.")
    if payload.get("typ") != "user" or not payload.get("sub") or payload.get("sub") == "admin":
        raise HTTPException(status_code=401, detail="Tu sesión expiró. Inicia sesión de nuevo.")
    user = await db.users.find_one({"_id": payload["sub"]})
    if not user or int(payload.get("tv", 0)) != int(user.get("token_version", 0)):
        raise HTTPException(status_code=401, detail="Tu sesión expiró. Inicia sesión de nuevo.")
    return user


async def _user_register(body: UserRegisterRequest, request: Request):
    ip = _client_ip(request)
    _check_rate_limit(f"user-reg:{ip}")
    alias, email, password = _clean_alias(body.alias), _clean_email(body.email), _clean_password(body.password)
    avatar = _clean_avatar(body.avatar)
    await _ensure_user_indexes()
    if await db.users.find_one({"email": email}):
        _register_attempt(f"user-reg:{ip}")
        raise HTTPException(status_code=409, detail="Ese correo ya tiene una cuenta. Inicia sesión.")
    if await db.users.find_one({"alias_lower": alias.lower()}):
        raise HTTPException(status_code=409, detail="Ese alias ya está en uso. Prueba con otro.")
    now = datetime.utcnow()
    doc = {
        "_id": str(_uuid.uuid4()), "email": email, "alias": alias, "alias_lower": alias.lower(),
        "password_hash": _hash_password(password), "avatar": avatar, "prefs": {},
        "progress": _clean_progress(None), "token_version": 0,
        "created_at": now, "updated_at": now, "last_login": now,
    }
    try:
        await db.users.insert_one(doc)
    except Exception:
        raise HTTPException(status_code=409, detail="Ese correo o alias ya están en uso.")
    # Cada registro cuenta para el límite para frenar el alta masiva desde una misma IP.
    _register_attempt(f"user-reg:{ip}")
    return {"token": _issue_user_token(doc["_id"]), "user": _public_user(doc)}


async def _user_login(body: UserLoginRequest, request: Request):
    ip = _client_ip(request)
    email = str(body.email or "").strip().lower()[:254]
    keys = [f"user-login:{ip}", f"user-login-mail:{email}"]
    for k in keys:
        _check_rate_limit(k)
    user = await db.users.find_one({"email": email}) if email else None
    # Se compara siempre contra un hash para que el tiempo de respuesta no revele si el correo existe.
    ok = _check_hash(str(body.password or "")[:USER_MAX_PASSWORD_BYTES], (user or {}).get("password_hash") or _DUMMY_HASH)
    if not user or not ok:
        for k in keys:
            _register_attempt(k)
        raise HTTPException(status_code=401, detail="Correo o contraseña incorrectos.")
    for k in keys:
        _failed_attempts.pop(k, None)
    await db.users.update_one({"_id": user["_id"]}, {"$set": {"last_login": datetime.utcnow()}})
    return {"token": _issue_user_token(user["_id"], user.get("token_version", 0)), "user": _public_user(user)}


async def _user_me(user: Dict[str, Any]):
    return {"user": _public_user(user)}


async def _user_update(body: UserProfileUpdate, user: Dict[str, Any]):
    sets: Dict[str, Any] = {}
    new_token = None
    if body.alias is not None:
        alias = _clean_alias(body.alias)
        if alias.lower() != user.get("alias_lower"):
            if await db.users.find_one({"alias_lower": alias.lower(), "_id": {"$ne": user["_id"]}}):
                raise HTTPException(status_code=409, detail="Ese alias ya está en uso. Prueba con otro.")
        sets["alias"], sets["alias_lower"] = alias, alias.lower()
    if body.avatar is not None:
        sets["avatar"] = _clean_avatar(body.avatar)
    if body.prefs is not None:
        sets["prefs"] = {**(user.get("prefs") or {}), **_clean_prefs(body.prefs)}
    if body.new_password:
        if not _check_hash(str(body.current_password or "")[:USER_MAX_PASSWORD_BYTES], user.get("password_hash")):
            raise HTTPException(status_code=403, detail="La contraseña actual no es correcta.")
        sets["password_hash"] = _hash_password(_clean_password(body.new_password))
        sets["token_version"] = int(user.get("token_version", 0)) + 1  # cierra las demás sesiones
        new_token = _issue_user_token(user["_id"], sets["token_version"])
    if sets:
        sets["updated_at"] = datetime.utcnow()
        try:
            await db.users.update_one({"_id": user["_id"]}, {"$set": sets})
        except Exception:
            raise HTTPException(status_code=409, detail="Ese alias ya está en uso. Prueba con otro.")
        user = await db.users.find_one({"_id": user["_id"]}) or user
    out: Dict[str, Any] = {"user": _public_user(user)}
    if new_token:
        out["token"] = new_token
    return out


async def _user_progress(body: UserProgressRequest, user: Dict[str, Any]):
    merged = _merge_progress(user.get("progress"), body.model_dump())
    if merged != _clean_progress(user.get("progress")):
        await db.users.update_one({"_id": user["_id"]}, {"$set": {"progress": merged, "updated_at": datetime.utcnow()}})
    return {"progress": merged}


_DUMMY_HASH = None
try:
    _DUMMY_HASH = _hash_password("capibaraml-dummy-password")
except Exception:  # pragma: no cover
    _DUMMY_HASH = None


for _prefix in ("", "/api"):
    @api_router.post(f"{_prefix}/users/register")
    async def user_register(body: UserRegisterRequest, request: Request):
        return await _user_register(body, request)

    @api_router.post(f"{_prefix}/users/login")
    async def user_login(body: UserLoginRequest, request: Request):
        return await _user_login(body, request)

    @api_router.get(f"{_prefix}/users/me")
    async def user_me(user: Dict[str, Any] = Depends(require_user)):
        return await _user_me(user)

    @api_router.put(f"{_prefix}/users/me")
    async def user_update(body: UserProfileUpdate, user: Dict[str, Any] = Depends(require_user)):
        return await _user_update(body, user)

    @api_router.post(f"{_prefix}/users/progress")
    async def user_progress(body: UserProgressRequest, user: Dict[str, Any] = Depends(require_user)):
        return await _user_progress(body, user)


# ==========================================================================
# COLABORADORES (cuentas administradas SOLO por el admin; no hay registro público)
# ==========================================================================
# - Colección `collaborators`: _id (uuid), username (minúsculas, único), display_name, tracking_tag (única, 1 por colaborador),
#   password_hash (bcrypt), active, token_version, created_at, updated_at, last_login.
# - Token propio: JWT con COLLAB_TOKEN_SECRET y claim typ="collab". NO sirve en require_admin ni require_user (y viceversa).
# - Cada petición revisa en BD que el colaborador siga activo y con la misma token_version: desactivarlo o resetear su
#   contraseña cierra sus sesiones al instante.
# - Nunca se devuelve password_hash. La contraseña inicial/temporal solo se muestra UNA vez al admin.
COLLAB_TOKEN_SECRET = os.getenv("COLLAB_TOKEN_SECRET") or hmac.new(
    ADMIN_TOKEN_SECRET.encode("utf-8"), b"capibaraml-collab-token-v1", _hashlib.sha256
).hexdigest()
COLLAB_TOKEN_TTL_SECONDS = int(os.getenv("COLLAB_TOKEN_TTL_SECONDS", str(12 * 60 * 60)))
if not os.getenv("COLLAB_TOKEN_SECRET"):
    print("⚠️ COLLAB_TOKEN_SECRET no está configurado: se deriva de ADMIN_TOKEN_SECRET.")
COLLAB_MIN_PASSWORD = 10
COLLAB_USERNAME_RE = re.compile(r"^[a-z0-9][a-z0-9._-]{2,23}$")
COLLAB_TAG_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{1,39}$")
_collab_indexes_ready = False


class CollaboratorCreate(BaseModel):
    username: str
    display_name: str
    tracking_tag: str
    password: Optional[str] = None  # si se omite, se genera una segura y se devuelve una sola vez


class CollaboratorUpdate(BaseModel):
    display_name: Optional[str] = None
    tracking_tag: Optional[str] = None
    active: Optional[bool] = None
    password: Optional[str] = None
    reset_password: Optional[bool] = None  # genera una contraseña nueva y la devuelve una sola vez


class CollabLoginRequest(BaseModel):
    username: str
    password: str


class CollabChangePassword(BaseModel):
    current_password: str
    new_password: str


def _clean_collab_username(raw: Any) -> str:
    u = str(raw or "").strip().lower()
    if not COLLAB_USERNAME_RE.match(u):
        raise HTTPException(status_code=422, detail="Usuario inválido: 3 a 24 caracteres (minúsculas, números, punto, guion o guion bajo).")
    return u


def _clean_collab_tag(raw: Any) -> str:
    t = str(raw or "").strip()
    if not COLLAB_TAG_RE.match(t):
        raise HTTPException(status_code=422, detail="Etiqueta de seguimiento inválida: 2 a 40 caracteres (letras, números, guion o guion bajo).")
    return t


def _clean_collab_name(raw: Any) -> str:
    n = re.sub(r"\s+", " ", str(raw or "")).strip()
    if not 2 <= len(n) <= 40:
        raise HTTPException(status_code=422, detail="El nombre visible debe tener de 2 a 40 caracteres.")
    return n


def _clean_collab_password(raw: Any) -> str:
    pw = str(raw or "")
    if len(pw) < COLLAB_MIN_PASSWORD:
        raise HTTPException(status_code=422, detail=f"La contraseña debe tener al menos {COLLAB_MIN_PASSWORD} caracteres.")
    if len(pw.encode("utf-8")) > USER_MAX_PASSWORD_BYTES:
        raise HTTPException(status_code=422, detail="La contraseña es demasiado larga (máximo 72 bytes).")
    return pw


def _generate_collab_password() -> str:
    return secrets.token_urlsafe(12)  # 16 caracteres, ~96 bits


def _admin_view_collab(doc: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "id": doc["_id"], "username": doc.get("username"), "display_name": doc.get("display_name"),
        "tracking_tag": doc.get("tracking_tag"), "active": bool(doc.get("active", True)),
        "created_at": doc["created_at"].isoformat() + "Z" if isinstance(doc.get("created_at"), datetime) else None,
        "last_login": doc["last_login"].isoformat() + "Z" if isinstance(doc.get("last_login"), datetime) else None,
    }


def _self_view_collab(doc: Dict[str, Any]) -> Dict[str, Any]:
    return {"id": doc["_id"], "username": doc.get("username"), "display_name": doc.get("display_name"), "tracking_tag": doc.get("tracking_tag")}


def _issue_collab_token(collab_id: str, tv: int = 0) -> str:
    now = int(time.time())
    return jwt.encode({"sub": collab_id, "typ": "collab", "tv": int(tv), "iat": now, "exp": now + COLLAB_TOKEN_TTL_SECONDS},
                      COLLAB_TOKEN_SECRET, algorithm="HS256")


async def _ensure_collab_indexes():
    global _collab_indexes_ready
    if _collab_indexes_ready:
        return
    try:
        await db.collaborators.create_index("username", unique=True)
        await db.collaborators.create_index("tracking_tag_lower", unique=True)
        _collab_indexes_ready = True
    except Exception as e:
        print(f"Error creando índices de collaborators: {e}")


async def require_collab(authorization: Optional[str] = Header(None)) -> Dict[str, Any]:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Inicia sesión para continuar.")
    token = authorization.split(" ", 1)[1].strip()
    try:
        payload = jwt.decode(token, COLLAB_TOKEN_SECRET, algorithms=["HS256"])
    except jwt.PyJWTError:
        raise HTTPException(status_code=401, detail="Tu sesión expiró. Inicia sesión de nuevo.")
    if payload.get("typ") != "collab" or not payload.get("sub"):
        raise HTTPException(status_code=401, detail="Tu sesión expiró. Inicia sesión de nuevo.")
    doc = await db.collaborators.find_one({"_id": payload["sub"]})
    if not doc or not doc.get("active", True) or int(payload.get("tv", 0)) != int(doc.get("token_version", 0)):
        raise HTTPException(status_code=401, detail="Tu sesión expiró o tu cuenta está desactivada.")
    return doc


async def _collab_login(body: CollabLoginRequest, request: Request):
    ip = _client_ip(request)
    username = str(body.username or "").strip().lower()[:24]
    keys = [f"collab-login:{ip}", f"collab-login-user:{username}"]
    for k in keys:
        _check_rate_limit(k)
    doc = await db.collaborators.find_one({"username": username}) if username else None
    ok = _check_hash(str(body.password or "")[:USER_MAX_PASSWORD_BYTES], (doc or {}).get("password_hash") or _DUMMY_HASH)
    if not doc or not ok or not doc.get("active", True):
        for k in keys:
            _register_attempt(k)
        raise HTTPException(status_code=401, detail="Usuario o contraseña incorrectos.")
    for k in keys:
        _failed_attempts.pop(k, None)
    await db.collaborators.update_one({"_id": doc["_id"]}, {"$set": {"last_login": datetime.utcnow()}})
    return {"token": _issue_collab_token(doc["_id"], doc.get("token_version", 0)), "collaborator": _self_view_collab(doc)}


async def _collab_change_password(body: CollabChangePassword, collab: Dict[str, Any]):
    if not _check_hash(str(body.current_password or "")[:USER_MAX_PASSWORD_BYTES], collab.get("password_hash")):
        raise HTTPException(status_code=403, detail="La contraseña actual no es correcta.")
    new_hash = _hash_password(_clean_collab_password(body.new_password))
    tv = int(collab.get("token_version", 0)) + 1  # cierra las demás sesiones
    await db.collaborators.update_one({"_id": collab["_id"]}, {"$set": {"password_hash": new_hash, "token_version": tv, "updated_at": datetime.utcnow()}})
    return {"success": True, "token": _issue_collab_token(collab["_id"], tv)}


async def _admin_collab_create(body: CollaboratorCreate):
    await _ensure_collab_indexes()
    username, name, tag = _clean_collab_username(body.username), _clean_collab_name(body.display_name), _clean_collab_tag(body.tracking_tag)
    generated = not body.password
    password = _generate_collab_password() if generated else _clean_collab_password(body.password)
    if await db.collaborators.find_one({"username": username}):
        raise HTTPException(status_code=409, detail="Ese usuario ya existe.")
    if await db.collaborators.find_one({"tracking_tag_lower": tag.lower()}):
        raise HTTPException(status_code=409, detail="Esa etiqueta de seguimiento ya está asignada a otro colaborador.")
    now = datetime.utcnow()
    doc = {"_id": str(_uuid.uuid4()), "username": username, "display_name": name, "tracking_tag": tag, "tracking_tag_lower": tag.lower(),
           "password_hash": _hash_password(password), "active": True, "token_version": 0, "created_at": now, "updated_at": now, "last_login": None}
    try:
        await db.collaborators.insert_one(doc)
    except Exception:
        raise HTTPException(status_code=409, detail="Ese usuario o etiqueta ya existen.")
    out = {"collaborator": _admin_view_collab(doc)}
    if generated:
        out["generated_password"] = password  # se muestra una sola vez
    return out


async def _admin_collab_update(collab_id: str, body: CollaboratorUpdate):
    doc = await db.collaborators.find_one({"_id": collab_id})
    if not doc:
        raise HTTPException(status_code=404, detail="Colaborador no encontrado.")
    sets: Dict[str, Any] = {}
    out_pw = None
    if body.display_name is not None:
        sets["display_name"] = _clean_collab_name(body.display_name)
    if body.tracking_tag is not None:
        tag = _clean_collab_tag(body.tracking_tag)
        if tag.lower() != doc.get("tracking_tag_lower") and await db.collaborators.find_one({"tracking_tag_lower": tag.lower(), "_id": {"$ne": collab_id}}):
            raise HTTPException(status_code=409, detail="Esa etiqueta de seguimiento ya está asignada a otro colaborador.")
        sets["tracking_tag"], sets["tracking_tag_lower"] = tag, tag.lower()
    if body.active is not None:
        sets["active"] = bool(body.active)
    if body.password or body.reset_password:
        out_pw = _generate_collab_password() if (body.reset_password and not body.password) else _clean_collab_password(body.password)
        sets["password_hash"] = _hash_password(out_pw)
    if sets.get("password_hash") or sets.get("active") is False:
        sets["token_version"] = int(doc.get("token_version", 0)) + 1  # cierra sus sesiones abiertas
    if not sets:
        raise HTTPException(status_code=400, detail="No hay datos para actualizar.")
    sets["updated_at"] = datetime.utcnow()
    try:
        await db.collaborators.update_one({"_id": collab_id}, {"$set": sets})
    except Exception:
        raise HTTPException(status_code=409, detail="Esa etiqueta de seguimiento ya está asignada a otro colaborador.")
    out = {"collaborator": _admin_view_collab(await db.collaborators.find_one({"_id": collab_id}) or doc)}
    if out_pw and (body.reset_password and not body.password):
        out["generated_password"] = out_pw
    return out


for _prefix in ("", "/api"):
    @api_router.post(f"{_prefix}/collab/login")
    async def collab_login(body: CollabLoginRequest, request: Request):
        return await _collab_login(body, request)

    @api_router.get(f"{_prefix}/collab/me")
    async def collab_me(collab: Dict[str, Any] = Depends(require_collab)):
        return {"collaborator": _self_view_collab(collab)}

    @api_router.post(f"{_prefix}/collab/change-password")
    async def collab_change_password(body: CollabChangePassword, collab: Dict[str, Any] = Depends(require_collab)):
        return await _collab_change_password(body, collab)

    @api_router.get(f"{_prefix}/admin/collaborators", dependencies=admin_only)
    async def admin_collab_list():
        return {"collaborators": [_admin_view_collab(d) async for d in db.collaborators.find({})]}

    @api_router.post(f"{_prefix}/admin/collaborators", dependencies=admin_only)
    async def admin_collab_create(body: CollaboratorCreate):
        return await _admin_collab_create(body)

    @api_router.patch(f"{_prefix}/admin/collaborators/{{collab_id}}", dependencies=admin_only)
    async def admin_collab_update(collab_id: str, body: CollaboratorUpdate):
        return await _admin_collab_update(collab_id, body)

    @api_router.delete(f"{_prefix}/admin/collaborators/{{collab_id}}", dependencies=admin_only)
    async def admin_collab_delete(collab_id: str):
        res = await db.collaborators.delete_one({"_id": collab_id})
        if res.deleted_count == 0:
            raise HTTPException(status_code=404, detail="Colaborador no encontrado.")
        await db.collab_payments.delete_many({"collab_id": collab_id})  # sus comprobantes privados no quedan huérfanos
        return {"success": True}


# ==========================================================================
# CICLO DE 7 DÍAS (purge_at) + CONTENIDO DE COLABORADORES
# ==========================================================================
# Reglas (documentadas en docs/CICLO_7_DIAS.md):
#  * purge_at = fecha en que el documento se borra solo (índice TTL con expireAfterSeconds=0). Sin purge_at => nunca se borra.
#  * RENOVACIÓN: purge_at = ahora + PRODUCT_LIFETIME_DAYS cada vez que (a) el bot sincroniza el producto/oferta, (b) se crea,
#    (c) se edita un campo que afecta el precio/enlace/cupón, o (d) el dueño pulsa "Confirmar vigente" (/renew).
#    Editar solo título, imagen, etc. NO renueva. Así lo vigente que el bot sigue enviando nunca se borra a mitad de ciclo y un
#    precio que nadie confirmó desaparece como máximo 7 días después de la última confirmación.
#  * Terminales exclusivas (is_exclusive=True): exentas (sin purge_at). Si se marca/desmarca exclusiva, se quita/pone purge_at.
#  * Ofertas: solo las de type="descuento" (las que muestra el sitio) o "oferta" (las del bot) tienen ciclo; cupones y cupones bancarios (con su propio expires_at) no se tocan.
#  * Migración: manual y con respaldo (/admin/lifecycle/migrate). Hasta ejecutarla, sigue el índice anterior de 30 días.
PRODUCT_LIFETIME_DAYS = int(os.getenv("PRODUCT_LIFETIME_DAYS", "7"))
LIFECYCLE_GRACE_HOURS = 24
LIFECYCLE_OFFER_TYPES = ("descuento", "oferta")  # el sitio público lista type=descuento; el bot envía type=oferta por defecto
COLLAB_MAX_ITEMS = int(os.getenv("COLLAB_MAX_ITEMS", "50"))
COLLAB_ALLOWED_LINK_HOSTS = tuple(h.strip().lower() for h in os.getenv(
    "COLLAB_ALLOWED_LINK_HOSTS", "mercadolibre.com.mx,mercadolibre.com,mercadopago.com.mx,meli.la").split(",") if h.strip())
LIFECYCLE_PRICE_FIELDS = {
    "original_price", "discount_price", "precio", "discount_percentage", "descuento", "coupon", "affiliate_link", "link",
    "installments_text", "msi_text", "expires_at", "code",
}
COLLAB_PRODUCT_KEYS = {
    "nombre", "original_price", "discount_price", "precio", "discount_percentage", "descuento", "coupon", "affiliate_link",
    "link", "image_url", "active", "installments_text", "features", "specs", "msi_text", "shipping_text",
}
COLLAB_OFFER_KEYS = {"nombre", "title", "description", "descuento", "precio", "link", "active", "expires_at"}


def _purge_deadline(now: Optional[datetime] = None) -> datetime:
    return (now or datetime.utcnow()) + timedelta(days=PRODUCT_LIFETIME_DAYS)


def _not_purged_clause(now: Optional[datetime] = None) -> Dict[str, Any]:
    """Filtro público: oculta lo que ya venció aunque el TTL de Mongo (corre cada ~60 s) aún no lo haya borrado."""
    return {"$or": [{"purge_at": {"$exists": False}}, {"purge_at": None}, {"purge_at": {"$gt": now or datetime.utcnow()}}]}


def _has_lifecycle(collection_name: str, doc: Dict[str, Any]) -> bool:
    if doc.get("is_exclusive") is True:
        return False
    return collection_name == "products" or str(doc.get("type") or "oferta") in LIFECYCLE_OFFER_TYPES


def _stamp_lifecycle(collection_name: str, doc: Dict[str, Any]) -> Dict[str, Any]:
    """Al crear / sincronizar: pone o quita purge_at según las reglas."""
    if _has_lifecycle(collection_name, doc):
        now = datetime.utcnow()
        doc["purge_at"] = _purge_deadline(now)
        doc["last_synced_at"] = now
    else:
        doc.pop("purge_at", None)
    return doc


async def _apply_lifecycle(col, collection_name: str, query: Dict[str, Any], changed: Dict[str, Any], force_renew: bool = False):
    """Después de editar: aplica exención/renovación sin tocar nada más del documento."""
    if changed.get("is_exclusive") is True:
        await col.update_one(query, {"$unset": {"purge_at": ""}})
        return
    if force_renew or (LIFECYCLE_PRICE_FIELDS & set(changed.keys())) or changed.get("is_exclusive") is False:
        guard: Dict[str, Any] = {"is_exclusive": {"$ne": True}}
        if collection_name == "offers":
            guard["type"] = {"$in": list(LIFECYCLE_OFFER_TYPES)}
        now = datetime.utcnow()
        await col.update_one({"$and": [query, guard]}, {"$set": {"purge_at": _purge_deadline(now), "last_synced_at": now}})


def _check_collab_links(data: Dict[str, Any]) -> None:
    for key in ("affiliate_link", "link"):
        val = data.get(key)
        if not val:
            continue
        try:
            parts = urlsplit(str(val))
        except ValueError:
            raise HTTPException(status_code=422, detail="Enlace inválido.")
        host = (parts.hostname or "").lower()
        if parts.scheme != "https" or not any(host == h or host.endswith("." + h) for h in COLLAB_ALLOWED_LINK_HOSTS):
            raise HTTPException(status_code=422, detail="El enlace debe ser https y de Mercado Libre / afiliados (mercadolibre.com.mx, meli.la).")
    img = data.get("image_url")
    if img and not str(img).lower().startswith("https://"):
        raise HTTPException(status_code=422, detail="La imagen debe ser un enlace https.")


def _collab_payload(model: BaseModel, allowed: set, require_unset: bool) -> Dict[str, Any]:
    data = model.model_dump(exclude_unset=require_unset)
    out = {k: v for k, v in data.items() if k in allowed and v is not None}
    return _normalize_links_in(out)


def _collab_owner_fields(collab: Dict[str, Any]) -> Dict[str, Any]:
    return {"owner_type": "collab", "owner_id": collab["_id"], "owner_tag": collab.get("tracking_tag"),
            "owner_name": collab.get("display_name"), "author_name": collab.get("display_name")}


async def _collab_create(col_name: str, model: BaseModel, collab: Dict[str, Any]):
    col = db.products if col_name == "products" else db.offers
    if await col.count_documents({"owner_id": collab["_id"]}) >= COLLAB_MAX_ITEMS:
        raise HTTPException(status_code=403, detail=f"Llegaste al límite de {COLLAB_MAX_ITEMS} publicaciones. Elimina alguna para subir otra.")
    allowed = COLLAB_PRODUCT_KEYS if col_name == "products" else COLLAB_OFFER_KEYS
    data = _collab_payload(model, allowed, require_unset=False)
    if col_name == "products" and not (data.get("nombre") or "").strip():
        raise HTTPException(status_code=422, detail="El nombre del producto es obligatorio.")
    if col_name == "offers" and not (data.get("nombre") or data.get("title") or "").strip():
        raise HTTPException(status_code=422, detail="El título de la oferta es obligatorio.")
    _check_collab_links(data)
    now = datetime.utcnow()
    doc = {**data, **_collab_owner_fields(collab), "id": "c_" + _uuid.uuid4().hex[:14], "created_at": now,
           "is_exclusive": False, "active": data.get("active", True)}
    if col_name == "offers":
        doc["type"] = "descuento"  # tipo que lista el sitio público (/offers?type=descuento)
        exp = doc.get("expires_at")
        cap = _purge_deadline(now)
        if isinstance(exp, datetime) and exp.replace(tzinfo=None) > cap:
            doc["expires_at"] = cap
    _stamp_lifecycle(col_name, doc)
    await col.insert_one(doc)
    return {"success": True, "id": doc["id"], "purge_at": doc["purge_at"].isoformat() + "Z"}


def _own_query(item_id: str, collab: Dict[str, Any]) -> Dict[str, Any]:
    # Siempre incluye al dueño: es imposible tocar lo del admin o de otros colaboradores.
    return {"$and": [get_query_id(item_id), {"owner_id": collab["_id"]}]}


async def _collab_update(col_name: str, item_id: str, model: BaseModel, collab: Dict[str, Any]):
    col = db.products if col_name == "products" else db.offers
    allowed = COLLAB_PRODUCT_KEYS if col_name == "products" else COLLAB_OFFER_KEYS
    data = _collab_payload(model, allowed, require_unset=True)
    if not data:
        raise HTTPException(status_code=400, detail="No hay datos para actualizar.")
    _check_collab_links(data)
    if col_name == "offers" and isinstance(data.get("expires_at"), datetime):
        data["expires_at"] = min(data["expires_at"].replace(tzinfo=None), _purge_deadline())
    q = _own_query(item_id, collab)
    res = await col.update_one(q, {"$set": {**data, "updated_at": datetime.utcnow()}})
    if res.matched_count == 0:
        raise HTTPException(status_code=404, detail="No encontrado (solo puedes editar tus propias publicaciones).")
    await _apply_lifecycle(col, col_name, q, data)
    return {"success": True}


async def _collab_delete(col_name: str, item_id: str, collab: Dict[str, Any]):
    col = db.products if col_name == "products" else db.offers
    res = await col.delete_one(_own_query(item_id, collab))
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="No encontrado (solo puedes eliminar tus propias publicaciones).")
    return {"success": True}


async def _collab_renew(col_name: str, item_id: str, collab: Dict[str, Any]):
    col = db.products if col_name == "products" else db.offers
    q = _own_query(item_id, collab)
    if not await col.find_one(q):
        raise HTTPException(status_code=404, detail="No encontrado.")
    await _apply_lifecycle(col, col_name, q, {}, force_renew=True)
    return {"success": True, "purge_at": _purge_deadline().isoformat() + "Z"}


async def _collab_list(col_name: str, collab: Dict[str, Any]):
    col = db.products if col_name == "products" else db.offers
    docs = [d async for d in col.find({"owner_id": collab["_id"]})]
    for d in docs:
        d["_id"] = str(d["_id"])
        for k in ("purge_at", "created_at", "last_synced_at", "expires_at"):
            if isinstance(d.get(k), datetime):
                d[k] = d[k].isoformat() + "Z"
        d.pop("owner_id", None)
    return {"items": docs, "limit": COLLAB_MAX_ITEMS, "lifetime_days": PRODUCT_LIFETIME_DAYS}


# ---- Migración con respaldo y 24 h de gracia (manual, solo admin) ----
async def _lifecycle_status():
    now = datetime.utcnow()
    cfg = await db.config.find_one({"_id": "lifecycle"}) or {}
    total = await db.products.count_documents({})
    exclusive = await db.products.count_documents({"is_exclusive": True})
    with_purge = await db.products.count_documents({"purge_at": {"$exists": True}})
    offers_oferta = await db.offers.count_documents({"type": {"$in": list(LIFECYCLE_OFFER_TYPES)}})
    older = await db.products.count_documents({"is_exclusive": {"$ne": True}, "created_at": {"$lt": now - timedelta(days=PRODUCT_LIFETIME_DAYS)}})
    return {"migrated": bool(cfg.get("migrated_at")), "migrated_at": cfg.get("migrated_at"), "lifetime_days": PRODUCT_LIFETIME_DAYS,
            "grace_hours": LIFECYCLE_GRACE_HOURS, "products_total": total, "products_exclusive_exempt": exclusive,
            "products_with_purge_at": with_purge, "offers_type_oferta": offers_oferta,
            "products_older_than_cycle": older, "backups": cfg.get("backups", [])}


async def _lifecycle_migrate(confirm: bool):
    if not confirm:
        raise HTTPException(status_code=400, detail="Envía {\"confirm\": true} para ejecutar la migración (crea respaldo primero).")
    cfg = await db.config.find_one({"_id": "lifecycle"}) or {}
    if cfg.get("migrated_at"):
        raise HTTPException(status_code=409, detail="La migración ya se ejecutó.")
    now = datetime.utcnow()
    stamp = now.strftime("%Y%m%d_%H%M%S")
    backups = []
    for name in ("products", "offers"):
        src, dst_name = getattr(db, name), f"{name}_backup_{stamp}"
        dst = getattr(db, dst_name)
        count, batch = 0, []
        async for doc in src.find({}):
            batch.append(doc)
            if len(batch) >= 500:
                await dst.insert_many(batch); count += len(batch); batch = []
        if batch:
            await dst.insert_many(batch); count += len(batch)
        if count != await src.count_documents({}):
            raise HTTPException(status_code=500, detail=f"El respaldo de {name} no coincide; migración cancelada, no se cambió nada.")
        backups.append({"collection": dst_name, "documents": count})
    grace = now + timedelta(hours=LIFECYCLE_GRACE_HOURS)
    life_ms = PRODUCT_LIFETIME_DAYS * 24 * 3600 * 1000
    stage = [{"$set": {"purge_at": {"$max": [{"$add": [{"$ifNull": ["$created_at", now]}, life_ms]}, grace]}, "last_synced_at": now}}]
    await db.products.update_many({"is_exclusive": {"$ne": True}, "purge_at": {"$exists": False}}, stage)
    await db.offers.update_many({"type": {"$in": list(LIFECYCLE_OFFER_TYPES)}, "is_exclusive": {"$ne": True}, "purge_at": {"$exists": False}}, stage)
    try:
        await db.products.drop_index("created_at_1")  # el TTL anterior de 30 días ya no aplica
    except Exception as e:
        print(f"drop_index created_at_1: {e}")
    await _ensure_purge_indexes()
    await db.config.update_one({"_id": "lifecycle"}, {"$set": {"migrated_at": now, "backups": backups}}, upsert=True)
    return {"success": True, "backups": backups, "grace_until": grace.isoformat() + "Z"}


async def _ensure_purge_indexes():
    for col in (db.products, db.offers):
        try:
            await col.create_index("purge_at", expireAfterSeconds=0)
        except Exception as e:
            print(f"Error creando índice TTL purge_at: {e}")


class LifecycleMigrateRequest(BaseModel):
    confirm: bool = False


for _prefix in ("", "/api"):
    @api_router.get(f"{_prefix}/collab/products")
    async def collab_products_list(collab: Dict[str, Any] = Depends(require_collab)):
        return await _collab_list("products", collab)

    @api_router.post(f"{_prefix}/collab/products")
    async def collab_products_create(product: ProductCreate, collab: Dict[str, Any] = Depends(require_collab)):
        return await _collab_create("products", product, collab)

    @api_router.patch(f"{_prefix}/collab/products/{{item_id}}")
    async def collab_products_update(item_id: str, product: ProductUpdate, collab: Dict[str, Any] = Depends(require_collab)):
        return await _collab_update("products", item_id, product, collab)

    @api_router.delete(f"{_prefix}/collab/products/{{item_id}}")
    async def collab_products_delete(item_id: str, collab: Dict[str, Any] = Depends(require_collab)):
        return await _collab_delete("products", item_id, collab)

    @api_router.post(f"{_prefix}/collab/products/{{item_id}}/renew")
    async def collab_products_renew(item_id: str, collab: Dict[str, Any] = Depends(require_collab)):
        return await _collab_renew("products", item_id, collab)

    @api_router.get(f"{_prefix}/collab/offers")
    async def collab_offers_list(collab: Dict[str, Any] = Depends(require_collab)):
        return await _collab_list("offers", collab)

    @api_router.post(f"{_prefix}/collab/offers")
    async def collab_offers_create(offer: OfferCreate, collab: Dict[str, Any] = Depends(require_collab)):
        return await _collab_create("offers", offer, collab)

    @api_router.patch(f"{_prefix}/collab/offers/{{item_id}}")
    async def collab_offers_update(item_id: str, offer: OfferUpdate, collab: Dict[str, Any] = Depends(require_collab)):
        return await _collab_update("offers", item_id, offer, collab)

    @api_router.delete(f"{_prefix}/collab/offers/{{item_id}}")
    async def collab_offers_delete(item_id: str, collab: Dict[str, Any] = Depends(require_collab)):
        return await _collab_delete("offers", item_id, collab)

    @api_router.post(f"{_prefix}/collab/offers/{{item_id}}/renew")
    async def collab_offers_renew(item_id: str, collab: Dict[str, Any] = Depends(require_collab)):
        return await _collab_renew("offers", item_id, collab)

    @api_router.get(f"{_prefix}/admin/lifecycle/status", dependencies=admin_only)
    async def admin_lifecycle_status():
        return await _lifecycle_status()

    @api_router.post(f"{_prefix}/admin/lifecycle/migrate", dependencies=admin_only)
    async def admin_lifecycle_migrate(body: LifecycleMigrateRequest):
        return await _lifecycle_migrate(body.confirm)


# ==========================================================================
# VIDEOS DE CREADORES (colección `videos`; se suman a los videos locales del admin sin reemplazarlos)
# ==========================================================================
# - Cada video lleva owner_type ('admin'|'collab'), owner_id y owner_tag (etiqueta de seguimiento) -> gestión privada por su creador.
# - Públicamente solo se expone: id, title, url, buyUrl (enlace de afiliado), imageUrl y el nombre del creador (author).
# - Solo YouTube / Shorts (es lo que reproduce el visor) y se guarda la URL canónica con el id validado.
# - Los videos NO caducan a los 7 días: solo los elimina el admin o el colaborador dueño.
COLLAB_MAX_VIDEOS = int(os.getenv("COLLAB_MAX_VIDEOS", "20"))
_YT_ID_RE = re.compile(r"^[A-Za-z0-9_-]{11}$")


class VideoIn(BaseModel):
    title: Optional[str] = None
    url: Optional[str] = None
    buyUrl: Optional[str] = None
    imageUrl: Optional[str] = None
    active: Optional[bool] = None


def _youtube_id(url: Any) -> Optional[str]:
    try:
        parts = urlsplit(str(url or "").strip())
    except ValueError:
        return None
    if parts.scheme != "https":
        return None
    host = (parts.hostname or "").lower()
    for pre in ("www.", "m."):
        if host.startswith(pre):
            host = host[len(pre):]
    vid = None
    if host == "youtu.be":
        vid = parts.path.strip("/").split("/")[0]
    elif host == "youtube.com":
        segs = [s for s in parts.path.split("/") if s]
        if segs[:1] == ["watch"]:
            vid = dict(parse_qsl(parts.query)).get("v")
        elif segs[:1] in (["shorts"], ["embed"], ["live"]) and len(segs) > 1:
            vid = segs[1]
    return vid if vid and _YT_ID_RE.match(vid) else None


def _clean_video_url(raw: Any) -> str:
    """Acepta cualquier enlace https de video. YouTube se normaliza (se reproduce dentro del sitio)."""
    url = str(raw or "").strip()
    try:
        parts = urlsplit(url)
        host = (parts.hostname or "").lower()
        has_creds = bool(parts.username or parts.password)
    except ValueError:
        raise HTTPException(status_code=422, detail="Escribe un enlace de video válido que empiece con https://")
    if (not url or len(url) > 500 or parts.scheme != "https" or "." not in host or has_creds
            or any(c.isspace() or ord(c) < 32 for c in url)):
        raise HTTPException(status_code=422, detail="Escribe un enlace de video válido que empiece con https://")
    yid = _youtube_id(url)
    if yid:
        return f"https://www.youtube.com/watch?v={yid}"
    if host in ("youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"):
        raise HTTPException(status_code=422, detail="El enlace de YouTube no es válido (falta el identificador del video).")
    return url


def _clean_video_fields(data: Dict[str, Any], creating: bool) -> Dict[str, Any]:
    out: Dict[str, Any] = {}
    if creating or data.get("title") is not None:
        title = re.sub(r"\s+", " ", str(data.get("title") or "")).strip()
        if not 2 <= len(title) <= 100:
            raise HTTPException(status_code=422, detail="El título debe tener de 2 a 100 caracteres.")
        out["title"] = title
    if creating or data.get("url") is not None:
        out["url"] = _clean_video_url(data.get("url"))
    if data.get("buyUrl") is not None:
        buy = str(data.get("buyUrl") or "").strip()
        if buy:
            _check_collab_links({"link": buy})  # https + Mercado Libre / afiliados
            out["buyUrl"] = normalize_affiliate_link(buy)
        else:
            out["buyUrl"] = ""
    if data.get("imageUrl") is not None:
        img = str(data.get("imageUrl") or "").strip()
        if img and not img.lower().startswith("https://"):
            raise HTTPException(status_code=422, detail="La imagen debe ser un enlace https.")
        out["imageUrl"] = img
    if data.get("active") is not None:
        out["active"] = bool(data["active"])
    return out


def _public_video(doc: Dict[str, Any]) -> Dict[str, Any]:
    created = doc.get("created_at")
    return {
        "id": doc["id"], "title": doc.get("title"), "url": doc.get("url"), "buyUrl": doc.get("buyUrl") or "",
        "imageUrl": doc.get("imageUrl") or "", "author": doc.get("author") or "CapiBara Oficial",
        "likes": 0, "dislikes": 0, "hearts": 0, "source": "server",
        "created_at": created.isoformat() + "Z" if isinstance(created, datetime) else None,
    }


def _owner_view_video(doc: Dict[str, Any]) -> Dict[str, Any]:
    out = _public_video(doc)
    out.update({"active": doc.get("active") is not False, "owner_type": doc.get("owner_type", "admin"), "tracking_tag": doc.get("owner_tag")})
    return out


async def _video_create(model: VideoIn, owner: Optional[Dict[str, Any]]):
    data = _clean_video_fields(model.model_dump(), creating=True)
    if owner is not None:
        if await db.videos.count_documents({"owner_id": owner["_id"]}) >= COLLAB_MAX_VIDEOS:
            raise HTTPException(status_code=403, detail=f"Llegaste al límite de {COLLAB_MAX_VIDEOS} videos. Elimina alguno para subir otro.")
        who = {"owner_type": "collab", "owner_id": owner["_id"], "owner_tag": owner.get("tracking_tag"), "author": owner.get("display_name")}
    else:
        who = {"owner_type": "admin", "owner_id": "admin", "owner_tag": None, "author": "CapiBara Oficial"}
    doc = {**data, **who, "id": "v_" + _uuid.uuid4().hex[:14], "active": data.get("active", True), "created_at": datetime.utcnow()}
    await db.videos.insert_one(doc)
    return {"success": True, "video": _owner_view_video(doc)}


async def _video_update(video_id: str, model: VideoIn, owner: Optional[Dict[str, Any]]):
    data = _clean_video_fields(model.model_dump(exclude_unset=True), creating=False)
    if not data:
        raise HTTPException(status_code=400, detail="No hay datos para actualizar.")
    q = _own_query(video_id, owner) if owner is not None else get_query_id(video_id)
    res = await db.videos.update_one(q, {"$set": {**data, "updated_at": datetime.utcnow()}})
    if res.matched_count == 0:
        raise HTTPException(status_code=404, detail="Video no encontrado (solo puedes editar tus propios videos).")
    return {"success": True}


async def _video_delete(video_id: str, owner: Optional[Dict[str, Any]]):
    q = _own_query(video_id, owner) if owner is not None else get_query_id(video_id)
    res = await db.videos.delete_one(q)
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Video no encontrado (solo puedes eliminar tus propios videos).")
    return {"success": True}


async def _video_list(owner: Optional[Dict[str, Any]]):
    q = {"owner_id": owner["_id"]} if owner is not None else {}
    return {"videos": [_owner_view_video(d) async for d in db.videos.find(q)], "limit": COLLAB_MAX_VIDEOS if owner is not None else None}


for _prefix in ("", "/api"):
    @api_router.get(f"{_prefix}/videos")
    async def public_videos(response: Response):
        response.headers["Cache-Control"] = PUBLIC_CACHE_CONTROL
        docs = [d async for d in db.videos.find({"active": {"$ne": False}})]
        docs.sort(key=lambda d: d.get("created_at") or datetime.min)
        return [_public_video(d) for d in docs]

    @api_router.get(f"{_prefix}/collab/videos")
    async def collab_videos_list(collab: Dict[str, Any] = Depends(require_collab)):
        return await _video_list(collab)

    @api_router.post(f"{_prefix}/collab/videos")
    async def collab_videos_create(video: VideoIn, collab: Dict[str, Any] = Depends(require_collab)):
        return await _video_create(video, collab)

    @api_router.patch(f"{_prefix}/collab/videos/{{video_id}}")
    async def collab_videos_update(video_id: str, video: VideoIn, collab: Dict[str, Any] = Depends(require_collab)):
        return await _video_update(video_id, video, collab)

    @api_router.delete(f"{_prefix}/collab/videos/{{video_id}}")
    async def collab_videos_delete(video_id: str, collab: Dict[str, Any] = Depends(require_collab)):
        return await _video_delete(video_id, collab)

    @api_router.get(f"{_prefix}/admin/videos", dependencies=admin_only)
    async def admin_videos_list():
        return await _video_list(None)

    @api_router.post(f"{_prefix}/admin/videos", dependencies=admin_only)
    async def admin_videos_create(video: VideoIn):
        return await _video_create(video, None)

    @api_router.patch(f"{_prefix}/admin/videos/{{video_id}}", dependencies=admin_only)
    async def admin_videos_update(video_id: str, video: VideoIn):
        return await _video_update(video_id, video, None)

    @api_router.delete(f"{_prefix}/admin/videos/{{video_id}}", dependencies=admin_only)
    async def admin_videos_delete(video_id: str):
        return await _video_delete(video_id, None)


# ==========================================================================
# MÉTRICAS DE MERCADO LIBRE POR ETIQUETA DE SEGUIMIENTO (aisladas por usuario)
# ==========================================================================
# - Colección `ml_tag_metrics`: una fila por (etiqueta, día): etiqueta_seguimiento, tag_lower, fecha (YYYY-MM-DD),
#   clics, unidades_vendidas, tasa_conversion (%), aumento_estimado, fecha_dt (para el TTL), updated_at.
# - Índice único (tag_lower, fecha) => la ingesta diaria es un upsert idempotente. TTL de 365 días sobre fecha_dt.
# - Ingesta: POST /api/bot/ml-tag-metrics (X-API-Key = BOT_API_KEY). El bot de IntelliJ NO se modifica: cualquier
#   proceso con la clave puede enviar el corte diario (ver docs/INGESTA_ML_ETIQUETAS.md).
# - Lectura: el colaborador solo ve SU etiqueta (se toma del token, nunca de un parámetro); el admin ve cualquiera.
ML_METRICS_HISTORY_DAYS = max(31, int(os.getenv("ML_METRICS_HISTORY_DAYS", "365") or 365))
ML_METRICS_MAX_BATCH = 500
ML_RANGE_DAYS = {"day": 1, "dia": 1, "today": 1, "week": 7, "semana": 7, "7d": 7, "15d": 15, "quincena": 15,
                 "month": 30, "mes": 30, "30d": 30, "year": 365, "ano": 365, "año": 365, "365d": 365}
ML_ADMIN_TAG_ENV = (os.getenv("ADMIN_TRACKING_TAG") or "").strip()
_ml_indexes_ready = False


class MLTagMetricsBatch(BaseModel):
    metrics: List[Dict[str, Any]]
    fecha: Optional[str] = None  # fecha por defecto para las filas que no traen la suya (corte de las 8 p.m.)


def _mx_today() -> datetime:
    return datetime.utcnow() - timedelta(hours=6)  # America/Mexico_City (sin horario de verano)


async def _ensure_ml_indexes():
    global _ml_indexes_ready
    if _ml_indexes_ready:
        return
    try:
        await db.ml_tag_metrics.create_index([("tag_lower", 1), ("fecha", 1)], unique=True)
        await db.ml_tag_metrics.create_index("fecha_dt", expireAfterSeconds=ML_METRICS_HISTORY_DAYS * 86400)
        _ml_indexes_ready = True
    except Exception as e:
        print(f"Error creando índices de ml_tag_metrics: {e}")


def _ml_num(raw: Any, name: str, lo: float, hi: float, as_int: bool = False):
    if isinstance(raw, bool):
        raise ValueError(f"{name} inválido")
    try:
        val = float(str(raw).strip().replace(",", ".")) if isinstance(raw, str) else float(raw)
    except (TypeError, ValueError):
        raise ValueError(f"{name} inválido")
    if val != val or val in (float("inf"), float("-inf")) or val < lo or val > hi:
        raise ValueError(f"{name} fuera de rango")
    return int(round(val)) if as_int else round(val, 4)


def _ml_conversion(clics: int, unidades: int) -> float:
    return round(unidades * 100.0 / clics, 2) if clics > 0 else 0.0


def _norm_ml_tag(raw: Any) -> str:
    return re.sub(r"\s+", " ", str(raw or "")).strip()


async def _ml_tag_registry() -> Dict[str, Dict[str, Any]]:
    """etiqueta en minúsculas -> {tag, active, owner}. Solo colaboradores registrados y la etiqueta propia del admin."""
    reg: Dict[str, Dict[str, Any]] = {}
    for c in await db.collaborators.find({}).to_list(length=2000):
        t = str(c.get("tracking_tag") or "")
        if t:
            reg[t.lower()] = {"tag": t, "active": bool(c.get("active", True)), "owner": "collaborator"}
    own = await _admin_own_tag()
    if own and own.lower() not in reg:
        reg[own.lower()] = {"tag": own, "active": True, "owner": "admin"}
    return reg


def _clean_ml_row(raw: Any, default_date: Optional[str]) -> Dict[str, Any]:
    if not isinstance(raw, dict):
        raise ValueError("fila inválida")
    tag_raw = raw.get("etiqueta_seguimiento")
    tag = _norm_ml_tag(tag_raw if tag_raw not in (None, "") else raw.get("etiqueta"))  # alias: etiqueta
    if not COLLAB_TAG_RE.match(tag):
        raise ValueError("etiqueta inválida")
    fecha = str(raw.get("fecha") or default_date or _mx_today().strftime("%Y-%m-%d")).strip()
    try:
        fecha_dt = datetime.strptime(fecha, "%Y-%m-%d")
    except ValueError:
        raise ValueError("fecha inválida (usa YYYY-MM-DD)")
    if fecha_dt > _mx_today() + timedelta(days=1):
        raise ValueError("fecha futura")
    if fecha_dt < _mx_today() - timedelta(days=ML_METRICS_HISTORY_DAYS):
        raise ValueError("fecha fuera del historial")
    clics = _ml_num(raw.get("clics", 0), "clics", 0, 10**9, True)
    unidades = _ml_num(raw.get("unidades_vendidas", 0), "unidades_vendidas", 0, 10**9, True)
    tasa_raw = raw.get("tasa_conversion")
    tasa = _ml_conversion(clics, unidades) if tasa_raw in (None, "") else _ml_num(tasa_raw, "tasa_conversion", 0, 100)
    aumento = _ml_num(raw.get("aumento_estimado", 0) if raw.get("aumento_estimado") not in (None, "") else 0, "aumento_estimado", -10**9, 10**9)
    return {"etiqueta_seguimiento": tag, "tag_lower": tag.lower(), "fecha": fecha, "fecha_dt": fecha_dt,
            "clics": clics, "unidades_vendidas": unidades, "tasa_conversion": tasa, "aumento_estimado": aumento}


async def _ml_ingest(body: MLTagMetricsBatch):
    rows = body.metrics
    if not rows:
        raise HTTPException(status_code=400, detail="metrics vacío")
    if len(rows) > ML_METRICS_MAX_BATCH:
        raise HTTPException(status_code=413, detail=f"Máximo {ML_METRICS_MAX_BATCH} filas por envío")
    default_date = None
    if body.fecha:
        try:
            datetime.strptime(body.fecha, "%Y-%m-%d")
            default_date = body.fecha
        except ValueError:
            raise HTTPException(status_code=400, detail="fecha inválida (usa YYYY-MM-DD)")
    await _ensure_ml_indexes()
    registry = await _ml_tag_registry()
    accepted, rejected, unmapped = 0, [], []  # etiqueta+día repetidos en el lote: gana la última (dos upserts)
    now = datetime.utcnow()
    for i, raw in enumerate(rows):
        try:
            doc = _clean_ml_row(raw, default_date)
        except ValueError as e:
            rejected.append({"index": i, "error": str(e)})
            continue
        info = registry.get(doc["tag_lower"])
        if info is None or not info["active"]:  # no se asigna a nadie: se reporta y no se guarda
            unmapped.append({"index": i, "etiqueta": doc["etiqueta_seguimiento"], "fecha": doc["fecha"],
                             "motivo": "no_registrada" if info is None else "inactiva"})
            continue
        doc["etiqueta_seguimiento"] = info["tag"]  # se guarda con la grafía registrada
        await db.ml_tag_metrics.update_one(
            {"tag_lower": doc["tag_lower"], "fecha": doc["fecha"]},
            {"$set": {**doc, "updated_at": now}, "$setOnInsert": {"created_at": now}}, upsert=True)
        accepted += 1
    return {"success": True, "accepted": accepted, "rejected": rejected, "unmapped": unmapped}


async def _ml_range_payload(tag: str, rng: str) -> Dict[str, Any]:
    days = ML_RANGE_DAYS.get(str(rng or "week").strip().lower())
    if not days:
        raise HTTPException(status_code=400, detail="range inválido (day, week, 15d, month, year)")
    today = _mx_today()
    start = (today - timedelta(days=days - 1)).strftime("%Y-%m-%d")
    end = today.strftime("%Y-%m-%d")
    docs = await db.ml_tag_metrics.find({"tag_lower": tag.lower(), "fecha": {"$gte": start, "$lte": end}}).sort("fecha", 1).to_list(length=400)
    out_days, clics, unidades, aum_sum = [], 0, 0, 0.0
    for d in docs:
        c, u = int(d.get("clics", 0) or 0), int(d.get("unidades_vendidas", 0) or 0)
        clics += c
        unidades += u
        aum_sum += float(d.get("aumento_estimado", 0) or 0)
        out_days.append({"fecha": d.get("fecha"), "clics": c, "unidades_vendidas": u,
                         "tasa_conversion": float(d.get("tasa_conversion", 0) or 0),
                         "aumento_estimado": float(d.get("aumento_estimado", 0) or 0)})
    last = max((d.get("updated_at") for d in docs if d.get("updated_at")), default=None)
    return {"etiqueta_seguimiento": tag, "range": str(rng or "week").lower(), "days_in_range": days, "from": start, "to": end,
            "days": out_days,
            "totals": {"clics": clics, "unidades_vendidas": unidades, "tasa_conversion": _ml_conversion(clics, unidades),
                       "aumento_estimado": round(aum_sum / len(out_days), 4) if out_days else 0.0, "days_with_data": len(out_days)},
            "last_update": last.isoformat() + "Z" if last else None}


ML_GRANULARITY = {"day": "day", "dia": "day", "día": "day", "week": "week", "semana": "week",
                  "month": "month", "mes": "month", "year": "year", "ano": "year", "año": "year"}


def _ml_period(fecha: str, gran: str):
    """(clave, inicio, fin) del periodo de calendario al que pertenece `fecha` (semana: lunes a domingo)."""
    d = datetime.strptime(fecha, "%Y-%m-%d")
    if gran == "day":
        a = b = d
        key = fecha
    elif gran == "week":
        a = d - timedelta(days=d.weekday())
        b = a + timedelta(days=6)
        key = a.strftime("%Y-%m-%d")
    elif gran == "month":
        a = d.replace(day=1)
        b = (a.replace(day=28) + timedelta(days=4)).replace(day=1) - timedelta(days=1)
        key = a.strftime("%Y-%m")
    else:
        a, b = d.replace(month=1, day=1), d.replace(month=12, day=31)
        key = a.strftime("%Y")
    return key, a.strftime("%Y-%m-%d"), b.strftime("%Y-%m-%d")


def _ml_default_from(today: datetime, gran: str) -> datetime:
    if gran == "day":
        return today - timedelta(days=29)
    if gran == "week":
        return today - timedelta(days=today.weekday() + 77)  # 12 semanas (lunes a domingo)
    if gran == "month":
        y, m = today.year, today.month - 11
        if m < 1:
            y, m = y - 1, m + 12
        return today.replace(year=y, month=m, day=1)
    return today - timedelta(days=ML_METRICS_HISTORY_DAYS - 1)


async def _ml_grouped_payload(tag: str, granularity: str, desde: Optional[str] = None, hasta: Optional[str] = None) -> Dict[str, Any]:
    gran = ML_GRANULARITY.get(str(granularity or "").strip().lower())
    if not gran:
        raise HTTPException(status_code=400, detail="granularity inválido (day, week, month, year)")
    today = _mx_today()
    try:
        end_dt = datetime.strptime(hasta, "%Y-%m-%d") if hasta else today
        start_dt = datetime.strptime(desde, "%Y-%m-%d") if desde else _ml_default_from(end_dt, gran)
    except ValueError:
        raise HTTPException(status_code=400, detail="desde/hasta inválidos (usa YYYY-MM-DD)")
    if start_dt > end_dt:
        raise HTTPException(status_code=400, detail="desde no puede ser posterior a hasta")
    if (end_dt - start_dt).days > ML_METRICS_HISTORY_DAYS + 1:
        raise HTTPException(status_code=400, detail=f"El rango máximo es de {ML_METRICS_HISTORY_DAYS} días")
    start, end = start_dt.strftime("%Y-%m-%d"), end_dt.strftime("%Y-%m-%d")
    docs = await db.ml_tag_metrics.find({"tag_lower": tag.lower(), "fecha": {"$gte": start, "$lte": end}}).sort("fecha", 1).to_list(length=1000)
    buckets: Dict[str, Dict[str, Any]] = {}
    t_clics = t_units = 0
    t_aum = 0.0
    for d in docs:
        c, u, a = int(d.get("clics", 0) or 0), int(d.get("unidades_vendidas", 0) or 0), float(d.get("aumento_estimado", 0) or 0)
        key, p_from, p_to = _ml_period(str(d.get("fecha")), gran)
        b = buckets.setdefault(key, {"periodo": key, "desde": p_from, "hasta": p_to, "clics": 0, "unidades_vendidas": 0,
                                     "aumento_estimado": 0.0, "days_with_data": 0})
        b["clics"] += c
        b["unidades_vendidas"] += u
        b["aumento_estimado"] += a
        b["days_with_data"] += 1
        t_clics += c
        t_units += u
        t_aum += a
    out = []
    for key in sorted(buckets):
        b = buckets[key]
        b["aumento_estimado"] = round(b["aumento_estimado"], 2)
        b["tasa_conversion"] = _ml_conversion(b["clics"], b["unidades_vendidas"])
        out.append(b)
    last = max((d.get("updated_at") for d in docs if d.get("updated_at")), default=None)
    return {"etiqueta_seguimiento": tag, "granularity": gran, "from": start, "to": end, "buckets": out,
            "totals": {"clics": t_clics, "unidades_vendidas": t_units, "tasa_conversion": _ml_conversion(t_clics, t_units),
                       "aumento_estimado": round(t_aum, 2), "days_with_data": len(docs), "periods": len(out)},
            "last_update": last.isoformat() + "Z" if last else None}


async def _admin_collab_ml_metrics(collab_id: str, granularity: str, desde: Optional[str], hasta: Optional[str]):
    doc = await db.collaborators.find_one({"_id": collab_id})
    if not doc:
        raise HTTPException(status_code=404, detail="Colaborador no encontrado.")
    return await _ml_grouped_payload(str(doc.get("tracking_tag") or ""), granularity, desde, hasta)


async def _admin_own_tag() -> str:
    doc = await db.config.find_one({"_id": "admin_ml_tag"}) or {}
    return str(doc.get("tag") or ML_ADMIN_TAG_ENV or "")


class AdminMLTag(BaseModel):
    tag: str


async def _admin_set_ml_tag(body: AdminMLTag):
    tag = str(body.tag or "").strip()
    if tag and not COLLAB_TAG_RE.match(tag):
        raise HTTPException(status_code=400, detail="Etiqueta inválida (letras, números, - y _; 2 a 40 caracteres).")
    if tag and await db.collaborators.find_one({"tracking_tag_lower": tag.lower()}):
        raise HTTPException(status_code=409, detail="Esa etiqueta ya pertenece a un colaborador.")
    await db.config.update_one({"_id": "admin_ml_tag"}, {"$set": {"tag": tag, "updated_at": datetime.utcnow()}}, upsert=True)
    return {"success": True, "tag": tag}


async def _admin_ml_tags():
    collabs = await db.collaborators.find({}).to_list(length=1000)
    known = {}
    for c in collabs:
        t = str(c.get("tracking_tag") or "")
        if t:
            known[t.lower()] = {"tag": t, "owner": "collaborator", "username": c.get("username"), "display_name": c.get("display_name")}
    own = await _admin_own_tag()
    if own:
        known[own.lower()] = {"tag": own, "owner": "admin", "username": None, "display_name": "Admin"}
    seen = await db.ml_tag_metrics.distinct("etiqueta_seguimiento")
    for t in seen or []:
        known.setdefault(str(t).lower(), {"tag": t, "owner": "unassigned", "username": None, "display_name": None})
    return {"admin_tag": own, "tags": sorted(known.values(), key=lambda x: x["tag"].lower())}


async def _admin_ml_metrics(tag: Optional[str], rng: str):
    t = (tag or "").strip() or await _admin_own_tag()
    if not t:
        raise HTTPException(status_code=400, detail="Indica una etiqueta (o configura la tuya en /admin/ml-tag).")
    return await _ml_range_payload(t, rng)


async def _collab_site_metrics(period: str):
    payload = await _metrics_payload(period if period in ("today", "7d", "30d") else "7d", None, None)
    # Solo contadores generales del sitio (sin claves por producto/oferta ni nada administrativo).
    return {"period": payload.get("period"), "range": payload.get("range"),
            "summary": {"c": (payload.get("summary") or {}).get("c", {})},
            "daily": [{"day": d.get("day"), "c": d.get("c", {})} for d in payload.get("daily", [])]}


for _prefix in ("", "/api"):
    @api_router.post(f"{_prefix}/bot/ml-tag-metrics", dependencies=[Depends(require_bot_key)])
    async def bot_ml_tag_metrics(body: MLTagMetricsBatch):
        return await _ml_ingest(body)

    @api_router.get(f"{_prefix}/collab/ml-metrics")
    async def collab_ml_metrics(range: str = "week", collab: Dict[str, Any] = Depends(require_collab),
                                granularity: Optional[str] = None, desde: Optional[str] = None, hasta: Optional[str] = None):
        if granularity:  # histórico por Día / Semana / Mes / Año (siempre con la etiqueta del token)
            return await _ml_grouped_payload(str(collab.get("tracking_tag") or ""), granularity, desde, hasta)
        return await _ml_range_payload(str(collab.get("tracking_tag") or ""), range)

    @api_router.get(f"{_prefix}/collab/site-metrics")
    async def collab_site_metrics(period: str = "7d", collab: Dict[str, Any] = Depends(require_collab)):
        return await _collab_site_metrics(period)

    @api_router.get(f"{_prefix}/admin/ml-metrics", dependencies=admin_only)
    async def admin_ml_metrics(tag: Optional[str] = None, range: str = "week"):
        return await _admin_ml_metrics(tag, range)

    @api_router.get(f"{_prefix}/admin/collaborators/{{collab_id}}/ml-metrics", dependencies=admin_only)
    async def admin_collab_ml_metrics(collab_id: str, granularity: str = "day", desde: Optional[str] = None, hasta: Optional[str] = None):
        return await _admin_collab_ml_metrics(collab_id, granularity, desde, hasta)

    @api_router.get(f"{_prefix}/admin/ml-metrics/tags", dependencies=admin_only)
    async def admin_ml_metrics_tags():
        return await _admin_ml_tags()

    @api_router.get(f"{_prefix}/admin/ml-tag", dependencies=admin_only)
    async def admin_ml_tag_get():
        return {"tag": await _admin_own_tag()}

    @api_router.put(f"{_prefix}/admin/ml-tag", dependencies=admin_only)
    async def admin_ml_tag_put(body: AdminMLTag):
        return await _admin_set_ml_tag(body)


# ==========================================================================
# PAGOS MENSUALES DE COLABORADORES (comprobantes / reportes que sube el admin)
# ==========================================================================
# - Colección `collab_payments`: _id = "<collab_id>:<año>-<mes>" (un corte por colaborador+año+mes).
#   Campos: collab_id, year, month, amount, title, note, file_name, file_type, file_size, file_data (bytes), created_at, updated_at.
# - Archivo: PDF (principal) o .xlsx/.xlsm/.csv, validado por extensión + firma real del contenido, máx. PAYMENT_MAX_FILE_MB.
#   Se guarda en Mongo (Render no tiene disco persistente). El envío es JSON con el archivo en base64 (sin multipart).
# - Aislamiento: el colaborador solo lee los suyos (el dueño sale del token). Reemplazar/eliminar un mes no toca otros meses ni otros colaboradores.
PAYMENT_MAX_FILE_BYTES = max(1, int(os.getenv("PAYMENT_MAX_FILE_MB", "6") or 6)) * 1024 * 1024
PAYMENT_FILE_TYPES = {
    ".pdf": "application/pdf",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ".xlsm": "application/vnd.ms-excel.sheet.macroEnabled.12",
    ".csv": "text/csv",
}
MONTH_NAMES_ES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"]
_payment_indexes_ready = False


class PaymentIn(BaseModel):
    amount: Optional[float] = None
    title: Optional[str] = None
    note: Optional[str] = None
    file_name: Optional[str] = None
    file_b64: Optional[str] = None


async def _ensure_payment_indexes():
    global _payment_indexes_ready
    if _payment_indexes_ready:
        return
    try:
        await db.collab_payments.create_index("collab_id")
        _payment_indexes_ready = True
    except Exception as e:
        print(f"Error creando índices de collab_payments: {e}")


def _payment_period(year: int, month: int) -> None:
    if not 1 <= int(month) <= 12:
        raise HTTPException(status_code=422, detail="Mes inválido (1 a 12).")
    if not 2020 <= int(year) <= datetime.utcnow().year + 1:
        raise HTTPException(status_code=422, detail="Año inválido.")


def _payment_default_title(year: int, month: int) -> str:
    return f"Corte de {MONTH_NAMES_ES[int(month) - 1]} {int(year)}"


def _payment_safe_filename(raw: Any, ext: str) -> str:
    name = str(raw or "").replace("\\", "/").split("/")[-1]
    name = re.sub(r"[\x00-\x1f\x7f\"<>|:*?]", "", name).strip().strip(".")
    stem = name[: -len(ext)] if name.lower().endswith(ext) else name
    stem = re.sub(r"\s+", " ", stem).strip()[:80] or "comprobante"
    return stem + ext


def _payment_validate_file(file_name: Any, file_b64: Any):
    """Devuelve (bytes, nombre_seguro, mime). 422 si la extensión, el tamaño o la firma del archivo no cuadran."""
    base_name = str(file_name or "").replace("\\", "/").split("/")[-1].strip()
    ext = ("." + base_name.rsplit(".", 1)[-1].lower()) if "." in base_name else ""
    if ext not in PAYMENT_FILE_TYPES:
        raise HTTPException(status_code=422, detail="Formato no permitido. Sube un PDF (o .xlsx, .xlsm, .csv).")
    raw = str(file_b64 or "")
    if raw.startswith("data:") and "," in raw[:200]:
        raw = raw.split(",", 1)[1]
    raw = re.sub(r"\s+", "", raw)
    if not raw:
        raise HTTPException(status_code=422, detail="El archivo está vacío.")
    if len(raw) > (PAYMENT_MAX_FILE_BYTES * 4) // 3 + 8:
        raise HTTPException(status_code=413, detail=f"El archivo supera el máximo de {PAYMENT_MAX_FILE_BYTES // (1024 * 1024)} MB.")
    try:
        data = _b64.b64decode(raw, validate=True)
    except Exception:
        raise HTTPException(status_code=422, detail="El archivo no se pudo leer (base64 inválido).")
    if not data:
        raise HTTPException(status_code=422, detail="El archivo está vacío.")
    if len(data) > PAYMENT_MAX_FILE_BYTES:
        raise HTTPException(status_code=413, detail=f"El archivo supera el máximo de {PAYMENT_MAX_FILE_BYTES // (1024 * 1024)} MB.")
    if ext == ".pdf" and b"%PDF-" not in data[:1024]:
        raise HTTPException(status_code=422, detail="El archivo no es un PDF válido.")
    if ext in (".xlsx", ".xlsm") and not data.startswith(b"PK\x03\x04"):
        raise HTTPException(status_code=422, detail="El archivo no es un Excel válido.")
    if ext == ".csv" and b"\x00" in data[:8192]:
        raise HTTPException(status_code=422, detail="El archivo no es un CSV de texto válido.")
    return data, _payment_safe_filename(base_name, ext), PAYMENT_FILE_TYPES[ext]


def _payment_view(doc: Dict[str, Any]) -> Dict[str, Any]:
    upd = doc.get("updated_at")
    return {"year": doc.get("year"), "month": doc.get("month"), "month_name": MONTH_NAMES_ES[int(doc.get("month", 1)) - 1],
            "amount": doc.get("amount"), "title": doc.get("title"), "note": doc.get("note") or "",
            "has_file": bool(doc.get("file_name")), "file_name": doc.get("file_name"), "file_type": doc.get("file_type"),
            "file_size": doc.get("file_size"), "updated_at": upd.isoformat() + "Z" if isinstance(upd, datetime) else None}


async def _payments_for(collab_id: str) -> List[Dict[str, Any]]:
    docs = [d async for d in db.collab_payments.find({"collab_id": collab_id}, {"file_data": 0})]
    docs.sort(key=lambda d: (int(d.get("year", 0)), int(d.get("month", 0))), reverse=True)
    return [_payment_view(d) for d in docs]


def _payment_file_response(doc: Dict[str, Any]) -> Response:
    from urllib.parse import quote
    data = doc.get("file_data")
    if not data or not doc.get("file_name"):
        raise HTTPException(status_code=404, detail="Este corte no tiene archivo.")
    name = str(doc["file_name"])
    ascii_name = re.sub(r"[^A-Za-z0-9._ -]", "_", name) or "comprobante"
    return Response(content=bytes(data), media_type=doc.get("file_type") or "application/octet-stream", headers={
        "Content-Disposition": f"attachment; filename=\"{ascii_name}\"; filename*=UTF-8''{quote(name)}",
        "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"})


async def _payment_doc(collab_id: str, year: int, month: int) -> Optional[Dict[str, Any]]:
    return await db.collab_payments.find_one({"_id": f"{collab_id}:{int(year)}-{int(month):02d}"})


async def _admin_payment_put(collab_id: str, year: int, month: int, body: PaymentIn):
    if not await db.collaborators.find_one({"_id": collab_id}):
        raise HTTPException(status_code=404, detail="Colaborador no encontrado.")
    _payment_period(year, month)
    amount = body.amount
    if amount is None or isinstance(amount, bool) or amount != amount or amount < 0 or amount > 10**9:
        raise HTTPException(status_code=422, detail="Captura el monto total del corte (número mayor o igual a 0).")
    title = re.sub(r"\s+", " ", str(body.title or "")).strip()[:80] or _payment_default_title(year, month)
    note = str(body.note or "").strip()[:500]
    await _ensure_payment_indexes()
    now = datetime.utcnow()
    sets: Dict[str, Any] = {"collab_id": collab_id, "year": int(year), "month": int(month), "amount": round(float(amount), 2),
                            "title": title, "note": note, "updated_at": now}
    if body.file_b64:
        data, fname, mime = _payment_validate_file(body.file_name, body.file_b64)
        sets.update({"file_name": fname, "file_type": mime, "file_size": len(data), "file_data": data})
    pid = f"{collab_id}:{int(year)}-{int(month):02d}"
    existed = await db.collab_payments.find_one({"_id": pid})
    await db.collab_payments.update_one({"_id": pid}, {"$set": sets, "$setOnInsert": {"created_at": now}}, upsert=True)
    doc = await db.collab_payments.find_one({"_id": pid})
    return {"success": True, "replaced": bool(existed), "payment": _payment_view(doc)}


async def _admin_payment_delete(collab_id: str, year: int, month: int):
    _payment_period(year, month)
    res = await db.collab_payments.delete_one({"_id": f"{collab_id}:{int(year)}-{int(month):02d}"})
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Ese corte no existe.")
    return {"success": True}


async def _admin_collab_detail(collab_id: str):
    doc = await db.collaborators.find_one({"_id": collab_id})
    if not doc:
        raise HTTPException(status_code=404, detail="Colaborador no encontrado.")
    view = _admin_view_collab(doc)
    view["counts"] = {"products": await db.products.count_documents({"owner_id": collab_id}),
                      "offers": await db.offers.count_documents({"owner_id": collab_id}),
                      "videos": await db.videos.count_documents({"owner_id": collab_id})}
    return {"collaborator": view, "payments": await _payments_for(collab_id)}


for _prefix in ("", "/api"):
    @api_router.get(f"{_prefix}/admin/collaborators/{{collab_id}}/detail", dependencies=admin_only)
    async def admin_collab_detail(collab_id: str):
        return await _admin_collab_detail(collab_id)

    @api_router.get(f"{_prefix}/admin/collaborators/{{collab_id}}/payments", dependencies=admin_only)
    async def admin_payments_list(collab_id: str):
        return {"payments": await _payments_for(collab_id)}

    @api_router.put(f"{_prefix}/admin/collaborators/{{collab_id}}/payments/{{year}}/{{month}}", dependencies=admin_only)
    async def admin_payment_put(collab_id: str, year: int, month: int, body: PaymentIn):
        return await _admin_payment_put(collab_id, year, month, body)

    @api_router.delete(f"{_prefix}/admin/collaborators/{{collab_id}}/payments/{{year}}/{{month}}", dependencies=admin_only)
    async def admin_payment_delete(collab_id: str, year: int, month: int):
        return await _admin_payment_delete(collab_id, year, month)

    @api_router.get(f"{_prefix}/admin/collaborators/{{collab_id}}/payments/{{year}}/{{month}}/file", dependencies=admin_only)
    async def admin_payment_file(collab_id: str, year: int, month: int):
        doc = await _payment_doc(collab_id, year, month)
        if not doc:
            raise HTTPException(status_code=404, detail="Ese corte no existe.")
        return _payment_file_response(doc)

    @api_router.get(f"{_prefix}/collab/payments")
    async def collab_payments_list(collab: Dict[str, Any] = Depends(require_collab)):
        return {"payments": await _payments_for(collab["_id"])}

    @api_router.get(f"{_prefix}/collab/payments/{{year}}/{{month}}/file")
    async def collab_payment_file(year: int, month: int, collab: Dict[str, Any] = Depends(require_collab)):
        doc = await _payment_doc(collab["_id"], year, month)  # el dueño sale del token: imposible pedir el de otro
        if not doc:
            raise HTTPException(status_code=404, detail="Ese corte no existe.")
        return _payment_file_response(doc)


app.include_router(api_router)

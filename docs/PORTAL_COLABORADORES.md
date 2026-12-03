# Portal de colaboradores (`#/colaboradores`)

Ruta oculta del sitio (no está enlazada desde menús; lleva `noindex` mientras está abierta). Sesión propia, separada del panel admin y de las cuentas de usuario.

## Acceso
- Desde el sitio: icono de cuenta → **Soy colaborador** (debajo de «Ya tengo cuenta / Crear cuenta») → usuario y contraseña que creó el admin → lleva a `#/colaboradores`. También se puede abrir la ruta directamente.
- Sin registro público: el administrador crea la cuenta en la pestaña **Colaboradores** del panel admin (usuario, nombre, `tracking_tag`; la contraseña se muestra una sola vez).
- Login: `POST /api/collab/login` → token (12 h, `COLLAB_TOKEN_TTL_SECONDS`). Se guarda en `sessionStorage` (solo esa pestaña; se borra al cerrarla). Un 401 cierra la sesión y vuelve al login.
- Cambiar contraseña o que el admin la restablezca/desactive cierra las demás sesiones.

## Pestañas
| Pestaña | Endpoints | Notas |
|---|---|---|
| Productos | `/collab/products` (GET/POST), `/{id}` (PATCH/DELETE), `/{id}/renew` | solo lo propio; ciclo de 7 días; el % de descuento se calcula al guardar |
| (Ofertas) | `/collab/offers` | La pestaña ya no aparece en el portal; el endpoint se conserva sin cambios |
| Videos | `/collab/videos` (GET/POST/PATCH/DELETE) | cualquier enlace https de video (YouTube se reproduce dentro del sitio; otros sitios se abren con «Ver video»); no vencen; ocultar/mostrar/eliminar |
| Métricas del sitio | `GET /collab/site-metrics?period=today\|7d\|30d` | solo lectura, contadores generales |
| Mi etiqueta | `GET /collab/ml-metrics?range=day\|week\|15d\|month\|year` | la etiqueta sale del token, nunca de un parámetro |
| Mis pagos | `GET /collab/payments`, `GET /collab/payments/{año}/{mes}/file` | comprobantes por mes: nombre del documento, monto, nota y archivo (ver PDF / descargar); solo los propios |
| Contraseña | `POST /collab/change-password` | mínimo 10 caracteres |

## Aislamiento
El colaborador no puede tocar nada del admin ni de otros: el backend filtra siempre por `owner_id` del token. Los enlaces deben ser https de Mercado Libre/afiliados (`COLLAB_ALLOWED_LINK_HOSTS`).

## Código
- `frontend/src/Root.jsx`: elige entre el sitio (`App`) y el portal según el hash; `App.js` solo exporta `BACKEND_URL`.
- `frontend/src/components/CollaboratorPortal.jsx`: todo el portal.

## Pagos mensuales (admin → colaborador)
En el panel admin → **Colaboradores** → «Detalle y pagos» de cada colaborador:
- Mes (lista de 12), año (por defecto el actual), **monto total** (obligatorio), **nombre del documento** (si se deja vacío: «Corte de <mes> <año>») y nota opcional.
- Archivo: **PDF** (también `.xlsx`, `.xlsm`, `.csv`), máx. `PAYMENT_MAX_FILE_MB` (6 por defecto). Se valida extensión **y** firma real del contenido; el nombre se sanea.
- Un corte por colaborador + año + mes (`collab_payments`, `_id = "<collab_id>:<año>-<mes>"`). Guardar de nuevo **reemplaza** ese mes (si no subes archivo nuevo se conserva el anterior); eliminar quita solo ese mes. No afecta otros meses ni otros colaboradores.
- Los archivos se guardan en Mongo (Render no tiene disco persistente). Se sirven con `Content-Disposition: attachment`, `no-store` y `nosniff`.
- Al eliminar un colaborador se borran también sus comprobantes (el aviso de confirmación lo dice).

Endpoints admin: `GET /admin/collaborators/{id}/detail`, `GET|PUT|DELETE /admin/collaborators/{id}/payments[/{año}/{mes}]`, `GET .../{año}/{mes}/file`.

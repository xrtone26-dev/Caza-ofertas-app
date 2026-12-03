# Portal de colaboradores (`#/colaboradores`)

Ruta oculta del sitio (no está enlazada desde menús; lleva `noindex` mientras está abierta). Sesión propia, separada del panel admin y de las cuentas de usuario.

## Acceso
- Sin registro público: el administrador crea la cuenta en la pestaña **Colaboradores** del panel admin (usuario, nombre, `tracking_tag`; la contraseña se muestra una sola vez).
- Login: `POST /api/collab/login` → token (12 h, `COLLAB_TOKEN_TTL_SECONDS`). Se guarda en `sessionStorage` (solo esa pestaña; se borra al cerrarla). Un 401 cierra la sesión y vuelve al login.
- Cambiar contraseña o que el admin la restablezca/desactive cierra las demás sesiones.

## Pestañas
| Pestaña | Endpoints | Notas |
|---|---|---|
| Productos | `/collab/products` (GET/POST), `/{id}` (PATCH/DELETE), `/{id}/renew` | solo lo propio; ciclo de 7 días; el % de descuento se calcula al guardar |
| Ofertas | `/collab/offers` (igual) | tipo "descuento" fijado por el servidor; sin cupones ni cupones bancarios |
| Videos | `/collab/videos` (GET/POST/PATCH/DELETE) | YouTube/Shorts; no vencen; ocultar/mostrar/eliminar |
| Métricas del sitio | `GET /collab/site-metrics?period=today\|7d\|30d` | solo lectura, contadores generales |
| Mi etiqueta | `GET /collab/ml-metrics?range=day\|week\|15d\|month\|year` | la etiqueta sale del token, nunca de un parámetro |
| Contraseña | `POST /collab/change-password` | mínimo 10 caracteres |

## Aislamiento
El colaborador no puede tocar nada del admin ni de otros: el backend filtra siempre por `owner_id` del token. Los enlaces deben ser https de Mercado Libre/afiliados (`COLLAB_ALLOWED_LINK_HOSTS`).

## Código
- `frontend/src/Root.jsx`: elige entre el sitio (`App`) y el portal según el hash; `App.js` solo exporta `BACKEND_URL`.
- `frontend/src/components/CollaboratorPortal.jsx`: todo el portal.

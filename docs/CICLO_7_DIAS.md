# Ciclo de 7 días (`purge_at`) y contenido de colaboradores

## Qué hace
Cada producto y cada oferta de tipo `descuento` u `oferta` (tuyos y de colaboradores) lleva un campo `purge_at`.
Un índice TTL de MongoDB (`expireAfterSeconds=0`) borra el documento cuando llega esa fecha.
Además, `/products`, `/offers` y el chat **ocultan al instante** lo vencido (el TTL de Mongo corre cada ~60 s).

## Cuándo se renueva (`purge_at = ahora + PRODUCT_LIFETIME_DAYS`, por defecto 7)
| Evento | ¿Renueva? |
|---|---|
| Crear (admin o colaborador) | Sí |
| El bot sincroniza el producto/oferta (`/api/bot/products`, `/api/bot/offers`) | Sí |
| Editar precio, descuento, enlace, cupón, MSI o vigencia | Sí |
| Editar solo título, imagen, descripción, etc. | **No** |
| Botón "Confirmar vigente" (`POST /collab/products/{id}/renew`) | Sí |

Consecuencias:
* Lo que el bot sigue enviando cada día **nunca se borra a mitad de ciclo**.
* Un precio que nadie confirmó ni actualizó desaparece **como máximo 7 días** después de su última confirmación.

## Exenciones
* Terminales exclusivas (`is_exclusive=true`): sin `purge_at`, nunca caducan. Si las marcas/desmarcas, se quita/pone el ciclo.
* Cupones (`type=cupon`) y cupones bancarios (`type=bancario`): no tienen ciclo; siguen usando su propio `expires_at`.
* Videos: no caducan; solo los elimina el admin o el colaborador dueño.

## Migración (manual, con respaldo)
Hasta ejecutarla sigue vigente el índice anterior (30 días sobre `created_at`).

1. `GET /admin/lifecycle/status` — cuántos productos hay y cuántos son más viejos que el ciclo.
2. `POST /admin/lifecycle/migrate` con `{"confirm": true}`:
   * Copia `products` y `offers` a `products_backup_<fecha>` y `offers_backup_<fecha>` y verifica que el número de documentos coincida (si no, cancela sin cambiar nada).
   * Asigna `purge_at = max(created_at + 7 días, ahora + 24 h)`: los productos de 7–30 días **tienen 24 h de gracia** y no se borran de golpe.
   * Elimina el índice TTL de 30 días y crea el de `purge_at` en `products` y `offers`.
   * Solo se puede ejecutar una vez.
3. Restaurar: copiar de vuelta los documentos desde las colecciones `*_backup_*` (los respaldos no se borran solos).

## Colaboradores
* Solo editan/borran/renuevan lo suyo: toda consulta incluye `owner_id` del token. Lo del admin y lo de otros devuelve 404.
* Solo campos permitidos (sin `is_exclusive`, tarjetas promocionales ni cupones). Enlaces `https` de Mercado Libre/afiliados (`COLLAB_ALLOWED_LINK_HOSTS`).
* Límite `COLLAB_MAX_ITEMS` (50) publicaciones por colaborador.
* Público: se ve `author_name`; `owner_*`, `purge_at` y `last_synced_at` nunca salen.
* Si eliminas a un colaborador, su contenido no se borra: caduca solo en ≤7 días (o desactívalo para cerrar su sesión).

## Variables de Render
`COLLAB_TOKEN_SECRET` (opcional, se deriva del secreto admin), `COLLAB_TOKEN_TTL_SECONDS` (12 h), `PRODUCT_LIFETIME_DAYS` (7),
`COLLAB_MAX_ITEMS` (50), `COLLAB_ALLOWED_LINK_HOSTS`.

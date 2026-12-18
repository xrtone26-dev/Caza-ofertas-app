# Métricas de Mercado Libre por etiqueta de seguimiento

Capa **aislada por usuario**: cada colaborador ve únicamente los datos de su `tracking_tag`; el admin ve cualquiera (incluida la suya).
No toca el bot de IntelliJ: cualquier proceso que tenga la `BOT_API_KEY` puede enviar el corte diario.

## Modelo (`ml_tag_metrics`)

| Campo | Tipo | Nota |
|---|---|---|
| `etiqueta` (alias `etiqueta_seguimiento`) | string | 2–40 caracteres: letras, números, `-` y `_`. Se compara sin importar mayúsculas y sin espacios en los extremos |
| `fecha` | `YYYY-MM-DD` | día del corte (zona America/Mexico_City) |
| `clics` | entero ≥ 0 | |
| `unidades_vendidas` | entero ≥ 0 | |
| `tasa_conversion` | número 0–100 (%) | opcional: si no viene se calcula `unidades/clics*100` |
| `aumento_estimado` | número (MXN) | opcional (0 por defecto); se guarda tal cual lo envía el bot |

- Índice único `(etiqueta en minúsculas, fecha)` → el reenvío del mismo día **actualiza** (upsert), nunca duplica.
- Historial de **365 días**: TTL sobre la fecha (`ML_METRICS_HISTORY_DAYS`, mínimo 31). Una fila de más de 365 días se rechaza al ingerir y se borra sola.
- **Solo se guardan filas de etiquetas registradas y activas**: la de un colaborador activo o la etiqueta propia del admin (`/admin/ml-tag`, p. ej. `ladyofertas`, que no se mezcla con ningún colaborador). Las demás **no se guardan** y se devuelven en `unmapped` (`no_registrada` / `inactiva`). Los datos históricos que ya existían no se modifican ni se borran.
- Se guarda con la grafía registrada (`Ana_T` aunque llegue `ana_t` o ` ANA_T `).

## Ingesta diaria (corte de las 8:00 p.m.)

`POST /api/bot/ml-tag-metrics` (también `/bot/ml-tag-metrics`) — cabecera `X-API-Key: <BOT_API_KEY>`.

```json
{
  "fecha": "2026-12-18",
  "metrics": [
    {"etiqueta": "suzeth", "clics": 300, "unidades_vendidas": 15, "tasa_conversion": 5.0, "aumento_estimado": 125.5},
    {"etiqueta": "ladyofertas", "clics": 50, "unidades_vendidas": 1},
    {"etiqueta": "desconocida", "clics": 9}
  ]
}
```

- `fecha` (opcional) es el día por defecto del lote; cada fila puede traer su propia `fecha`. Sin ninguna, se usa el día actual de México.
- Máximo **500 filas** por envío (413 si se excede). Fechas futuras o fuera del historial se rechazan.
- Si una fila trae `etiqueta` y `etiqueta_seguimiento`, manda `etiqueta_seguimiento`.
- Respuesta `200`:

```json
{"success": true, "accepted": 2,
 "rejected": [{"index": 5, "error": "clics inválido"}],
 "unmapped": [{"index": 2, "etiqueta": "desconocida", "fecha": "2026-12-18", "motivo": "no_registrada"}]}
```

  - `rejected`: formato inválido (etiqueta con caracteres no permitidos, fecha, números…).
  - `unmapped`: formato válido pero la etiqueta no es de un colaborador activo ni del admin (`no_registrada`) o es de un colaborador desactivado (`inactiva`). No se guarda.
- Errores: `503` si falta `BOT_API_KEY` en Render, `401` si la clave no coincide, `400` lote vacío o `fecha` inválida.
- Si una etiqueta+día llega dos veces en el mismo lote, gana la última.

Ejemplo:

```bash
curl -X POST https://<backend>/api/bot/ml-tag-metrics \
  -H "X-API-Key: $BOT_API_KEY" -H "Content-Type: application/json" \
  -d '{"metrics":[{"etiqueta":"suzeth","clics":300,"unidades_vendidas":15,"aumento_estimado":125.5}]}'
```

## Lectura

| Quién | Endpoint | Notas |
|---|---|---|
| Colaborador | `GET /api/collab/ml-metrics?range=` | la etiqueta sale del token; **no existe parámetro para pedir otra** |
| Colaborador | `GET /api/collab/ml-metrics?granularity=day\|week\|month\|year[&desde=&hasta=]` | histórico agrupado por periodo (ver abajo) |
| Admin | `GET /api/admin/collaborators/{id}/ml-metrics?granularity=…[&desde=&hasta=]` | lo mismo para un colaborador; la etiqueta es la del colaborador, no un parámetro |
| Colaborador | `GET /api/collab/site-metrics?period=today\|7d\|30d` | solo contadores generales del sitio, sin claves por producto |
| Admin | `GET /api/admin/ml-metrics?tag=&range=` | cualquier etiqueta; sin `tag` usa la propia del admin |
| Admin | `GET /api/admin/ml-metrics/tags` | colaboradores, etiqueta del admin y etiquetas "sin asignar" |
| Admin | `GET/PUT /api/admin/ml-tag` (`{"tag": "..."}`) | etiqueta propia del admin (409 si es de un colaborador); fallback `ADMIN_TRACKING_TAG` |

`range`: `day` (hoy), `week` (7 días), `15d`, `month` (30), `year` (365). Alias: `7d`, `30d`, `365d`, `dia`, `semana`, `mes`, `año`.

Respuesta: `days[]` (una fila por día con datos, ascendente), `totals` (`clics` y `unidades_vendidas` sumados, `tasa_conversion` **recalculada** sobre los totales, `aumento_estimado` = promedio de los días con datos, `days_with_data`), `from`/`to` y `last_update`.
Los días sin datos no aparecen (el sitio puede rellenarlos con cero).

## Render

Sin variables obligatorias nuevas (usa `BOT_API_KEY`, ya existente). Opcionales: `ADMIN_TRACKING_TAG` (etiqueta propia del admin) y `ML_METRICS_HISTORY_DAYS` (365 por defecto).
Los índices se crean en el primer envío. Hay que redesplegar el backend para que existan los endpoints.

## Histórico por periodo (Día / Semana / Mes / Año)

`granularity`: `day`, `week` (lunes a domingo), `month`, `year` (alias `dia`, `semana`, `mes`, `año`). Rango por defecto: 30 días, 12 semanas, 12 meses, 365 días; se puede acotar con `desde`/`hasta` (`YYYY-MM-DD`, máximo 365 días).
Respuesta: `buckets[]` ascendentes `{periodo, desde, hasta, clics, unidades_vendidas, tasa_conversion, aumento_estimado, days_with_data}` y `totals`.
En cada periodo `clics`, `unidades_vendidas` y `aumento_estimado` se **suman**; `tasa_conversion` se **recalcula** como `unidades_vendidas / clics * 100` (0 si no hay clics).
La pantalla "Detalle y pagos" del admin y "Mi etiqueta" del portal muestran este histórico con filtros Día/Semana/Mes/Año.

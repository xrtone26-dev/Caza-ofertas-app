# Métricas de Mercado Libre por etiqueta de seguimiento

Capa **aislada por usuario**: cada colaborador ve únicamente los datos de su `tracking_tag`; el admin ve cualquiera (incluida la suya).
No toca el bot de IntelliJ: cualquier proceso que tenga la `BOT_API_KEY` puede enviar el corte diario.

## Modelo (`ml_tag_metrics`)

| Campo | Tipo | Nota |
|---|---|---|
| `etiqueta_seguimiento` | string | 2–40 caracteres: letras, números, `-` y `_` |
| `fecha` | `YYYY-MM-DD` | día del corte (zona America/Mexico_City) |
| `clics` | entero ≥ 0 | |
| `unidades_vendidas` | entero ≥ 0 | |
| `tasa_conversion` | número 0–100 (%) | opcional: si no viene se calcula `unidades/clics*100` |
| `aumento_estimado` | número | opcional (0 por defecto); se guarda tal cual lo envía el bot |

- Índice único `(etiqueta en minúsculas, fecha)` → el reenvío del mismo día **actualiza** (upsert), nunca duplica.
- Historial de **365 días**: TTL sobre la fecha (`ML_METRICS_HISTORY_DAYS`, mínimo 31). Una fila de más de 365 días se rechaza al ingerir y se borra sola.
- Las etiquetas se aceptan aunque no pertenezcan a un colaborador (aparecen como "sin asignar" para el admin).

## Ingesta diaria (corte de las 8:00 p.m.)

`POST /api/bot/ml-tag-metrics` (también `/bot/ml-tag-metrics`) — cabecera `X-API-Key: <BOT_API_KEY>`.

```json
{
  "fecha": "2026-12-03",
  "metrics": [
    {"etiqueta_seguimiento": "ana_t",  "clics": 300, "unidades_vendidas": 15, "tasa_conversion": 5.0, "aumento_estimado": 5.5},
    {"etiqueta_seguimiento": "beto_t", "clics": 50,  "unidades_vendidas": 1}
  ]
}
```

- `fecha` (opcional) es el día por defecto del lote; cada fila puede traer su propia `fecha`. Sin ninguna, se usa el día actual de México.
- Máximo **500 filas** por envío (413 si se excede). Fechas futuras o fuera del historial se rechazan.
- Respuesta `200`: `{"success": true, "accepted": N, "rejected": [{"index": 3, "error": "clics inválido"}]}`. Una fila mala no cancela las demás.
- Errores: `503` si falta `BOT_API_KEY` en Render, `401` si la clave no coincide, `400` lote vacío o `fecha` inválida.
- Si una etiqueta+día llega dos veces en el mismo lote, gana la última.

Ejemplo:

```bash
curl -X POST https://<backend>/api/bot/ml-tag-metrics \
  -H "X-API-Key: $BOT_API_KEY" -H "Content-Type: application/json" \
  -d '{"metrics":[{"etiqueta_seguimiento":"ana_t","clics":300,"unidades_vendidas":15}]}'
```

## Lectura

| Quién | Endpoint | Notas |
|---|---|---|
| Colaborador | `GET /api/collab/ml-metrics?range=` | la etiqueta sale del token; **no existe parámetro para pedir otra** |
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

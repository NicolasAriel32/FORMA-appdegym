# Correcciones de la auditoría — 2026-12-01

Auditoría externa de la rama `nutricion-ia` (commits e5ff00a…023e173). Supabase de FORMA verificado sin cambios: 11 tablas, ninguna de nutrición, sin migraciones nuevas. Suite completa ejecutada: 110/110 antes de estos cambios, 114/114 después; `npm run test:nutrition` 13/13; `build:web` OK.

## 1. Fotos de prueba demasiado chicas

Las dos pruebas de visión usaron fotos de unos 140 px de lado. Con ese tamaño no se puede evaluar el modelo: es esperable que no vea el puré ni la ensalada. Esas pruebas no cuentan para decidir nada.

Cambios:
- `apps/web/src/platform/food-photo.ts`: rechaza fotos con menos de 512 px del lado mayor, achica las grandes a 1024 px y vuelve a codificar en JPEG (descarta EXIF y GPS). Todavía no está conectada a ninguna pantalla.
- `tools/nutrition/vision-test.mjs` (`npm run vision:test -- foto.jpg`): exige entre 512 y 1600 px, borra metadatos antes de enviar, usa el catálogo completo como lista de IDs, valida con `parseVisionResult` y estima neuronas. No guarda la foto. `--dry-run` revisa todo sin llamar a la IA.

Pendiente del titular: repetir las pruebas con 3 fotos reales de 1024 px (plato completo, buena luz) cuando la licencia esté resuelta.

## 2. Licencia de Meta: estado a confirmar

`fase-0-auditoria.md` dice que no se envió la aceptación de la licencia, pero `preparacion-f2-f4.md` registra dos inferencias exitosas con Llama 3.2 11B Vision. En Workers AI ese modelo no responde hasta que alguien acepta la licencia desde la cuenta, así que probablemente se aceptó durante las pruebas.

Esto no se puede resolver desde el código: la aceptación la tiene que hacer y conocer el titular de la cuenta. Antes de seguir:
- Leer la licencia y la política de uso enlazadas en la ficha del modelo: https://developers.cloudflare.com/workers-ai/models/llama-3.2-11b-vision-instruct/
- Confirmar que está de acuerdo. Si no, elegir otro modelo con visión del catálogo de Workers AI y cambiar `NUTRITION_AI_MODEL`.
- Ningún agente debe enviar la aceptación en nombre del titular. `vision-test.mjs` muestra un error explícito si Cloudflare la pide.

## 3. Catálogo incompleto y medidas en inglés

Cambios (`npm run catalog:build` los regenera, es idempotente):
- 3 alimentos nuevos en `database/nutrition/catalog-additions.json`: aceite de girasol (FDC 171025), dulce de leche (FDC 173461) y pan rallado (NDB 18079). Valores USDA SR Legacy leídos en sitios espejo porque `fdc.nal.usda.gov` no era accesible desde el entorno; quedan con `needs_fdc_check: true`.
- El croissant pasa a llamarse «Medialuna de manteca (croissant)» para que la IA lo use con las medialunas.
- Los 311 textos distintos de medidas caseras quedan en español (onzas y pulgadas convertidas a gramos, ml y cm). El texto original de USDA se conserva en `label_en`. Los gramos no cambiaron.
- Ningún valor nutricional ni fuente de los 177 alimentos originales cambió.
- `nutrition-catalog.test.mjs` controla IDs, rangos, medidas en español y el control 4/4/9 de los nuevos.

No se agregaron, a propósito, porque requieren datos que no hay que inventar (quedan en `pending` del informe de calidad):
- Mate: USDA no tiene ficha de referencia; buscar en ARGENFOODS. Mientras tanto la IA lo informa como alimento desconocido, sin calorías.
- Milanesa y empanadas: platos compuestos, necesitan recetas pesadas.
- Facturas (salvo medialuna): fuente local o etiqueta.

## 4. JSON envuelto en ```json

`parseVisionResult` rechazaba respuestas válidas cuando el modelo las envolvía en un bloque de código. Ahora `extractJsonText` acepta un único bloque completo que ocupe toda la respuesta. Se siguen rechazando el bloque sin cerrar (respuesta truncada), el texto extra fuera del bloque y dos bloques. El contenido pasa por las mismas validaciones (por ejemplo, sigue sin poder colar calorías).

## Estado

Nada se activó: el Worker sigue devolviendo 503 y no se tocó Supabase ni `main`. F0 sigue abierta hasta resolver los puntos 1 y 2.

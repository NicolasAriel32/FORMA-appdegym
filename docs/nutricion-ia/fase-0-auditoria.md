# Nutrición IA — Fase 0: preparación y auditoría
Fecha: 2026-12-01. Base auditada: 9829d2bd46867f104e659bf74341edc287cbe105.
Rama: nutricion-ia. Plan v1.1 aprobado, seis controles transversales.

## Inventario
- NutritionView.tsx y nutrition.css: pantalla móvil existente, objetivos, macros y registro manual de entradas por nombre; energía calculada con 4/4/9. Datos en localStorage por propietario o demo, máximo 500 entradas. No catálogo, gramos, fibra ni sincronización de nutrición. Revisar cambio de identidad, errores de guardado y migración sin pérdida.
- packages/domain/src/nutrition-targets.ts: Mifflin-St Jeor, metas editables, pruebas existentes en nutrition-progression.test.ts. Actualmente permite metas restrictivas desde los 16 años: bloquearlas para menores de 18 en dominio e interfaz. No se han ejecutado las pruebas de regresión.
- Supabase FORMA activo: 11 tablas públicas con RLS habilitada; ninguna nutricional. Políticas inventariadas. Aislamiento efectivo por probar.
- Cloudflare Pages forma usa main en producción. Worker forma-prueba-personal existente no modificado.
- Worker independiente forma-nutricion-ia-dev creado mediante API, binding AI verificado, NUTRITION_AI_ENABLED=false, NUTRITION_AI_MODEL=@cf/meta/llama-3.2-11b-vision-instruct, workers.dev y previews deshabilitados. Su código devuelve 503 incondicionalmente; no ejecuta inferencias ni procesa imágenes. No se han creado rutas públicas.
- Billing Read denegado (403) en auditoría anterior. Titular confirma que no tiene planes contratados; no se verificó independientemente. No contratar ni cambiar planes.

## Verificación documental
- https://developers.cloudflare.com/workers-ai/platform/pricing/ — actualizado 2026-11-18: Workers Free tiene 10.000 neuronas/día; se reinicia 00:00 UTC, exceso falla. Llama no figura entre modelos que requieren pago. No prometer cantidad de fotografías hasta medir. Control global incluye reintentos y margen por otros Workers de la cuenta.
- https://developers.cloudflare.com/workers-ai/models/llama-3.2-11b-vision-instruct/ — ID exacto, visión, retención cero declarada; exige aceptación explícita de licencia Meta y política de uso antes de inferir. No se ha enviado prompt agree. (Corrección 2026-12-01: hubo dos inferencias exitosas después, así que la licencia probablemente se aceptó; ver correcciones-auditoria.md, punto 2.)
- https://developers.cloudflare.com/workers-ai/platform/data-usage/ — actualizado 2026-10-16: no entrenamiento con contenido del cliente; inferencia estándar sin retención de entradas/salidas después de entregar respuesta, con excepciones. Evitar persistencia de fotos, logs de contenido, AI Gateway logging/caching y funciones con estado. Metadatos operativos pueden conservarse.
## Seis controles aprobados
1. RLS, validación de identidad, pruebas entre dos cuentas y anónimo, bloqueo de metas restrictivas para menores.
2. Cuotas globales y por usuario atómicas, incluir reintentos, 3 fotos/día inicialmente, límite conservador configurable y fallback manual. Sin plan pago.
3. Idempotencia, transacción comida e ítems, snapshots nutricionales, importación local sin pérdida ni duplicados, valores desconocidos null.
4. Métricas por alimento, gramos, kcal y macros antes/después de preguntas; objetivo piloto 15/20 platos con error calórico <25%, registrar distribución y mediana.
5. Reusar interfaz oscura violeta, accesibilidad móvil y registro manual.
6. Migraciones aditivas, respaldo/restauración, bandera IA y rollback; no tocar main ni producción sin aprobación.

## Criterios pendientes para cerrar F0
- Titular debe revisar y aceptar explícitamente licencia Meta y política de uso, o elegir otro modelo compatible.
- Realizar 2–3 pruebas con fotos representativas de comidas, sin personas ni datos identificables; validar al menos una respuesta desde Worker autenticado, sin URL pública ni exposición de credenciales. Medir consumo. No confundir verificación del binding con inferencia real.
- Confirmar balanza disponible para F5.
- Ejecutar tests de regresión cuando haya acceso a repositorio completo y dependencias. El entorno local no resuelve github.com; auditoría y commits por conector.
- No se inicia F1 formalmente hasta validar F0 según plan. No se modificó Supabase ni producción.
